import type { Block, Goal } from "./types";
import { addDays, ceilStep, endOfDay, floorStep, HOUR, NEXT, roundStep, startOfDay, startOfWeek, STEP } from "./time";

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
 * 칸이 차지하는 끝 (v0.10.65). 진행 중이면 지금 · 끝 예정(until) 중 늦은 쪽 (5분 올림).
 * 지금 뒤에 미리 적은 기록이 있어서, 진행 중인 칸을 "끝없이"로 보면 뒤 기록까지 덮어요
 */
const reach = (b: Block, now: number) => b.end ?? ceilStep(Math.max(b.start + STEP, now, b.until ?? 0));

/**
 * 새 칸을 넣어요. 겹치는 기존 칸은 그 부분만 잘라내요 (앞뒤로 남는 건 그대로).
 * 진행 중인 칸 가운데를 지난 시간으로 덮으면: 새 칸 끝부터 다시 이어져요.
 * 지금 뒤에 미리 적은 기록은 진행 중인 칸을 새로 넣어도 그대로 남아요 (v0.10.65)
 */
export function place(blocks: Block[], add: Block[], now: number): Block[] {
  let out = blocks.slice();
  for (const nb of add) {
    const ns = nb.start;
    const ne = reach(nb, now);
    const next: Block[] = [];
    for (const b of out) {
      if (b.id === nb.id) continue;
      const bs = b.start;
      const be = reach(b, now);
      if (be <= ns || bs >= ne) { next.push(b); continue; }
      // 지금 하는 일의 끝 예정 쪽만 겹치면 끝 예정만 당겨요
      if (b.end === null && bs < ns && ns > now) { next.push({ ...b, until: ns }); continue; }
      // 겹침: 앞부분
      if (bs < ns) next.push(close(b, ns));
      // 뒷부분 (진행 중인 칸은 새 칸이 지금까지 안 닿았을 때만 이어져요)
      if (b.end === null ? nb.end !== null && ne <= now : be > ne) next.push({ ...b, id: bs < ns ? newId() : b.id, start: ne });
    }
    next.push(nb);
    out = next;
  }
  // 진행 중인 칸은 하나만: 새로 넣은 진행 중 칸이 있으면 나머지는 그 시작에서 끝내요
  out = fixRunning(out);
  return out.filter((b) => b.end === null || b.end > b.start).sort((a, b) => a.start - b.start);
}

/**
 * 지금(now)에 맞춰 정리해요 (v0.10.65, 미리 적은 기록이 생겨서). 바뀐 게 없으면 같은 배열
 * - 지금 하는 일은 끝 예정이 지났거나 그 뒤에 적어둔 기록이 시작됐으면 그때 끝나요
 * - 시작 시각이 된 미리 적은 기록은 지금 하는 일 + 끝 예정으로 (위젯 · 끝 알림 · 바꾸기가 그대로 되게)
 *   끝이 이번 5분 칸이면 그냥 둬요 (방금 끝낸 일이 5분 올림으로 끝나서, 다시 켜지지 않게)
 * - 지금 하는 일 시작을 넘어가는 앞 기록은 그 시작까지만 (위젯에서 바꿨을 때)
 * 위젯(widget/harusari.js)의 startDue와 같은 규칙이에요
 */
export function startDue(blocks: Block[], now: number): Block[] {
  let bs = blocks;
  const cur = running(bs);
  if (cur) {
    let t = cur.until !== undefined && cur.until <= now ? cur.until : Infinity;
    for (const b of bs) if (b.end !== null && b.start > cur.start && b.start <= now && b.start < t) t = b.start;
    if (t !== Infinity) bs = bs.map((b) => (b === cur ? close(b, Math.max(b.start + STEP, t)) : b));
  }
  if (!running(bs)) bs = startBed(bs, now);
  if (!running(bs)) {
    let on: Block | null = null;
    for (const b of bs) if (b.start <= now && (b.end as number) > ceilStep(now) && (!on || b.start > on.start)) on = b;
    if (on) {
      const o = on;
      bs = bs.map((b) => (b === o ? { ...b, end: null, until: b.end as number } : b));
    }
  }
  const run = running(bs);
  if (run && bs.some((b) => b.end !== null && b.start <= run.start && b.end > run.start)) {
    bs = bs
      .map((b) => (b.end !== null && b.start <= run.start && b.end > run.start ? close(b, run.start) : b))
      .filter((b) => b.end === null || b.end > b.start);
  }
  return bs;
}

