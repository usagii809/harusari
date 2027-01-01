// 빠른 입력(LogSheet)을 열 때: 어느 날 · 어느 칸을 골라두고 타임라인을 어디부터 어디까지 보여줄지 (화면 없이 계산만, v0.12.90에 LogSheet에서 옮김)
import { endOf, gapsIn, nextHour, running, startBase } from "./blocks";
import { visibleCats } from "./categories";
import { keyOf, plansOn } from "./plans";
import { ceilHour, endOfDay, floorHour, HOUR, lastHour, NEXT, PREV, startOfDay, STEP } from "./time";
import type { Block, Plan, Rating } from "./types";

const WIN = 4 * HOUR; // 처음 보여줄 길이
const LATE = 2 * HOUR; // 자정 뒤 이만큼은 전날 화면도 지금까지 보여줘요

export type LogTarget =
  | { kind: "new"; cat?: string; day?: number; next?: boolean } // next: "+ 기록 추가"를 누른 것 (지금 하는 일이 끝난 뒤를 골라둬요, 알림에서 온 건 지난 빈 칸) · day: 지난 날 화면에서 "+ 기록 추가"를 눌렀을 때 그날로 열어요 (v0.11)
  | { kind: "range"; start: number; end: number }
  | { kind: "plan"; id: string } // 오늘 화면에서 지금 뒤 일정을 눌렀을 때 그 일정을 고른 채로 (v0.12.81, 끌 수 있는 것만)
  | { kind: "edit"; id: string; day?: number }; // day: 지난 날 화면에서 눌렀으면 그날 부분으로 열어요

/**
 * 고른 칸 (editId가 있으면 그 기록을 고치는 중, overId는 날을 넘는 기록의 그날 부분을 고칠 때 그 기록 id)
 */
export interface Sel { start: number; end: number | null; cat: string; sub: string; memo: string; rating?: Rating; editId?: string; overId?: string }

export const blank = (start: number, end: number | null): Sel => ({ start, end, cat: "", sub: "", memo: "" });
/** 끝 예정이 있는 지금 하는 일은 그 시각까지 고른 걸로 (v0.10) */
const fromBlock = (b: Block, keepId: boolean): Sel => ({
  start: b.start, end: b.end === null && b.until ? b.until : b.end, cat: b.cat, sub: b.sub ?? "", memo: b.memo, rating: b.rating, ...(keepId ? { editId: b.id } : {})
});

/**
 * 기록 하나를 그날 화면에서 고를 때
 * - 그날 시작한 기록은 다음 날로 넘어가도 통째로 (다음 날 낮 12시까지, v1.20)
 * - 전날에서 넘어온 기록은 그날 부분만 (저장은 blocks.ts editDay)
 * - 단 타임라인에 전날이 펼쳐져 있으면 전날 부분까지 통째로 (from = 그 기록의 시작, v1.24)
 */
export function selOf(b: Block, ds: number, from = ds): Sel {
  const de = endOfDay(ds);
  const hi = de + NEXT;
  if (b.end === null && b.until && b.until > hi) b = { ...b, until: hi };
  if (b.start >= from && (b.end === null || b.end <= hi)) return fromBlock(b, true);
  return { ...fromBlock({ ...b, start: Math.max(b.start, ds), end: b.end !== null && b.end > hi ? de : b.end }, false), overId: b.id };
}

/**
 * 고른 칸에 저장 안 한 게 있는지 (다른 날로 넘어가기 전에 물을지, v1.23.125)
 * 새 칸은 분류 · 비고 · 평가를 적었을 때만 (저절로 골라진 빈 칸은 버려도 돼요)
 */
export function unsaved(sel: Sel | null, blocks: Block[], ds: number): boolean {
  if (!sel) return false;
  const b = blocks.find((x) => x.id === (sel.editId ?? sel.overId));
  if (!b) return !!(sel.cat || sel.memo.trim() || sel.rating);
  const was = selOf(b, ds, sel.editId ? b.start : ds);
  return (["start", "end", "cat", "sub", "rating"] as const).some((k) => sel[k] !== was[k]) || sel.memo.trim() !== was.memo.trim();
}

/**
 * "+ 기록 추가" · "+ 추가"를 누르면 골라둘 칸 (v0.12.84, 탱이 · 막 끝난 뒤에도 v0.12.85)
 * - 지금 하는 일에 끝 예정이 있으면 그 뒤 한 시간
 * - 없으면 지난 한두 시간의 빈 칸 (10분 이상). 빈 칸도 없으면 방금 끝난 시각 (지금)부터 한 시간
 * 이미 적은 기록 · 아직 시작 안 한 일정은 피해요
 */
