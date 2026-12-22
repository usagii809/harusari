import { useEffect, useRef, type RefObject } from "react";
import { axisOf, swiped } from "../lib/swipe";

const EDGE = 32; // 뒤로 가기: 왼쪽 끝에서 이만큼 안에서 시작해야 해요 (타임라인 끌기와 안 부딪히게)
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * 아이폰처럼 왼쪽 끝에서 오른쪽으로 밀면 뒤로 (v0.12, 12/22 탱이). 창이 손가락을 따라와요.
 * 뒤에 있는 화면이 그대로 보이게, 한 단계 들어간 화면(고치기)도 창을 하나 더 겹쳐서 띄워요 (parts.tsx Layer)
 */
export function useSwipeBack(box: RefObject<HTMLElement>, onBack: () => void) {
  const latest = useRef(onBack);
  latest.current = onBack;
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let from: { x: number; y: number; at: number } | null = null;
    let on: HTMLElement | null = null; // 옆으로 밀기로 정해진 뒤 움직이는 것
    let dx = 0;
    let timer = 0;
    const clear = (t: HTMLElement) => { t.style.transform = t.style.transition = t.style.boxShadow = ""; };
    const settle = (go: boolean) => {
      const t = on;
      from = on = null;
      if (!t) return;
      const ms = calm() ? 0 : 180;
      t.style.transition = `transform ${ms}ms ease-out`;
      t.style.transform = go ? "translateX(100%)" : "translateX(0)";
      timer = window.setTimeout(() => {
        timer = 0;
        if (go) latest.current();
        clear(t);
      }, ms);
    };
    const start = (e: TouchEvent) => {
      if (timer) return;
      if (e.touches.length > 1) return settle(false);
      const t = e.touches[0];
      from = t.clientX <= EDGE ? { x: t.clientX, y: t.clientY, at: e.timeStamp } : null;
      dx = 0;
    };
    const drag = (e: TouchEvent) => {
      if (!from) return;
      const t = e.touches[0];
      dx = t.clientX - from.x;
      if (!on) {
        const axis = axisOf(dx, t.clientY - from.y);
        if (!axis) return;
        if (axis === "v" || dx < 0 || !e.cancelable) { from = null; return; }
        on = el;
        on.style.transition = "none";
        on.style.boxShadow = "-8px 0 24px rgba(0,0,0,.12)";
      }
      if (e.cancelable) e.preventDefault(); // 옆으로 미는 동안은 위아래로 안 움직이고, 놓아도 버튼이 안 눌려요
      on.style.transform = `translateX(${Math.max(0, dx)}px)`;
    };
    const end = (e: TouchEvent) => { if (from) settle(swiped(dx, e.timeStamp - from.at, innerWidth / 3)); };
    const cancel = () => settle(false);
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", drag, { passive: false });
    el.addEventListener("touchend", end);
    el.addEventListener("touchcancel", cancel);
    return () => {
      clearTimeout(timer);
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", drag);
      el.removeEventListener("touchend", end);
      el.removeEventListener("touchcancel", cancel);
    };
  }, [box]);
}
