// 인생 화면들이 같이 쓰는 부품 (v0.16.99)
import type { ReactNode, SelectHTMLAttributes } from "react";
import { keyOf } from "../../lib/plans";
import { useNow } from "../../lib/store";

/** 오늘 "YYYY-MM-DD" (자정이 지나거나 앱을 다시 보면 바뀌어요) */
export const useToday = () => keyOf(useNow(60_000));

export const field = "h-12 w-full min-w-0 rounded-[10px] border border-[#D9D4C9] bg-white px-3 text-base outline-none focus:border-lavStrong";
export const Pick = (p: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={`${field} appearance-none text-center`} style={{ textAlignLast: "center" }} />;

export const AddButton = ({ onClick, children = "+ 기록" }: { onClick: () => void; children?: ReactNode }) => (
  <button onClick={onClick} className="min-h-11 shrink-0 rounded-[10px] bg-lav px-3.5 text-sm font-medium">{children}</button>
);

/** 기간 넘기기 ‹ 제목 › */
export function Stepper({ title, sub, prev, next, unit }: { title: string; sub?: string; prev?: () => void; next?: () => void; unit: string }) {
  const btn = "h-11 w-11 text-2xl text-sub disabled:opacity-25";
  return (
    <div className="flex items-center justify-between">
      <button aria-label={`이전 ${unit}`} disabled={!prev} onClick={prev} className={btn}>‹</button>
      <div className="text-center">
        <h1 className="text-[24px] font-bold tracking-tight">{title}</h1>
        {sub && <div className="text-[13px] text-sub">{sub}</div>}
      </div>
      <button aria-label={`다음 ${unit}`} disabled={!next} onClick={next} className={btn}>›</button>
    </div>
  );
}
