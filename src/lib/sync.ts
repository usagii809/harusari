// Firebase 로그인 · Firestore 동기화 (syncState.ts가 필요할 때 불러와요)
//
// 흐름
// 1. 로그인: 이메일 + 비밀번호 (아이폰 홈 화면 앱에서는 구글 로그인 팝업이 잘 안 돼서)
// 2. 이 기기에서 이 계정으로 처음이면: 서버 기록을 전부 받아서 이 기기 기록과 합쳐요 (link)
//    - 같은 기록이 양쪽에 있으면 이 기기 것, 목표 · 이름은 서버에 있으면 서버 것
// 3. 그 뒤로는: 이 기기에서 바꾼 기록만 올리고, 서버에서 바뀐 기록만 받아요 (u가 cursor 이후인 것)
// 일정(plans)도 기록과 똑같은 방식이에요. 따로 dirty(planDirty) · cursor(planCursor)를 둬요 (v0.4.0)
// 챙기기(care)도 같아요. careDirty · careCursor (v0.9.0)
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
  doc,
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
import { firebaseConfig } from "./firebaseConfig";
import { applyRemote, getData, update } from "./store";
import {
  applyRemoteCare,
  applyRemoteDocs,
  applyRemotePlans,
  applyRemoteProfile,
  blockToDoc,
  careToDoc,
  chunk,
  fixRunning,
  maxStamp,
  needsCatsUpload,
  planToDoc,
  profileOf
} from "./syncCore";
import { EMPTY_META, getMeta, nextSeq, onDirty, publish, setMeta } from "./syncState";

/** 다시 받을 때 cursor보다 조금 앞에서부터 받아요 (시각이 살짝 어긋나도 놓치지 않게) */
const MARGIN = 5 * 60_000;

let auth: Auth | null = null;
let db: Firestore | null = null;
let uid: string | null = null;
let stops: Unsubscribe[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
let serverOk = false;
/** 올리는 중인 것: id → 순번 (같은 순번을 두 번 올리지 않게) */
const sent = new Map<string, number>();
const sentPlans = new Map<string, number>();
const sentCare = new Map<string, number>();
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
}

const blocksCol = (u: string) => collection(db!, "users", u, "blocks");
const plansCol = (u: string) => collection(db!, "users", u, "plans");
const careCol = (u: string) => collection(db!, "users", u, "care");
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
  const [snap, psnap, csnap, prof] = await Promise.all([
    getDocsFromServer(blocksCol(u)),
    getDocsFromServer(plansCol(u)),
    getDocsFromServer(careCol(u)),
    getDocFromServer(profileRef(u))
  ]);
  const s = nextSeq();
  const local = getData();
  // 이 기기 기록 · 일정은 전부 "올릴 것"으로: 서버에 없는 건 올라가고, 같은 id면 이 기기 것이 이겨요
  const dirty: Record<string, number> = Object.fromEntries(local.blocks.map((b) => [b.id, s]));
  const planDirty: Record<string, number> = Object.fromEntries(local.plans.map((p) => [p.id, s]));
  const careDirty: Record<string, number> = Object.fromEntries(local.care.map((c) => [c.id, s]));
  const keep = new Set(Object.keys(dirty));
  const keepPlans = new Set(Object.keys(planDirty));
  const keepCare = new Set(Object.keys(careDirty));
  const docs = snap.docs.map((d) => ({ id: d.id, data: d.data() }));
  const pdocs = psnap.docs.map((d) => ({ id: d.id, data: d.data() }));
  const cdocs = csnap.docs.map((d) => ({ id: d.id, data: d.data() }));
  applyRemote((d) => {
    const blocks = applyRemoteDocs(d.blocks, docs, keep);
    const plans = applyRemotePlans(d.plans, pdocs, keepPlans);
    const care = applyRemoteCare(d.care, cdocs, keepCare);
    let next = blocks === d.blocks && plans === d.plans && care === d.care ? d : { ...d, blocks, plans, care };
    if (prof.exists()) next = applyRemoteProfile(next, prof.data());
    return next;
  });
  setMeta(() => ({
    uid: u,
    dirty,
    // 서버에 목표가 없으면 이 기기 것을 올려요. 서버에 분류 목록이 없는데 이 기기에서 고쳤으면 그것도 (v0.7.0)
    profileDirty: prof.exists() && !needsCatsUpload(getData(), prof.data() ?? {}) ? 0 : s,
    cursor: maxStamp(0, snap.docs.map(stampOf)),
    planDirty,
    planCursor: maxStamp(0, psnap.docs.map(stampOf)),
    careDirty,
    careCursor: maxStamp(0, csnap.docs.map(stampOf))
  }));
  normalize();
  publish({ lastSync: Date.now() });
}

