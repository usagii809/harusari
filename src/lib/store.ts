import { useEffect, useState, useSyncExternalStore } from "react";
import { cleanCats } from "./catsCore";
import { cleanBirth, DEFAULT_BIRTH, readEntry, readEra } from "./life";
import { readTodo } from "./todos";
import type { AppData, Block, CareItem, Goal, LifeEntry, LifeEra, Plan, Todo } from "./types";

// 이 기기(localStorage)에 저장하고, 로그인하면 sync.ts가 Firestore와 맞춰요.
// 화면은 늘 이 기기 데이터를 보여줘서, 인터넷이 없어도 바로 열리고 바로 기록돼요.
const KEY = "harusari:v1";

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object";
const okBlock = (b: unknown) => isObj(b) && typeof b.id === "string" && typeof b.start === "number" && (b.end === null || typeof b.end === "number") && typeof b.cat === "string";
const listOf = <T,>(x: unknown): T[] => (Array.isArray(x) ? (x.filter((v) => isObj(v) && typeof v.id === "string") as T[]) : []);

/** 옛 데이터에 없는 칸을 채우고, 모양이 이상한 건 빼요 (백업 파일이 깨졌어도 앱이 멈추지 않게). 분류 목록은 이상하면 기본 목록으로 */
function normalize(d: AppData): AppData {
  const out: AppData = {
    ...d,
    v: 1,
    blocks: d.blocks.filter(okBlock).map((b) => (typeof b.memo === "string" ? b : { ...b, memo: "" })),
    goals: listOf<Goal>(d.goals),
    plans: listOf<Plan>(d.plans),
    care: listOf<CareItem>(d.care)
  };
  const cats = cleanCats(d.cats);
  if (cats) out.cats = cats;
  else delete out.cats;
  if (!Array.isArray(d.hiddenMemos)) delete out.hiddenMemos;
  // 인생 (v0.16.99): 없던 데이터에는 칸을 안 만들어요
  if (d.lifeEntries) out.lifeEntries = listOf<LifeEntry>(d.lifeEntries).flatMap((e) => readEntry(e.id, { ...e }) ?? []);
  if (d.lifeEras) out.lifeEras = listOf<LifeEra>(d.lifeEras).flatMap((e) => readEra(e.id, { ...e }) ?? []);
  if (d.todos) out.todos = listOf<Todo>(d.todos).flatMap((t) => readTodo(t.id, { ...t }) ?? []);
  const birth = cleanBirth(d.birth);
  if (birth) out.birth = birth;
  else delete out.birth;
  return out;
}

function load(): AppData | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d = JSON.parse(raw) as AppData;
      if (d && Array.isArray(d.blocks)) return normalize(d);
    }
  } catch { /* 못 읽으면 새로 시작 */ }
  return null;
}
const fresh = (): AppData => ({ v: 1, blocks: [], goals: [], plans: [], care: [] });

const saved = load();
/** 앱을 열 때 이 기기 기록을 읽었는지 (못 읽었으면 동기화가 서버 것을 처음부터 받아요) */
export const hadSaved = saved !== null;
let data: AppData = saved ?? fresh();
const listeners = new Set<() => void>();

/** 기기 저장 공간이 없어서 못 적었어요 (App이 알려줘요, 한 번만) */
export const SAVE_FAILED = "harusari:save-failed";
let warned = false;
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    warned = false;
  } catch {
    if (!warned && typeof window !== "undefined") window.dispatchEvent(new Event(SAVE_FAILED));
    warned = true;
  }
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

export const setTodos = (fn: (t: Todo[]) => Todo[]) => update((d) => ({ ...d, todos: fn(d.todos ?? []) }));

// ---- 인생 (v0.16.99) ----
const NONE: never[] = [];
/** 할 일 (옛 데이터에는 없어요) */
export const todosOf = (d: AppData): Todo[] => d.todos ?? NONE;
/** 인생 화면이 읽는 것 (옛 데이터에는 없는 칸을 채워서) */
export const lifeOf = (d: AppData): { entries: LifeEntry[]; eras: LifeEra[]; birth: number } => ({ entries: d.lifeEntries ?? NONE, eras: d.lifeEras ?? NONE, birth: d.birth ?? DEFAULT_BIRTH });
export const useLife = () => lifeOf(useData());
const put = <T extends { id: string }>(list: T[], x: T) => (list.some((y) => y.id === x.id) ? list.map((y) => (y.id === x.id ? x : y)) : [...list, x]);
export const saveEntry = (e: LifeEntry) => update((d) => ({ ...d, lifeEntries: put(d.lifeEntries ?? [], e) }));
export const removeEntry = (id: string) => update((d) => ({ ...d, lifeEntries: (d.lifeEntries ?? []).filter((e) => e.id !== id) }));
export const saveEra = (e: LifeEra) => update((d) => ({ ...d, lifeEras: put(d.lifeEras ?? [], e) }));
export const removeEra = (id: string) => update((d) => ({ ...d, lifeEras: (d.lifeEras ?? []).filter((e) => e.id !== id) }));
/** 하고 싶은 일 → 했어요 */
export const markDone = (id: string) =>
  update((d) => ({ ...d, lifeEntries: (d.lifeEntries ?? []).map((e) => (e.id === id ? { id, date: e.date, title: e.title, memo: e.memo } : e)) }));

const subscribe = (l: () => void) => { listeners.add(l); return () => listeners.delete(l); };
export const useData = () => useSyncExternalStore(subscribe, () => data);

/** 다른 탭에서 바뀌면 따라가요 */
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === KEY) { data = load() ?? fresh(); emit(); }
  });
}

/** 백업 · 복원 (동기화를 써도 가끔 받아두면 안심이에요) */
export const exportJson = () => JSON.stringify(data, null, 1);
export function importJson(text: string): boolean {
  try {
    const d = JSON.parse(text) as AppData;
    if (!d || !Array.isArray(d.blocks)) return false;
    // 인생 탭(v0.16.99) · 할 일(v1.22.121)이 생기기 전 백업이면 지금 것은 그대로 둬요
    update((now) => normalize({ ...d, todos: d.todos ?? now.todos, lifeEntries: d.lifeEntries ?? now.lifeEntries, lifeEras: d.lifeEras ?? now.lifeEras, birth: d.birth ?? now.birth }));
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
