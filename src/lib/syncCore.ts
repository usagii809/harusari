// 동기화 계산 (Firebase 없이 테스트할 수 있는 부분)
//
// 저장 구조: users/{uid}/blocks/{기록 id} 문서 하나 = 기록 한 칸
//   { start, end, until, cat, sub, memo, rating, deleted, u }  (sub는 v0.6.0부터, until은 v0.10부터, 없으면 null)
//   - u: 서버가 찍는 마지막 수정 시각. 앱을 열면 "u가 지난번 이후인 문서"만 받아와요 (읽기 횟수 아끼기)
//   - 지운 기록은 문서를 없애지 않고 deleted: true 로 남겨요. 그래야 다른 기기도 지운 걸 알아요
// users/{uid}/meta/profile 문서 하나 = 목표 · 이름 · 분류 목록(cats, v0.7.0. 없으면 null = 기본 목록)
// users/{uid}/plans/{일정 id} 문서 하나 = 일정 하나 (기록과 똑같이 u · deleted로 맞춰요, v0.4.0)
// users/{uid}/care/{챙기기 id} 문서 하나 = 영양제 한 번 · 식물 하나 (먹은 · 물 준 시각 done도 그 안에, v0.9.0)
// users/{uid}/lifeEntries/{id} · lifeEras/{id} 문서 하나 = 인생 기록 · 시기 하나 (v0.16.99). 태어난 해는 profile의 birth
//
// 충돌 규칙: 이 기기에서 바꿨는데 아직 서버에 못 올린 기록(dirty)은 이 기기 것이 이기고,
// 나머지는 서버에서 온 게 이겨요.
import { cleanCats } from "./catsCore";
import { cleanBirth, readEntry, readEra } from "./life";
import { isKey, isTime } from "./plans";
import { readTodo, sameTodo, todoToDoc } from "./todos";
import type { AppData, Block, CareItem, Category, Goal, LifeEntry, LifeEra, Pill, Plan, Rating, Repeat } from "./types";

const RATINGS: Rating[] = ["best", "good", "meh", "worst"];

export interface BlockDoc {
  start: number;
  end: number | null;
  until: number | null;
  cat: string;
  sub: string | null;
  memo: string;
  rating: Rating | null;
  deleted: false;
}

export interface RemoteDoc { id: string; data: Record<string, unknown> }

export const sameBlock = (a: Block, b: Block) =>
  a === b || (a.start === b.start && a.end === b.end && (a.until ?? null) === (b.until ?? null) && a.cat === b.cat && (a.sub ?? null) === (b.sub ?? null) && a.memo === b.memo && (a.rating ?? null) === (b.rating ?? null));

// ---- 기록 · 일정 · 챙기기가 같이 쓰는 계산 (v0.12.90에 하나로 모았어요) ----

/** 두 목록 사이에 생기거나 · 바뀌거나 · 없어진 것의 id */
function diffIds<T extends { id: string }>(prev: T[], next: T[], same: (a: T, b: T) => boolean): string[] {
  if (prev === next) return [];
  const before = new Map(prev.map((x) => [x.id, x]));
  const out: string[] = [];
  for (const x of next) {
    const p = before.get(x.id);
    if (!p || !same(p, x)) out.push(x.id);
    before.delete(x.id);
  }
  for (const id of before.keys()) out.push(id);
  return out;
}

/**
 * 서버에서 온 문서들을 이 기기 목록에 반영해요.
 * dirty(아직 못 올린 것)에 있는 id는 건드리지 않아요. 바뀐 게 없으면 같은 배열을 그대로 돌려줘요.
 */
function mergeDocs<T extends { id: string }>(
  list: T[],
  docs: RemoteDoc[],
  dirty: ReadonlySet<string>,
  fromDoc: (id: string, d: Record<string, unknown>) => T | null,
  same: (a: T, b: T) => boolean,
  order?: (a: T, b: T) => number
): T[] {
  if (!docs.length) return list;
  const map = new Map(list.map((x) => [x.id, x]));
  let changed = false;
  for (const { id, data } of docs) {
    if (dirty.has(id)) continue;
    const next = fromDoc(id, data);
    const cur = map.get(id);
    if (!next) {
      if (cur) { map.delete(id); changed = true; }
    } else if (!cur || !same(cur, next)) {
      map.set(id, next);
      changed = true;
    }
  }
  if (!changed) return list;
  const out = [...map.values()];
  return order ? out.sort(order) : out;
}

