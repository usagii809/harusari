import type { ReactNode } from "react";
import { addSubByName, cat } from "../lib/categories";
import type { Sub } from "../lib/types";
import { Dot } from "./parts";
import { useReveal } from "./useReveal";

// 빠른 입력(LogSheet)과 일정 추가 · 고치기(PlanSheet)가 같이 쓰는 칸들 (v0.12.90)
// 두 화면은 늘 같은 모양이어야 해서 (12/23 탱이) 여기 한 곳만 고치면 둘 다 바뀌어요

/** 시작 · 끝 큰 칸 */
export function TimeButton({ label, value, on, onClick }: { label: string; value: string; on: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={`flex h-14 flex-col items-start justify-center gap-px whitespace-nowrap rounded-xl px-3.5 ${on ? "border-2 border-lavStrong bg-[#F7F4FD]" : "border border-line bg-white"}`}
    >
      <span className="text-xs text-sub">{label}</span>
      <span className="text-[22px] font-bold leading-tight">{value}</span>
    </button>
  );
}

const NUDGES = [[-60, "−1시간"], [-5, "−5분"], [5, "+5분"], [60, "+1시간"]] as const;
/** 고른 시각(시작 · 끝)을 조금씩 옮기는 버튼 한 줄 (v1.19.106). 갈 수 없는 만큼은 흐리게 */
export function NudgeRow({ label, can, onNudge }: { label: string; can: (min: number) => boolean; onNudge: (min: number) => void }) {
  return (
    <div role="group" aria-label={`${label} 시각 옮기기`} className="grid grid-cols-4 gap-1.5">
      {NUDGES.map(([min, text]) => (
        <button
          key={min}
          disabled={!can(min)}
          onClick={() => onNudge(min)}
          className="h-11 touch-manipulation whitespace-nowrap rounded-[10px] bg-lav text-[14px] font-bold text-lavInk active:bg-lavLine disabled:opacity-40"
        >
          {text}
        </button>
      ))}
    </div>
  );
}

/** 휠을 담는 곳 (가운데 고른 줄 표시) */
export function WheelBox({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex h-[132px] justify-center gap-2">
      <div className="pointer-events-none absolute inset-x-0 top-11 h-11 rounded-[10px] bg-lav" />
      {children}
    </div>
  );
}
/** 시 : 분 사이 */
export const Colon = () => <div className="relative flex items-center text-[22px] font-bold">:</div>;

const SHOWN = 7;
/** 분류 4칸씩: 자주 쓰는 7개 + 더 보기. 고른 분류가 7개 밖이면 마지막 칸에 보여요 */
export function CatGrid({ ids, value, onPick, open, onToggle }: { ids: string[]; value: string; onPick: (id: string) => void; open: boolean; onToggle: () => void }) {
  const all = useReveal<HTMLDivElement>();
  const toggle = () => {
    if (open) all.hold();
    else all.show();
    onToggle();
  };
  const top = ids.slice(0, SHOWN);
  if (value && !top.includes(value)) {
    if (top.length === SHOWN) top.pop();
    top.push(value);
  }
  return (
    <div ref={all.ref} className="grid grid-cols-4 gap-1.5">
      {(open ? ids : top).map((id) => (
        <button
          key={id}
          onClick={() => onPick(id)}
          aria-pressed={value === id}
          className={`flex h-[42px] items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] bg-white px-0.5 text-[13px] tracking-tight ${value === id ? "border-2 border-lavStrong font-bold" : "border border-line"}`}
        >
          <Dot id={id} />{cat(id).name}
        </button>
      ))}
      {ids.length > SHOWN && (
        <button onClick={toggle} className="h-[42px] rounded-[10px] border border-dashed border-line bg-white text-[13px] text-sub">
          {open ? "접기" : "더 보기"}
        </button>
      )}
    </div>
  );
}

/** 세부 알약 (고른 걸 또 누르면 풀려요). 끝의 "+ 추가"는 새 세부를 만들고 바로 골라요 */
export function SubChips({ catId, subs, value, onPick }: { catId: string; subs: Sub[]; value: string; onPick: (id: string) => void }) {
  const add = () => {
    const id = addSubByName(catId, prompt("새 세부 이름") ?? "");
    if (id) onPick(id);
  };
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="w-[30px] text-[13px] text-sub">세부</span>
      {subs.map((s) => (
        <button
          key={s.id}
          onClick={() => onPick(value === s.id ? "" : s.id)}
          aria-pressed={value === s.id}
          className={`min-h-8 rounded-full px-3 text-[13px] ${value === s.id ? "border-2 border-lavStrong bg-lav" : "border border-line bg-white"}`}
        >
          {s.name}
        </button>
      ))}
      <button onClick={add} className="min-h-8 rounded-full border border-dashed border-lavLine bg-white px-3 text-[13px] font-bold text-lavInk">+ 추가</button>
    </div>
  );
}
