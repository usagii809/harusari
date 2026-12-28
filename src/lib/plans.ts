// 일정 계산: 날짜 문자열 · 반복 펼치기 · 그날 일정 · 다가오는 일정
// 날짜는 "YYYY-MM-DD"(기기 현지 날짜), 시각은 "HH:MM"으로 저장해요. types.ts의 Plan 설명 참고.
import { close } from "./blocks";
import { ceilStep, floorStep, startOfDay, STEP } from "./time";
import type { Block, Plan, Repeat } from "./types";

const pad = (n: number) => String(n).padStart(2, "0");

/** ms → "YYYY-MM-DD" (현지 날짜) */
export function keyOf(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** "YYYY-MM-DD" → 그날 0시 (ms) */
export function parseKey(key: string): number {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d).getTime();
}

/** 날짜에 n일 더하기 */
export function addKey(key: string, n: number): string {
  const [y, m, d] = key.split("-").map(Number);
  return keyOf(new Date(y, m - 1, d + n).getTime());
}

/** a → b 며칠 (b가 앞이면 음수) */
export function diffDays(a: string, b: string): number {
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

export const isKey = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && keyOf(parseKey(s)) === s;
export const isTime = (s: unknown): s is string => typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

/** 일정이 차지하는 날 수 (종일 여러 날만 2일 이상) */
export function spanDays(p: Plan): number {
  if (!p.allDay || !p.endDate) return 1;
  return Math.max(1, diffDays(p.date, p.endDate) + 1);
}

/** 한 번 일어나는 일정 (반복 일정은 날마다 따로) */
export interface Occ {
  plan: Plan;
  /** 이번 회차 첫날 · 마지막 날 */
  startKey: string;
  endKey: string;
  /** 시간 일정의 시작 · 끝 (ms). 종일이면 그 기간의 0시 ~ 다음 날 0시 */
  start: number;
  end: number;
}

function occAt(p: Plan, startKey: string): Occ {
  const endKey = addKey(startKey, spanDays(p) - 1);
  if (p.allDay) return { plan: p, startKey, endKey, start: parseKey(startKey), end: parseKey(addKey(endKey, 1)) };
  const [h, mi] = (p.time ?? "00:00").split(":").map(Number);
  const [y, m, d] = startKey.split("-").map(Number);
  const start = new Date(y, m - 1, d, h, mi).getTime();
  return { plan: p, startKey, endKey, start, end: start + Math.max(10, p.minutes ?? 60) * 60_000 };
}

/** 그 날짜에 걸친 회차의 첫날 (없으면 null) */
export function occStartOn(p: Plan, key: string): string | null {
  const len = spanDays(p);
  const since = diffDays(p.date, key);
  if (since < 0) return null;
  if (p.repeat === "none") return since < len ? p.date : null;
  if (p.repeat === "weekly") {
    const off = since % 7;
    return off < Math.min(len, 7) ? addKey(key, -off) : null;
  }
  // 매년: 올해 또는 작년 같은 날짜에 시작한 회차가 오늘까지 이어지는지 (2월 29일은 윤년에만)
  const md = p.date.slice(4);
  const y = Number(key.slice(0, 4));
  for (const yy of [y, y - 1]) {
    const s = `${yy}${md}`;
    if (!isKey(s) || diffDays(p.date, s) < 0) continue;
    const off = diffDays(s, key);
    if (off >= 0 && off < len) return s;
  }
  return null;
}

const byTime = (a: Occ, b: Occ) => a.start - b.start || a.plan.title.localeCompare(b.plan.title);

/** 그날 일정: 종일(띠) · 시간(시각 순) */
export function plansOn(plans: Plan[], key: string): { allDay: Occ[]; timed: Occ[] } {
  const allDay: Occ[] = [];
  const timed: Occ[] = [];
  for (const p of plans) {
    const s = occStartOn(p, key);
    if (s === null) continue;
    (p.allDay ? allDay : timed).push(occAt(p, s));
  }
  // 여러 날짜리는 먼저 시작한 게 위로
  allDay.sort((a, b) => a.start - b.start || b.end - a.end || a.plan.title.localeCompare(b.plan.title));
  timed.sort(byTime);
  return { allDay, timed };
}

/**
 * 다가오는 일정: from 날짜부터 days일 동안. 여러 날짜리는 한 번만 (이미 시작했으면 from 날짜에).
 * 끝난 시간 일정(now 이전에 끝남)은 빼요.
 */
export function upcoming(plans: Plan[], from: string, now: number, days = 60, limit = 20): Occ[] {
  const out: Occ[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < days && out.length < limit; i++) {
    const key = addKey(from, i);
    const { allDay, timed } = plansOn(plans, key);
    for (const o of [...allDay, ...timed]) {
      const id = `${o.plan.id}@${o.startKey}`;
      if (seen.has(id)) continue;
      seen.add(id);
      if (!o.plan.allDay && o.end <= now) continue;
      out.push(o);
    }
  }
  return out.slice(0, limit);
}

/**
 * 시간 일정이 이미 적은 기록과 겹치는지 (v0.10.65, 일정 창에서 저장을 막을 때).
 * - 지금 하는 일은 지금(끝 예정이 있으면 그때)까지 채운 걸로
 * - 반복 일정은 오늘부터의 회차만 봐요 (매주 회의 시각을 고칠 때 지난주 기록에 막히지 않게)
 * - 그 일정이 저절로 만든 기록(id a{일정 id}-…)은 빼요
 */
export function hitsBlock(p: Plan, blocks: Block[], now: number): boolean {
  if (p.allDay) return false;
  const today = keyOf(now);
  const from = p.repeat !== "none" && p.date < today ? today : p.date;
  const since = parseKey(from);
  return blocks.some((b) => {
    const end = b.end ?? Math.max(now, b.until ?? 0);
    if (end <= since || b.id.startsWith(`a${p.id}-`)) return false;
    // 자정을 넘기는 일정도 보게 기록 전날 회차부터
    for (let key = addKey(keyOf(b.start), -1); key <= keyOf(end); key = addKey(key, 1)) {
      if (key < from || occStartOn(p, key) !== key) continue;
      const o = occAt(p, key);
      if (o.start < end && o.end > b.start) return true;
    }
    return false;
  });
}

const MIN = 60_000;
const SHORTEST = 10 * MIN; // 시간 일정은 10분부터 (occAt · 일정 창과 같게)

/**
 * 빠른 입력 타임라인에서 끌어 옮길 수 있는 회차인지 (v0.12.80).
 * 반복 일정은 다른 날까지 바뀌고, 이미 시작했거나 자정을 넘기는 건 손잡이가 화면에 없어서 일정 창으로만 고쳐요
 */
export const canDrag = (o: Occ, from: number, dayEnd: number): boolean =>
  !o.plan.allDay && o.plan.repeat === "none" && !o.plan.slot && o.start >= from && o.end <= dayEnd;

/**
 * 끌 수 있는 범위 [위, 아래]. 앞뒤에 이미 적은 기록은 못 넘어요 (일정 창에서 겹치면 저장을 막는 것과 같게).
 * 분류 있는 일정은 지금보다 앞으로도 당길 수 있고, 바로 앞 기록은 5분까지 줄여요 (v0.12.89, 저장할 때 cutForPlan).
 * 분류 없는 일정은 기록이 안 되니까 지금(from)부터, 앞 기록은 안 건드려요.
 * 처음부터 겹쳐 있던 기록은 안 봐요 (기록이 이겨서 그대로 둬도 돼요)
 */
export function dragRoom(o: Occ, blocks: Block[], from: number, dayEnd: number, now: number): [number, number] {
  const past = !!o.plan.cat;
  let lo = past ? startOfDay(from) : from;
  let hi = dayEnd;
  for (const b of blocks) {
    const end = b.end ?? Math.max(now, b.until ?? 0);
    if (past && b.start < o.start && (b.end === null || end <= o.start)) lo = Math.max(lo, b.start + STEP);
    else if (end <= o.start) lo = Math.max(lo, end);
    else if (b.start >= o.end) hi = Math.min(hi, b.start);
  }
  return [Math.min(lo, o.start), Math.max(hi, o.end)];
}

/**
 * 분류 있는 일정의 시작을 앞으로 당겼을 때 걸리는 앞 기록을 그 시각에 끝내요 (v0.12.89, 12/24 탱이).
 * was = 옮기기 전 시작. 지금 하는 일은 새 시작이 아직 안 왔으면 끝 예정만 당겨요
 */
export function cutForPlan(blocks: Block[], start: number, was: number, now: number): Block[] {
  if (start >= was) return blocks;
  return blocks.map((b) => {
    if (b.start >= start) return b;
    if (b.end === null) {
      if (start <= now) return close(b, start);
      return b.until !== undefined && b.until > start ? { ...b, until: start } : b;
    }
    return b.end > start && b.end <= was ? { ...b, end: start } : b;
  });
}

/**
 * 아직 시작 안 한 분류 있는 일정들의 자리 [시작, 끝] (5분에 맞춰서, 오늘 · 내일). v1.20.117
 * 시작하면 하던 일이 끊기고 저절로 기록되니까(auto.ts applyOcc), 기록 창에서도 기록처럼 못 넘게 해요
 */
export function planSpots(plans: Plan[], now: number): [number, number][] {
  const today = keyOf(now);
  return [today, addKey(today, 1)]
    .flatMap((k) => plansOn(plans, k).timed)
    .filter((o) => o.plan.cat && !o.plan.slot && o.start > now && !o.plan.started?.includes(o.startKey))
    .map((o): [number, number] => [floorStep(o.start), ceilStep(o.end)]);
}

/**
 * 그 일정들 앞에서 시작해 일정 시작을 넘는 기록을 일정 시작까지만 (v1.20.117, 보여주기용. 그때가 되면 정말 거기서 끝나요).
 * 일정 안에서 시작하는 미리 적은 기록은 그대로 (기록이 이겨요). 끝 예정 없는 지금 하는 일도 그대로
 */
export function cutAtSpots(blocks: Block[], spots: [number, number][]): Block[] {
  if (!spots.length) return blocks;
  return blocks.map((b) => {
    const end = b.end ?? b.until;
    if (end === undefined) return b;
    const t = spots.reduce((m, [s]) => (s > b.start && s < m ? s : m), end);
    return t === end ? b : b.end === null ? { ...b, until: t } : { ...b, end: t };
  });
}

/** 손잡이 하나를 t로 옮긴 시작 · 끝 (반대쪽은 그대로, 10분보다 짧아지지 않게) */
export function dragEdge(o: { start: number; end: number }, edge: "start" | "end", t: number, [lo, hi]: [number, number]): { start: number; end: number } {
  return edge === "start"
    ? { start: Math.max(lo, Math.min(t, o.end - SHORTEST)), end: o.end }
    : { start: o.start, end: Math.min(hi, Math.max(t, o.start + SHORTEST)) };
}

/** 한 번짜리 시간 일정의 시각 · 길이만 바꾸기 */
export function retime(p: Plan, start: number, end: number): Plan {
  const d = new Date(start);
  return { ...p, time: `${pad(d.getHours())}:${pad(d.getMinutes())}`, minutes: Math.round((end - start) / MIN) };
}

/**
 * 일정을 고친 뒤 남길 started (자동 시작한 회차, v0.12.91).
 * 한 번짜리 일정이 이미 시작했는데 지금 뒤로 미뤘으면 그 표시를 지워서, 새 시각에 다시 저절로 시작하게 해요
 * (전엔 표시가 남아서 미룬 일정이 시작도 안 하고 오늘 화면에서도 사라졌어요). 반복 일정은 그대로: 오늘 회차가 두 번 기록되지 않게
 */
export function startedAfterEdit(p: Plan, started: string[] | undefined, now: number): string[] | undefined {
  if (!started || p.allDay || p.repeat !== "none") return started;
  const left = started.filter((k) => k !== p.date || occAt(p, k).start <= now);
  return left.length ? left : undefined;
}

/** 달력에 찍을 표시: 그 달 각 날짜의 일정 (종일 · 시간 개수) */
export function monthMarks(plans: Plan[], keys: string[]): Map<string, { allDay: Occ[]; timed: number }> {
  const m = new Map<string, { allDay: Occ[]; timed: number }>();
  for (const k of keys) {
    const { allDay, timed } = plansOn(plans, k);
    if (allDay.length || timed.length) m.set(k, { allDay, timed: timed.length });
  }
  return m;
}

/** 달력 칸: 그 달 1일이 들어간 주 일요일부터 6주 (42칸) */
export function monthGrid(year: number, month: number): string[] {
  const first = new Date(year, month, 1);
  const dow = first.getDay(); // 일=0
  const start = keyOf(new Date(year, month, 1 - dow).getTime());
  return Array.from({ length: 42 }, (_, i) => addKey(start, i));
}

const DOW = ["일", "월", "화", "수", "목", "금", "토"];
export const dowOf = (key: string) => DOW[new Date(parseKey(key)).getDay()];
/** "12월 23일 수" */
export function keyKo(key: string): string {
  const [, m, d] = key.split("-").map(Number);
  return `${m}월 ${d}일 ${dowOf(key)}`;
}
/** "12/23" */
export const keyShort = (key: string) => key.slice(5).replace("-", "/").replace(/^0/, "").replace(/\/0/, "/");

export const REPEATS: { id: Repeat; label: string }[] = [
  { id: "none", label: "안 함" },
  { id: "weekly", label: "매주" },
  { id: "yearly", label: "매년" }
];

/** 일정 아래에 붙는 짧은 설명: "3일 · 매년" / "1시간 · 10분 전 알림" */
export function planInfo(o: Occ): string {
  const p = o.plan;
  const bits: string[] = [];
  if (p.allDay) {
    const n = spanDays(p);
    if (n > 1) bits.push(`${n}일`);
  } else {
    const m = Math.max(10, p.minutes ?? 60);
    bits.push(m % 60 ? (m >= 60 ? `${Math.floor(m / 60)}시간 ${m % 60}분` : `${m}분`) : `${m / 60}시간`);
    if (p.remind) bits.push("10분 전 알림");
  }
  if (p.repeat === "weekly") bits.push(`매주 ${dowOf(p.date)}요일`);
  if (p.repeat === "yearly") bits.push("매년");
  return bits.join(" · ");
}

/** 여러 날 일정의 몇째 날인지: "2/3일째" (하루짜리는 "") */
export function dayOfSpan(o: Occ, key: string): string {
  const n = spanDays(o.plan);
  return n > 1 ? `${diffDays(o.startKey, key) + 1}/${n}일째` : "";
}
