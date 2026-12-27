import { useEffect, useRef, useState } from "react";
import { moveFor } from "../lib/reveal";

// 누르면 아래에 새로 나오는 칸이 화면 밖 · 아래 탭 뒤 · 키보드 뒤에 가리지 않게 (v1.20.114, 12/27 탱이)
// - 펼칠 때: 가린 만큼만 부드럽게 내려가요. 이미 다 보이면 그대로
// - 접을 때: 맨 아래까지 내려 본 상태면 페이지가 짧아지면서 화면이 튀어요. 그만큼 빈 자리(Gap)를 잠깐 두고, 위로 올리면 없애요
// 스크롤되는 곳(창 · 탭 화면 · 로그인)은 data-scroll을 달고 맨 끝에 Gap을 둬요

export const Gap = () => <div data-gap aria-hidden />;

interface Place { root: HTMLElement; box: Element; page: boolean; gap: HTMLElement | null }

/** 지금 맨 위에 떠 있는 스크롤 화면 */
function current(): Place | null {
  const all = document.querySelectorAll<HTMLElement>("[data-scroll]");
  const root = all[all.length - 1];
  if (!root) return null;
  const page = root.dataset.scroll === "page";
  return { root, page, box: page ? document.scrollingElement ?? document.documentElement : root, gap: root.querySelector<HTMLElement>(":scope > [data-gap]") };
}

const maxTop = (p: Place) => p.box.scrollHeight - p.box.clientHeight;
/** 빈 자리를 뺀, 원래 내려갈 수 있는 끝 */
const naturalTop = (p: Place) => maxTop(p) - (p.gap?.offsetHeight ?? 0);
const keyboardUp = () => !!window.visualViewport && document.documentElement.clientHeight - window.visualViewport.height > 120;
const behavior = (): ScrollBehavior => (matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");

const watching = new WeakSet<HTMLElement>();
/** top까지 내려갈 수 있게 끝에 빈 자리를 둬요. 위로 올리는 만큼 다시 줄어요 */
function makeRoom(p: Place, top: number) {
  const gap = p.gap;
  const more = Math.ceil(top - maxTop(p));
  if (!gap || more <= 0) return;
  gap.style.height = `${gap.offsetHeight + more}px`;
  if (watching.has(gap)) return;
  watching.add(gap);
  const target = p.page ? window : p.box;
  let last = p.box.scrollTop;
  const onScroll = () => {
    const now = p.box.scrollTop;
    const up = now < last;
    last = now;
    if (gap.isConnected) {
      if (!up) return;
      const h = Math.max(0, Math.ceil(now - naturalTop(p)));
      if (h < gap.offsetHeight) gap.style.height = `${h}px`;
      if (h > 0) return;
    }
    watching.delete(gap);
    target.removeEventListener("scroll", onScroll);
  };
  target.addEventListener("scroll", onScroll, { passive: true });
}

/** 키보드 때문에 둔 빈 자리는 키보드가 내려가면 부드럽게 없애요 */
function dropRoomWithKeyboard(p: Place) {
  const vv = window.visualViewport;
  if (!vv) return;
  const onResize = () => {
    if (keyboardUp()) return;
    vv.removeEventListener("resize", onResize);
    const end = naturalTop(p);
    if (p.gap?.isConnected && p.box.scrollTop > end) p.box.scrollTo({ top: end, behavior: behavior() });
  };
  vv.addEventListener("resize", onResize);
}

/** 정말 보이는 범위: 키보드 · 아래 탭 · 아이폰 홈 막대를 빼요 */
function viewOf(p: Place) {
  const vv = window.visualViewport;
  const height = document.documentElement.clientHeight;
  const top = vv?.offsetTop ?? 0;
  const seen = top + (vv?.height ?? height);
  if (p.page) return { top, bottom: Math.min(seen, document.querySelector("nav")?.getBoundingClientRect().top ?? height) };
  const r = p.root.getBoundingClientRect();
  // 창 안쪽의 safe-bottom = max(12px, 홈 막대)
  const pad = parseFloat(getComputedStyle(p.root.firstElementChild ?? p.root).paddingBottom) || 0;
  return { top: Math.max(top, r.top), bottom: Math.min(seen, r.bottom - (pad > 12 ? pad : 0)) };
}

/** el이 가렸으면 다 보일 만큼만 부드럽게 옮겨요 */
export function reveal(el: Element, keep?: Element | null) {
  const p = current();
  if (!p || !p.root.contains(el)) return;
  const by = moveFor(el.getBoundingClientRect(), viewOf(p), keep?.getBoundingClientRect());
  if (Math.abs(by) < 1) return;
  const top = p.box.scrollTop + by;
  if (keyboardUp() && top > maxTop(p)) {
    makeRoom(p, top);
    dropRoomWithKeyboard(p);
  }
  p.box.scrollTo({ top, behavior: behavior() });
}

/**
 * 누른 자리에서 부르면 화면이 다시 그려진 뒤에 움직여요.
 * - show(): 새로 나온 칸(ref)이 다 보이게
 * - hold(): 접거나 끌 때. 화면이 튀지 않게만 해요
 * keep: 화면 밖으로 밀려나면 안 되는 것의 선택자 (예: 누른 날짜)
 */
export function useReveal<T extends HTMLElement>(keep?: string) {
  const ref = useRef<T>(null);
  const job = useRef<{ p: Place; top: number; show: boolean } | null>(null);
  const [, redraw] = useState(0);
  const ask = (show: boolean) => {
    const p = current();
    if (!p) return;
    job.current = { p, top: p.box.scrollTop, show };
    redraw((n) => n + 1);
  };
  useEffect(() => {
    const j = job.current;
    if (!j) return;
    job.current = null;
    // 짧아져서 저절로 올라간 만큼 되돌려요
    if (j.p.box.scrollTop < j.top) {
      makeRoom(j.p, j.top);
      j.p.box.scrollTop = j.top;
    }
    if (j.show && ref.current) reveal(ref.current, keep ? j.p.root.querySelector(keep) : null);
  });
  return { ref, show: () => ask(true), hold: () => ask(false) };
}
