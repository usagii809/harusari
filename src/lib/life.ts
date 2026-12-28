// 인생 탭 (v0.16.99): 나이 · 날짜 · 시기 계산. 날짜는 모두 문자열이라 기기 시간대가 달라져도 밀리지 않아요
import type { LifeEntry, LifeEra } from "./types";

/** 기록의 크기: 1년 · 한 달 · 하루 */
export type Scale = "year" | "month" | "day";

/** 몇 살까지 보여줄지 */
export const LAST_AGE = 100;
export const DEFAULT_BIRTH = 1996;

const two = (n: number) => String(n).padStart(2, "0");

/** 세는나이: 태어난 해가 1살 */
export const ageIn = (year: number, birth: number) => year - birth + 1;
export const yearAt = (age: number, birth: number) => birth + age - 1;
export const lastYear = (birth: number) => yearAt(LAST_AGE, birth);

export const daysIn = (year: number, month: number) => new Date(year, month, 0).getDate();

/** "2020" · "2020-03" · "2020-03-14"가 맞는지 (2월 30일 같은 것도 걸러요) */
export function isDate(x: unknown): x is string {
  if (typeof x !== "string") return false;
  const m = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(x);
  if (!m) return false;
  if (m[2] === undefined) return true;
  const mo = Number(m[2]);
  if (mo < 1 || mo > 12) return false;
  return m[3] === undefined || (Number(m[3]) >= 1 && Number(m[3]) <= daysIn(Number(m[1]), mo));
}

export const scaleOf = (date: string): Scale => (date.length === 4 ? "year" : date.length === 7 ? "month" : "day");
export const yearOf = (date: string) => Number(date.slice(0, 4));
export const monthOf = (date: string) => Number(date.slice(5, 7));
export const dayOf = (date: string) => Number(date.slice(8, 10));
export const monthKey = (year: number, month: number) => `${year}-${two(month)}`;

/** 크기에 맞는 날짜 글자. 그 달에 없는 날이면 마지막 날로 */
export function makeDate(scale: Scale, year: number, month: number, day: number): string {
  if (scale === "year") return String(year);
  if (scale === "month") return monthKey(year, month);
  return `${monthKey(year, month)}-${two(Math.min(day, daysIn(year, month)))}`;
}

/** 오늘과 견줘서: 지난 때 · 지금(올해 · 이번 달 · 오늘) · 앞으로 */
export function whenIs(date: string, today: string): "past" | "now" | "future" {
  const t = today.slice(0, date.length);
  return date < t ? "past" : date > t ? "future" : "now";
}

/** 큰 것부터 · 날짜 순 ("2020" → "2020-03" → "2020-03-14"는 글자 순서와 같아요) */
export const byDate = (a: LifeEntry, b: LifeEntry) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
/** 그 해 · 그 달에 든 기록 전부 */
export const within = (entries: LifeEntry[], prefix: string) => entries.filter((e) => e.date.startsWith(prefix)).sort(byDate);

/** 시기의 마지막 해. 이어지는 중이면 올해까지 */
export const eraEnd = (e: LifeEra, thisYear: number) => e.to ?? Math.max(thisYear, e.from);
/** 그 해의 시기. 겹치면 늦게 시작한 것 (졸업하고 입사한 해는 입사 쪽) */
export function eraAt(eras: LifeEra[], year: number, thisYear: number): LifeEra | undefined {
  let hit: LifeEra | undefined;
  for (const e of eras) if (e.from <= year && year <= eraEnd(e, thisYear) && (!hit || e.from >= hit.from)) hit = e;
  return hit;
}
export const byFrom = (a: LifeEra, b: LifeEra) => a.from - b.from || (a.id < b.id ? -1 : 1);

/** 시기 색 */
export const ERA_COLORS = ["#FBE3C9", "#C9EDD0", "#D8D0EE", "#F4B39A", "#C9DAF8", "#F7D1DE", "#F3E2A0", "#C6E6E3"];

/** 목록에 붙는 때: "1년" · "3월" · "3월 14일" */
export function whenLabel(date: string): string {
  const s = scaleOf(date);
  return s === "year" ? "1년" : s === "month" ? `${monthOf(date)}월` : `${monthOf(date)}월 ${dayOf(date)}일`;
}

/** 해까지 다 쓴 때: "2020년" · "2020년 3월" · "2020년 3월 14일" */
export const dateText = (date: string): string => `${yearOf(date)}년${scaleOf(date) === "year" ? "" : ` ${whenLabel(date)}`}`;

export const newId = (p: string) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// ---- 서버 · 백업에서 온 것 읽기 (지운 것이거나 모양이 이상하면 null) ----

const isYear = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 1900 && (x as number) <= 2300;
export const cleanBirth = (x: unknown): number | undefined => (isYear(x) ? x : undefined);

export function readEntry(id: string, d: Record<string, unknown>): LifeEntry | null {
  if (d.deleted === true || !isDate(d.date) || typeof d.title !== "string") return null;
  const e: LifeEntry = { id, date: d.date, title: d.title, memo: typeof d.memo === "string" ? d.memo : "" };
  if (d.wish === true) e.wish = true;
  return e;
}

export function readEra(id: string, d: Record<string, unknown>): LifeEra | null {
  if (d.deleted === true || typeof d.name !== "string" || !isYear(d.from)) return null;
  const color = typeof d.color === "string" && /^#[0-9A-Fa-f]{6}$/.test(d.color) ? d.color : "#D8D0EE";
  return { id, name: d.name, color, from: d.from, to: isYear(d.to) ? Math.max(d.to, d.from) : null };
}
