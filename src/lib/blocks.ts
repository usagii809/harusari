import type { Block, Goal } from "./types";
import { addDays, endOfDay, floorStep, roundStep, startOfDay, startOfWeek, STEP } from "./time";

export const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

/** 진행 중인 칸 (지금 하는 일) */
export const running = (blocks: Block[]) => blocks.find((b) => b.end === null);

/** 칸의 끝 (진행 중이면 지금) */
export const endOf = (b: Block, now: number) => b.end ?? Math.max(b.start, now);

/**
 * 새 칸을 넣어요. 겹치는 기존 칸은 그 부분만 잘라내요 (앞뒤로 남는 건 그대로).
 * 진행 중인 칸이 새 칸과 겹치면: 새 칸 끝부터 다시 시작해요 (새 칸이 진행 중 칸을 덮으면 진행 중 칸이 새 칸 뒤로 밀려요).
 */
export function place(blocks: Block[], add: Block[]): Block[] {
  let out = blocks.slice();
  for (const nb of add) {
    const ns = nb.start;
    const ne = nb.end ?? Infinity;
    const next: Block[] = [];
    for (const b of out) {
      if (b.id === nb.id) continue;
      const bs = b.start;
      const be = b.end ?? Infinity;
      if (be <= ns || bs >= ne) { next.push(b); continue; }
      // 겹침: 앞부분
      if (bs < ns) next.push({ ...b, end: ns });
      // 뒷부분
      if (be > ne) next.push({ ...b, id: bs < ns ? newId() : b.id, start: ne });
    }
    next.push(nb);
    out = next;
  }
  // 진행 중인 칸은 하나만: 새로 넣은 진행 중 칸이 있으면 나머지는 그 시작에서 끝내요
  const runs = out.filter((b) => b.end === null);
  if (runs.length > 1) {
    const keep = runs.reduce((a, b) => (b.start > a.start ? b : a));
    out = out.map((b) => (b.end === null && b !== keep ? { ...b, end: Math.max(b.start, keep.start) } : b));
  }
  return out.filter((b) => b.end === null || b.end > b.start).sort((a, b) => a.start - b.start);
}

/** "지금 하는 일"을 바꿔요: 진행 중인 칸을 지금(10분 반올림)에 끝내고 새로 시작 */
export function switchTo(blocks: Block[], cat: string, now: number, memo = ""): Block[] {
  const cur = running(blocks);
  let t = roundStep(now);
  if (cur) {
    if (cur.cat === cat) return blocks;
    // 시작한 지 10분이 안 됐으면 그 칸의 분류만 바꿔요 (잘못 눌렀을 때)
    if (t <= cur.start) return blocks.map((b) => (b.id === cur.id ? { ...b, cat, memo } : b));
  } else {
    t = floorStep(now);
  }
  const ended = blocks.map((b) => (b.end === null ? { ...b, end: t } : b));
  return place(ended, [{ id: newId(), start: t, end: null, cat, memo }]);
}

/** 진행 중인 칸 끝내기 */
export function stopRunning(blocks: Block[], now: number): Block[] {
  return blocks
    .map((b) => (b.end === null ? { ...b, end: Math.max(b.start + STEP, roundStep(now)) } : b))
    .filter((b) => b.end === null || b.end > b.start);
}

/** 범위 안에 걸친 칸들 (범위로 잘라서) */
export function clip(blocks: Block[], from: number, to: number, now: number): Block[] {
  return blocks
    .filter((b) => b.start < to && endOf(b, now) > from)
    .map((b) => ({ ...b, start: Math.max(b.start, from), end: b.end === null ? b.end : Math.min(b.end, to) }));
}

/** from ~ to 사이 빈 칸들 (지금 이후는 빼요). 지금 하는 일은 지금까지 채운 걸로 봐요 */
export function gapsIn(blocks: Block[], from: number, to: number, now: number): [number, number][] {
  const end = Math.min(to, Math.max(from, floorStep(now)));
  const out: [number, number][] = [];
  let t = from;
  for (const b of clip(blocks, from, end, now).sort((a, c) => a.start - c.start)) {
    if (b.start > t) out.push([t, Math.min(b.start, end)]);
    t = Math.max(t, Math.min(b.end ?? now, end));
  }
  if (t < end) out.push([t, end]);
  return out.filter(([s, e]) => e > s);
}

