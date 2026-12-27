// 누른 뒤 새로 나온 칸이 가리지 않게, 얼마나 움직일지 계산 (화면 쪽은 ui/useReveal.tsx)

export interface Span { top: number; bottom: number }

/**
 * el이 보이는 범위(view)에 다 들어오게 하려면 스크롤을 얼마나 옮길지 (+ 아래, − 위).
 * - 이미 다 보이면 0. 움직일 때만 가장자리에서 margin만큼 띄워요
 * - 화면보다 긴 칸은 윗부분이 잘리지 않는 데까지만
 * - keep(누른 날짜 칸처럼 계속 보여야 하는 것)이 있으면 그게 화면 밖으로 나가지 않는 데까지만
 */
export function moveFor(el: Span, view: Span, keep?: Span, margin = 12): number {
  if (el.bottom > view.bottom) {
    const most = Math.min(el.top, keep?.top ?? Infinity) - margin - view.top;
    return Math.max(0, Math.min(el.bottom + margin - view.bottom, most));
  }
  if (el.top < view.top) return Math.min(0, Math.max(el.top - margin - view.top, el.bottom + margin - view.bottom));
  return 0;
}
