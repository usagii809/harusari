import { useEffect, useState, useSyncExternalStore } from "react";
import { cleanCats } from "./catsCore";
import type { AppData, Block, CareItem, Goal, Plan } from "./types";

// 이 기기(localStorage)에 저장하고, 로그인하면 sync.ts가 Firestore와 맞춰요.
// 화면은 늘 이 기기 데이터를 보여줘서, 인터넷이 없어도 바로 열리고 바로 기록돼요.
const KEY = "harusari:v1";

export const DEFAULT_GOALS: Goal[] = [
  { id: "g-read", cat: "read", kind: "day", minutes: 30 },
  { id: "g-exercise", cat: "exercise", kind: "weekCount", count: 3 },
  { id: "g-study", cat: "study", kind: "weekMinutes", minutes: 300 }
];

/** 옛 데이터에 없는 칸을 채워요 (목표 · 일정 · 챙기기). 분류 목록은 모양이 이상하면 빼요 (기본 목록으로) */
function normalize(d: AppData): AppData {
  const out: AppData = {
    ...d,
    v: 1,
    goals: Array.isArray(d.goals) ? d.goals : DEFAULT_GOALS,
    plans: Array.isArray(d.plans) ? d.plans : [],
    care: Array.isArray(d.care) ? d.care : []
  };
  const cats = cleanCats(d.cats);
  if (cats) out.cats = cats;
  else delete out.cats;
  return out;
}

function load(): AppData {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d = JSON.parse(raw) as AppData;
      if (d && Array.isArray(d.blocks)) return normalize(d);
    }
  } catch { /* 못 읽으면 새로 시작 */ }
  return { v: 1, blocks: [], goals: DEFAULT_GOALS, plans: [], care: [] };
}

let data: AppData = load();
const listeners = new Set<() => void>();

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* 저장 공간이 없을 때 */ }
}

const emit = () => listeners.forEach((l) => l());

/** 이 기기에서 바꾼 걸 알려줄 곳 (동기화가 "올릴 것"으로 표시해요) */
type ChangeHook = (prev: AppData, next: AppData) => void;
let changeHook: ChangeHook | null = null;
export function onLocalChange(h: ChangeHook) { changeHook = h; }

/** 이 기기에서 바꿀 때 (서버에도 올라가요) */
export function update(fn: (d: AppData) => AppData) {
  const prev = data;
  const next = fn(prev);
  if (next === prev) return;
  data = next;
  save();
  changeHook?.(prev, next);
  emit();
}

/** 서버에서 받은 걸 반영할 때 (다시 올리지 않아요) */
export function applyRemote(fn: (d: AppData) => AppData) {
  const next = fn(data);
  if (next === data) return;
  data = next;
  save();
  emit();
}

export const getData = () => data;
export const setBlocks = (fn: (b: Block[]) => Block[]) => update((d) => ({ ...d, blocks: fn(d.blocks) }));
export const setPlans = (fn: (p: Plan[]) => Plan[]) => update((d) => ({ ...d, plans: fn(d.plans) }));
export const setCare = (fn: (c: CareItem[]) => CareItem[]) => update((d) => ({ ...d, care: fn(d.care) }));

const subscribe = (l: () => void) => { listeners.add(l); return () => listeners.delete(l); };
export const useData = () => useSyncExternalStore(subscribe, () => data);

/** 다른 탭에서 바뀌면 따라가요 */
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === KEY) { data = load(); emit(); }
  });
}

/** 백업 · 복원 (동기화를 써도 가끔 받아두면 안심이에요) */
export const exportJson = () => JSON.stringify(data, null, 1);
export function importJson(text: string): boolean {
  try {
    const d = JSON.parse(text) as AppData;
    if (!d || !Array.isArray(d.blocks)) return false;
    update(() => normalize(d));
    return true;
  } catch { return false; }
}

/** 지금 시각 (step ms마다 다시 그려요) */
export function useNow(step = 15_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), step);
    const vis = () => setNow(Date.now());
    document.addEventListener("visibilitychange", vis);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", vis); };
  }, [step]);
  return now;
}
