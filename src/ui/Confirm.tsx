import { useEffect, useRef, useSyncExternalStore } from "react";
import type { Row } from "../lib/diff";
import { useSwipeBack } from "./useSwipe";

// 지우기 · 수정 · 바꾸기 전에 묻는 창 (v1.21.119, 12/28 탱이). 모양은 "몇 시에 주무셨어요?" 창과 같아요
// - askRemove: 지우기 (빨간 버튼) · askEdit: 수정 (바뀐 것만 "전 → 후", 바뀐 게 없으면 안 물어요) · askReplace: 사진 · 파일 바꾸기 · ask: 그 밖
// - 창 바깥 · 왼쪽 끝에서 밀기 · 뒤로가기 · Esc는 모두 취소예요
// 쓰는 법: if (!(await askRemove("○○을 지울까요?"))) return;

interface Ask { title: string; note?: string; rows?: Row[]; yes: string; danger?: boolean }
interface Open extends Ask { id: number; at: number; done: (ok: boolean) => void }

let open: Open | null = null;
let count = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** 아이폰 홈 화면 앱에는 뒤로가기 버튼이 없어요. 기록을 쌓으면 옆으로 밀기와 부딪혀서 다른 곳에서만 써요 */
const withHistory = () => !(navigator as { standalone?: boolean }).standalone;
let pushed = false;
let skip = 0; // 우리가 부른 back()으로 올 popstate
const push = () => { history.pushState({ ask: true }, ""); pushed = true; };

function finish(ok: boolean, fromBack = false) {
  const o = open;
  if (!o) return;
  open = null;
  if (pushed && !fromBack) { skip++; history.back(); }
  pushed = false;
  emit();
  o.done(ok);
}
if (typeof window !== "undefined") {
  window.addEventListener("popstate", () => {
    if (skip) {
      // 닫자마자 또 물었으면 뒤로 간 다음에 쌓아요 (먼저 쌓으면 그게 빠져서 앱 밖으로 나가요)
      if (!--skip && open && withHistory()) push();
      return;
    }
    finish(false, true);
  });
}

export function ask(a: Ask): Promise<boolean> {
  finish(false);
  (document.activeElement as HTMLElement | null)?.blur?.(); // 키보드가 창을 가리지 않게
  return new Promise((done) => {
    open = { ...a, id: ++count, at: Date.now(), done };
    if (withHistory() && !skip) push();
    emit();
  });
}
/** 떠 있던 창을 취소로 닫아요 (알림을 눌러 다른 화면으로 갈 때) */
export const cancelAsk = () => finish(false);

/** 지우기. note = 사라지는 것 한 줄. 정말 되돌릴 수 있으면 "되돌릴 수 없어요"를 쓰지 않아요 */
export const askRemove = (title: string, note = "지우면 되돌릴 수 없어요", yes = "지우기") => ask({ title, note, yes, danger: true });
/** 수정. 바뀐 게 없으면 묻지 않고 true */
export const askEdit = (rows: Row[], note?: string) => (rows.length ? ask({ title: "이렇게 수정할까요?", rows, note, yes: "수정하기" }) : Promise.resolve(true));
/** 사진 · 파일 바꾸기 */
export const askReplace = (title: string, note = "지금 것은 사라져요") => ask({ title, note, yes: "바꾸기" });

const Value = ({ v, color, now }: { v: string; color?: boolean; now?: boolean }) =>
  color ? (
    <span role="img" aria-label={now ? "새 색" : "지금 색"} className="inline-block h-6 w-6 shrink-0 rounded-full" style={{ background: v }} />
  ) : (
    <span className={`min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere] ${now ? "font-bold" : "text-sub"}`}>{v}</span>
  );

/** 앱에 하나만 둬요 (App.tsx) */
export function ConfirmHost() {
  const o = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => open);
  return o ? <Box key={o.id} o={o} /> : null;
}

const GUARD = 350; // 저장을 두 번 톡톡 눌렀을 때 둘째 누르기가 확인 · 취소로 먹지 않게 (ms)

function Box({ o }: { o: Open }) {
  const box = useRef<HTMLDivElement>(null);
  const no = useRef<HTMLButtonElement>(null);
  useSwipeBack(box, () => finish(false));
  useEffect(() => {
    no.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish(false);
      if (e.key !== "Tab") return;
      // 뒤 화면으로 넘어가지 않게 두 버튼 사이만
      const list = [...(box.current?.querySelectorAll("button") ?? [])];
      const i = list.indexOf(document.activeElement as HTMLButtonElement);
      e.preventDefault();
      list[(i + (e.shiftKey ? -1 : 1) + list.length) % list.length]?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const press = (ok: boolean) => { if (Date.now() - o.at >= GUARD) finish(ok); };

  return (
    <div ref={box} className="fixed inset-0 z-[60] flex items-end bg-black/30" onClick={() => press(false)} role="dialog" aria-modal="true" aria-label={o.title}>
      <div className="safe-bottom mx-auto flex max-h-[85%] w-full max-w-md flex-col gap-3 rounded-t-3xl bg-ground px-5 pt-5" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-[17px] font-bold [overflow-wrap:anywhere] [word-break:keep-all]">{o.title}</h2>
        {!!o.rows?.length && (
          <dl className="min-h-0 divide-y divide-[#EFECE5] overflow-y-auto overscroll-contain rounded-2xl bg-white px-4">
            {o.rows.map((r, i) => (
              <div key={i} className="flex flex-col gap-0.5 py-2.5">
                <dt className="text-[13px] text-sub">{r.label}</dt>
                <dd className="flex items-center gap-2 text-[15px] leading-[22px]">
                  <Value v={r.from} color={r.color} />
                  <span aria-hidden className="shrink-0 text-sub">→</span>
                  <Value v={r.to} color={r.color} now />
                </dd>
              </div>
            ))}
          </dl>
        )}
        {o.note && <p className="text-sm leading-normal text-sub [word-break:keep-all]">{o.note}</p>}
        <div className="mb-3 grid shrink-0 grid-cols-2 gap-2 pt-1">
          <button ref={no} onClick={() => press(false)} className="h-[54px] rounded-[14px] border border-line bg-white text-base font-medium">취소</button>
          <button onClick={() => press(true)} className={`h-[54px] rounded-[14px] text-base font-bold ${o.danger ? "bg-danger text-white" : "bg-peach text-peachInk"}`}>{o.yes}</button>
        </div>
      </div>
    </div>
  );
}
