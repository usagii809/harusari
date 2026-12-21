// 챙기기 계산: 영양제 · 식물 물 주기 (v0.9.0, 나 → 챙기기)
// 날짜는 plans.ts처럼 "YYYY-MM-DD"(기기 현지 날짜), 시각은 "HH:MM".
// 알림 서버(worker/harusari-push.js)의 plantDueOn · doneOn · docToCare가 이걸 옮긴 거예요. 규칙을 바꾸면 둘 다 고쳐요.
import { addKey, keyOf, parseKey } from "./plans";
import type { CareItem, Pill } from "./types";
import { DAY, HOUR, MIN } from "./time";

/** done에 남겨두는 개수 (식물은 매주라 8주 그래프에 충분, 영양제는 하루 한 번이라 두 달) */
export const DONE_CAP = 60;

export const DOW_KO = ["일", "월", "화", "수", "목", "금", "토"];

/** 그날(현지 날짜) 먹었는지 · 물 줬는지 */
export const doneOn = (it: CareItem, key: string) => it.done.some((t) => keyOf(t) === key);

/** 그날 한 시각 중 가장 늦은 것 (없으면 null) */
export function doneAtOn(it: CareItem, key: string): number | null {
  let last: number | null = null;
  for (const t of it.done) if (keyOf(t) === key && (last === null || t > last)) last = t;
  return last;
}

/** 마지막으로 한 시각 (없으면 null) */
export const lastDone = (it: CareItem): number | null => (it.done.length ? Math.max(...it.done) : null);

// ── 영양제 하나하나 (v0.10.69) ──

/** 이 시간에 먹는 영양제들. 옛 항목은 what("종합비타민 · 오메가3")을 나눠요 (순서로 id를 정해서 폰 · 노트북이 같아요) */
export function pillsOf(it: CareItem): Pill[] {
  if (it.pills?.length) return it.pills;
  const names = (it.what ?? "").split(/[·,]/).map((s) => s.trim()).filter(Boolean);
  return (names.length ? names : [it.name]).map((name, i) => ({ id: `p${i}`, name }));
}

/** 그날 이 영양제를 먹었는지. 그날 체크가 따로 없으면 예전 "먹었어요"(done)가 통째로 먹은 거예요 */
export const ateOn = (it: CareItem, pillId: string, key: string) => it.ate?.[key]?.includes(pillId) ?? doneOn(it, key);

/** 그날 먹은 걸 ids로. 다 먹었으면 done에 그날 정오를 하나 두고(시각은 안 남겨요), 아니면 그날 done을 빼요 */
function withAte(it: CareItem, key: string, ids: string[]): CareItem {
  const pills = pillsOf(it);
  const eaten = pills.filter((p) => ids.includes(p.id)).map((p) => p.id);
  const ate = { ...it.ate };
  if (eaten.length) ate[key] = eaten;
  else delete ate[key];
  const kept = Object.keys(ate).sort().slice(-DONE_CAP);
  const others = it.done.filter((t) => keyOf(t) !== key);
  const done = eaten.length === pills.length ? [...others, parseKey(key) + 12 * HOUR].sort((a, b) => a - b).slice(-DONE_CAP) : others;
  return { ...it, pills, ate: Object.fromEntries(kept.map((k) => [k, ate[k]])), done };
}

const eatenIds = (it: CareItem, key: string) => pillsOf(it).filter((p) => ateOn(it, p.id, key)).map((p) => p.id);

/** 영양제 하나 체크 · 체크 풀기 */
export function togglePill(it: CareItem, pillId: string, key: string): CareItem {
  const ids = eatenIds(it, key);
  return withAte(it, key, ids.includes(pillId) ? ids.filter((x) => x !== pillId) : [...ids, pillId]);
}

/** 이 시간 영양제 모두 먹음 */
export const eatAll = (it: CareItem, key: string) => withAte(it, key, pillsOf(it).map((p) => p.id));

/** 영양제 목록 바꾸기 (추가 · 이름 · 지우기). 오늘 체크한 건 남고, 새로 넣은 건 안 먹은 걸로 */
export function setPills(it: CareItem, pills: Pill[], todayKey: string): CareItem {
  return withAte({ ...it, pills, what: pills.map((p) => p.name).join(" · ") }, todayKey, eatenIds(it, todayKey));
}

/** 그날 영양제 몇 개 중 몇 개 먹었는지 */
export function pillCount(list: CareItem[], key: string): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const it of list) {
    if (it.kind !== "pill") continue;
    total += pillsOf(it).length;
    done += eatenIds(it, key).length;
  }
  return { done, total };
}

export const weekdayOf = (key: string) => new Date(parseKey(key)).getDay();

/**
 * 식물: 그날 물 줄 차례인지 (물을 줬는지와 상관없이).
 * "내일 다시"(snooze)가 오늘이나 그 뒤면 그날만 차례예요. 그 전까지 요일 알림은 쉬어요 (일요일 아침에 미리 미뤄둔 경우).
 * snooze가 지나버렸으면 원래 요일대로.
 */
export function plantDueOn(it: CareItem, key: string): boolean {
  if (it.snooze && it.snooze >= key) return it.snooze === key;
  return (it.days ?? []).includes(weekdayOf(key));
}

/** 오늘 챙겨야 하는데 아직 안 한 식물인지 */
export const plantWaitingOn = (it: CareItem, key: string) => it.kind === "plant" && plantDueOn(it, key) && !doneOn(it, key);

