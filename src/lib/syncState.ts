// 동기화 상태 · "아직 못 올린 것" 기록
// Firebase 코드(sync.ts)는 무거워서 나중에 불러와요. 이 파일은 가벼워서 앱 시작부터 바로 돌아요.
import { useSyncExternalStore } from "react";
import { firebaseConfig } from "./firebaseConfig";
import { hadSaved, onLocalChange } from "./store";
import { CHANNELS, sameProfile } from "./syncCore";

const META_KEY = "harusari:sync";

/** 이 기기의 동기화 기록 (localStorage) */
export interface SyncMeta {
  /** 연결된 계정. 없으면 동기화 안 함 */
  uid?: string;
  /** 아직 서버에 못 올린 기록 id → 바뀐 순번 (올리는 사이에 또 바뀌면 순번이 달라져서 다시 올려요) */
  dirty: Record<string, number>;
  /** 목표 · 이름을 아직 못 올렸으면 순번, 아니면 0 */
  profileDirty: number;
  /** 서버에서 마지막으로 받은 수정 시각 (ms). 다음엔 이 뒤로 바뀐 것만 받아요 */
  cursor: number;
  /** 일정: 아직 못 올린 일정 id → 순번 (v0.4.0) */
  planDirty: Record<string, number>;
  /** 일정: 서버에서 마지막으로 받은 수정 시각 (ms) */
  planCursor: number;
  /** 챙기기: 아직 못 올린 항목 id → 순번 (v0.9.0) */
  careDirty: Record<string, number>;
  /** 챙기기: 서버에서 마지막으로 받은 수정 시각 (ms) */
  careCursor: number;
  /** 인생 기록 · 시기: 아직 못 올린 id → 순번, 마지막으로 받은 수정 시각 (v0.16.99) */
  lifeDirty: Record<string, number>;
  lifeCursor: number;
  eraDirty: Record<string, number>;
  eraCursor: number;
  /** 할 일 (v1.22.121) */
  todoDirty: Record<string, number>;
  todoCursor: number;
}

export const EMPTY_META: SyncMeta = { dirty: {}, profileDirty: 0, cursor: 0, planDirty: {}, planCursor: 0, careDirty: {}, careCursor: 0, lifeDirty: {}, lifeCursor: 0, eraDirty: {}, eraCursor: 0, todoDirty: {}, todoCursor: 0 };
/** 아직 못 올린 개수 (기록 + 일정 + 챙기기 + 인생 + 할 일 + 프로필) */
export const pendingOf = (m: SyncMeta) =>
  CHANNELS.reduce((n, c) => n + Object.keys(m[c.dirty]).length, m.profileDirty ? 1 : 0);

function loadMeta(): SyncMeta {
  // 이 기기 기록을 못 읽었으면 처음부터 다시 맞춰요. 안 그러면 "받은 시각" 뒤 것만 받아서 옛 기록이 비어 보이고,
  // 못 올린 것 표시가 "지웠다"로 올라가요 (v0.12.91)
  if (!hadSaved) return { ...EMPTY_META };
  try {
    const raw = localStorage.getItem(META_KEY);
    if (raw) {
      const m = JSON.parse(raw) as Partial<SyncMeta>;
      return {
        uid: m.uid,
        dirty: m.dirty ?? {},
        profileDirty: m.profileDirty ?? 0,
        cursor: m.cursor ?? 0,
        planDirty: m.planDirty ?? {},
        planCursor: m.planCursor ?? 0,
        careDirty: m.careDirty ?? {},
        careCursor: m.careCursor ?? 0,
        lifeDirty: m.lifeDirty ?? {},
        lifeCursor: m.lifeCursor ?? 0,
        eraDirty: m.eraDirty ?? {},
        eraCursor: m.eraCursor ?? 0,
        todoDirty: m.todoDirty ?? {},
        todoCursor: m.todoCursor ?? 0
      };
    }
  } catch { /* 못 읽으면 새로 */ }
  return { ...EMPTY_META };
}

let meta: SyncMeta = loadMeta();
let seq = Date.now();
export const nextSeq = () => ++seq;

export const getMeta = () => meta;
export function setMeta(fn: (m: SyncMeta) => SyncMeta) {
  meta = fn(meta);
  try { localStorage.setItem(META_KEY, JSON.stringify(meta)); } catch { /* 저장 공간 없음 */ }
  publish({ pending: pendingOf(meta) });
}

