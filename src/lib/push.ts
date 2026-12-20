// 알림(웹 푸시): 이 기기를 알림 받을 기기로 Worker(harusari-push)에 등록해요
//
// - 알림은 Worker가 1분마다 깨어나서 정해진 시간에 보내요 (10분 전 · 매시 · 밤 10시 · 아침 8시)
// - 등록할 때 로그인 갱신 토큰을 같이 보내요. Worker는 그 토큰이 탱이 계정인지 Firebase에 확인하고,
//   그 토큰으로 Firestore에서 기록 · 일정을 읽어요 (보안 규칙 그대로)
// - 알림 켜기/끄기는 기기마다 따로예요 (알림 허락과 구독이 폰 · 브라우저마다 따로라서)
import { PUSH_WORKER_URL } from "./pushConfig";
import { getRefreshToken } from "./syncState";

const KEY = "harusari:push";
const DAY = 86_400_000;

interface Local { endpoint: string; at: number }

const loadLocal = (): Local | null => {
  try { return JSON.parse(localStorage.getItem(KEY) || "null") as Local | null; } catch { return null; }
};
const saveLocal = (v: Local | null) => {
  try { if (v) localStorage.setItem(KEY, JSON.stringify(v)); else localStorage.removeItem(KEY); } catch { /* 저장 못 해도 괜찮아요 */ }
};

/**
 * 이 기기에서 알림을 받을 수 있는지
 * - ok: 가능 / install: 아이폰은 홈 화면에 추가한 앱에서만 / unsupported: 이 브라우저는 안 돼요
 */
export type PushSupport = "ok" | "install" | "unsupported";
export function pushSupport(): PushSupport {
  if (typeof window === "undefined") return "unsupported";
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (ios && !standalone) return "install";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  return "ok";
}

export const pushReady = () => !!PUSH_WORKER_URL;

const url = (path: string) => `${PUSH_WORKER_URL.replace(/\/$/, "")}${path}`;

function keyBytes(b64u: string) {
  const s = atob(b64u.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (b64u.length % 4)) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}
function sameKey(a: ArrayBuffer | null | undefined, b64u: string) {
  if (!a) return false;
  const x = new Uint8Array(a);
  const y = keyBytes(b64u);
  return x.length === y.length && x.every((v, i) => v === y[i]);
}

function deviceName() {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad|Macintosh/.test(ua) && navigator.maxTouchPoints > 1) return "iPad";
  if (/Android/.test(ua)) return "Android";
  if (/Windows/.test(ua)) return "Windows";
  if (/Mac/.test(ua)) return "Mac";
  return "기기";
}

/** Worker 부르기 (실패하면 보여줄 말을 담은 Error) */
async function call<T>(path: string, body: Record<string, unknown>): Promise<T> {
  const refreshToken = await getRefreshToken();
  if (!refreshToken) throw new Error("로그인 정보를 찾지 못했어요. 다시 로그인해 주세요");
  let res: Response;
  try {
    res = await fetch(url(path), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ refreshToken, ...body }) });
  } catch {
    throw new Error("알림 서버에 연결되지 않아요. 인터넷이나 Worker 설정을 확인해 주세요");
  }
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(j.error || `알림 서버가 거절했어요 (${res.status})`);
  return j;
}

async function swReady() {
  // 서비스 워커가 아직 안 깔렸으면 기다리되, 10초 넘으면 포기 (버튼이 계속 '처리 중'에 머물지 않게)
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, rej) => setTimeout(() => rej(new Error("앱 준비가 덜 됐어요. 앱을 껐다 켜고 다시 해 주세요")), 10_000))
  ]);
}

async function register(sub: PushSubscription) {
  const j = sub.toJSON();
  await call("/register", { sub: { endpoint: sub.endpoint, keys: j.keys }, device: deviceName() });
  saveLocal({ endpoint: sub.endpoint, at: Date.now() });
}

/** 이 기기가 지금 알림을 받고 있는지 */
export async function isPushOn(): Promise<boolean> {
  if (pushSupport() !== "ok" || Notification.permission !== "granted" || !loadLocal()) return false;
  const reg = await navigator.serviceWorker.getRegistration();
  return !!(await reg?.pushManager.getSubscription());
}

/**
 * 알림 켜기 (버튼을 누른 순간에 불러야 해요 · 아이폰은 그래야 허락 창이 떠요)
 * 잘 되면 null, 안 되면 보여줄 말
 */
export async function enablePush(): Promise<string | null> {
  const perm = await Notification.requestPermission(); // 허락 창부터 (다른 걸 기다리면 아이폰이 창을 안 띄워요)
  if (perm !== "granted") return "알림을 허락하지 않았어요. 아이폰 설정 → 알림 → 하루살이에서 켤 수 있어요";
  try {
    const [res, reg] = await Promise.all([fetch(url("/vapid")).catch(() => null), swReady()]);
    const { publicKey } = res && res.ok ? ((await res.json()) as { publicKey: string }) : { publicKey: "" };
    if (!publicKey) throw new Error("알림 서버에 연결되지 않아요. Worker 설정을 확인해 주세요");
    let sub = await reg.pushManager.getSubscription();
    // Worker 키가 바뀌었으면(KV를 새로 만들었을 때) 새로 구독해요
    if (sub && !sameKey(sub.options.applicationServerKey, publicKey)) { await sub.unsubscribe(); sub = null; }
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
    await register(sub);
    return null;
  } catch (e) {
    console.error("알림 켜기 오류:", e);
    return e instanceof Error ? e.message : "알림을 켜지 못했어요";
  }
}

/** 알림 끄기 (이 기기만) */
export async function disablePush() {
  const local = loadLocal();
  saveLocal(null);
  let endpoint = local?.endpoint;
  try {
    const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
    if (sub) { endpoint = sub.endpoint; await sub.unsubscribe(); }
  } catch (e) { console.warn("알림 끄기 참고:", e); }
  if (endpoint) await call("/unregister", { endpoint }).catch((e) => console.warn("알림 기기 지우기 참고:", e));
}

/** 이 기기로 테스트 알림 */
export async function testPush(): Promise<string> {
  const local = loadLocal();
  if (!local) return "먼저 알림을 켜 주세요";
  try {
    const r = await call<{ sent: number; errors?: string[] }>("/test", { endpoint: local.endpoint });
    return r.sent ? "보냈어요. 몇 초 안에 알림이 와요" : `보내지 못했어요 ${r.errors?.[0] ?? ""}`.trim();
  } catch (e) {
    return e instanceof Error ? e.message : "보내지 못했어요";
  }
}

export interface PushStatus {
  devices: string[];
  here: boolean;
  last?: { at: number; title: string; sent: number };
  error?: string;
  errorAt?: number;
}
export async function pushStatus(): Promise<PushStatus> {
  return call<PushStatus>("/status", { endpoint: loadLocal()?.endpoint ?? "" });
}

/**
 * 앱을 열 때: 알림을 켠 기기면 하루에 한 번 Worker에 다시 등록해요
 * (비밀번호를 바꿔서 Worker의 로그인이 풀렸거나, 구독 주소가 바뀌었을 때 저절로 고쳐져요)
 */
export async function keepPushAlive() {
  const local = loadLocal();
  if (!local || !pushReady() || pushSupport() !== "ok" || Notification.permission !== "granted") return;
  const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
  if (!sub) { saveLocal(null); return; }
  if (sub.endpoint === local.endpoint && Date.now() - local.at < DAY) return;
  await register(sub).catch((e) => console.warn("알림 다시 등록 참고:", e));
}
