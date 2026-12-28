// Firebase 로그인 · Firestore 동기화 (syncState.ts가 필요할 때 불러와요)
//
// 흐름
// 1. 로그인: 이메일 + 비밀번호 (아이폰 홈 화면 앱에서는 구글 로그인 팝업이 잘 안 돼서)
// 2. 이 기기에서 이 계정으로 처음이면: 서버 기록을 전부 받아서 이 기기 기록과 합쳐요 (link)
//    - 같은 기록이 양쪽에 있으면 이 기기 것, 목표 · 이름은 서버에 있으면 서버 것
// 3. 그 뒤로는: 이 기기에서 바꾼 기록만 올리고, 서버에서 바뀐 기록만 받아요 (u가 cursor 이후인 것)
// 기록(blocks) · 일정(plans) · 챙기기(care) · 인생(lifeEntries · lifeEras) · 할 일(todos)은 모두 같은 방식이에요 (syncCore.ts CHANNELS). 목표 · 이름 · 분류는 profile 문서 하나
import { initializeApp } from "firebase/app";
import {
  browserLocalPersistence,
  indexedDBLocalPersistence,
  initializeAuth,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  type Auth,
  type User
} from "firebase/auth";
import {
  collection,
  disableNetwork,
  doc,
  enableNetwork,
  getDocFromServer,
  getDocsFromServer,
  initializeFirestore,
  onSnapshot,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  writeBatch,
  type DocumentSnapshot,
  type Firestore,
  type Unsubscribe
} from "firebase/firestore";
import { fixRunning } from "./blocks";
import { firebaseConfig } from "./firebaseConfig";
import { applyRemote, getData, update } from "./store";
import { applyRemoteProfile, CHANNELS, chunk, maxStamp, needsCatsUpload, profileOf, type Channel } from "./syncCore";
import { EMPTY_META, getMeta, nextSeq, onDirty, onWake, publish, setFresh, setMeta, type SyncMeta } from "./syncState";

/** 다시 받을 때 cursor보다 조금 앞에서부터 받아요 (시각이 살짝 어긋나도 놓치지 않게) */
const MARGIN = 5 * 60_000;

let auth: Auth | null = null;
let db: Firestore | null = null;
let uid: string | null = null;
let stops: Unsubscribe[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
let serverOk = false;
/** 받기가 오류로 끊겼어요 (무료 사용량 초과 등). 끊긴 받기는 저절로 안 이어져서 다시 걸어줘야 해요 (v0.12.91) */
let broken = false;
let retry: ReturnType<typeof setTimeout> | undefined;
const RETRY = 5 * 60_000;
/** 이만큼 안 보고 있었으면 (숨은 탭 · 노트북 잠자기) 연결이 끊겨 있을 수 있어서 다시 걸어요 (v1.20.118) */
const AWAY = 60_000;
/** 마지막으로 화면을 보고 있던 시각 */
let seen = Date.now();
let reconnecting = false;
/** 올리는 중인 것: id → 순번 (같은 순번을 두 번 올리지 않게) */
const sent: Record<Channel["name"], Map<string, number>> = { blocks: new Map(), plans: new Map(), care: new Map(), lifeEntries: new Map(), lifeEras: new Map(), todos: new Map() };
let sentProfile = 0;

export function init() {
  if (auth) return;
  const app = initializeApp(firebaseConfig!);
  auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
  try {
    // 인터넷이 없을 때 쓴 것도 기기에 줄 세워 뒀다가, 연결되면 올라가요
    db = initializeFirestore(app, {
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
      ignoreUndefinedProperties: true
    });
  } catch {
    db = initializeFirestore(app, { ignoreUndefinedProperties: true });
  }
  onAuthStateChanged(auth, (user) => (user ? void start(user) : stop()));
  window.addEventListener("online", () => {
    const u = auth?.currentUser;
    if (u && getMeta().uid !== u.uid) void start(u); // 처음 맞추기를 인터넷 문제로 못 했으면 다시
    else { schedule(0); refresh(); }
  });
  window.addEventListener("offline", refresh);
  // 다시 볼 때: 끊긴 받기 잇기 · 못 올린 것 다시 올리기
  // 화면을 끌 때: 막 적은 걸 바로 올려요 (아이폰은 앱을 닫으면 곧 멈춰서, 0.4초 뒤로 미루면 다음에 열 때까지 못 올라갈 수 있어요, v1.20.118)
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") { seen = Date.now(); clearTimeout(timer); flush(); return; }
    if (!uid) return;
    if (broken) relisten();
    else if (getMeta().uid === uid) { wake(); schedule(0); }
  });
  // 창을 띄워둔 채 노트북이 잠들면 visibilitychange가 안 와요. 20초마다 보다가 시간이 건너뛰었으면 깬 거예요
  seen = Date.now();
  setInterval(wake, 20_000);
  onWake(wake);
}