/** 바뀐 기록 id */
export const changedIds = (prev: Block[], next: Block[]) => diffIds(prev, next, sameBlock);

export const blockToDoc = (b: Block): BlockDoc => ({
  start: b.start,
  end: b.end,
  until: b.end === null ? b.until ?? null : null,
  cat: b.cat,
  sub: b.sub ?? null,
  memo: b.memo,
  rating: b.rating ?? null,
  deleted: false
});

/** 서버 문서 → 기록. 지운 기록이거나 모양이 이상하면 null */
export function docToBlock(id: string, d: Record<string, unknown>): Block | null {
  if (d.deleted === true) return null;
  const { start, end, until, cat, sub, memo, rating } = d;
  if (typeof start !== "number" || !(end === null || typeof end === "number") || typeof cat !== "string") return null;
  const b: Block = { id, start, end, cat, memo: typeof memo === "string" ? memo : "" };
  if (end === null && typeof until === "number" && until > start) b.until = until;
  if (typeof sub === "string" && sub) b.sub = sub;
  if (typeof rating === "string" && (RATINGS as string[]).includes(rating)) b.rating = rating as Rating;
  return b;
}

/** 서버에서 온 기록 문서들 반영 */
export const applyRemoteDocs = (blocks: Block[], docs: RemoteDoc[], dirty: ReadonlySet<string>) =>
  mergeDocs(blocks, docs, dirty, docToBlock, sameBlock, (a, b) => a.start - b.start);

export interface ProfileDoc { goals: Goal[]; name: string | null; cats: Category[] | null; photo: string | null; hiddenMemos: string[]; birth: number | null }

export const profileOf = (d: AppData): ProfileDoc => ({ goals: d.goals, name: d.name ?? null, cats: d.cats ?? null, photo: d.photo ?? null, hiddenMemos: d.hiddenMemos ?? [], birth: d.birth ?? null });

export const sameProfile = (a: AppData, b: AppData) =>
  (a.goals === b.goals && (a.name ?? null) === (b.name ?? null) && a.cats === b.cats && a.hiddenMemos === b.hiddenMemos && a.birth === b.birth && (a.photo ?? null) === (b.photo ?? null)) ||
  JSON.stringify(profileOf(a)) === JSON.stringify(profileOf(b));

/**
 * 서버 profile 문서 → 이 기기 데이터 (모양이 이상하면 그대로).
 * 서버에 분류 목록이 없으면(옛 앱이 문서를 통째로 다시 썼을 때 등) 이 기기 목록을 그대로 둬요 → needsCatsUpload로 다시 올려요
 */
export function applyRemoteProfile(d: AppData, p: Record<string, unknown>): AppData {
  const goals = Array.isArray(p.goals) ? (p.goals as Goal[]) : d.goals;
  const name = typeof p.name === "string" && p.name ? p.name : undefined;
  const cats = cleanCats(p.cats) ?? d.cats;
  // 사진은 data:image/ 로 시작하는 것만 받아요 (v0.9.46)
  const photo = typeof p.photo === "string" && p.photo.startsWith("data:image/") ? p.photo : undefined;
  // 칸이 없으면(옛 앱이 썼을 때) 이 기기 것을 그대로
  const hiddenMemos = Array.isArray(p.hiddenMemos) ? p.hiddenMemos.filter((x): x is string => typeof x === "string") : d.hiddenMemos;
  const next: AppData = { ...d, goals, name, photo };
  if (hiddenMemos?.length) next.hiddenMemos = hiddenMemos;
  else delete next.hiddenMemos;
  if (!photo) delete next.photo;
  const birth = cleanBirth(p.birth);
  if (birth) next.birth = birth;
  if (cats) next.cats = cats;
  else delete next.cats;
  return sameProfile(d, next) ? d : next;
}

/** 서버 문서에 분류 목록 · 숨긴 비고 · 태어난 해가 없는데 이 기기엔 고친 목록이 있으면 true (다시 올려야 해요) */
export const needsCatsUpload = (d: AppData, p: Record<string, unknown>) =>
  (!!d.cats && !cleanCats(p.cats)) || (!!d.hiddenMemos?.length && !Array.isArray(p.hiddenMemos)) || (!!d.birth && !cleanBirth(p.birth));

