import { ceilStep, DAY, HOUR, roundStep, startOfDay, STEP } from "./time";
import { close, running, startAt, startBase, startDue } from "./blocks";
import { isKey, keyOf, parseKey } from "./plans";
import type { AppData, Block, Level, Todo } from "./types";

// 할 일 계산 (v1.22.121, 12/28 탱이). 화면은 screens/Todos.tsx · 오늘 화면의 TodoCard
// 시간을 안 정한 일이에요. 시각이 있는 건 일정(plans), 한 일은 기록(blocks)

export type Place = "today" | "later";
/** 다시 볼 날이 된 할 일은 따로 저장하지 않아도 오늘 할 일이에요 (v1.23.123) */
export const placeOf = (t: Todo, todayKey: string): Place => (t.today || (t.later && t.later <= todayKey) ? "today" : "later");

/** 오늘 할 일에 들어온 날: 다시 볼 날이 돼서 왔으면 그날, 아니면 옮긴 날 (없으면 적은 날) */
const sinceOf = (t: Todo): string | undefined => (t.today ? (t.from ?? (t.at ? keyOf(t.at) : undefined)) : t.later);

/** 오늘 할 일에 며칠째인지. 들어온 날이 1일째 */
export function dayNo(t: Todo, todayKey: string): number {
  const since = placeOf(t, todayKey) === "today" ? sinceOf(t) : undefined;
  return since ? Math.max(1, Math.round((parseKey(todayKey) - parseKey(since)) / DAY) + 1) : 1;
}

/** 중요도: 상 → 중 → 하 → 표시 없음 */
export const LEVELS: { id: Level; label: string }[] = [{ id: "high", label: "상" }, { id: "mid", label: "중" }, { id: "low", label: "하" }];
const rank = (t: Todo) => (t.level ? LEVELS.findIndex((l) => l.id === t.level) : LEVELS.length);

export interface Lists {
  /** 오늘 남은 일 (다시 볼 날이 된 것 포함): 중요도, 그다음 먼저 적은 것부터 */
  today: Todo[];
  /** 오늘 끝낸 일 (어디 있었든), 늦게 끝낸 것부터 */
  done: Todo[];
  /** 나중에 할 일: 날짜 없는 것 → 다시 볼 날이 아직인 것(가까운 날부터). 그 안에서 중요도, 새로 적은 것부터 */
  later: Todo[];
}

/** 화면에 보일 목록. 지난 날에 끝낸 건 안 보여요 (데이터에는 남아요) */
export function listsOf(todos: Todo[], now: number, todayKey: string): Lists {
  const out: Lists = { today: [], done: [], later: [] };
  const day = startOfDay(now);
  for (const t of todos) {
    if (t.done !== undefined) { if (t.done >= day) out.done.push(t); }
    else out[placeOf(t, todayKey)].push(t);
  }
  out.today.sort((a, b) => rank(a) - rank(b) || a.at - b.at);
  out.done.sort((a, b) => (b.done ?? 0) - (a.done ?? 0));
  out.later.sort((a, b) => (a.later ?? "").localeCompare(b.later ?? "") || rank(a) - rank(b) || b.at - a.at);
  return out;
}

/**
 * 이 할 일의 기록이 지금 하는 일인지.
 * 분류까지 같아야 해요: 시작 5분 안에 다른 일로 바꾸면 같은 칸의 분류 · 비고만 바뀌어서 (switchTo · startAt).
 * 가운데에 지난 기록을 끼워 넣으면 뒤쪽 칸 id가 새로 생겨서, 비고가 제목 그대로면 이어진 걸로 봐요
 */
export function isDoing(t: Todo, blocks: Block[]): boolean {
  const cur = running(blocks);
  return !!cur && t.done === undefined && !!t.run && cur.cat === t.run.cat && (cur.id === t.run.id || cur.memo === t.title);
}
export const doingOf = (todos: Todo[], blocks: Block[]): Todo | undefined => todos.find((t) => isDoing(t, blocks));