export function nextSpan(blocks: Block[], plans: Plan[], now: number): [number, number] | null {
  const today = startOfDay(now);
  const until = running(blocks)?.until;
  let from = until ?? startBase(blocks, now);
  if (!until) {
    const gaps = gapsIn(blocks, Math.max(today, lastHour(now)[0]), now, now);
    const g = gaps.slice().sort((a, b) => b[1] - b[0] - (a[1] - a[0]))[0];
    if (g && g[1] - g[0] >= 2 * STEP) return g;
    // 5분 전에 끝났으면 그 끝부터 (5분짜리 빈 칸이 남지 않게)
    const last = gaps.at(-1);
    if (last && last[1] === from) from = last[0];
  }
  const busy = [
    ...blocks.flatMap((b) => (b.end === null ? [] : [{ start: b.start, end: b.end }])),
    ...plansOn(plans, keyOf(today)).timed.filter((o) => o.start > now && !o.plan.slot && !o.plan.started?.includes(o.startKey))
  ];
  return nextHour(busy, from, endOfDay(today));
}

/** 처음 열 때: 어느 날 · 어느 칸을 고를지 */
export function opening(target: LogTarget, blocks: Block[], plans: Plan[], now: number): { day: number; sel: Sel | null } {
  const today = startOfDay(now);
  if (target.kind === "edit") {
    const b = blocks.find((x) => x.id === target.id);
    if (b) {
      const day = target.day !== undefined ? startOfDay(target.day) : endOf(b, now) > today ? today : startOfDay(b.start);
      return { day, sel: selOf(b, day) };
    }
  }
  if (target.kind === "plan") return { day: today, sel: null };
  if (target.kind === "range") return { day: startOfDay(target.start), sel: blank(target.start, target.end) };
  // 지난 날 화면에서 열면 그날의 가장 긴 빈 칸을 골라둬요
  if (target.kind === "new" && target.day !== undefined && startOfDay(target.day) < today) {
    const d = startOfDay(target.day);
    const g = gapsIn(blocks, d, endOfDay(d), now).sort((a, b) => b[1] - b[0] - (a[1] - a[0]))[0];
    return { day: d, sel: g ? blank(g[0], g[1]) : null };
  }
  if (target.kind === "new" && target.next) {
    const r = nextSpan(blocks, plans, now);
    return { day: today, sel: r ? blank(r[0], r[1]) : null };
  }
  // 지난 한 시간에서 가장 긴 빈 칸. 지금 하는 일이 그 시간을 채우고 있으면 그 앞까지만
  let [s, e] = lastHour(now);
  const cur = running(blocks);
  if (cur && cur.start < e && cur.start > s) e = cur.start;
  const longest = (gs: [number, number][]) => gs.slice().sort((a, b) => b[1] - b[0] - (a[1] - a[0]))[0];
  const g = longest(gapsIn(blocks, s, e, now)) ?? gapsIn(blocks, today, now, now).at(-1);
  // 알림에서 분류가 정해져 왔으면 (12시 점심 → 식사) 그 분류를 골라둬요. 숨긴 · 없는 분류면 안 골라요
  const pre = target.kind === "new" && target.cat && visibleCats().some((c) => c.id === target.cat) ? target.cat : "";
  return g ? { day: startOfDay(g[0]), sel: { ...blank(g[0], g[1]), cat: pre } } : { day: today, sel: null };
}

/** 처음 보여줄 타임라인 범위: 고른 칸을 넣고 4시간쯤 (오늘은 지금 뒤 두 시간까지, 일정도 바로 고를 수 있게 · 자정이 막 지났으면 전날도 지금 선까지, v1.24.129) */
export function initialWin(day: number, sel: Sel | null, now: number): [number, number] {
  const de = endOfDay(day);
  const justPast = now >= de && now - de < LATE;
  const limit = now < de ? Math.min(de, floorHour(now) + 2 * HOUR) : justPast ? floorHour(now) + HOUR : de;
  // 고른 칸이 지금에서 멀지 않으면 지금까지 보여줘요 (지금 하는 일 · 지금 선이 같이 보이게)
  let end = sel && limit - floorHour(sel.start) > WIN + 2 * HOUR ? Math.min(limit, ceilHour(sel.end ?? now) + HOUR) : limit;
  end = Math.min(limit, Math.max(end, day + WIN));
  let start = Math.max(day, Math.min((justPast ? Math.min(end, de) : end) - WIN, sel ? floorHour(sel.start) : end));
  // 고른 칸이 0시에 닿으면 전날 한 시간도 보여줘서 이어서 끌 수 있게 (v1.24)
  if (sel && !sel.overId && sel.start <= day) start = Math.max(day - PREV, floorHour(sel.start) - HOUR);
  return [start, Math.max(end, start + STEP)];
}

/** 일정을 고른 채로 열 때: 일정 앞뒤로 한 시간, 지금이 가까우면 지금부터 보여줘요 */
export function planWin(o: { start: number; end: number }, now: number): [number, number] {
  const day = startOfDay(now);
  const near = o.start - now <= 4 * HOUR;
  return [Math.max(day, near ? floorHour(now) : floorHour(o.start) - HOUR), Math.min(endOfDay(day), ceilHour(o.end) + HOUR)];
}