/** 서버 수정 시각(u) 중 가장 늦은 것 (ms) */
export function maxStamp(cur: number, stamps: (number | null | undefined)[]): number {
  let m = cur;
  for (const s of stamps) if (typeof s === "number" && s > m) m = s;
  return m;
}

/** 한 번에 올릴 묶음 (Firestore 한 번에 500개까지라서 넉넉히 450개씩) */
export function chunk<T>(arr: T[], size = 450): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

// ---- 일정 (plans) ----

const REPEATS: Repeat[] = ["none", "weekly", "yearly"];

export interface PlanDoc {
  title: string;
  allDay: boolean;
  date: string;
  endDate: string | null;
  time: string | null;
  minutes: number | null;
  repeat: Repeat;
  memo: string;
  remind: boolean;
  cat: string | null;
  sub: string | null;
  slot: boolean;
  started: string[];
  deleted: false;
}

export const planToDoc = (p: Plan): PlanDoc => ({
  title: p.title,
  allDay: p.allDay,
  date: p.date,
  endDate: p.allDay ? p.endDate ?? null : null,
  time: p.allDay ? null : p.time ?? null,
  minutes: p.allDay ? null : p.minutes ?? null,
  repeat: p.repeat,
  memo: p.memo,
  remind: !p.allDay && !!p.remind,
  cat: p.allDay ? null : p.cat ?? null,
  sub: p.allDay ? null : p.sub ?? null,
  slot: !p.allDay && !!p.slot,
  started: p.started ?? [],
  deleted: false
});

export const samePlan = (a: Plan, b: Plan) => a === b || JSON.stringify(planToDoc(a)) === JSON.stringify(planToDoc(b));

/** 서버 문서 → 일정. 지운 일정이거나 모양이 이상하면 null */
export function docToPlan(id: string, d: Record<string, unknown>): Plan | null {
  if (d.deleted === true) return null;
  const { title, allDay, date, endDate, time, minutes, repeat, memo, remind, cat, sub, slot, started } = d;
  if (typeof title !== "string" || typeof allDay !== "boolean" || !isKey(date)) return null;
  if (!allDay && !isTime(time)) return null;
  const p: Plan = {
    id,
    title,
    allDay,
    date,
    repeat: (REPEATS as unknown[]).includes(repeat) ? (repeat as Repeat) : "none",
    memo: typeof memo === "string" ? memo : ""
  };
  if (allDay) {
    if (isKey(endDate) && endDate > date) p.endDate = endDate;
  } else {
    p.time = time as string;
    p.minutes = typeof minutes === "number" && minutes > 0 ? minutes : 60;
    if (remind === true) p.remind = true;
    if (typeof cat === "string" && cat) p.cat = cat;
    if (typeof sub === "string" && sub) p.sub = sub;
    if (slot === true) p.slot = true;
  }
  if (Array.isArray(started)) {
    const keys = started.filter(isKey);
    if (keys.length) p.started = keys.slice(-20);
  }
  return p;
}

/** 바뀐 일정 id */
export const changedPlanIds = (prev: Plan[], next: Plan[]) => diffIds(prev, next, samePlan);

