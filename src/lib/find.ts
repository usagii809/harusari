import type { Block, Rating } from "./types";
import { endOf } from "./blocks";
import { addDays, startOfDay, startOfWeek } from "./time";

/**
 * 기록 찾기: 처음엔 전체, 검색어 · 기간 · 분류 · 세부 · 평가 · 비고로 좁혀요 (v0.15, 12/25 탱이).
 * 같은 필터 안에서 여러 개 고르면 "또는", 필터끼리는 "그리고". 최근 것부터
 */
export type Period = "all" | "today" | "week" | "lastWeek" | "month" | "lastMonth";
export const PERIODS: { id: Period; label: string }[] = [
  { id: "all", label: "전체" },
  { id: "today", label: "오늘" },
  { id: "week", label: "이번 주" },
  { id: "lastWeek", label: "지난주" },
  { id: "month", label: "이번 달" },
  { id: "lastMonth", label: "지난달" }
];

export interface Filter {
  q: string;
  period: Period;
  cats: string[];
  /** "분류id/세부id" */
  subs: string[];
  ratings: (Rating | "none")[];
  memos: string[];
}
export const EMPTY: Filter = { q: "", period: "all", cats: [], subs: [], ratings: [], memos: [] };

/** 기간 [from, to) (ms). 전체면 null */
export function periodRange(p: Period, now: number): [number, number] | null {
  if (p === "all") return null;
  const today = startOfDay(now);
  if (p === "today") return [today, addDays(today, 1)];
  const week = startOfWeek(now);
  if (p === "week") return [week, addDays(week, 7)];
  if (p === "lastWeek") return [addDays(week, -7), week];
  const d = new Date(now);
  const first = (n: number) => new Date(d.getFullYear(), d.getMonth() + n, 1).getTime();
  return p === "month" ? [first(0), first(1)] : [first(-1), first(0)];
}

export const subKey = (b: Block) => `${b.cat}/${b.sub ?? ""}`;

/** 세부를 고른 분류는 그 세부만, 세부를 안 고른 (고른) 분류는 통째로 */
function inCats(b: Block, cats: string[], subs: string[]): boolean {
  if (cats.length && !cats.includes(b.cat)) return false;
  if (!subs.length) return true;
  if (subs.some((s) => s.startsWith(`${b.cat}/`))) return subs.includes(subKey(b));
  return cats.length > 0;
}

export function findBlocks(blocks: Block[], f: Filter, labelOf: (b: Block) => string, now: number): Block[] {
  const words = f.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const range = periodRange(f.period, now);
  return blocks
    .filter((b) => {
      if (range && (b.start < range[0] || b.start >= range[1])) return false;
      if (!inCats(b, f.cats, f.subs)) return false;
      if (f.ratings.length && !f.ratings.includes(b.rating ?? "none")) return false;
      if (f.memos.length && !f.memos.includes(b.memo.trim())) return false;
      if (!words.length) return true;
      const text = `${labelOf(b)} ${b.memo}`.toLowerCase();
      return words.every((w) => text.includes(w));
    })
    .sort((a, b) => b.start - a.start);
}

/** 적은 비고 목록: 많이 쓴 순, 같으면 최근 순 */
export function memoList(blocks: Block[]): { memo: string; count: number }[] {
  const m = new Map<string, { memo: string; count: number; last: number }>();
  for (const b of blocks) {
    const memo = b.memo.trim();
    if (!memo) continue;
    const x = m.get(memo) ?? { memo, count: 0, last: 0 };
    x.count++;
    x.last = Math.max(x.last, b.start);
    m.set(memo, x);
  }
  return [...m.values()].sort((a, b) => b.count - a.count || b.last - a.last).map(({ memo, count }) => ({ memo, count }));
}

/** 찾은 기록의 시간 합 (ms, 지금까지만) */
export const foundTime = (blocks: Block[], now: number) => blocks.reduce((n, b) => n + Math.max(0, Math.min(endOf(b, now), now) - b.start), 0);
