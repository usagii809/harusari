// 챙기기 계산: 영양제 · 식물 물 주기 (v0.9.0, 나 → 챙기기)
// 날짜는 plans.ts처럼 "YYYY-MM-DD"(기기 현지 날짜), 시각은 "HH:MM".
// 알림 서버(worker/harusari-push.js)의 plantDueOn · doneOn · docToCare가 이걸 옮긴 거예요. 규칙을 바꾸면 둘 다 고쳐요.
import { addKey, diffDays, keyOf, parseKey } from "./plans";
import type { CareItem, Pill } from "./types";
import { DAY, HOUR, MIN } from "./time";

/** done에 남겨두는 개수 (식물은 매주면 1년 넘게, 영양제는 하루 한 번이라 두 달) */
export const DONE_CAP = 60;

export const DOW_KO = ["일", "월", "화", "수", "목", "금", "토"];

/** 그날(현지 날짜) 먹었는지 · 물 줬는지 */
export const doneOn = (it: CareItem, key: string) => it.done.some((t) => keyOf(t) === key);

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

/** 식물 주기: 며칠마다. 주기를 정하기 전(요일로 정하던 때) 항목은 7 ÷ 요일 수로 읽어요 (매주 한 번 = 7일) */
export const plantEvery = (it: Pick<CareItem, "every" | "days">) => it.every ?? Math.max(1, Math.round(7 / Math.max(1, it.days?.length ?? 0)));

/** 마지막으로 물 준 날부터 며칠 지났는지 (날짜로 세요). 기록이 없으면 null */
export function daysSince(it: CareItem, key: string): number | null {
  const last = lastDone(it);
  return last === null ? null : Math.max(0, diffDays(keyOf(last), key));
}

/**
 * 식물: 그날 물 줄 차례인지. 마지막으로 물 준 날부터 주기만큼 지났으면(막대가 꽉 차면) 줄 때까지 매일 차례예요.
 * "내일 다시"(snooze)가 오늘이나 그 뒤면 그날만 차례예요. 기록이 없으면 차례로 봐요.
 */
export function plantDueOn(it: CareItem, key: string): boolean {
  if (it.snooze && it.snooze >= key) return it.snooze === key;
  const days = daysSince(it, key);
  return days === null || days >= plantEvery(it);
}

/** 오늘 챙겨야 하는데 아직 안 한 식물인지 */
export const plantWaitingOn = (it: CareItem, key: string) => it.kind === "plant" && plantDueOn(it, key) && !doneOn(it, key);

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

/**
 * 물 준 시각 더하기 (지난 날도 돼요, 같은 시각은 한 번만).
 * "내일 다시"는 미룬 날 하루 전부터 준 거면 풀어요. 더 옛날 걸 채워 넣은 거면 그대로 둬요
 */
export function markDone(it: CareItem, at: number): CareItem {
  const done = [...new Set([...it.done, at])].sort((a, b) => a - b).slice(-DONE_CAP);
  const next: CareItem = { ...it, done };
  if (next.snooze && keyOf(at) >= addKey(next.snooze, -1)) delete next.snooze;
  return next;
}

/** 물 준 기록 하나 지우기 */
export const removeDone = (it: CareItem, at: number): CareItem => ({ ...it, done: it.done.filter((t) => t !== at) });

/** 물 준 시각 고치기 */
export const moveDone = (it: CareItem, from: number, to: number): CareItem => markDone(removeDone(it, from), to);

/** 식물 "내일 다시": 오늘 기준 다음 날로 */
export const snoozeToTomorrow = (it: CareItem, todayKey: string): CareItem => ({ ...it, snooze: addKey(todayKey, 1) });

export function unsnooze(it: CareItem): CareItem {
  const next = { ...it };
  delete next.snooze;
  return next;
}

/** 영양제는 시각 순, 식물은 order 순 */
export function sortCare(list: CareItem[]): CareItem[] {
  return [...list].sort((a, b) =>
    a.kind !== b.kind ? (a.kind === "pill" ? -1 : 1) : a.kind === "pill" ? a.time.localeCompare(b.time) || a.order - b.order : a.order - b.order
  );
}

/** "7일마다" · "매일" */
export const everyKo = (n: number) => (n === 1 ? "매일" : `${n}일마다`);

/** 물 주는 주기 + 알림 시각 */
export interface PlantRule {
  every: number;
  time: string;
}
export const ruleOf = (it: CareItem): PlantRule => ({ every: plantEvery(it), time: it.time });
export const setRule = (it: CareItem, r: PlantRule): CareItem => ({ ...it, every: r.every, time: r.time });
/** "7일마다 13:00" */
export const plantRule = (it: CareItem) => `${everyKo(plantEvery(it))} ${it.time}`;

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
    every: 7,
    done: [],
    order: i
  }))
];
