import { useEffect, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import { axisOf, lands, nextStop, STOPS, type Stop, type Tab, type TodayView } from "../lib/swipe";

/**
 * 옆으로 밀어 넘기기 (v0.12.74, 12/22 탱이 "절반만 밀면 오른쪽 화면의 절반만 보이게"): 옆 화면이 손가락을 따라 같이 나와요.
 * - 밀기 시작하면 옆 화면(peek)을 같이 그려두고, 놓으면 넘어가거나 제자리로
 * - 탭끼리는 화면 통째로 (data-pane), 오늘 목록 ↔ 원형은 아래 카드만 (data-view)
 * - 창이 열려 있을 때 · 글자 칸에서는 안 해요
 */
export function usePager(box: RefObject<HTMLElement>, tab: Tab, view: TodayView, onGo: (s: Stop) => void) {
  const [peek, setPeek] = useState<Stop | null>(null);
  const latest = useRef({ tab, view, onGo });
  latest.current = { tab, view, onGo };
  const api = useRef({ go: (_: Stop) => { /* 준비 전 */ }, flush: () => { /* 준비 전 */ } });

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let to: Stop | null = null; // 옆 화면 (양 끝이면 null, 살짝만 당겨져요)
    let dir: 1 | -1 = 1;
    let same = false; // 오늘 목록 ↔ 원형
    let cur: HTMLElement | null = null;
    let next: HTMLElement | null = null;
    let width = 0;
    let x = 0;
    let raf = 0;
    let going = false; // 놓은 뒤 넘어가는 중인지 (중간에 또 누르면 바로 끝내요)

    const open = (d: 1 | -1, stop: Stop | null) => {
      if (cur) cur.style.transform = "";
      dir = d;
      to = stop;
      same = !!to && to.tab === latest.current.tab;
      flushSync(() => setPeek(to));
      const kind = same ? "view" : "pane";
      cur = el.querySelector(`[data-${kind}="cur"]`);
      next = to ? el.querySelector(`[data-${kind}="next"]`) : null;
      width = same ? (cur?.offsetWidth ?? 0) + 40 : innerWidth; // 카드는 화면 양옆 여백(20px씩)까지
    };
    const paint = (v: number) => {
      x = v;
      if (cur) cur.style.transform = `translateX(${x}px)`;
      if (next) next.style.transform = `translateX(${x + dir * width}px)`;
    };
    const finish = (ok: boolean) => {
      cancelAnimationFrame(raf);
      raf = 0;
      const [a, b, s, top] = [cur, next, to, !same || to?.view === "list"];
      cur = next = to = null;
      flushSync(() => {
        setPeek(null);
        if (ok && s) latest.current.onGo(s);
      });
      for (const n of [a, b]) if (n) n.style.transform = "";
      if (ok && s && top) window.scrollTo(0, 0);
    };
    const settle = (ok: boolean) => {
      going = ok && !!to;
      const from = x;
      const end = going ? -dir * width : 0;
      const ms = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 260;
      // 원형을 내려 보다가 목록으로 가면 위로 올라가는 것도 같이 움직여요
      const y = going && same && to?.view === "list" ? window.scrollY : 0;
      const t0 = performance.now();
      const step = (t: number) => {
        const p = ms ? Math.min(1, Math.max(0, t - t0) / ms) : 1;
        if (p >= 1) return finish(going);
        const e = 1 - (1 - p) ** 3;
        paint(from + (end - from) * e);
        if (y) window.scrollTo(0, y * (1 - e));
        raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    };
    const flush = () => { if (raf) finish(going); };

    api.current = {
      flush,
      go: (s) => {
        flush();
        const i = (z: { tab: Tab; view?: TodayView }) => STOPS.findIndex((q) => q.tab === z.tab && (!q.view || q.view === z.view));
        const d = i(s) - i(latest.current);
        if (!d) return;
        open(d > 0 ? 1 : -1, s);
        paint(0);
        settle(true);
      }
    };

    let undo: (() => void) | null = null; // 지금 손가락을 따라가는 중이면 그걸 떼는 함수
    const start = (e: TouchEvent) => {
      if (e.touches.length > 1) {
        if (undo) { undo(); if (cur) settle(false); }
        return;
      }
      flush();
      const target = e.target as Element;
      if (target.closest('[role="dialog"], input, textarea, select')) return;
      // 옆으로 넘겨 보는 줄(오늘 목표가 많을 때)은 그 줄이 움직여요. 다 들어오는 줄이면 평소처럼 탭이 넘어가요
      const strip = target.closest("[data-hscroll]");
      if (strip && strip.scrollWidth > strip.clientWidth) return;
      const { clientX: x0, clientY: y0 } = e.touches[0];
      let base: number | null = null; // 옆으로 밀기로 정해진 자리
      let marks: [number, number][] = [];
      const move = (m: TouchEvent) => {
        const { clientX, clientY } = m.touches[0];
        if (base === null) {
          const axis = axisOf(clientX - x0, clientY - y0);
          if (!axis) return;
          if (axis === "v" || !m.cancelable) return undo?.();
          base = clientX > x0 ? x0 + 10 : x0 - 10; // 정해질 때까지 움직인 만큼은 빼서 툭 튀지 않게
        }
        if (m.cancelable) m.preventDefault();
        const dx = clientX - base;
        const d = dx < 0 ? 1 : -1;
        if (!cur || (dx !== 0 && d !== dir)) open(d, nextStop(latest.current.tab, latest.current.view, d));
        paint(to ? Math.max(-width, Math.min(width, dx)) : dx * 0.25);
        marks = [...marks.filter(([, t]) => m.timeStamp - t < 100), [clientX, m.timeStamp]];
      };
      const end = (m: TouchEvent) => {
        undo?.();
        if (!cur) return;
        // 놓기 직전 0.1초의 빠르기 (멈췄다 놓으면 0)
        const recent = marks.filter(([, t]) => m.timeStamp - t < 100);
        const [a, b] = [recent[0], recent[recent.length - 1]];
        const v = a && b && b[1] > a[1] ? (b[0] - a[0]) / (b[1] - a[1]) : 0;
        settle(m.type === "touchend" && !!to && lands(-dir * x, -dir * v, width));
      };
      // 누른 자리에 직접 달아요: 그 줄이 다시 그려져서 사라져도 손가락을 놓치지 않게
      target.addEventListener("touchmove", move as EventListener, { passive: false });
      target.addEventListener("touchend", end as EventListener);
      target.addEventListener("touchcancel", end as EventListener);
      undo = () => {
        undo = null;
        target.removeEventListener("touchmove", move as EventListener);
        target.removeEventListener("touchend", end as EventListener);
        target.removeEventListener("touchcancel", end as EventListener);
      };
    };
    el.addEventListener("touchstart", start, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      undo?.();
      el.removeEventListener("touchstart", start);
    };
  }, [box]);

  return { peek, go: (s: Stop) => api.current.go(s), flush: () => api.current.flush() };
}