/** 빈 칸만 그 분류로 채워요 (이미 적은 칸은 그대로). 아침 8시 "밤사이 수면으로 채울까요?" 알림에서 써요 */
export function fillGaps(blocks: Block[], from: number, to: number, cat: string, now: number): Block[] {
  const gaps = gapsIn(blocks, from, to, now);
  if (!gaps.length) return blocks;
  return place(blocks, gaps.map(([start, end]) => ({ id: newId(), start, end, cat, memo: "" })));
}

export interface Slot { kind: "block"; block: Block; start: number; end: number }
export interface Gap { kind: "gap"; start: number; end: number }

/** 하루 타임라인: 칸과 빈 시간 (지금 이후는 빼요) */
export function dayTimeline(blocks: Block[], day: number, now: number): (Slot | Gap)[] {
  const ds = startOfDay(day);
  const de = Math.min(endOfDay(day), now >= ds ? Math.max(ds, floorStep(now)) : ds);
  const items: (Slot | Gap)[] = [];
  let t = ds;
  for (const b of clip(blocks, ds, endOfDay(day), now)) {
    const e = b.end === null ? Math.max(b.start, now) : b.end;
    if (b.start > t && t < de) items.push({ kind: "gap", start: t, end: Math.min(b.start, de) });
    items.push({ kind: "block", block: b, start: b.start, end: e });
    t = Math.max(t, e);
  }
  if (t < de) items.push({ kind: "gap", start: t, end: de });
  return items;
}

/** 범위 안에서 분류별 시간 (ms) */
export function totals(blocks: Block[], from: number, to: number, now: number): Map<string, number> {
  const m = new Map<string, number>();
  for (const b of clip(blocks, from, to, now)) {
    const e = Math.min(b.end ?? now, to);
    m.set(b.cat, (m.get(b.cat) ?? 0) + Math.max(0, e - b.start));
  }
  return m;
}

/** 범위 안에서 평가별 시간 (ms) */
export function ratingTotals(blocks: Block[], from: number, to: number, now: number): Map<string, number> {
  const m = new Map<string, number>();
  for (const b of clip(blocks, from, to, now)) {
    if (!b.rating) continue;
    const e = Math.min(b.end ?? now, to);
    m.set(b.rating, (m.get(b.rating) ?? 0) + Math.max(0, e - b.start));
  }
  return m;
}

export interface GoalProgress { done: number; target: number; unit: "min" | "count"; days: boolean[] }

/** 목표 진행: 오늘(하루 목표) 또는 이번 주(주 목표) */
export function goalProgress(g: Goal, blocks: Block[], now: number): GoalProgress {
  const ws = startOfWeek(now);
  const days: boolean[] = [];
  const dayMin: number[] = [];
  for (let i = 0; i < 7; i++) {
    const s = addDays(ws, i);
    const ms = totals(blocks, s, addDays(s, 1), now).get(g.cat) ?? 0;
    dayMin.push(ms / 60_000);
    days.push(g.kind === "day" ? ms / 60_000 >= (g.minutes ?? 0) : ms > 0);
  }
  if (g.kind === "day") {
    let idx = 0;
    while (idx < 6 && addDays(ws, idx + 1) <= startOfDay(now)) idx++;
    return { done: Math.round(dayMin[idx]), target: g.minutes ?? 0, unit: "min", days };
  }
  if (g.kind === "weekMinutes") {
    return { done: Math.round(dayMin.reduce((a, b) => a + b, 0)), target: g.minutes ?? 0, unit: "min", days };
  }
  return { done: days.filter(Boolean).length, target: g.count ?? 0, unit: "count", days };
}

/** 최근에 자주 쓴 분류 순서 (지난 14일 시간 합) */
export function frequentCats(blocks: Block[], now: number, all: string[]): string[] {
  const t = totals(blocks, now - 14 * 86_400_000, now, now);
  return all.slice().sort((a, b) => (t.get(b) ?? 0) - (t.get(a) ?? 0));
}

/** 같은 분류에서 최근에 쓴 비고 (자동완성) */
export function recentMemos(blocks: Block[], text: string, limit = 4): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const q = text.trim();
  for (const b of blocks.slice().sort((a, b) => b.start - a.start)) {
    const m = b.memo.trim();
    if (!m || seen.has(m)) continue;
    if (q && (!m.includes(q) || m === q)) continue;
    seen.add(m);
    out.push(m);
    if (out.length >= limit) break;
  }
  return out;
}