/**
 * 잘 거예요에서 고른 잠 (id가 bed-, 끝이 그날 24:00)은 그 시각이 되면 끝 예정 없이 수면 중이 돼요 (v0.14, 12/24 탱이).
 * 자정에 끊기지 않고 일어났어요까지 이어져요. 그 뒤에 적은 기록이 있으면 거기까지. 14시간이 지나면 건드리지 않아요
 * 끝을 끌어 줄인 잠은 여느 기록처럼 그 시각에 끝나요
 */
function startBed(blocks: Block[], now: number): Block[] {
  const bed = blocks.find((b) => isBed(b) && b.end === endOfDay(b.start) && b.start <= now && now - b.start < 14 * HOUR);
  if (!bed) return blocks;
  const next = blocks.reduce((m, b) => (b !== bed && b.start >= (bed.end as number) && b.start <= now && b.start < m ? b.start : m), Infinity);
  if (next === bed.end) return blocks;
  return blocks.map((b) => (b === bed ? { ...b, end: next === Infinity ? null : next } : b));
}

const BED = "bed-";
export const isBed = (b: Block) => b.cat === SLEEP && b.id.startsWith(BED);

/** 미리 정해둔 잘 시각을 빼요 (다시 정할 때). 그 시각에 맞춰 둔 지금 하는 일의 끝 예정도 같이 */
export function dropBed(blocks: Block[], now: number): Block[] {
  const old = blocks.filter((b) => isBed(b) && b.start > now);
  if (!old.length) return blocks;
  return blocks
    .filter((b) => !old.includes(b))
    .map((b) => {
      if (b.end !== null || !old.some((o) => o.start === b.until)) return b;
      const { until: _u, ...rest } = b;
      return rest;
    });
}

/**
 * from부터 잘 거예요: 그날 24:00까지 적어두고, 시작하면 startBed가 수면 중으로 바꿔요.
 * 그 뒤에 미리 적어둔 기록이 있으면 거기까지만 (자정 뒤에 고르면 24:00까지가 거의 하루라, 낮 기록을 덮어쓰지 않게, v1.20.115)
 */
export function bedAt(blocks: Block[], from: number, now: number): Block[] {
  const bs = dropBed(blocks, now);
  const end = bs.reduce((m, b) => (b.start > from && b.start < m ? b.start : m), endOfDay(from));
  return place(bs, [{ id: BED + newId(), start: from, end, cat: SLEEP, memo: "" }], now);
}

/** 아직 안 온 잘 시각 (끝은 정해지지 않았어요. 24:00은 자리만 잡아둔 거라 화면에 안 보여요) */
export const bedAhead = (b: Block, now: number) => isBed(b) && b.start > now && b.end === endOfDay(b.start);

/** from ~ to에서 아무 기록도 없는 곳 (지금 뒤도, v0.10.65). 지금 하는 일은 끝 예정까지 채운 걸로 */
export function freeIn(blocks: Block[], from: number, to: number, now: number): [number, number][] {
  const out: [number, number][] = [];
  let t = from;
  for (const b of blocks.filter((x) => x.start < to && reach(x, now) > from).sort((a, c) => a.start - c.start)) {
    if (b.start > t) out.push([t, b.start]);
    t = Math.max(t, reach(b, now));
  }
  if (t < to) out.push([t, to]);
  return out;
}

/**
 * from ~ to에서 이미 적은 기록과 안 겹치는 가장 긴 자리 (v1.20.118). 안 겹치면 [from, to] 그대로, 자리가 없으면 null.
 * 지금 하는 일 안에서 시작해 지금을 넘기는 칸은 "바꾸기"라 겹친 걸로 안 봐요 (startAt이 앞 칸을 그때 끝내요)
 */
export function freePart(blocks: Block[], from: number, to: number, now: number): [number, number] | null {
  const busy = blocks.filter((b) => !(b.end === null && b.start <= from && from <= ceilStep(now) && to > floorStep(now)));
  return freeIn(busy, from, to, now)
    .filter(([s, e]) => e - s >= Math.min(STEP, to - from))
    .reduce<[number, number] | null>((m, g) => (!m || g[1] - g[0] > m[1] - m[0] ? g : m), null);
}