/**
 * 한동안 안 보다가 다시 보면 연결을 새로 걸어서, 그 사이 다른 기기에서 적은 걸 바로 받아요 (v1.20.118, 12/28 탱이).
 * 쉬던 탭 · 자던 노트북의 연결은 끊긴 줄 모르고 한참 기다리기도 해요. 예전엔 다시 볼 때 올리기만 하고 받기는 저절로 이어지길 기다렸어요
 */
function wake() {
  if (document.visibilityState !== "visible") return;
  const away = Date.now() - seen;
  seen = Date.now();
  if (away > AWAY) void reconnect();
}
async function reconnect() {
  if (!db || !uid || broken || reconnecting || getMeta().uid !== uid || !navigator.onLine) return;
  reconnecting = true;
  setFresh(false);
  try {
    await disableNetwork(db);
  } catch { /* 끊기를 못 했으면 있던 연결 그대로 */ }
  try {
    await enableNetwork(db);
  } catch { /* Firestore가 저절로 다시 이어요 */ }
  reconnecting = false;
  // 탭이 둘이면 받기는 한쪽만 해서 이쪽엔 "다 받았어요"가 다시 안 올 수 있어요
  setTimeout(() => { if (serverOk) setFresh(true); }, 10_000);
}

const colOf = (u: string, c: Channel) => collection(db!, "users", u, c.name);
const profileRef = (u: string) => doc(db!, "users", u, "meta", "profile");
const stampOf = (d: DocumentSnapshot) => {
  const u = d.get("u") as unknown;
  return u instanceof Timestamp ? u.toMillis() : null;
};

async function start(user: User) {
  stop(false);
  uid = user.uid;
  publish({ status: "loading", email: user.email ?? undefined, error: undefined });
  try {
    if (getMeta().uid !== user.uid) await link(user.uid);
    if (uid !== user.uid) return; // 그 사이에 로그아웃
    listen(user.uid);
    onDirty(() => schedule());
    schedule(0);
  } catch (e) {
    publish({ status: "error", error: navigator.onLine ? errMsg(e) : "처음 맞출 때는 인터넷이 필요해요. 연결되면 다시 해볼게요" });
  }
}

/** 이 기기 + 이 계정 처음: 서버 것을 전부 받아서 합쳐요 */
async function link(u: string) {
  publish({ status: "linking" });
  const [prof, ...snaps] = await Promise.all([getDocFromServer(profileRef(u)), ...CHANNELS.map((c) => getDocsFromServer(colOf(u, c)))]);
  const s = nextSeq();
  // 이 기기 것은 전부 "올릴 것"으로: 서버에 없는 건 올라가고, 같은 id면 이 기기 것이 이겨요
  const meta: SyncMeta = { ...EMPTY_META, uid: u };
  CHANNELS.forEach((c, i) => {
    meta[c.dirty] = Object.fromEntries(c.ids(getData()).map((id) => [id, s]));
    meta[c.cursor] = maxStamp(0, snaps[i].docs.map(stampOf));
  });
  applyRemote((d) => {
    let next = d;
    CHANNELS.forEach((c, i) => {
      next = c.merge(next, snaps[i].docs.map((x) => ({ id: x.id, data: x.data() })), new Set(Object.keys(meta[c.dirty])));
    });
    return prof.exists() ? applyRemoteProfile(next, prof.data()) : next;
  });
  // 서버에 목표가 없으면 이 기기 것을 올려요. 서버에 분류 목록이 없는데 이 기기에서 고쳤으면 그것도 (v0.7.0)
  meta.profileDirty = prof.exists() && !needsCatsUpload(getData(), prof.data() ?? {}) ? 0 : s;
  setMeta(() => meta);
  normalize();
  publish({ lastSync: Date.now() });
}

