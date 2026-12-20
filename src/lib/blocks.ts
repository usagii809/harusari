import type { Block, Goal } from "./types";
import { addDays, endOfDay, floorStep, roundStep, startOfDay, startOfWeek, STEP } from "./time";

export const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

/** 진행 중인 칸 (지금 하는 일) */
export const running = (blocks: Block[]) => blocks.find((b) => b.end === null);

/** 칸의 끝 (진행 중이면 지금) */
export const endOf = (b: Block, now: number) => b.end ?? Math.max(b.start, now);

/** t에 끝낸 칸 (끝 예정 until은 진행 중인 칸에만 있어서 같이 떼요, v0.10) */
export function close(b: Block, t: number): Block {
  const { until: _u, ...rest } = b;
  return { ...rest, end: t };
}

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
      if (bs < ns) next.push(close(b, ns));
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
    out = out.map((b) => (b.end === null && b !== keep ? close(b, Math.max(b.start, keep.start)) : b));
  }
  return out.filter((b) => b.end === null || b.end > b.start).sort((a, b) => a.start - b.start);
}

/** 세부를 붙이거나 떼요 (빈 문자열이면 sub 칸을 아예 없애요) */
export const withSub = (b: Block, sub = ""): Block => {
  const { sub: _old, ...rest } = b;
  return sub ? { ...rest, sub } : rest;
};

/** "지금 하는 일"을 바꿔요: 진행 중인 칸을 지금(5분 반올림)에 끝내고 새로 시작 */
export function switchTo(blocks: Block[], cat: string, now: number, memo = ""): Block[] {
  const cur = running(blocks);
  let t = roundStep(now);
  if (cur) {
    if (cur.cat === cat) return blocks;
    // 시작한 지 5분이 안 됐으면 그 칸의 분류만 바꿔요 (잘못 눌렀을 때). 세부는 분류에 딸려서 같이 지워요
    if (t <= cur.start) return blocks.map((b) => (b.id === cur.id ? withSub({ ...b, cat, memo }) : b));
  } else {
    t = floorStep(now);
  }
  const ended = blocks.map((b) => (b.end === null ? close(b, t) : b));
  return place(ended, [{ id: newId(), start: t, end: null, cat, memo }]);
}

/** "지금 / 10분 전 / 30분 전"의 기준 시각: 진행 중인 칸이 있으면 반올림(switchTo와 같게), 없으면 내림 */
export const startBase = (blocks: Block[], now: number) => (running(blocks) ? roundStep(now) : floorStep(now));

/**
 * t부터 cat(세부 sub)을 "지금 하는 일"로 시작해요 (오늘 화면 시작 칩, v0.6.0)
 * - 진행 중인 칸은 t에 끝나요. t가 그 칸 시작보다 앞이거나 같으면 그 칸을 통째로 바꿔요 (잘못 눌렀을 때 · "30분 전부터였어")
 * - 같은 분류 · 같은 세부를 더 앞에서 시작하면 시작만 당겨요 (비고는 그대로)
 * - t 뒤에 있던 다른 칸은 새 기록이 이겨요 (place)
 */
export function startAt(blocks: Block[], cat: string, t: number, sub = "", memo = ""): Block[] {
  const cur = running(blocks);
  if (cur) {
    const same = cur.cat === cat && (cur.sub ?? "") === sub;
    if (same && t >= cur.start) return blocks;
    if (t <= cur.start) {
      const nb = withSub({ ...cur, start: t, cat, memo: cur.cat === cat ? cur.memo : memo }, sub);
      return place(blocks.filter((b) => b.id !== cur.id), [nb]);
    }
  }
  const ended = blocks.map((b) => (b.end === null ? close(b, t) : b));
  return place(ended, [withSub({ id: newId(), start: t, end: null, cat, memo }, sub)]);
}

/** 진행 중인 칸 끝내기 */
export function stopRunning(blocks: Block[], now: number): Block[] {
  return blocks
    .map((b) => (b.end === null ? close(b, Math.max(b.start + STEP, roundStep(now))) : b))
    .filter((b) => b.end === null || b.end > b.start);
}

/** 범위 안에 걸친 칸들 (범위로 잘라서) */
export function clip(blocks: Block[], from: number, to: number, now: number): Block[] {
  return blocks
    .filter((b) => b.start < to && endOf(b, now) > from)
    .map((b) => ({ ...b, start: Math.max(b.start, from), end: b.end === null ? b.end : Math.min(b.end, to) }));
}

/**
 * t가 들어 있는 빈 자리 [앞 기록 끝, 뒤 기록 시작] (v0.7.30). t가 기록 안이면 null.
 * 빠른 입력에서 끌기 · 손잡이 · 휠이 이미 적은 기록을 넘지 못하게 막을 때 써요 (앞뒤가 없으면 ±Infinity)
 */
