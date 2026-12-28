// 동기화(sync.ts) 테스트: Firebase를 흉내 내서 로그인 → 처음 맞추기 → 올리기 · 받기 → 로그아웃까지 돌려봐요 (v0.12.90)
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppData, Block } from "./types";

type Data = Record<string, unknown>;
type Snap = { docChanges: () => unknown[]; docs: unknown[]; metadata: { fromCache: boolean } };
interface Listener { col: string; since: number; next: (s: Snap) => void; error: (e: unknown) => void; known: Map<string, number> }

const fake = vi.hoisted(() => {
  class Timestamp {
    constructor(public ms: number) {}
    static fromMillis = (ms: number) => new Timestamp(ms);
    toMillis() { return this.ms; }
  }
  return {
    Timestamp,
    server: new Map<string, Record<string, unknown>>(), // "users/u/blocks/id" → 문서
    listeners: new Set<unknown>(),
    clock: 1000,
    failWrites: false,
    asleep: false, // 연결이 끊긴 줄 모르는 상태 (쉬던 탭 · 자던 노트북): 서버가 바뀌어도 안 와요
    networks: [] as string[],
    onAuth: (_: unknown) => { /* 준비 전 */ }
  };
});

const colOf = (path: string) => path.split("/").slice(0, -1).join("/");
const idOf = (path: string) => path.split("/").at(-1)!;
const snapOf = (path: string) => {
  const d = fake.server.get(path);
  return { id: idOf(path), exists: () => !!d, data: () => d, get: (k: string) => d?.[k], metadata: { hasPendingWrites: false } };
};
const listeners = () => [...fake.listeners] as Listener[];

function tell(l: Listener) {
  if (fake.asleep) return;
  if (l.col.endsWith("/profile")) { l.next(snapOf(l.col) as unknown as Snap); return; }
  const docs = [...fake.server.keys()].filter((p) => colOf(p) === l.col && (fake.server.get(p)!.u as { ms: number }).ms > l.since);
  const changed = docs.filter((p) => l.known.get(p) !== (fake.server.get(p)!.u as { ms: number }).ms);
  for (const p of changed) l.known.set(p, (fake.server.get(p)!.u as { ms: number }).ms);
  l.next({ docChanges: () => changed.map((p) => ({ type: "modified", doc: snapOf(p) })), docs: docs.map(snapOf), metadata: { fromCache: false } });
}
/** 서버에 쓰기 (다른 기기가 쓴 것처럼) */
function put(path: string, data: Data) {
  fake.server.set(path, { ...data, u: new fake.Timestamp(++fake.clock) });
  for (const l of listeners()) if (l.col === colOf(path) || l.col === path) tell(l);
}

vi.mock("firebase/app", () => ({ initializeApp: () => ({}) }));
vi.mock("firebase/auth", () => ({
  browserLocalPersistence: {}, indexedDBLocalPersistence: {},
  initializeAuth: () => ({ currentUser: null }),
  onAuthStateChanged: (_: unknown, cb: (u: unknown) => void) => { fake.onAuth = cb; },
  signOut: async () => fake.onAuth(null),
  sendPasswordResetEmail: vi.fn(), signInWithEmailAndPassword: vi.fn()
}));
vi.mock("firebase/firestore", () => ({
  Timestamp: fake.Timestamp,
  disableNetwork: async () => { fake.networks.push("off"); },
  enableNetwork: async () => { fake.networks.push("on"); fake.asleep = false; for (const l of listeners()) tell(l); },
  initializeFirestore: () => ({}), persistentLocalCache: () => ({}), persistentMultipleTabManager: () => ({}),
  collection: (_: unknown, ...p: string[]) => p.join("/"),
  doc: (a: unknown, ...p: string[]) => (typeof a === "string" ? [a, ...p] : p).join("/"),
  where: (_f: string, _o: string, v: { ms: number }) => v.ms,
  query: (col: string, since: number) => ({ col, since }),
  serverTimestamp: () => "now",
  getDocsFromServer: async (col: string) => ({ docs: [...fake.server.keys()].filter((p) => colOf(p) === col).map(snapOf) }),
  getDocFromServer: async (p: string) => snapOf(p),
  setDoc: async (p: string, d: Data) => put(p, d),
  writeBatch: () => {
    const w: [string, Data][] = [];
    return {
      set: (p: string, d: Data) => w.push([p, d]),
      commit: async () => {
        if (fake.failWrites) throw { code: "resource-exhausted" };
        for (const [p, d] of w) put(p, d);
      }
    };
  },
  onSnapshot: (q: string | { col: string; since: number }, a: unknown, b: unknown, c?: unknown) => {
    const plain = typeof q === "string";
    const l: Listener = { col: plain ? q : q.col, since: plain ? 0 : q.since, next: (plain ? a : b) as Listener["next"], error: (plain ? b : c) as Listener["error"], known: new Map() };
    fake.listeners.add(l);
    queueMicrotask(() => { if (fake.listeners.has(l)) tell(l); });
    return () => fake.listeners.delete(l);
  }
}));
vi.mock("./push", () => ({ disablePush: async () => { /* 알림 안 켬 */ } }));

