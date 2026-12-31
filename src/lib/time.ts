// 시간 계산 (모두 기기의 현지 시간 기준 · 기록 단위 5분, v0.10 · 예전엔 10분)
export const MIN = 60_000;
export const STEP = 5 * MIN;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;
/** 한 기록이 그날 24:00을 넘어 이어질 수 있는 길이: 다음 날 낮 12시까지 (v1.20, 야간 작업) */
export const NEXT = 12 * HOUR;
/** 빠른 입력에서 전날로 거슬러 보고 적을 수 있는 길이: 전날 낮 12시부터 (v1.24, 탱이) */
export const PREV = 12 * HOUR;

/** 가장 가까운 5분으로 (11:32 → 11:30, 11:33 → 11:35) */
export const roundStep = (t: number) => Math.round(t / STEP) * STEP;
/** 5분 단위로 내림 */
export const floorStep = (t: number) => Math.floor(t / STEP) * STEP;
/** 5분 단위로 올림 (11:31 → 11:35, 11:30 → 11:30) */
export const ceilStep = (t: number) => Math.ceil(t / STEP) * STEP;

export function startOfDay(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}
export const endOfDay = (t: number) => {
  const d = new Date(startOfDay(t));
  d.setDate(d.getDate() + 1);
  return d.getTime();
};

/** 정시로 내림 (13:20 → 13:00) */
export function floorHour(t: number): number {
  const d = new Date(t);
  d.setMinutes(0, 0, 0);
  return d.getTime();
}
/** 정시로 올림 (13:20 → 14:00, 13:00 → 13:00) */
export const ceilHour = (t: number) => {
  const f = floorHour(t);
  return f === t ? t : f + HOUR;
};

/** 그 주 월요일 0시 */
export function startOfWeek(t: number): number {
  const d = new Date(startOfDay(t));
  const dow = (d.getDay() + 6) % 7; // 월=0 … 일=6
  d.setDate(d.getDate() - dow);
  return d.getTime();
}

/** 하루 뒤 같은 시각 (서머타임 없는 한국에선 DAY를 더해도 같지만 안전하게) */
export function addDays(t: number, n: number): number {
  const d = new Date(t);
  d.setDate(d.getDate() + n);
  return d.getTime();
}

const pad = (n: number) => String(n).padStart(2, "0");
/** 10:40 · 하루 끝(다음 날 0시)은 24:00으로 */
export function hm(t: number, dayStart?: number): string {
  if (dayStart !== undefined && t === endOfDay(dayStart)) return "24:00";
  const d = new Date(t);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** 끝 시각: 그날을 넘으면 "다음 날 03:00" (v1.20) */
export const hmEnd = (t: number, dayStart: number) => (t > endOfDay(dayStart) ? `다음 날 ${hm(t)}` : hm(t, dayStart));


/** 분 → "1:05" (시간:분) */
export function dur(ms: number): string {
  const m = Math.max(0, Math.floor(ms / MIN));
  return `${Math.floor(m / 60)}:${pad(m % 60)}`;
}
/** 분 → "42분" / "1시간 5분" */
export function durKo(ms: number): string {
  const m = Math.max(0, Math.floor(ms / MIN));
  const h = Math.floor(m / 60);
  if (h === 0) return `${m}분`;
  return m % 60 ? `${h}시간 ${m % 60}분` : `${h}시간`;
}

const DOW = ["일", "월", "화", "수", "목", "금", "토"];
export function dateKo(t: number): string {
  const d = new Date(t);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${DOW[d.getDay()]}요일`;
}

/** 12월 20일 (일) */
export function dateShort(t: number): string {
  const d = new Date(t);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${DOW[d.getDay()]})`;
}

/** 그날(0시)보다 앞이면 "전날 ", 더 앞이면 "1월 3일 ", 그날이면 빈 글자 (v1.24) */
export const dayBefore = (t: number, dayStart: number) => (t >= dayStart ? "" : t >= addDays(dayStart, -1) ? "전날 " : `${new Date(t).getMonth() + 1}월 ${new Date(t).getDate()}일 `);
/** 시작 시각: 그날보다 앞이면 "전날 23:35" (v1.24) */
export const hmStart = (t: number, dayStart: number) => dayBefore(t, dayStart) + hm(t);

/** 지난 한 시간 칸 (11:32 → 10:00~11:00) */
export function lastHour(now: number): [number, number] {
  const d = new Date(now);
  d.setMinutes(0, 0, 0);
  const end = d.getTime();
  return [end - HOUR, end];
}
