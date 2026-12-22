// 밀어서 넘기기 계산 (v0.12, 12/22 탱이). 화면에 붙이는 쪽은 ui/useSwipe.ts
export type Tab = "today" | "schedule" | "goals" | "review" | "me";
export type TodayView = "list" | "ring";
export interface Stop { tab: Tab; view?: TodayView }

/** 옆으로 넘기는 순서: 오늘 목록 → 오늘 원형 → 일정 → 목표 → 돌아보기 → 나 */
export const STOPS: Stop[] = [
  { tab: "today", view: "list" },
  { tab: "today", view: "ring" },
  { tab: "schedule" },
  { tab: "goals" },
  { tab: "review" },
  { tab: "me" }
];

/** 지금 자리에서 다음(1) · 이전(-1) 자리. 끝이면 null */
export function nextStop(tab: Tab, view: TodayView, dir: 1 | -1): Stop | null {
  const i = STOPS.findIndex((s) => s.tab === tab && (s.view === undefined || s.view === view));
  return STOPS[i + dir] ?? null;
}

/** 손가락이 움직인 방향: 옆(h) · 위아래(v) · 아직 모름(null). 조금 비스듬한 스크롤은 위아래로 봐요 */
export function axisOf(dx: number, dy: number): "h" | "v" | null {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 10) return null;
  return Math.abs(dx) > Math.abs(dy) * 1.5 ? "h" : "v";
}

/** 탭: 놓았을 때 넘어갈지. 40% 넘게 밀었거나 그쪽으로 빠르게 튕기면 넘어가고, 되돌리듯 튕기면 제자리 (v는 px/ms) */
export const lands = (dist: number, v: number, width: number) =>
  dist > 0 && v > -0.3 && (dist >= width * 0.4 || (dist >= 20 && v >= 0.3));

/** 뒤로 가기: 놓았을 때 넘길 만큼 밀었는지: 충분히 멀리(far) 또는 짧아도 빠르게 (0.4px/ms) */
export const swiped = (dist: number, ms: number, far: number) => dist >= far || (dist >= 30 && dist / Math.max(1, ms) >= 0.4);