/**
 * 지금 하는 할 일을 얼마나 했는지 (v1.23.124). 가운데에 다른 기록을 끼워 넣어 나뉜 앞쪽 칸까지 더하고, 끼운 시간은 빼요.
 * 이번에 시작한 칸부터만 세요. 그 칸이 지워졌으면 지금 칸만
 */
export function doingMs(t: Todo, blocks: Block[], now: number): number {
  const cur = running(blocks);
  if (!cur || !isDoing(t, blocks)) return 0;
  const from = blocks.find((b) => b.id === t.run!.id)?.start ?? cur.start;
  return blocks
    .filter((b) => b === cur || b.id === t.run!.id || (b.cat === cur.cat && b.memo === cur.memo && b.start >= from && b.start < cur.start))
    .reduce((sum, b) => sum + Math.max(0, Math.min(b.end ?? now, now) - b.start), 0);
}

export const putTodo = (todos: Todo[], t: Todo): Todo[] => (todos.some((y) => y.id === t.id) ? todos.map((y) => (y.id === t.id ? t : y)) : [...todos, t]);

function without(t: Todo, ...keys: ("later" | "done" | "run" | "from")[]): Todo {
  const x = { ...t };
  for (const k of keys) delete x[k];
  return x;
}

/** 이미 오늘 할 일이면 며칠째인지는 그대로 이어요 */
export const toToday = (t: Todo, todayKey: string): Todo => ({ ...without(t, "later"), today: true, from: (placeOf(t, todayKey) === "today" && sinceOf(t)) || todayKey });

/** 완료: 하던 기록이 이 할 일이면 같이 끝나요. 완료 취소 때 이어 쓰게 어떤 기록을 언제 끝냈는지 적어둬요 */
export function finishTodo(d: AppData, id: string, now: number): AppData {
  const t = d.todos?.find((x) => x.id === id);
  if (!t || t.done !== undefined) return d;
  const cur = isDoing(t, d.blocks) ? running(d.blocks) : undefined;
  const blocks = cur ? stopNow(d.blocks, now) : d.blocks;
  const end = cur && blocks.find((b) => b.id === cur.id)?.end;
  const x: Todo = { ...without(t, "run"), done: now };
  if (cur && end) x.run = { id: cur.id, cat: cur.cat, end, ...(cur.until !== undefined ? { until: cur.until } : {}) };
  return { ...d, blocks, todos: putTodo(d.todos!, x) };
}

/** 지금 하는 일 끝내기 (5분 반올림, 적어도 5분). 바로 뒤에 미리 적은 기록이 있으면 그 시작까지만 */
function stopNow(blocks: Block[], now: number): Block[] {
  const cur = running(blocks);
  if (!cur) return blocks;
  const next = blocks.reduce((m, b) => (b.start > cur.start && b.start < m ? b.start : m), Infinity);
  return blocks.map((b) => (b === cur ? close(b, Math.min(next, Math.max(b.start + STEP, roundStep(now)))) : b));
}

/** 완료 취소로 기록까지 이어지는 시간. 더 지났으면 그 사이를 이 일로 채우지 않게 할 일만 돌아와요 */
const RESUME = HOUR;

/**
 * 완료 취소: 다시 할 일로. 같이 끝난 기록은 다시 지금 하는 일로 이어져요 (resumed = 이어졌는지).
 * 그 사이 다른 기록이 생겼거나, 그 기록을 고치거나 지웠거나, 한 시간이 지났으면 기록은 그대로 둬요
 */
export function reopenTodo(d: AppData, id: string, now: number): { data: AppData; resumed: boolean } {
  const t = d.todos?.find((x) => x.id === id);
  if (!t || t.done === undefined) return { data: d, resumed: false };
  const r = t.run;
  const b = r?.end === undefined ? undefined : d.blocks.find((x) => x.id === r.id && x.cat === r.cat && x.end === r.end);
  const free = !!b && now - t.done <= RESUME && !running(d.blocks) && !d.blocks.some((x) => x !== b && x.start >= b.start && x.start <= now);
  if (!r || !b || !free) return { data: { ...d, todos: putTodo(d.todos!, without(t, "done", "run")) }, resumed: false };
  // 끝 예정이 그새 지났으면 startDue가 그 시각에 끝내요
  const blocks = startDue(d.blocks.map((x) => (x === b ? { ...x, end: null, ...(r.until !== undefined ? { until: r.until } : {}) } : x)), now);
  const todos = putTodo(d.todos!, { ...without(t, "done"), run: { id: r.id, cat: r.cat } });
  return { data: { ...d, blocks, todos }, resumed: running(blocks)?.id === r.id };
}