/** 받기가 오류로 끊겼을 때: 화면에 알리고, 5분 뒤 · 앱을 다시 볼 때 다시 걸어요 */
function onListenError(e: unknown) {
  broken = true;
  serverOk = false;
  publish({ status: "error", error: errMsg(e) });
  clearTimeout(retry);
  retry = setTimeout(relisten, RETRY);
}
function relisten() {
  if (!uid || !broken) return;
  clearTimeout(retry);
  broken = false;
  stops.forEach((f) => f());
  stops = [];
  listen(uid);
  schedule(0);
}

/** 서버에서 바뀐 것 받기 */
function listen(u: string) {
  for (const c of CHANNELS) {
    const since = Timestamp.fromMillis(Math.max(0, getMeta()[c.cursor] - MARGIN));
    stops.push(
      onSnapshot(
        query(colOf(u, c), where("u", ">", since)),
        { includeMetadataChanges: true },
        (snap) => {
          const docs = snap
            .docChanges()
            .filter((x) => x.type !== "removed" && !x.doc.metadata.hasPendingWrites)
            .map((x) => ({ id: x.doc.id, data: x.doc.data() }));
          if (docs.length) {
            applyRemote((d) => c.merge(d, docs, new Set(Object.keys(getMeta()[c.dirty]))));
            if (c.name === "blocks") normalize();
          }
          const fresh = !snap.metadata.fromCache;
          if (fresh) {
            // 서버와 맞춰진 순간에만 cursor를 올려요 (기기에 남은 옛 문서로 올리면 놓치는 게 생길 수 있어서)
            const cursor = maxStamp(getMeta()[c.cursor], snap.docs.filter((d) => !d.metadata.hasPendingWrites).map(stampOf));
            if (cursor !== getMeta()[c.cursor]) setMeta((m) => ({ ...m, [c.cursor]: cursor }));
          }
          // 화면에 보이는 "맞춰졌어요"는 기록 기준이에요
          if (c.name === "blocks") {
            serverOk = fresh;
            setFresh(fresh);
            if (fresh) publish({ lastSync: Date.now(), error: undefined });
            refresh();
          }
        },
        onListenError
      )
    );
  }
  stops.push(
    onSnapshot(
      profileRef(u),
      (s) => {
        if (!s.exists() || s.metadata.hasPendingWrites || getMeta().profileDirty) return;
        const p = s.data();
        applyRemote((d) => applyRemoteProfile(d, p));
        // 옛 앱이 profile을 통째로 다시 써서 분류 목록이 빠졌으면 이 기기 목록을 다시 올려요
        if (needsCatsUpload(getData(), p)) { const n = nextSeq(); setMeta((m) => ({ ...m, profileDirty: n })); schedule(); }
      },
      onListenError
    )
  );
}

/** "지금 하는 일"이 둘이 되면 하나로 (고친 건 다시 올라가요) */
function normalize() {
  update((d) => {
    const blocks = fixRunning(d.blocks);
    return blocks === d.blocks ? d : { ...d, blocks };
  });
}

function schedule(ms = 400) {
  clearTimeout(timer);
  timer = setTimeout(flush, ms);
}

/** 이 기기에서 바꾼 것 올리기. 인터넷이 없으면 Firestore가 기기에 줄 세워 뒀다가 올려요 */
function flush() {
  const u = uid;
  const m = getMeta();
  if (!u || !db || m.uid !== u) return;
  const data = getData();
  for (const c of CHANNELS) {
    const out = sent[c.name];
    const todo = Object.entries(m[c.dirty]).filter(([id, s]) => out.get(id) !== s);
    if (!todo.length) continue;
    const have = c.docs(data);
    for (const part of chunk(todo)) {
      const batch = writeBatch(db);
      for (const [id, s] of part) {
        batch.set(doc(colOf(u, c), id), { ...(have.get(id) ?? { deleted: true }), u: serverTimestamp() });
        out.set(id, s);
      }
      batch
        .commit()
        .then(() => {
          setMeta((mm) => {
            if (mm.uid !== u) return mm;
            const dirty = { ...mm[c.dirty] };
            for (const [id, s] of part) if (dirty[id] === s) delete dirty[id];
            return { ...mm, [c.dirty]: dirty };
          });
          publish({ lastSync: Date.now() });
          refresh();
        })
        .catch((e) => publish({ status: "error", error: errMsg(e) }))
        .finally(() => { for (const [id, s] of part) if (out.get(id) === s) out.delete(id); });
    }
  }

  const ps = m.profileDirty;
  if (ps && sentProfile !== ps) {
    sentProfile = ps;
    setDoc(profileRef(u), { ...profileOf(data), u: serverTimestamp() })
      .then(() => {
        setMeta((mm) => (mm.uid === u && mm.profileDirty === ps ? { ...mm, profileDirty: 0 } : mm));
        refresh();
      })
      .catch((e) => publish({ status: "error", error: errMsg(e) }))
      .finally(() => { if (sentProfile === ps) sentProfile = 0; });
  }
  refresh();
}

