// 새 버전 확인 · 자동 업데이트 (v0.9.38, 부자 가계부 src/lib/version.ts와 같은 방식)
//
// 왜: 아이폰 홈 화면 앱은 서비스 워커 업데이트를 Safari가 알아서 할 때까지 기다려서,
//     배포해도 예전 버전(v0.7.33)에 몇 시간씩 머물렀어요.
// 그래서: 배포할 때 version.json을 같이 올리고(vite.config.ts), 앱을 열 때 · 다시 볼 때마다 캐시 없이 읽어서
//     새 버전이면 서비스 워커를 새로 받고 바로 새로고침해요.
//     확인하고 받는 동안은 첫 로딩 화면(Splash)이 그대로 보여요 (v1.20.113). 확인은 3초, 받기는 10초까지만 기다려요.
//     창(빠른 입력 · 챙기기 등)이 열려 있거나 글자를 쓰는 중이면 안 건드리고 나 탭에 점만 (나 → 새 버전 받기)
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

export const APP_VERSION: string = __APP_VERSION__;
export const APP_BUILT_AT: number = __APP_BUILT_AT__;

export interface ServerVersion { version: string; builtAt: number }

/** 서버에 올라간 최신 버전 (캐시 없이). 못 가져오면 null */
export async function fetchServerVersion(): Promise<ServerVersion | null> {
  try {
    const res = await fetch(`./version.json?t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) return null;
    const v = (await res.json()) as Partial<ServerVersion> | null;
    return typeof v?.version === "string" ? { version: v.version, builtAt: Number(v.builtAt) || 0 } : null;
  } catch {
    return null;
  }
}

/** 서버 버전이 지금 것보다 새로운지 (번호가 다르고 더 늦게 만든 것) */
export const isNewer = (server: ServerVersion | null, mine = { version: APP_VERSION, builtAt: APP_BUILT_AT }) =>
  !!server && server.version !== mine.version && server.builtAt > mine.builtAt;

/** 새 서비스 워커가 켜졌어요 (main.tsx가 알려줘요) */
export const SW_READY = "harusari:sw-ready";

const JUST_UPDATED = "harusari:justUpdated";
const TRIED = "harusari:autoUpdateTried";

/** 새 버전이 있는지 확인을 기다리는 시간. 넘으면 앱을 열고, 늦게 온 새 버전은 점만 띄워요 */
export const CHECK_TIMEOUT = 3_000;
/** 새 버전을 받는 데 기다리는 시간. 넘으면 로딩 화면을 닫고 지금 버전을 그대로 써요 */
export const UPDATE_TIMEOUT = 10_000;

let updating = false;
/** 받기 차례. 그만두면 올라가서, 늦게 끝난 받기가 새로고침하지 않아요 */
let run = 0;
const updatingListeners = new Set<() => void>();
const setUpdating = (v: boolean) => { updating = v; updatingListeners.forEach((f) => f()); };
const subscribeUpdating = (f: () => void) => { updatingListeners.add(f); return () => { updatingListeners.delete(f); }; };
/** 지금 새 버전을 받는 중인지 (App이 로딩 화면을 "업데이트 중이에요"로 띄워요). 확인만 할 때는 false */
export const useUpdating = () => useSyncExternalStore(subscribeUpdating, () => updating);

/** 받는 도중에 창이 열렸어요: 로딩 화면을 닫고 새로고침도 하지 않아요 */
export function cancelUpdate() {
  if (!updating) return;
  run++;
  setUpdating(false);
}

/** 새로고침하면 정말 다른 버전이 열리는지 (index.html 로딩 화면에 적힌 버전으로 확인해요) */
async function opensOther(): Promise<boolean> {
  const res = await fetch("./index.html", { cache: "no-store" });
  const v = res.ok ? /class="splash-ver">([^<]+)</.exec(await res.text())?.[1] : undefined;
  return !!v && v !== APP_VERSION;
}

/** 새 서비스 워커를 받아서 켜요. 새로고침하면 새 버전이 열릴 때만 true (오류를 던지기도 해요) */
async function receiveNewWorker(): Promise<boolean> {
  const reg = await navigator.serviceWorker?.getRegistration();
  await reg?.update();
  const sw = reg?.installing || reg?.waiting;
  if (sw) {
    const on = await new Promise<boolean>((done) => {
      // 다 받으면 "바로 켜기"를 보내요. 전엔 이미 받아둔 것에만 보내서, 막 받는 중이면 8초를 기다렸다가
      // 옛 버전으로 다시 열렸어요 (v0.12.91)
      const step = () => {
        if (sw.state === "installed") sw.postMessage({ type: "SKIP_WAITING" });
        if (sw.state === "activated") done(true);
        if (sw.state === "redundant") done(false);
      };
      sw.addEventListener("statechange", step);
      step();
    });
    if (!on) return false;
  }
  return opensOther();
}

const triedVersion = () => { try { return sessionStorage.getItem(TRIED) || ""; } catch { return ""; } };
/** 해본 버전으로 적어둬요. 못 적으면 false (그러면 저절로는 안 바꿔요. 새로고침이 되풀이될 수 있어서) */
const markTried = (v: string) => { try { sessionStorage.setItem(TRIED, v); return true; } catch { return false; } };

/**
 * 새 버전을 받은 뒤 새로고침 (새로고침 뒤에 "업데이트됐어요"를 띄우려고 적어둬요).
 * 실패하거나 10초가 넘거나, 받는 사이에 canReload()가 false가 되면(기록을 쓰기 시작) 새로고침하지 않아요
 */
export async function updateToLatest(to: string, auto = false, canReload: () => boolean = () => true) {
  if (updating) return;
  // 한 번 해본 버전은 저절로 다시 하지 않아요 (못 받았으면 나 탭 점 → "새 버전 받기")
  if (!markTried(to) && auto) return;
  const mine = ++run;
  setUpdating(true);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const ok = await Promise.race([
    receiveNewWorker().catch(() => false),
    new Promise<boolean>((done) => { timer = setTimeout(() => done(false), UPDATE_TIMEOUT); })
  ]);
  clearTimeout(timer);
  if (mine !== run) return; // 그 사이에 그만뒀어요
  if (!ok || !canReload()) { setUpdating(false); return; }
  try { sessionStorage.setItem(JUST_UPDATED, JSON.stringify({ to, auto })); } catch { /* 못 적어도 괜찮아요 */ }
  location.reload(); // 새로 열릴 때까지 로딩 화면을 그대로 둬요
}

/** 업데이트로 막 새로 열렸는지. 로딩 화면 문구가 새로고침 뒤에도 이어지게 (index.html에도 같은 확인이 있어요) */
export const RESUMED = (() => {
  try { return (JSON.parse(sessionStorage.getItem(JUST_UPDATED) || "null") as { to?: string } | null)?.to === APP_VERSION; } catch { return false; }
})();

/** 방금 업데이트돼서 새로 열린 거면 { auto } (한 번만) */
export function takeJustUpdated(): { auto: boolean } | null {
  try {
    const raw = sessionStorage.getItem(JUST_UPDATED);
    if (!raw) return null;
    sessionStorage.removeItem(JUST_UPDATED);
    const v = JSON.parse(raw) as { to: string; auto: boolean };
    return v.to === APP_VERSION ? { auto: !!v.auto } : null;
  } catch {
    return null;
  }
}

/**
 * 새 버전이 있는지 확인해요. 결과가 나왔거나 3초가 지나면 끝나요 (오프라인이면 바로).
 * auto면 3초 안에 확인됐고 canAuto()일 때 바로 받아요. 늦게 확인되면 onNewer(점)만.
 */
export async function checkVersion(auto: boolean, canAuto: () => boolean, onNewer: (v: string | null) => void) {
  if (!navigator.onLine) return;
  const from = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const job = fetchServerVersion().then((v) => {
    if (!v) return; // 못 물어봤으면 떠 있던 점은 그대로
    const yes = isNewer(v);
    onNewer(yes ? v.version : null); // 못 받고 닫혀도 점은 남게 먼저 적어요
    if (yes && auto && Date.now() - from < CHECK_TIMEOUT && triedVersion() !== v.version && canAuto()) void updateToLatest(v.version, true, canAuto);
  });
  await Promise.race([job, new Promise<void>((done) => { timer = setTimeout(done, CHECK_TIMEOUT); })]);
  clearTimeout(timer);
}

/**
 * newer = 새 버전 번호 (없으면 null) · checked = 앱을 열 때 하는 확인이 끝났는지 (로딩 화면이 기다려요).
 * 열 때 · 다시 볼 때: 새 버전이면 바로 바꿔요. 30분마다 · 서비스 워커가 켜졌을 때는 점만 (쓰는 도중에 새로고침하지 않게).
 */
export function useUpdateCheck(canReload: () => boolean) {
  const [newer, setNewer] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const canRef = useRef(canReload);
  canRef.current = canReload;
  useEffect(() => {
    const check = (auto: boolean) => checkVersion(auto, () => canRef.current(), setNewer);
    void check(true).then(() => setChecked(true));
    const onVisible = () => { if (document.visibilityState === "visible") void check(true); };
    const onReady = () => void check(false);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener(SW_READY, onReady);
    const timer = window.setInterval(onReady, 30 * 60_000);
    return () => { document.removeEventListener("visibilitychange", onVisible); window.removeEventListener(SW_READY, onReady); window.clearInterval(timer); };
  }, []);
  /** 나 → 지금 업데이트 */
  const updateNow = useCallback(() => { if (newer) void updateToLatest(newer, false, () => canRef.current()); }, [newer]);
  return { newer, checked, updateNow };
}