/** 바뀐 게 생기면 sync.ts가 올리도록 불러요 */
let flushHook: (() => void) | null = null;
export const onDirty = (h: (() => void) | null) => { flushHook = h; };

// 이 기기에서 바꿀 때마다: 계정이 연결돼 있으면 "올릴 것"에 적어둬요 (sync.ts를 아직 못 불러왔어도)
onLocalChange((prev, next) => {
  if (!meta.uid) return;
  const changed = CHANNELS.map((c) => c.changed(prev, next));
  const profile = !sameProfile(prev, next);
  if (!profile && changed.every((ids) => !ids.length)) return;
  const s = nextSeq();
  setMeta((m) => {
    const out: SyncMeta = { ...m, profileDirty: profile ? s : m.profileDirty };
    CHANNELS.forEach((c, i) => {
      if (changed[i].length) out[c.dirty] = { ...m[c.dirty], ...Object.fromEntries(changed[i].map((id) => [id, s])) };
    });
    return out;
  });
  flushHook?.();
});

// ---- 화면에 보여줄 상태 ----

export type SyncStatus =
  | "off"       // Firebase 설정 전
  | "loading"   // 확인 중
  | "signedOut"
  | "linking"   // 처음 맞추는 중
  | "synced"
  | "offline"
  | "error";

export interface SyncView {
  status: SyncStatus;
  email?: string;
  /** 아직 못 올린 개수 */
  pending: number;
  /** 서버와 마지막으로 맞춘 시각 */
  lastSync?: number;
  error?: string;
}

let view: SyncView = {
  status: firebaseConfig ? "loading" : "off",
  pending: pendingOf(meta)
};
const subs = new Set<() => void>();
export function publish(p: Partial<SyncView>) {
  view = { ...view, ...p };
  subs.forEach((l) => l());
}
export const useSync = () =>
  useSyncExternalStore((l) => { subs.add(l); return () => subs.delete(l); }, () => view);

// ---- 서버 기록을 다 받았는지 (v1.20.118) ----
// 화면은 기기 기록을 먼저 보여줘서, 다른 기기에서 적은 기록은 조금 늦게 들어와요. 알림에서 온 빠른 입력만 잠깐 기다려요

let fresh = false;
const waiters = new Set<() => void>();
/** sync.ts가 알려줘요: 서버 기록(blocks)을 다 받았으면 true, 연결을 다시 하는 중이면 false */
export function setFresh(v: boolean) {
  fresh = v;
  if (!v) return;
  const w = [...waiters];
  waiters.clear();
  w.forEach((f) => f());
}
/** 노트북이 자다 깼으면 연결부터 다시 (sync.ts wake) */
let wakeHook: (() => void) | null = null;
export const onWake = (h: () => void) => { wakeHook = h; };

/** 지금 보이는 기록을 믿어도 되는지. 동기화를 안 쓰거나 인터넷이 없으면 기다려도 안 와서 true */
export function isFresh(): boolean {
  if (view.status === "off" || view.status === "signedOut" || view.status === "error" || !navigator.onLine) return true;
  wakeHook?.();
  return fresh;
}
/** 서버 기록이 들어오거나 ms가 지나면 끝나요 */
export function whenFresh(ms: number): Promise<void> {
  if (isFresh()) return Promise.resolve();
  return new Promise((done) => {
    const end = () => { clearTimeout(t); waiters.delete(end); done(); };
    const t = setTimeout(end, ms);
    waiters.add(end);
  });
}

// ---- Firebase 불러오기 ----

type SyncModule = typeof import("./sync");
let mod: Promise<SyncModule> | null = null;
function load(): Promise<SyncModule> {
  if (!mod) {
    mod = import("./sync").catch((e) => {
      mod = null;
      throw e;
    });
  }
  return mod;
}

/** 앱 시작할 때: 설정이 있으면 Firebase를 불러와서 로그인 상태를 확인해요 */
export function startSync() {
  if (!firebaseConfig) return;
  load()
    .then((m) => m.init())
    .catch(() => publish({ status: "error", error: "동기화 기능을 불러오지 못했어요. 인터넷이 연결되면 앱을 다시 열어 주세요" }));
}

export const signIn = async (email: string, password: string) => (await load()).signIn(email, password);
export const resetPassword = async (email: string) => (await load()).resetPassword(email);
export const signOutSync = async () => (await load()).signOutSync();
export const getRefreshToken = async () => (firebaseConfig ? (await load()).refreshToken() : null);