/** 세부를 붙이거나 떼요 (빈 문자열이면 sub 칸을 아예 없애요) */
export const withSub = (b: Block, sub = ""): Block => {
  const { sub: _old, ...rest } = b;
  return sub ? { ...rest, sub } : rest;
};

/** 다른 분류로 바꾸면 앞 분류에 준 평가는 떼요 (진행 중에도 평가할 수 있어서, v0.12) */
const unrated = ({ rating: _r, ...b }: Block): Block => b;

/** "지금 하는 일"을 바꿔요: 진행 중인 칸을 지금(5분 반올림)에 끝내고 새로 시작 */
export function switchTo(blocks: Block[], cat: string, now: number, memo = ""): Block[] {
  const cur = running(blocks);
  let t = roundStep(now);
  if (cur) {
    if (cur.cat === cat) return blocks;
    // 시작한 지 5분이 안 됐으면 그 칸의 분류만 바꿔요 (잘못 눌렀을 때). 세부는 분류에 딸려서 같이 지워요
    if (t <= cur.start) return blocks.map((b) => (b.id === cur.id ? withSub({ ...unrated(b), cat, memo }) : b));
  } else {
    t = floorStep(now);
  }
  const ended = blocks.map((b) => (b.end === null ? close(b, t) : b));
  return place(ended, [{ id: newId(), start: t, end: null, cat, memo }], now);
}

/** "지금 / 10분 전 / 30분 전"의 기준 시각: 진행 중인 칸이 있으면 반올림(switchTo와 같게), 없으면 내림 */
export const startBase = (blocks: Block[], now: number) => (running(blocks) ? roundStep(now) : floorStep(now));

/**
 * t부터 cat(세부 sub)을 "지금 하는 일"로 시작해요 (오늘 화면 시작 칩, v0.6.0)
 * - 진행 중인 칸은 t에 끝나요. t가 그 칸 시작보다 앞이거나 같으면 그 칸을 통째로 바꿔요 (잘못 눌렀을 때 · "30분 전부터였어")
 * - 같은 분류 · 같은 세부를 더 앞에서 시작하면 시작만 당겨요. 비고는 새로 적었으면 그것, 비웠으면 그대로
 * - 같은 분류 · 같은 세부여도 비고를 다르게 적었으면 t에서 새 칸으로 나눠요 (v0.12.91, 적은 비고가 조용히 사라지던 문제)
 * - t ~ 지금 사이에 있던 다른 칸은 새 기록이 이겨요 (place). 지금 뒤에 미리 적은 기록은 그대로
 */
export function startAt(blocks: Block[], cat: string, t: number, now: number, sub = "", memo = ""): Block[] {
  const cur = running(blocks);
  if (cur) {
    const same = cur.cat === cat && (cur.sub ?? "") === sub;
    if (same && t >= cur.start && (!memo || memo === cur.memo)) return blocks;
    if (t <= cur.start) {
      const nb = withSub({ ...(cur.cat === cat ? cur : unrated(cur)), start: t, cat, memo: cur.cat === cat ? memo || cur.memo : memo }, sub);
      return place(blocks.filter((b) => b.id !== cur.id), [nb], now);
    }
  }
  const ended = blocks.map((b) => (b.end === null ? close(b, t) : b));
  return place(ended, [withSub({ id: newId(), start: t, end: null, cat, memo }, sub)], now);
}

/**
 * "지금 하는 일"이 둘 이상이면 (폰과 노트북에서 따로 시작했을 때)
 * 가장 늦게 시작한 것만 남기고 나머지는 그 시각에 끝내요. 고칠 게 없으면 같은 배열.
 */
export function fixRunning(blocks: Block[]): Block[] {
  const runs = blocks.filter((b) => b.end === null);
  if (runs.length < 2) return blocks;
  const keep = runs.reduce((a, b) => (b.start > a.start ? b : a));
  return blocks
    .map((b) => (b.end !== null || b === keep ? b : close(b, Math.max(b.start, keep.start))))
    .filter((b) => b.end === null || b.end > b.start);
}