/**
 * 지금 시작: 하던 일은 끝나고, 할 일의 분류로 지금 하는 일을 켜요 (비고 = 제목). 할 일은 오늘로 옮겨져요.
 * 방금 끝낸 기록이 5분 올림으로 지금 조금 뒤에 끝났으면 거기부터 (안 그러면 막 끝낸 짧은 기록이 덮여서 사라져요)
 */
export function startTodo(d: AppData, id: string, now: number): AppData {
  const t = d.todos?.find((x) => x.id === id);
  if (!t?.cat || t.done !== undefined || isDoing(t, d.blocks)) return d;
  const before = startDue(d.blocks, now);
  let from = startBase(before, now);
  if (!running(before)) for (const b of before) if (b.start <= now && b.end! > from && b.end! <= ceilStep(now)) from = b.end!;
  const blocks = startAt(before, t.cat, from, now, t.sub ?? "", t.title).map((b) => {
    // 끝 예정은 앞에 하던 일의 것이라 떼요
    if (b.end !== null || b.until === undefined) return b;
    const { until: _u, ...rest } = b;
    return rest;
  });
  const run = running(blocks);
  if (!run) return d;
  const todos = d.todos!.map((x) => (x.id === id ? { ...toToday(x, keyOf(now)), run: { id: run.id, cat: run.cat } } : x.run ? without(x, "run") : x));
  return { ...d, blocks, todos };
}

const isLevel = (v: unknown): v is Level => LEVELS.some((l) => l.id === v);

/** 서버 문서 · 기기 데이터 → 할 일. 지운 것이거나 모양이 이상하면 null */
export function readTodo(id: string, d: Record<string, unknown>): Todo | null {
  if (d.deleted === true || typeof d.title !== "string" || !d.title) return null;
  const t: Todo = { id, title: d.title, memo: typeof d.memo === "string" ? d.memo : "", at: typeof d.at === "number" ? d.at : 0 };
  if (d.today === true) t.today = true;
  if (t.today && isKey(d.from)) t.from = d.from;
  if (isLevel(d.level)) t.level = d.level;
  else if (d.top === true && t.today) t.level = "high"; // v1.22.121의 "제일 중요"
  if (!t.today && isKey(d.later)) t.later = d.later;
  if (typeof d.cat === "string" && d.cat) {
    t.cat = d.cat;
    if (typeof d.sub === "string" && d.sub) t.sub = d.sub;
  }
  if (typeof d.done === "number") t.done = d.done;
  const run = d.run as { id?: unknown; cat?: unknown; end?: unknown; until?: unknown } | null | undefined;
  if (run && typeof run.id === "string" && typeof run.cat === "string") {
    t.run = { id: run.id, cat: run.cat };
    if (typeof run.end === "number") t.run.end = run.end;
    if (typeof run.until === "number") t.run.until = run.until;
  }
  return t;
}

export const todoToDoc = (t: Todo) => ({
  title: t.title,
  memo: t.memo,
  at: t.at,
  today: !!t.today,
  from: t.from ?? null,
  level: t.level ?? null,
  later: t.later ?? null,
  cat: t.cat ?? null,
  sub: t.sub ?? null,
  done: t.done ?? null,
  run: t.run ? { cat: t.run.cat, id: t.run.id, end: t.run.end ?? null, until: t.run.until ?? null } : null,
  deleted: false
});
// 서버가 run 안의 칸 순서를 바꿔 돌려줘도 같은 걸로 (readTodo · todoToDoc이 늘 같은 순서로 다시 만들어요)
export const sameTodo = (a: Todo, b: Todo) => a === b || JSON.stringify(todoToDoc(a)) === JSON.stringify(todoToDoc(b));
