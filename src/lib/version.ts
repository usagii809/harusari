// 새 버전 확인 · 자동 업데이트 (v0.9.38, 부자 가계부 src/lib/version.ts와 같은 방식)
//
// 왜: 아이폰 홈 화면 앱은 서비스 워커 업데이트를 Safari가 알아서 할 때까지 기다려서,
//     배포해도 예전 버전(v0.7.33)에 몇 시간씩 머물렀어요.
// 그래서: 배포할 때 version.json을 같이 올리고(vite.config.ts), 앱을 열 때 · 다시 볼 때마다 캐시 없이 읽어서
//     새 버전이면 서비스 워커를 새로 받고 바로 새로고침해요.
//     받는 동안은 "업데이트 중이에요" 카드를 띄워요 (실패 · 10초면 닫혀요).
//     창(빠른 입력 · 챙기기 등)이 열려 있거나 글자를 쓰는 중이면 안 건드리고 나 탭에 점만 (나 → 새 버전 받기)
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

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

/** 새 버전을 받는 데 기다리는 시간. 넘으면 카드를 닫고 지금 버전을 그대로 써요 */
export const UPDATE_TIMEOUT = 10_000;

let updating = false;
const updatingListeners = new Set<() => void>();
const setUpdating = (v: boolean) => { updating = v; updatingListeners.forEach((f) => f()); };
const subscribeUpdating = (f: () => void) => { updatingListeners.add(f); return () => { updatingListeners.delete(f); }; };
/** 지금 새 버전을 받는 중인지 (App이 "업데이트 중이에요" 카드를 띄워요). 확인만 할 때는 false */
export const useUpdating = () => useSyncExternalStore(subscribeUpdating, () => updating);

/** 새 서비스 워커를 받아서 켜요. 켜졌으면 true, 받다가 깨지면 false (오류를 던지기도 해요) */
async function receiveNewWorker(): Promise<boolean> {
  const reg = await navigator.serviceWorker?.getRegistration();
  if (!reg) return true; // 서비스 워커가 없으면 새로고침만으로 새 버전이 열려요
  await reg.update();
  const sw = reg.installing || reg.waiting;
  if (!sw) return true;
  return new Promise<boolean>((done) => {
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
}

/**
 * 새 버전을 받은 뒤 새로고침 (새로고침 뒤에 "업데이트됐어요"를 띄우려고 적어둬요).
 * 실패하거나 10초가 넘거나, 받는 사이에 canReload()가 false가 되면(기록을 쓰기 시작) 새로고침하지 않아요
 */
export async function updateToLatest(to?: string, auto = false, canReload: () => boolean = () => true) {
  if (updating) return;
  // 한 번 해본 버전은 저절로 다시 하지 않아요 (못 받았으면 나 탭 점 → "새 버전 받기")
  if (to) { try { sessionStorage.setItem(TRIED, to); } catch { /* 괜찮아요 */ } }
  setUpdating(true);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const ok = await Promise.race([
    receiveNewWorker().catch(() => false),
    new Promise<boolean>((done) => { timer = setTimeout(() => done(false), UPDATE_TIMEOUT); })
  ]);
  clearTimeout(timer);
  if (!ok || !canReload()) { setUpdating(false); return; }
  if (to) { try { sessionStorage.setItem(JUST_UPDATED, JSON.stringify({ to, auto })); } catch { /* 못 적어도 괜찮아요 */ } }
  location.reload();
}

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
 * 새 버전 번호 (없으면 null).
 * 열 때 · 다시 볼 때: 새 버전이면 canAuto()일 때 바로 바꿔요. 30분마다 확인은 점만 (쓰는 도중에 새로고침하지 않게).
 * 같은 버전으로 두 번 바꾸려 하면(캐시가 안 풀렸을 때) 무한 새로고침이 안 되게 점만.
 */
export function useUpdateAvailable(canAuto: () => boolean): string | null {
  const [newer, setNewer] = useState<string | null>(null);
  const canAutoRef = useRef(canAuto);
  canAutoRef.current = canAuto;
  useEffect(() => {
    let alive = true;
    const check = (auto: boolean) => {
      if (!navigator.onLine) return;
      void fetchServerVersion().then((v) => {
        if (!alive) return;
        const yes = isNewer(v);
        setNewer(yes ? v!.version : null); // 못 받고 닫혀도 점은 남게 먼저 적어요
        if (yes && v && auto && canAutoRef.current()) {
          let tried = "";
          try { tried = sessionStorage.getItem(TRIED) || ""; } catch { /* 괜찮아요 */ }
          if (tried !== v.version) void updateToLatest(v.version, true, () => canAutoRef.current());
        }
      });
    };
    check(true);
    const onVisible = () => { if (document.visibilityState === "visible") check(true); };
    const onReady = () => check(true);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener(SW_READY, onReady);
    const timer = window.setInterval(() => check(false), 30 * 60_000);
    return () => { alive = false; document.removeEventListener("visibilitychange", onVisible); window.removeEventListener(SW_READY, onReady); window.clearInterval(timer); };
  }, []);
  return newer;
}