/**
 * 되돌리기: before → after에서 바뀐 칸만 before로 돌려놔요 (v0.12.91).
 * 목록을 통째로 되돌리면 그 몇 초 사이 다른 기기에서 온 기록까지 지워져서요. 그새 또 바뀐 칸은 안 건드려요
 */
export function undoChange(now: Block[], before: Block[], after: Block[]): Block[] {
  const old = new Map(before.map((b) => [b.id, b]));
  const made = new Map(after.map((b) => [b.id, b]));
  const cur = new Map(now.map((b) => [b.id, b]));
  for (const id of new Set([...old.keys(), ...made.keys()])) {
    const [a, b] = [old.get(id), made.get(id)];
    if (a === b || cur.get(id) !== b) continue;
    if (a) cur.set(id, a);
    else cur.delete(id);
  }
  return fixRunning([...cur.values()].sort((a, b) => a.start - b.start));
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
    const e = b.end === null ? Math.max(endOf(b, now), b.until ?? 0) : b.end; // 끝 예정까지 막아요 (v0.10.65)
    if (b.start <= t && t < e) return null;
    if (e <= t && e > lo) lo = e;
    if (b.start > t && b.start < hi) hi = b.start;
  }
  return [lo, hi];
}

/**
 * 빠른 입력에서 지금 선 바로 아래(다음 5분 칸 + 10분까지)를 골랐으면 "지금부터"로 봐요 (v0.12.78, 12/23 탱이).
 * 5분 한 줄이 6px라 손가락으로 지금 칸을 딱 집기 어려워서, 12:15에 새로 적으려 해도 12:20부터 잡혔어요.
 * 지금부터 시작할 수 없으면 null: 끝 예정이 있거나 이번 칸에 막 시작한 지금 하는 일, 그 사이에 이미 적은 기록
 */
export function nearNow(blocks: Block[], t: number, now: number): number | null {
  if (t < floorStep(now) || t >= ceilStep(now) + 2 * STEP) return null;
  const s = startBase(blocks, now);
  const blocked = blocks.some((b) =>
    b.end === null ? (b.until ?? 0) > now || b.start >= s : b.end > s && b.start <= Math.max(s, t)
  );
  return blocked ? null : s;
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
  return place(blocks, gaps.map(([start, end]) => ({ id: newId(), start, end, cat, memo: "" })), now);
}

export interface Slot { kind: "block"; block: Block; start: number; end: number }
export interface Gap { kind: "gap"; start: number; end: number }

/** 하루 타임라인: 칸과 빈 시간. 빈 시간은 지금까지만, 미리 적은 기록은 지금 뒤에도 나와요 (v0.10.65) */
export function dayTimeline(blocks: Block[], day: number, now: number): (Slot | Gap)[] {
  const ds = startOfDay(day);
  const de = Math.min(endOfDay(day), now >= ds ? Math.max(ds, floorStep(now)) : ds);
  const items: (Slot | Gap)[] = [];
  let t = ds;
  for (const b of clip(blocks, ds, endOfDay(day), now)) {
    const e = Math.min(b.end === null ? Math.max(b.start, now) : b.end, endOfDay(day)); // 지난 날은 그날 끝까지만 (v0.11)
    if (b.start > t && t < de) items.push({ kind: "gap", start: t, end: Math.min(b.start, de) });
    items.push({ kind: "block", block: b, start: b.start, end: e });
    t = Math.max(t, e);
  }
  if (t < de) items.push({ kind: "gap", start: t, end: de });
  return items;
}

/** 범위 안에서 분류별 시간 (ms). 합계는 다 지금까지만 세요: 지금 뒤에 미리 적은 기록은 시간이 되면 들어가요 (v0.10.65) */
export function totals(blocks: Block[], from: number, to: number, now: number): Map<string, number> {
  to = Math.min(to, now);
  const m = new Map<string, number>();
  for (const b of clip(blocks, from, to, now)) {
    const e = Math.min(b.end ?? now, to);
    m.set(b.cat, (m.get(b.cat) ?? 0) + Math.max(0, e - b.start));
  }
  return m;
}