export function roomAt(blocks: Block[], t: number, now: number): [number, number] | null {
  let lo = -Infinity;
  let hi = Infinity;
  for (const b of blocks) {
    const e = endOf(b, now);
    if (b.start <= t && t < e) return null;
    if (e <= t && e > lo) lo = e;
    if (b.start > t && b.start < hi) hi = b.start;
  }
  return [lo, hi];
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
    if (!b.rating || b.cat === SLEEP) continue; // 수면은 평가에서 빼요 (v0.10.61)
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

/** 범위 안에서 분류별 · 세부별 시간 (ms). 세부 없이 적은 건 빼요 (돌아보기) */
export function subTotals(blocks: Block[], from: number, to: number, now: number): Map<string, Map<string, number>> {
  const m = new Map<string, Map<string, number>>();
  for (const b of clip(blocks, from, to, now)) {
    if (!b.sub) continue;
    const e = Math.min(b.end ?? now, to);
    const inner = m.get(b.cat) ?? new Map<string, number>();
    inner.set(b.sub, (inner.get(b.sub) ?? 0) + Math.max(0, e - b.start));
    m.set(b.cat, inner);
  }
  return m;
}

/**
 * 그 분류에서 자주 · 최근 쓴 비고 칩 (빠른 입력, v0.6.0)
 * 지난 30일 동안 쓴 횟수가 많은 순, 같으면 최근 순. 회사처럼 비고를 하나하나 적는 분류에서 다시 고르기 쉽게
 */
export function catMemos(blocks: Block[], catId: string, now: number, limit = 5): string[] {
  const since = now - 30 * 86_400_000;
  const stat = new Map<string, { n: number; last: number }>();
  for (const b of blocks) {
    if (b.cat !== catId || b.start < since) continue;
    const m = b.memo.trim();
    if (!m) continue;
    const s = stat.get(m) ?? { n: 0, last: 0 };
    stat.set(m, { n: s.n + 1, last: Math.max(s.last, b.start) });
  }
  return [...stat.entries()]
    .sort((a, b) => b[1].n - a[1].n || b[1].last - a[1].last)
    .slice(0, limit)
    .map(([m]) => m);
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

// ── 잘 거예요 · 일어났어요 (v0.9.56, 12/20 탱이) ──

/** 아침(04~12시)에는 수면이 안 켜져 있어도 "일어났어요" (잘 거예요를 깜빡했을 때) */
export const WAKE_FROM = 4;
export const WAKE_TO = 12;
export const SLEEP = "sleep";

/**
 * 아침에 이어 붙일 수 있는 수면: 마지막 기록이 오늘 04시 뒤에 끝난 수면이고 그 뒤로 아무 기록도 없을 때 (v0.10, 탱이 #32)
 * 아침 8시 알림으로 08:00까지 채웠는데 실제로는 08:15에 일어났을 때, 누른 시각까지 늘리려고
 */
export function sleepToExtend(blocks: Block[], now: number): Block | null {
  if (running(blocks)) return null;
  const from = startOfDay(now) + WAKE_FROM * 3_600_000;
  let last: Block | null = null;
  for (const b of blocks) if (b.end !== null && b.start < now && (!last || (b.end as number) > (last.end as number))) last = b;
  if (!last || last.cat !== SLEEP || (last.end as number) <= from || (last.end as number) >= floorStep(now)) return null;
  return last;
}

/**
 * 오늘 화면 맨 위 버튼 하나
 * - "wake": 수면이 지금 하는 일 → 누르면 지금 끝내요
 * - "extend": 아침에 끝난 수면 뒤로 아무 기록이 없어요 → 누르면 그 수면을 지금까지 늘려요 (v0.10)
 * - "pick": 아침인데 수면 기록이 없어요 → 잔 시각을 골라 그때 ~ 지금을 수면으로
 * - "sleep": 그 밖 → 누르면 수면을 지금 하는 일로 시작
 * - null: 아침인데 이미 일어난 기록이 있어요 (아침에 "잘 거예요"는 안 보여요)
 */
export function sleepButton(blocks: Block[], now: number): "wake" | "extend" | "pick" | "sleep" | null {
  if (running(blocks)?.cat === SLEEP) return "wake";
  const h = new Date(now).getHours();
  if (h < WAKE_FROM || h >= WAKE_TO) return "sleep";
  if (sleepToExtend(blocks, now)) return "extend";
  const since = startOfDay(now) + WAKE_FROM * 3_600_000 - 12 * 3_600_000;
  const slept = blocks.some((b) => b.cat === SLEEP && b.end !== null && b.end > since);
  return slept ? null : "pick";
}

/** 일어났어요: 수면이 켜져 있으면 지금(5분 반올림)에 끝내요. 아침에 끝난 수면 뒤가 비어 있으면 지금(5분 내림)까지 늘려요 */
export function wakeUp(blocks: Block[], now: number): Block[] {
  if (running(blocks)?.cat === SLEEP) return stopRunning(blocks, now);
  const s = sleepToExtend(blocks, now);
  return s ? place(blocks, [{ ...s, end: floorStep(now) }]) : blocks;
}

/** 잔 시각 고르기의 범위: 전날 18:00 ~ 지금 5분 전 */
export function sleepRange(now: number): [number, number] {
  return [startOfDay(now) - 6 * 3_600_000, Math.max(startOfDay(now) - 6 * 3_600_000, floorStep(now) - STEP)];
}

/** 잔 시각 기본값: 오늘 04시 전 마지막으로 끝난 기록 끝, 없으면 전날 23:30 */
export function sleepGuess(blocks: Block[], now: number): number {
  const [lo, hi] = sleepRange(now);
  const cut = startOfDay(now) + WAKE_FROM * 3_600_000;
  let t = -Infinity;
  for (const b of blocks) if (b.end !== null && b.end <= cut && b.end > t) t = b.end;
  if (t < lo) t = startOfDay(now) - 30 * 60_000;
  return Math.max(lo, Math.min(hi, floorStep(t)));
}

/**
 * 깜빡하고 잔 날 아침 "일어났어요": from(잔 시각) ~ 지금의 빈 칸을 수면으로 채워요.
 * 그 전에 켜둔 지금 하는 일(밤에 켜두고 잔 휴식 같은)은 from에 끝내요. 아침에 켠 일은 그대로
 */
export function sleptFrom(blocks: Block[], from: number, now: number): Block[] {
  const cur = running(blocks);
  const b = cur && cur.start < from ? blocks.map((x) => (x.id === cur.id ? { ...x, end: from } : x)) : blocks;
  return fillGaps(b, from, floorStep(now), SLEEP, now);
}