/** 식물 물 주기 간격 (일) = 7 ÷ 물 주는 요일 수. 매주 한 번이면 7일 */
export const intervalDays = (it: CareItem) => 7 / Math.max(1, it.days?.length ?? 0);

/**
 * 목마름 0 ~ 1: 마지막으로 물 준 뒤 지난 시간 ÷ 간격. 1이면 물 줄 때예요.
 * 기록이 없으면 1 (얼마나 지났는지 몰라서 목마른 걸로)
 */
export function thirst(it: CareItem, now: number): number {
  const last = lastDone(it);
  if (last === null) return 1;
  return Math.max(0, Math.min(1, (now - last) / (intervalDays(it) * DAY)));
}

/** 얼마나 지났는지: "방금" · "20분 전" · "3시간 20분 전" · "5일 3시간 전" · "9일 전" */
export function agoKo(ms: number): string {
  if (ms < MIN) return "방금";
  if (ms < HOUR) return `${Math.floor(ms / MIN)}분 전`;
  if (ms < DAY) {
    const h = Math.floor(ms / HOUR);
    const m = Math.floor((ms % HOUR) / MIN);
    return m ? `${h}시간 ${m}분 전` : `${h}시간 전`;
  }
  const d = Math.floor(ms / DAY);
  const h = Math.floor((ms % DAY) / HOUR);
  return h ? `${d}일 ${h}시간 전` : `${d}일 전`;
}

/** 한 시각 더하기 (식물은 "내일 다시"도 풀어요) */
export function markDone(it: CareItem, at: number): CareItem {
  const done = [...it.done, at].sort((a, b) => a - b).slice(-DONE_CAP);
  const next: CareItem = { ...it, done };
  delete next.snooze;
  return next;
}

/** 그날 한 것 중 가장 늦은 것 하나 빼기 (잘못 눌렀을 때) */
export function undoOn(it: CareItem, key: string): CareItem {
  const last = doneAtOn(it, key);
  if (last === null) return it;
  const i = it.done.lastIndexOf(last);
  return { ...it, done: [...it.done.slice(0, i), ...it.done.slice(i + 1)] };
}

/** 식물 "내일 다시": 오늘 기준 다음 날로 */
export const snoozeToTomorrow = (it: CareItem, todayKey: string): CareItem => ({ ...it, snooze: addKey(todayKey, 1) });

export function unsnooze(it: CareItem): CareItem {
  const next = { ...it };
  delete next.snooze;
  return next;
}

/**
 * 물 준 날 그래프: 이번 주 포함 8주 (월요일 시작), 하루에 한 칸.
 * 칸 = { key, done, future } · 오늘 뒤 칸은 future (이번 주 남은 날)
 */
export function weeksOf(it: CareItem, todayKey: string, weeks = 8): { key: string; done: boolean; future: boolean }[] {
  const dow = (weekdayOf(todayKey) + 6) % 7; // 월 = 0
  const start = addKey(todayKey, -dow - (weeks - 1) * 7);
  const days = new Set(it.done.map(keyOf));
  const out: { key: string; done: boolean; future: boolean }[] = [];
  for (let i = 0; i < weeks * 7; i++) {
    const key = addKey(start, i);
    out.push({ key, done: days.has(key), future: key > todayKey });
  }
  return out;
}

/** 영양제는 시각 순, 식물은 order 순 */
export function sortCare(list: CareItem[]): CareItem[] {
  return [...list].sort((a, b) =>
    a.kind !== b.kind ? (a.kind === "pill" ? -1 : 1) : a.kind === "pill" ? a.time.localeCompare(b.time) || a.order - b.order : a.order - b.order
  );
}

/** "매주 일요일 13:00" · "매주 수 · 일 13:00" · "요일을 골라주세요" */
export function plantRule(it: CareItem): string {
  const days = [...(it.days ?? [])].sort((a, b) => a - b);
  if (!days.length) return "요일을 골라주세요";
  if (days.length === 7) return `매일 ${it.time}`;
  return days.length === 1 ? `매주 ${DOW_KO[days[0]]}요일 ${it.time}` : `매주 ${days.map((d) => DOW_KO[d]).join(" · ")} ${it.time}`;
}

/** 새 id: k(항목) · p(영양제 하나) + 무작위 6자 */
export function newCareId(used: Iterable<string>, prefix = "k"): string {
  const taken = new Set(used);
  for (;;) {
    const id = `${prefix}${Math.random().toString(36).slice(2, 8)}`;
    if (!taken.has(id)) return id;
  }
}

/**
 * 탱이 기본 목록 (12/20 탱이). 처음 열었을 때 버튼으로 넣어요.
 * id를 고정해서 폰 · 노트북에서 둘 다 눌러도 같은 항목이 하나만 생겨요
 */
export const STARTER_CARE: CareItem[] = [
  { id: "pill-am", kind: "pill", name: "아침 영양제", time: "08:40", what: "종합비타민", done: [], order: 0 },
  { id: "pill-noon", kind: "pill", name: "점심 영양제", time: "13:00", what: "종합비타민 · 오메가3 · 코큐텐", done: [], order: 1 },
  { id: "pill-pm", kind: "pill", name: "저녁 영양제", time: "20:30", what: "종합비타민", done: [], order: 2 },
  ...["팔팔이", "보람이", "바질", "막내", "투투", "박쥐", "플로리다"].map<CareItem>((name, i) => ({
    id: `plant-${i + 1}`,
    kind: "plant",
    name,
    time: "13:00",
    days: [0],
    done: [],
    order: i
  }))
];