/** 범위 안에서 평가별 시간 (ms, 지금까지만) */
export function ratingTotals(blocks: Block[], from: number, to: number, now: number): Map<string, number> {
  to = Math.min(to, now);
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
  to = Math.min(to, now);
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
export const memoKey = (catId: string, memo: string) => `${catId}\n${memo.trim()}`;

export function catMemos(blocks: Block[], catId: string, now: number, hidden: string[] = [], limit = 5): string[] {
  const off = new Set(hidden);
  const since = now - 30 * 86_400_000;
  const stat = new Map<string, { n: number; last: number }>();
  for (const b of blocks) {
    if (b.cat !== catId || b.start < since) continue;
    const m = b.memo.trim();
    if (!m || off.has(memoKey(catId, m))) continue;
    const s = stat.get(m) ?? { n: 0, last: 0 };
    stat.set(m, { n: s.n + 1, last: Math.max(s.last, b.start) });
  }
  return [...stat.entries()]
    .sort((a, b) => b[1].n - a[1].n || b[1].last - a[1].last)
    .slice(0, limit)
    .map(([m]) => m);
}

// ── 취침 · 기상 (v0.9.56, 12/20 탱이. v1.20.115까지 버튼 이름은 "잘 거예요 · 일어났어요") ──

/** 아침(04~12시)에는 수면이 안 켜져 있어도 "일어났어요" (잘 거예요를 깜빡했을 때) */
export const WAKE_FROM = 4;
export const WAKE_TO = 12;
/** 취침 버튼은 저녁 이 시각부터 새벽 04시까지만 (낮에는 안 보여요, v1.20.116) */
export const BED_FROM = 20;
export const SLEEP = "sleep";

/** 오늘 새벽 04시 (밤 기록과 아침 기록을 나누는 시각) */
const dawn = (now: number) => startOfDay(now) + WAKE_FROM * 3_600_000;

/**
 * 오늘 화면 맨 위 버튼 하나
 * - "wake": 수면이 지금 하는 일 → 누르면 지금 끝내요
 * - "pick": 아침인데 간밤 수면 기록이 없어요 → 잔 시각을 골라 수면으로
 * - "sleep": 저녁 20시 ~ 새벽 04시 → 누르면 잘 시각을 골라요
 * - null: 낮 (12 ~ 20시), 또는 아침인데 오늘 끝난 수면이 있어요 = 이미 일어났어요. 저장된 기상 시각은 버튼으로 다시 안 바뀌어요 (v0.12.79)
 *   어제 저녁에 끝난 낮잠은 간밤 수면으로 안 쳐요 (0시 뒤에 끝난 것만)
 */
export function sleepButton(blocks: Block[], now: number): "wake" | "pick" | "sleep" | null {
  if (running(blocks)?.cat === SLEEP) return "wake";
  const h = new Date(now).getHours();
  if (h < WAKE_FROM || h >= BED_FROM) return "sleep";
  if (h >= WAKE_TO) return null;
  const today = startOfDay(now);
  return blocks.some((b) => b.cat === SLEEP && b.end !== null && b.end > today && b.start < now) ? null : "pick";
}

/** 일어났어요: 켜져 있는 수면을 지금(5분 반올림)에 끝내요. 이미 끝난 수면은 안 건드려요 */
export function wakeUp(blocks: Block[], now: number): Block[] {
  return running(blocks)?.cat === SLEEP ? stopRunning(blocks, now) : blocks;
}

/** 잔 시각 고르기의 범위: 전날 18:00 ~ 지금 5분 전 */
export function sleepRange(now: number): [number, number] {
  return [startOfDay(now) - 6 * 3_600_000, Math.max(startOfDay(now) - 6 * 3_600_000, floorStep(now) - STEP)];
}

/** 잔 시각 기본값: 오늘 04시 전 마지막으로 끝난 기록 끝, 없으면 전날 23:30. 밤에 켜둔 일이 있으면 그 시작보다는 뒤로 */
export function sleepGuess(blocks: Block[], now: number): number {
  const [lo, hi] = sleepRange(now);
  const cut = dawn(now);
  let t = -Infinity;
  for (const b of blocks) if (b.end !== null && b.end <= cut && b.end > t) t = b.end;
  if (t < lo) t = startOfDay(now) - 30 * 60_000;
  const cur = running(blocks);
  if (cur && cur.start < cut) t = Math.max(t, cur.start + STEP);
  return Math.max(lo, Math.min(hi, floorStep(t)));
}

/** 깜빡하고 잔 날 일어난 시각: 잔 뒤 아침(04시~)에 처음 적은 기록의 시작, 없으면 지금(5분 내림) (v0.12.79) */
export function wokeAt(blocks: Block[], from: number, now: number): number {
  const lo = Math.max(from, dawn(now));
  return blocks.reduce((m, b) => (b.start >= lo && b.start < m ? b.start : m), floorStep(now));
}

/**
 * 깜빡하고 잔 날 아침 "일어났어요": from(잔 시각) ~ 일어난 시각(wokeAt)의 빈 칸을 수면으로 채워요.
 * 그 전에 켜둔 지금 하는 일(밤에 켜두고 잔 휴식 같은)은 from에 끝내요. 아침에 적은 기록과 그 뒤 빈 시간은 그대로
 */
export function sleptFrom(blocks: Block[], from: number, now: number): Block[] {
  const cur = running(blocks);
  // 잔 시각을 켜둔 일의 시작보다 앞으로 골라도, 밤에 켜둔 일이 아침까지 이어지지 않게 첫 칸만 남겨요
  const b = cur && (cur.start < from || cur.start < dawn(now))
    ? blocks.map((x) => (x.id === cur.id ? close(x, Math.max(from, x.start + STEP)) : x))
    : blocks;
  return fillGaps(b, from, wokeAt(b, from, now), SLEEP, now);
}

/**
 * 날을 넘는 기록(밤 수면)의 그날(ds ~ de) 부분을 nb로 바꿔요 (v0.12.79). 전날 · 다음 날 부분은 남아요.
 * 줄인 자리에 원래 기록이 남지 않게 그날 부분을 먼저 비워요 (기상 시각을 앞당겨도 수면이 그대로 남던 문제)
 */
export function replaceDay(blocks: Block[], id: string, ds: number, de: number, nb: Block, now: number): Block[] {
  const rest = blocks.flatMap((b) => {
    if (b.id !== id) return [b];
    const out: Block[] = [];
    if (b.start < ds) out.push(close(b, ds));
    if (b.end === null ? now >= de : b.end > de) out.push({ ...b, id: out.length ? newId() : b.id, start: de });
    return out;
  });
  return place(rest, [nb], now);
}

/**
 * 전날에서 넘어온 기록을 그날 화면에서 고쳐 저장 (v1.20, 야간 작업).
 * 끝만 바꿨으면 둘로 나누지 않고 원래 기록의 끝을 옮겨요. 시작 · 분류 · 비고까지 바꿨으면 그날 부분만 (replaceDay)
 */
export function editDay(blocks: Block[], id: string, ds: number, de: number, nb: Block, now: number): Block[] {
  const o = blocks.find((b) => b.id === id);
  const same = !!o && o.start < ds && nb.start === ds && o.cat === nb.cat && (o.sub ?? "") === (nb.sub ?? "") && o.memo.trim() === nb.memo && o.rating === nb.rating;
  if (!o || !same || (o.end ?? 0) > de + NEXT) return startDue(replaceDay(blocks, id, ds, de, nb, now), now);
  if (nb.end === null) return blocks;
  const whole: Block = o.end === null && nb.end > now ? { ...o, until: nb.end } : close(o, nb.end);
  return startDue(place(blocks.filter((b) => b.id !== id), [whole], now), now);
}

/**
 * from부터 비어 있는 첫 한 시간 (v0.12.84, "+ 기록 추가"를 누르면 지금 하는 일이 끝난 뒤를 골라두려고).
 * busy(이미 적은 기록 · 일정)와 겹치면 그 뒤로 밀고, 한 시간이 안 되면 다음 것 앞까지만. 그날 안에 자리가 없으면 null
 */
export function nextHour(busy: { start: number; end: number }[], from: number, dayEnd: number): [number, number] | null {
  let s = ceilStep(from);
  for (const b of busy.slice().sort((x, y) => x.start - y.start)) {
    if (b.end <= s) continue;
    if (b.start - s >= STEP) return [s, Math.min(s + HOUR, floorStep(b.start), dayEnd)];
    s = ceilStep(b.end);
  }
  return s < dayEnd ? [s, Math.min(s + HOUR, dayEnd)] : null;
}