function refresh() {
  if (!uid || broken) return;
  publish({ status: serverOk && navigator.onLine ? "synced" : "offline" });
}

function stop(signedOut = true) {
  stops.forEach((f) => f());
  stops = [];
  onDirty(null);
  clearTimeout(timer);
  clearTimeout(retry);
  broken = false;
  uid = null;
  serverOk = false;
  setFresh(false);
  for (const c of CHANNELS) sent[c.name].clear();
  sentProfile = 0;
  if (signedOut) publish({ status: "signedOut", email: undefined, error: undefined });
}

// ---- 화면에서 부르는 것 ----

/** 로그인. 잘 되면 null, 안 되면 보여줄 말 */
export async function signIn(email: string, password: string): Promise<string | null> {
  if (!auth) init();
  try {
    await signInWithEmailAndPassword(auth!, email.trim(), password);
    return null;
  } catch (e) {
    return authMsg(e);
  }
}

export async function resetPassword(email: string): Promise<string> {
  if (!auth) init();
  try {
    await sendPasswordResetEmail(auth!, email.trim());
    return "비밀번호를 바꾸는 메일을 보냈어요. 안 보이면 스팸함도 확인해 주세요";
  } catch (e) {
    return authMsg(e);
  }
}

/**
 * 로그아웃: 이 기기 기록은 그대로 남아요.
 * 연결된 계정 · 못 올린 것 표시는 남기고 받은 시각만 0으로 돌려요 (v0.12.91): 다시 로그인하면 서버 것을 처음부터 받아 맞춰요.
 * 예전엔 다 지워서, 다시 로그인할 때 "처음 연결"로 보고 이 기기의 옛 기록이 다른 기기에서 고치거나 지운 걸 덮었어요
 */
export async function signOutSync() {
  // 로그아웃하면 이 기기 알림도 꺼요 (Worker가 로그인 정보를 계속 쓰지 않게)
  await import("./push").then((m) => m.disablePush()).catch(() => { /* 알림을 안 켰으면 그대로 */ });
  stop();
  setMeta((m) => ({ ...m, cursor: 0, planCursor: 0, careCursor: 0, lifeCursor: 0, eraCursor: 0, todoCursor: 0 }));
  if (auth) await signOut(auth);
}

/** 알림 서버(Worker)에 넘길 로그인 갱신 토큰. 로그인 안 했으면 null */
export async function refreshToken(): Promise<string | null> {
  if (!auth) init();
  await auth!.authStateReady();
  return auth!.currentUser?.refreshToken ?? null;
}

const codeOf = (e: unknown) => (typeof e === "object" && e && "code" in e ? String((e as { code: unknown }).code) : "");

function authMsg(e: unknown): string {
  switch (codeOf(e)) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "이메일이나 비밀번호가 맞지 않아요";
    case "auth/invalid-email":
    case "auth/missing-email":
      return "이메일을 다시 확인해 주세요";
    case "auth/too-many-requests":
      return "너무 여러 번 시도했어요. 잠시 뒤에 다시 해 주세요";
    case "auth/network-request-failed":
      return "인터넷 연결을 확인해 주세요";
    case "auth/user-disabled":
      return "사용할 수 없는 계정이에요. Firebase 콘솔에서 확인해 주세요";
    default:
      return `로그인하지 못했어요 (${codeOf(e) || "알 수 없는 문제"})`;
  }
}

function errMsg(e: unknown): string {
  switch (codeOf(e)) {
    case "permission-denied":
      return "서버가 거절했어요. Firestore 보안 규칙을 확인해 주세요";
    case "unavailable":
      return "서버에 연결되지 않아요. 잠시 뒤에 다시 해볼게요";
    case "resource-exhausted":
      return "오늘 무료 사용량을 다 썼어요. 내일 다시 맞춰져요";
    default:
      return `동기화하다 문제가 생겼어요 (${codeOf(e) || "알 수 없는 문제"})`;
  }
}