/** 서버에서 온 일정 문서들 반영 */
export const applyRemotePlans = (plans: Plan[], docs: RemoteDoc[], dirty: ReadonlySet<string>) =>
  mergeDocs(plans, docs, dirty, docToPlan, samePlan, (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

// ---- 챙기기 (care, v0.9.0) ----
// 일정과 같은 방식: 아직 못 올린 항목은 이 기기 것이 이겨요 (done 목록째로).
// 혼자 쓰고, 같은 항목을 두 기기에서 동시에 누를 일은 드물어서 합치지 않아요.

export interface CareDoc {
  kind: "pill" | "plant";
  name: string;
  time: string;
  what: string | null;
  pills: Pill[] | null;
  ate: Record<string, string[]> | null;
  days: number[] | null;
  every: number | null;
  snooze: string | null;
  done: number[];
  order: number;
  deleted: false;
}

/** 날짜 순으로 (서버가 칸 이름 순으로 돌려줘서, 견줄 때 순서 때문에 다르게 보이지 않게) */
const ateToDoc = (ate: CareItem["ate"]) => {
  const keys = Object.keys(ate ?? {}).sort();
  return keys.length ? Object.fromEntries(keys.map((k) => [k, ate![k]])) : null;
};

function docToPills(v: unknown): Pill[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((p) => (p && typeof p.id === "string" && p.id && typeof p.name === "string" ? [{ id: p.id, name: p.name }] : []));
}

function docToAte(v: unknown): Record<string, string[]> {
  if (!v || typeof v !== "object") return {};
  return Object.fromEntries(
    Object.entries(v).flatMap(([k, ids]) => (isKey(k) && Array.isArray(ids) ? [[k, ids.filter((x): x is string => typeof x === "string")]] : []))
  );
}

export const careToDoc = (c: CareItem): CareDoc => ({
  kind: c.kind,
  name: c.name,
  time: c.time,
  what: c.kind === "pill" ? c.what ?? "" : null,
  pills: c.kind === "pill" && c.pills?.length ? c.pills.map(({ id, name }) => ({ id, name })) : null,
  ate: c.kind === "pill" ? ateToDoc(c.ate) : null,
  days: c.kind === "plant" ? [...(c.days ?? [])].sort((a, b) => a - b) : null,
  every: c.kind === "plant" ? c.every ?? null : null,
  snooze: c.kind === "plant" ? c.snooze ?? null : null,
  done: c.done,
  order: c.order,
  deleted: false
});

export const sameCare = (a: CareItem, b: CareItem) => a === b || JSON.stringify(careToDoc(a)) === JSON.stringify(careToDoc(b));

/** 서버 문서 → 챙기기. 지운 것이거나 모양이 이상하면 null */
export function docToCare(id: string, d: Record<string, unknown>): CareItem | null {
  if (d.deleted === true) return null;
  const { kind, name, time, what, days, every, snooze, done, order } = d;
  if ((kind !== "pill" && kind !== "plant") || typeof name !== "string" || !isTime(time)) return null;
  const c: CareItem = {
    id,
    kind,
    name,
    time,
    done: Array.isArray(done) ? done.filter((t): t is number => typeof t === "number").sort((a, b) => a - b) : [],
    order: typeof order === "number" ? order : 0
  };
  if (kind === "pill") {
    c.what = typeof what === "string" ? what : "";
    const pills = docToPills(d.pills);
    if (pills.length) c.pills = pills;
    const ate = docToAte(d.ate);
    if (Object.keys(ate).length) c.ate = ate;
  } else {
    c.days = Array.isArray(days) ? [...new Set(days.filter((n): n is number => Number.isInteger(n) && n >= 0 && n <= 6))].sort((a, b) => a - b) : [];
    if (typeof every === "number" && Number.isInteger(every) && every > 0) c.every = every;
    if (isKey(snooze)) c.snooze = snooze;
  }
  return c;
}

/** 바뀐 챙기기 id */
export const changedCareIds = (prev: CareItem[], next: CareItem[]) => diffIds(prev, next, sameCare);

/** 서버에서 온 챙기기 문서들 반영 */
export const applyRemoteCare = (list: CareItem[], docs: RemoteDoc[], dirty: ReadonlySet<string>) =>
  mergeDocs(list, docs, dirty, docToCare, sameCare);

// ---- 인생 (v0.16.99) ----
// 기록과 같은 방식 (u · deleted · 못 올린 건 이 기기 것이 이겨요)

export const entryToDoc = (e: LifeEntry) => ({ date: e.date, title: e.title, memo: e.memo, wish: !!e.wish, deleted: false });
export const eraToDoc = (e: LifeEra) => ({ name: e.name, color: e.color, from: e.from, to: e.to, deleted: false });
const sameEntry = (a: LifeEntry, b: LifeEntry) => a === b || JSON.stringify(entryToDoc(a)) === JSON.stringify(entryToDoc(b));
const sameEra = (a: LifeEra, b: LifeEra) => a === b || JSON.stringify(eraToDoc(a)) === JSON.stringify(eraToDoc(b));
const NONE: never[] = [];

// ---- 통로 (channel): 문서 하나 = 항목 하나로 맞추는 모음들. 모음을 더할 땐 여기에 한 줄 ----

export interface Channel {
  /** Firestore 모음 이름 (users/{uid}/…) */
  name: "blocks" | "plans" | "care" | "lifeEntries" | "lifeEras" | "todos";
  /** SyncMeta에서 "아직 못 올린 것" · "마지막으로 받은 시각"을 두는 칸 */
  dirty: "dirty" | "planDirty" | "careDirty" | "lifeDirty" | "eraDirty" | "todoDirty";
  cursor: "cursor" | "planCursor" | "careCursor" | "lifeCursor" | "eraCursor" | "todoCursor";
  ids: (d: AppData) => string[];
  changed: (prev: AppData, next: AppData) => string[];
  /** 서버 문서 반영. 바뀐 게 없으면 같은 객체 */
  merge: (d: AppData, docs: RemoteDoc[], dirty: ReadonlySet<string>) => AppData;
  /** 지금 이 기기에 있는 것 id → 올릴 문서 (없는 id는 지운 것) */
  docs: (d: AppData) => Map<string, object>;
}

export const CHANNELS: Channel[] = [
  {
    name: "blocks", dirty: "dirty", cursor: "cursor",
    ids: (d) => d.blocks.map((b) => b.id),
    changed: (a, b) => changedIds(a.blocks, b.blocks),
    merge: (d, docs, dirty) => { const blocks = applyRemoteDocs(d.blocks, docs, dirty); return blocks === d.blocks ? d : { ...d, blocks }; },
    docs: (d) => new Map(d.blocks.map((b) => [b.id, blockToDoc(b)]))
  },
  {
    name: "plans", dirty: "planDirty", cursor: "planCursor",
    ids: (d) => d.plans.map((p) => p.id),
    changed: (a, b) => changedPlanIds(a.plans, b.plans),
    merge: (d, docs, dirty) => { const plans = applyRemotePlans(d.plans, docs, dirty); return plans === d.plans ? d : { ...d, plans }; },
    docs: (d) => new Map(d.plans.map((p) => [p.id, planToDoc(p)]))
  },
  {
    name: "care", dirty: "careDirty", cursor: "careCursor",
    ids: (d) => d.care.map((c) => c.id),
    changed: (a, b) => changedCareIds(a.care, b.care),
    merge: (d, docs, dirty) => { const care = applyRemoteCare(d.care, docs, dirty); return care === d.care ? d : { ...d, care }; },
    docs: (d) => new Map(d.care.map((c) => [c.id, careToDoc(c)]))
  },
  {
    name: "lifeEntries", dirty: "lifeDirty", cursor: "lifeCursor",
    ids: (d) => (d.lifeEntries ?? NONE).map((e) => e.id),
    changed: (a, b) => diffIds(a.lifeEntries ?? NONE, b.lifeEntries ?? NONE, sameEntry),
    merge: (d, docs, dirty) => { const cur = d.lifeEntries ?? NONE; const lifeEntries = mergeDocs(cur, docs, dirty, readEntry, sameEntry); return lifeEntries === cur ? d : { ...d, lifeEntries }; },
    docs: (d) => new Map((d.lifeEntries ?? NONE).map((e) => [e.id, entryToDoc(e)]))
  },
  {
    name: "lifeEras", dirty: "eraDirty", cursor: "eraCursor",
    ids: (d) => (d.lifeEras ?? NONE).map((e) => e.id),
    changed: (a, b) => diffIds(a.lifeEras ?? NONE, b.lifeEras ?? NONE, sameEra),
    merge: (d, docs, dirty) => { const cur = d.lifeEras ?? NONE; const lifeEras = mergeDocs(cur, docs, dirty, readEra, sameEra); return lifeEras === cur ? d : { ...d, lifeEras }; },
    docs: (d) => new Map((d.lifeEras ?? NONE).map((e) => [e.id, eraToDoc(e)]))
  },
  {
    name: "todos", dirty: "todoDirty", cursor: "todoCursor",
    ids: (d) => (d.todos ?? NONE).map((t) => t.id),
    changed: (a, b) => diffIds(a.todos ?? NONE, b.todos ?? NONE, sameTodo),
    merge: (d, docs, dirty) => { const cur = d.todos ?? NONE; const todos = mergeDocs(cur, docs, dirty, readTodo, sameTodo); return todos === cur ? d : { ...d, todos }; },
    docs: (d) => new Map((d.todos ?? NONE).map((t) => [t.id, todoToDoc(t)]))
  }
];