/** 서버에서 바뀐 것 받기 */
function listen(u: string) {
  const since = Timestamp.fromMillis(Math.max(0, getMeta().cursor - MARGIN));
  stops.push(
    onSnapshot(
      query(blocksCol(u), where("u", ">", since)),
      { includeMetadataChanges: true },
      (snap) => {
        const docs = snap
          .docChanges()
          .filter((c) => c.type !== "removed" && !c.doc.metadata.hasPendingWrites)
          .map((c) => ({ id: c.doc.id, data: c.doc.data() }));
        if (docs.length) {
          const dirty = new Set(Object.keys(getMeta().dirty));
          applyRemote((d) => {
            const blocks = applyRemoteDocs(d.blocks, docs, dirty);
            return blocks === d.blocks ? d : { ...d, blocks };
          });
          normalize();
        }
        serverOk = !snap.metadata.fromCache;
        if (serverOk) {
          // 서버와 맞춰진 순간에만 cursor를 올려요 (기기에 남은 옛 문서로 올리면 놓치는 게 생길 수 있어서)
          const cursor = maxStamp(getMeta().cursor, snap.docs.filter((d) => !d.metadata.hasPendingWrites).map(stampOf));
          if (cursor !== getMeta().cursor) setMeta((m) => ({ ...m, cursor }));
          publish({ lastSync: Date.now(), error: undefined });
        }
        refresh();
      },
      (e) => publish({ status: "error", error: errMsg(e) })
    )
  );
  const psince = Timestamp.fromMillis(Math.max(0, getMeta().planCursor - MARGIN));
  stops.push(
    onSnapshot(
      query(plansCol(u), where("u", ">", psince)),
      { includeMetadataChanges: true },
      (snap) => {
        const docs = snap
          .docChanges()
          .filter((c) => c.type !== "removed" && !c.doc.metadata.hasPendingWrites)
          .map((c) => ({ id: c.doc.id, data: c.doc.data() }));
        if (docs.length) {
          const dirty = new Set(Object.keys(getMeta().planDirty));
          applyRemote((d) => {
            const plans = applyRemotePlans(d.plans, docs, dirty);
            return plans === d.plans ? d : { ...d, plans };
          });
        }
        if (!snap.metadata.fromCache) {
          const planCursor = maxStamp(getMeta().planCursor, snap.docs.filter((d) => !d.metadata.hasPendingWrites).map(stampOf));
          if (planCursor !== getMeta().planCursor) setMeta((m) => ({ ...m, planCursor }));
        }
      },
      (e) => publish({ status: "error", error: errMsg(e) })
    )
  );
  const csince = Timestamp.fromMillis(Math.max(0, getMeta().careCursor - MARGIN));
  stops.push(
    onSnapshot(
      query(careCol(u), where("u", ">", csince)),
      { includeMetadataChanges: true },
      (snap) => {
        const docs = snap
          .docChanges()
          .filter((c) => c.type !== "removed" && !c.doc.metadata.hasPendingWrites)
          .map((c) => ({ id: c.doc.id, data: c.doc.data() }));
        if (docs.length) {
          const dirty = new Set(Object.keys(getMeta().careDirty));
          applyRemote((d) => {
            const care = applyRemoteCare(d.care, docs, dirty);
            return care === d.care ? d : { ...d, care };
          });
        }
        if (!snap.metadata.fromCache) {
          const careCursor = maxStamp(getMeta().careCursor, snap.docs.filter((d) => !d.metadata.hasPendingWrites).map(stampOf));
          if (careCursor !== getMeta().careCursor) setMeta((m) => ({ ...m, careCursor }));
        }
      },
      (e) => publish({ status: "error", error: errMsg(e) })
    )
  );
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
      (e) => publish({ status: "error", error: errMsg(e) })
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
  const byId = new Map(data.blocks.map((b) => [b.id, b]));
  const todo = Object.entries(m.dirty).filter(([id, s]) => sent.get(id) !== s);

  for (const part of chunk(todo)) {
    const batch = writeBatch(db);
    for (const [id, s] of part) {
      const b = byId.get(id);
      batch.set(doc(blocksCol(u), id), b ? { ...blockToDoc(b), u: serverTimestamp() } : { deleted: true, u: serverTimestamp() });
      sent.set(id, s);
    }
    batch
      .commit()
      .then(() => {
        setMeta((mm) => {
          if (mm.uid !== u) return mm;
          const dirty = { ...mm.dirty };
          for (const [id, s] of part) if (dirty[id] === s) delete dirty[id];
          return { ...mm, dirty };
        });
        publish({ lastSync: Date.now() });
        refresh();
      })
      .catch((e) => publish({ status: "error", error: errMsg(e) }))
      .finally(() => { for (const [id, s] of part) if (sent.get(id) === s) sent.delete(id); });
  }

  // 일정도 같은 방식으로
  const plansById = new Map(data.plans.map((p) => [p.id, p]));
  const ptodo = Object.entries(m.planDirty).filter(([id, s]) => sentPlans.get(id) !== s);
  for (const part of chunk(ptodo)) {
    const batch = writeBatch(db);
    for (const [id, s] of part) {
      const p = plansById.get(id);
      batch.set(doc(plansCol(u), id), p ? { ...planToDoc(p), u: serverTimestamp() } : { deleted: true, u: serverTimestamp() });
      sentPlans.set(id, s);
    }
    batch
      .commit()
      .then(() => {
        setMeta((mm) => {
          if (mm.uid !== u) return mm;
          const planDirty = { ...mm.planDirty };
          for (const [id, s] of part) if (planDirty[id] === s) delete planDirty[id];
          return { ...mm, planDirty };
        });
        publish({ lastSync: Date.now() });
        refresh();
      })
      .catch((e) => publish({ status: "error", error: errMsg(e) }))
      .finally(() => { for (const [id, s] of part) if (sentPlans.get(id) === s) sentPlans.delete(id); });
  }

  // 챙기기도 같은 방식으로
  const careById = new Map(data.care.map((c) => [c.id, c]));
  const ctodo = Object.entries(m.careDirty).filter(([id, s]) => sentCare.get(id) !== s);
  for (const part of chunk(ctodo)) {
    const batch = writeBatch(db);
    for (const [id, s] of part) {
      const c = careById.get(id);
      batch.set(doc(careCol(u), id), c ? { ...careToDoc(c), u: serverTimestamp() } : { deleted: true, u: serverTimestamp() });
      sentCare.set(id, s);
    }
    batch
      .commit()
      .then(() => {
        setMeta((mm) => {
          if (mm.uid !== u) return mm;
          const careDirty = { ...mm.careDirty };
          for (const [id, s] of part) if (careDirty[id] === s) delete careDirty[id];
          return { ...mm, careDirty };
        });
        publish({ lastSync: Date.now() });
        refresh();
      })
      .catch((e) => publish({ status: "error", error: errMsg(e) }))
      .finally(() => { for (const [id, s] of part) if (sentCare.get(id) === s) sentCare.delete(id); });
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
  if (!uid) return;
  publish({ status: serverOk && navigator.onLine ? "synced" : "offline" });
}

function stop(signedOut = true) {
  stops.forEach((f) => f());
  stops = [];
  onDirty(null);
  clearTimeout(timer);
  uid = null;
  serverOk = false;
  sent.clear();
  sentPlans.clear();
  sentCare.clear();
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

/** 로그아웃: 이 기기 기록은 그대로 남아요 (다시 로그인하면 합쳐요) */
export async function signOutSync() {
  // 로그아웃하면 이 기기 알림도 꺼요 (Worker가 로그인 정보를 계속 쓰지 않게)
  await import("./push").then((m) => m.disablePush()).catch(() => { /* 알림을 안 켰으면 그대로 */ });
  stop();
  setMeta(() => ({ ...EMPTY_META }));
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