const U = "users/me";
const USER = { uid: "me", email: "a@b.c" };
const blk = (id: string, start: number, end: number | null, memo = ""): Block => ({ id, start, end, cat: "work", memo });
const bdoc = (start: number, end: number | null, memo = "") => ({ start, end, until: null, cat: "work", sub: null, memo, rating: null, deleted: false });
const settle = async () => { for (let i = 0; i < 5; i++) await vi.advanceTimersByTimeAsync(500); };

let store: typeof import("./store");
let state: typeof import("./syncState");
let disk: Map<string, string>;
let win: EventTarget;

/** 앱을 새로 여는 것처럼 (기기 저장소 disk는 그대로) */
async function open(user: unknown = USER) {
  vi.resetModules();
  fake.listeners.clear();
  store = await import("./store");
  state = await import("./syncState");
  (await import("./sync")).init();
  fake.onAuth(user);
  await settle();
}
const view = () => state.getMeta();
const local = () => store.getData().blocks.map((b) => [b.id, b.memo]);

beforeEach(() => {
  vi.useFakeTimers();
  fake.server.clear();
  fake.listeners.clear(); // 앞 시험의 앱이 새 disk에 쓰지 않게
  fake.clock = 1000;
  fake.failWrites = false;
  fake.asleep = false;
  fake.networks = [];
  disk = new Map();
  win = new EventTarget();
  vi.stubGlobal("localStorage", { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => void disk.set(k, v), removeItem: (k: string) => void disk.delete(k) });
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", Object.assign(new EventTarget(), { visibilityState: "visible" }));
  vi.stubGlobal("navigator", { onLine: true });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const seed = (d: Partial<AppData>) => disk.set("harusari:v1", JSON.stringify({ v: 1, blocks: [], goals: [], plans: [], care: [], ...d }));

describe("동기화", () => {
  it("처음 맞추기: 서버 것과 이 기기 것을 합치고 이 기기 것을 올려요", async () => {
    seed({ blocks: [blk("a", 1, 2, "폰")] });
    put(`${U}/blocks/b`, bdoc(3, 4, "서버"));
    await open();
    expect(local()).toEqual([["a", "폰"], ["b", "서버"]]);
    expect(fake.server.get(`${U}/blocks/a`)).toMatchObject({ memo: "폰", deleted: false });
    expect(state.pendingOf(view())).toBe(0);
  });

  it("바꾼 것 · 지운 것만 올리고, 다른 기기가 바꾼 건 받아요 (기록 · 일정 · 챙기기)", async () => {
    seed({ blocks: [blk("a", 1, 2), blk("b", 3, 4)] });
    await open();
    store.setBlocks((bs) => bs.filter((b) => b.id !== "a").map((b) => ({ ...b, memo: "고침" })));
    store.setPlans(() => [{ id: "p", title: "회의", allDay: false, date: "2026-12-24", time: "15:00", minutes: 60, repeat: "none", memo: "" }]);
    store.setCare(() => [{ id: "c", kind: "plant", name: "바질", time: "13:00", days: [0], done: [], order: 0 }]);
    await settle();
    expect(fake.server.get(`${U}/blocks/a`)).toMatchObject({ deleted: true });
    expect(fake.server.get(`${U}/blocks/b`)).toMatchObject({ memo: "고침" });
    expect(fake.server.get(`${U}/plans/p`)).toMatchObject({ title: "회의" });
    expect(fake.server.get(`${U}/care/c`)).toMatchObject({ name: "바질" });
    expect(state.pendingOf(view())).toBe(0);
    put(`${U}/blocks/z`, bdoc(9, 10, "노트북"));
    put(`${U}/plans/p`, { deleted: true });
    expect(local()).toContainEqual(["z", "노트북"]);
    expect(store.getData().plans).toEqual([]);
  });

  it("로그아웃했다 다시 로그인해도, 그 사이 다른 기기에서 고치고 지운 게 이겨요", async () => {
    seed({ blocks: [blk("a", 1, 2, "옛 글"), blk("b", 3, 4)] });
    await open();
    await (await import("./sync")).signOutSync();
    await settle();
    put(`${U}/blocks/a`, bdoc(1, 2, "폰에서 고침"));
    put(`${U}/blocks/b`, { deleted: true });
    fake.onAuth(USER);
    await settle();
    expect(local()).toEqual([["a", "폰에서 고침"]]);
    expect(fake.server.get(`${U}/blocks/b`)).toMatchObject({ deleted: true });
  });

  it("로그아웃 전에 못 올린 건 다시 로그인하면 올라가요", async () => {
    seed({ blocks: [blk("a", 1, 2)] });
    await open();
    fake.failWrites = true;
    store.setBlocks((bs) => bs.map((b) => ({ ...b, memo: "못 올림" })));
    await settle();
    await (await import("./sync")).signOutSync();
    fake.failWrites = false;
    fake.onAuth(USER);
    await settle();
    expect(fake.server.get(`${U}/blocks/a`)).toMatchObject({ memo: "못 올림" });
    expect(local()).toEqual([["a", "못 올림"]]);
  });

  it("이 기기 기록이 깨지거나 없어지면 서버 것을 처음부터 다시 받아요 (지운 걸로 올리지 않고)", async () => {
    seed({ blocks: [blk("a", 1, 2, "소중한 기록")] });
    await open();
    fake.failWrites = true;
    store.setBlocks((bs) => bs.map((b) => ({ ...b, memo: "고침" }))); // 못 올린 것 표시가 남아 있어요
    await settle();
    fake.failWrites = false;
    disk.set("harusari:v1", "{깨짐");
    await open();
    expect(fake.server.get(`${U}/blocks/a`)).toMatchObject({ deleted: false });
    expect(local()).toEqual([["a", "소중한 기록"]]);
  });

  it("받기가 오류로 끊기면 앱을 다시 볼 때 이어 받아요", async () => {
    seed({ blocks: [blk("a", 1, 2)] });
    await open();
    for (const l of listeners()) { fake.listeners.delete(l); l.error({ code: "resource-exhausted" }); }
    put(`${U}/blocks/z`, bdoc(9, 10, "노트북"));
    expect(local()).toEqual([["a", ""]]);
    document.dispatchEvent(new Event("visibilitychange"));
    await settle();
    expect(local()).toEqual([["a", ""], ["z", "노트북"]]);
  });

  // ---- 늦게 들어오는 기록 (v1.20.118) ----
  const show = (v: "visible" | "hidden") => { (document as unknown as { visibilityState: string }).visibilityState = v; document.dispatchEvent(new Event("visibilitychange")); };

  it("한참 안 보던 탭을 다시 보면 연결을 새로 걸어서 밀린 기록을 바로 받아요", async () => {
    await open();
    show("hidden");
    fake.asleep = true;
    put(`${U}/blocks/z`, bdoc(9, 10, "폰"));
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(local()).toEqual([]);
    show("visible");
    expect(state.isFresh()).toBe(false);
    const got = state.whenFresh(2000).then(() => local());
    await settle();
    expect(await got).toEqual([["z", "폰"]]);
    expect(fake.networks).toEqual(["off", "on"]);
    expect(state.isFresh()).toBe(true);
  });

  it("창을 띄워둔 채 노트북이 자다 깨도 알아채요. 잠깐 다른 탭에 갔다 온 건 그대로", async () => {
    await open();
    show("hidden");
    await vi.advanceTimersByTimeAsync(30_000);
    show("visible");
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(fake.networks).toEqual([]);
    vi.setSystemTime(Date.now() + 3_600_000); // 자는 동안 타이머는 안 돌고 시각만 가요
    await vi.advanceTimersByTimeAsync(20_000);
    expect(fake.networks).toEqual(["off", "on"]);
  });

  it("서버에서 안 오면 정한 시간까지만 기다리고, 인터넷이 없으면 안 기다려요", async () => {
    await open();
    state.setFresh(false);
    let done = false;
    void state.whenFresh(2000).then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(1900);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(done).toBe(true);
    vi.stubGlobal("navigator", { onLine: false });
    expect(state.isFresh()).toBe(true);
  });

  it("적자마자 화면을 꺼도 바로 올려요", async () => {
    await open();
    store.setBlocks(() => [blk("a", 1, 2, "막 적음")]);
    show("hidden");
    await vi.advanceTimersByTimeAsync(0);
    expect(fake.server.get(`${U}/blocks/a`)).toMatchObject({ memo: "막 적음" });
  });

  // ---- 인생 (v0.16.99) ----
  it("v0.15.98에서 넘어와도 기록 · 목표는 그대로, 인생 기록만 새로 맞춰요", async () => {
    const goals: AppData["goals"] = [{ id: "g", cat: "read", kind: "day", minutes: 30 }];
    seed({ blocks: [blk("a", 1, 2, "폰")], goals });
    put(`${U}/blocks/a`, bdoc(1, 2, "폰"));
    put(`${U}/meta/profile`, { goals, name: null, cats: null, photo: null, hiddenMemos: [] });
    put(`${U}/lifeEntries/e`, { date: "2020", title: "노트북에서", memo: "", wish: false, deleted: false });
    // 옛 앱의 동기화 표시 (인생 칸이 없어요)
    disk.set("harusari:sync", JSON.stringify({ uid: "me", dirty: {}, profileDirty: 0, cursor: 2000, planDirty: {}, planCursor: 0, careDirty: {}, careCursor: 0 }));
    const before = fake.clock;
    await open();
    expect(local()).toEqual([["a", "폰"]]);
    expect(store.getData().goals).toEqual(goals);
    expect(store.lifeOf(store.getData()).entries.map((e) => e.title)).toEqual(["노트북에서"]);
    expect(fake.clock).toBe(before); // 열기만 해선 아무것도 안 올려요
  });

  it("인생 기록 · 시기 · 태어난 해도 올리고 받아요", async () => {
    seed({});
    await open();
    store.saveEntry({ id: "e", date: "2035", title: "세계 여행", memo: "", wish: true });
    store.saveEra({ id: "s", name: "회사", color: "#F4B39A", from: 2020, to: null });
    store.update((d) => ({ ...d, birth: 1990 }));
    await settle();
    expect(fake.server.get(`${U}/lifeEntries/e`)).toMatchObject({ title: "세계 여행", wish: true, deleted: false });
    expect(fake.server.get(`${U}/lifeEras/s`)).toMatchObject({ name: "회사", to: null });
    expect(fake.server.get(`${U}/meta/profile`)).toMatchObject({ birth: 1990 });
    store.markDone("e");
    store.removeEra("s");
    await settle();
    expect(fake.server.get(`${U}/lifeEntries/e`)).toMatchObject({ wish: false });
    expect(fake.server.get(`${U}/lifeEras/s`)).toMatchObject({ deleted: true });
    put(`${U}/lifeEntries/e`, { deleted: true });
    put(`${U}/lifeEntries/x`, { date: "2020-13", title: "이상한 날짜" });
    expect(store.lifeOf(store.getData()).entries).toEqual([]);
    expect(state.pendingOf(view())).toBe(0);
    // 옛 앱이 profile을 통째로 다시 써서 태어난 해가 빠지면 되살려요
    put(`${U}/meta/profile`, { goals: [], name: null, cats: null, photo: null, hiddenMemos: [] });
    await settle();
    expect(fake.server.get(`${U}/meta/profile`)).toMatchObject({ birth: 1990 });
  });

  it("옛 백업을 불러와도 인생 기록은 남고, 새 백업이면 백업 것으로 바뀌어요", async () => {
    seed({ blocks: [blk("a", 1, 2)], lifeEntries: [{ id: "e", date: "2020", title: "입사", memo: "" }], birth: 1990 });
    await open();
    const backup = store.exportJson();
    expect(store.importJson(JSON.stringify({ v: 1, blocks: [], goals: [], plans: [], care: [] }))).toBe(true);
    expect(store.lifeOf(store.getData())).toMatchObject({ birth: 1990, entries: [{ id: "e" }] });
    store.removeEntry("e");
    expect(store.importJson(backup)).toBe(true);
    expect(store.lifeOf(store.getData()).entries).toHaveLength(1);
    expect(local()).toEqual([["a", ""]]);
  });

  it("할 일도 올리고 받고, 지우면 지운 표시로. 옛 백업을 불러와도 남아요 (v1.22.121)", async () => {
    const goals: AppData["goals"] = [{ id: "g", cat: "read", kind: "day", minutes: 30 }];
    seed({ blocks: [blk("a", 1, 2, "폰")], goals });
    put(`${U}/blocks/a`, bdoc(1, 2, "폰"));
    put(`${U}/meta/profile`, { goals, name: null, cats: null, photo: null, hiddenMemos: [] });
    put(`${U}/todos/n`, { title: "노트북에서", memo: "", at: 1, today: true, deleted: false });
    // v1.21.120의 동기화 표시 (할 일 칸이 없어요)
    disk.set("harusari:sync", JSON.stringify({ uid: "me", dirty: {}, profileDirty: 0, cursor: 2000, planDirty: {}, planCursor: 0, careDirty: {}, careCursor: 0, lifeDirty: {}, lifeCursor: 0, eraDirty: {}, eraCursor: 0 }));
    const before = fake.clock;
    await open();
    expect(local()).toEqual([["a", "폰"]]);
    expect(store.getData().goals).toEqual(goals); // 화면에서만 뺐어요
    expect(store.todosOf(store.getData())).toEqual([{ id: "n", title: "노트북에서", memo: "", at: 1, today: true }]);
    expect(fake.clock).toBe(before);
    store.setTodos((ts) => [...ts.filter((t) => t.id !== "n"), { id: "m", title: "폰에서", memo: "", at: 2 }]);
    await settle();
    expect(fake.server.get(`${U}/todos/m`)).toMatchObject({ title: "폰에서", deleted: false });
    expect(fake.server.get(`${U}/todos/n`)).toMatchObject({ deleted: true });
    expect(state.pendingOf(view())).toBe(0);
    expect(store.importJson(JSON.stringify({ v: 1, blocks: [], goals: [], plans: [], care: [] }))).toBe(true);
    expect(store.todosOf(store.getData()).map((t) => t.id)).toEqual(["m"]);
  });
});
