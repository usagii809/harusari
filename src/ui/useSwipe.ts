import { useEffect, useRef, type RefObject } from "react";
import { axisOf, swiped } from "../lib/swipe";

const EDGE = 32; // 뒤로 가기: 왼쪽 끝에서 이만큼 안에서 시작해야 해요 (타임라인 끌기와 안 부딪히게)
const FAR = 70; // 탭 넘기기: 이만큼 밀면 넘어가요
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * 아이폰처럼 왼쪽 끝에서 오른쪽으로 밀면 뒤로 (v0.12, 12/22 탱이). 창이 손가락을 따라와요.
 * box = 손가락을 받는 창, move = 같이 움직일 것 (창 안에서 한 단계 들어간 화면이면 안쪽만)
 */
export function useSwipeBack(box: RefObject<HTMLElement>, onBack: () => void, move: RefObject<HTMLElement> = box) {
  const latest = useRef({ onBack, move });
  latest.current = { onBack, move };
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
        if (go) latest.current.onBack();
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
        on = latest.current.move.current;
        if (!on) { from = null; return; }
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

/** 옆으로 밀어 탭 넘기기 (v0.12): 왼쪽으로 밀면 다음(1), 오른쪽으로 밀면 이전(-1). 창 안 · 글자 칸에서는 안 해요 */
export function useSwipeTabs(box: RefObject<HTMLElement>, onSwipe: (dir: 1 | -1) => void) {
  const latest = useRef(onSwipe);
  latest.current = onSwipe;
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let from: { x: number; y: number; at: number } | null = null;
    let side = false;
    let dx = 0;
    const start = (e: TouchEvent) => {
      const t = e.touches[0];
      const skip = e.touches.length > 1 || (e.target as Element).closest('[role="dialog"], input, textarea, select');
      from = skip ? null : { x: t.clientX, y: t.clientY, at: e.timeStamp };
      side = false;
      dx = 0;
    };
    const drag = (e: TouchEvent) => {
      if (!from) return;
      const t = e.touches[0];
      dx = t.clientX - from.x;
      if (!side) {
        const axis = axisOf(dx, t.clientY - from.y);
        if (!axis) return;
        if (axis === "v" || !e.cancelable) { from = null; return; }
        side = true;
      }
      if (e.cancelable) e.preventDefault();
    };
    const end = (e: TouchEvent) => {
      if (from && side && swiped(Math.abs(dx), e.timeStamp - from.at, FAR)) latest.current(dx < 0 ? 1 : -1);
      from = null;
    };
    const cancel = () => { from = null; };
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", drag, { passive: false });
    el.addEventListener("touchend", end);
    el.addEventListener("touchcancel", cancel);
    return () => {
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", drag);
      el.removeEventListener("touchend", end);
      el.removeEventListener("touchcancel", cancel);
    };
  }, [box]);
}

/** 넘어온 쪽에서 살짝 밀려 들어오게 */
export function slideIn(el: HTMLElement | null, dir: 1 | -1) {
  if (!el || calm()) return;
  el.animate([{ transform: `translateX(${dir * 48}px)`, opacity: 0.4 }, { transform: "none", opacity: 1 }], { duration: 180, easing: "ease-out" });
}
