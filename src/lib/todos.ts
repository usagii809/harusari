import { ceilStep, roundStep, startOfDay, STEP } from "./time";
import { close, running, startAt, startBase, startDue } from "./blocks";
import { isKey } from "./plans";
import type { AppData, Block, Todo } from "./types";

// 할 일 계산 (v1.22.121, 12/28 탱이). 화면은 screens/Todos.tsx · 오늘 화면의 TodoCard
// 시간을 안 정한 일이에요. 시각이 있는 건 일정(plans), 한 일은 기록(blocks)

export type Place = "today" | "inbox" | "later";

/** 어디에 보이는지. 다시 볼 날이 되면 저절로 수집함이에요 */
export const placeOf = (t: Todo, todayKey: string): Place => (t.today ? "today" : t.later && t.later > todayKey ? "later" : "inbox");

export interface Lists {
  /** 오늘 남은 일: 제일 중요한 것 먼저 */
  today: Todo[];
  /** 오늘 끝낸 일 (어디 있었든), 늦게 끝낸 것부터 */
  done: Todo[];
  /** 수집함: 다시 볼 날이 된 것 먼저, 그다음 새로 적은 것부터 */
  inbox: Todo[];
  /** 나중에 다시 보기: 가까운 날부터 */
  later: Todo[];
}

/** 화면에 보일 목록. 지난 날에 끝낸 건 안 보여요 (데이터에는 남아요) */
export function listsOf(todos: Todo[], now: number, todayKey: string): Lists {
  const out: Lists = { today: [], done: [], inbox: [], later: [] };
  const day = startOfDay(now);
  for (const t of todos) {
    if (t.done !== undefined) { if (t.done >= day) out.done.push(t); }
    else out[placeOf(t, todayKey)].push(t);
  }
  out.today.sort((a, b) => Number(!!b.top) - Number(!!a.top) || a.at - b.at);
  out.done.sort((a, b) => (b.done ?? 0) - (a.done ?? 0));
  out.inbox.sort((a, b) => Number(!!b.later) - Number(!!a.later) || b.at - a.at);
  out.later.sort((a, b) => (a.later! < b.later! ? -1 : a.later! > b.later! ? 1 : a.at - b.at));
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

/** 저장: "제일 중요"는 오늘 할 일 중 하나만 */
export function putTodo(todos: Todo[], t: Todo): Todo[] {
  const x = t.top && !t.today ? without(t, "top") : t;
  const rest = x.top ? todos.map((y) => (y.top && y.id !== x.id ? without(y, "top") : y)) : todos;
  return rest.some((y) => y.id === x.id) ? rest.map((y) => (y.id === x.id ? x : y)) : [...rest, x];
}

function without(t: Todo, ...keys: ("top" | "later" | "done" | "run" | "today")[]): Todo {
  const x = { ...t };
  for (const k of keys) delete x[k];
  return x;
}

export const toToday = (t: Todo): Todo => ({ ...without(t, "later"), today: true });

/** 수집함의 동그라미 · 완료: 하던 기록이 이 할 일이면 같이 끝나요 */
export function finishTodo(d: AppData, id: string, now: number): AppData {
  const t = d.todos?.find((x) => x.id === id);
  if (!t || t.done !== undefined) return d;
  const blocks = isDoing(t, d.blocks) ? stopNow(d.blocks, now) : d.blocks;
  return { ...d, blocks, todos: d.todos!.map((x) => (x.id === id ? { ...without(x, "run", "top"), done: now } : x)) };
}

/** 지금 하는 일 끝내기 (5분 반올림, 적어도 5분). 바로 뒤에 미리 적은 기록이 있으면 그 시작까지만 */
function stopNow(blocks: Block[], now: number): Block[] {
  const cur = running(blocks);
  if (!cur) return blocks;
  const next = blocks.reduce((m, b) => (b.start > cur.start && b.start < m ? b.start : m), Infinity);
  return blocks.map((b) => (b === cur ? close(b, Math.min(next, Math.max(b.start + STEP, roundStep(now)))) : b));
}

/** 잘못 눌렀을 때: 다시 할 일로. 끝낸 기록은 그대로예요 */
export const reopenTodo = (d: AppData, id: string): AppData => ({ ...d, todos: (d.todos ?? []).map((x) => (x.id === id ? without(x, "done") : x)) });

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
  const todos = d.todos!.map((x) => (x.id === id ? { ...toToday(x), run: { id: run.id, cat: run.cat } } : x.run ? without(x, "run") : x));
  return { ...d, blocks, todos };
}

/** 서버 문서 · 기기 데이터 → 할 일. 지운 것이거나 모양이 이상하면 null */
export function readTodo(id: string, d: Record<string, unknown>): Todo | null {
  if (d.deleted === true || typeof d.title !== "string" || !d.title) return null;
  const t: Todo = { id, title: d.title, memo: typeof d.memo === "string" ? d.memo : "", at: typeof d.at === "number" ? d.at : 0 };
  if (d.today === true) t.today = true;
  if (d.top === true && t.today) t.top = true;
  if (!t.today && isKey(d.later)) t.later = d.later;
  if (typeof d.cat === "string" && d.cat) {
    t.cat = d.cat;
    if (typeof d.sub === "string" && d.sub) t.sub = d.sub;
  }
  if (typeof d.done === "number") t.done = d.done;
  const run = d.run as { id?: unknown; cat?: unknown } | null | undefined;
  if (run && typeof run.id === "string" && typeof run.cat === "string") t.run = { id: run.id, cat: run.cat };
  return t;
}

export const todoToDoc = (t: Todo) => ({
  title: t.title,
  memo: t.memo,
  at: t.at,
  today: !!t.today,
  top: !!t.top,
  later: t.later ?? null,
  cat: t.cat ?? null,
  sub: t.sub ?? null,
  done: t.done ?? null,
  run: t.run ? { cat: t.run.cat, id: t.run.id } : null,
  deleted: false
});
// 서버가 run 안의 칸 순서를 바꿔 돌려줘도 같은 걸로 (readTodo · todoToDoc이 늘 같은 순서로 다시 만들어요)
export const sameTodo = (a: Todo, b: Todo) => a === b || JSON.stringify(todoToDoc(a)) === JSON.stringify(todoToDoc(b));
