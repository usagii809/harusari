import { forwardRef, useRef, type ReactNode } from "react";
import { cat } from "../lib/categories";
import { Gap } from "./useReveal";
import { useSwipeBack } from "./useSwipe";

export function Dot({ id, size = 8 }: { id: string; size?: number }) {
  return <span aria-hidden className="inline-block shrink-0 rounded-full" style={{ width: size, height: size, background: cat(id).color }} />;
}

/** 파스텔 색을 흰색과 반반 섞어 더 연하게 (고른 칸 바탕 · 지금 뒤 기록) */
export const tint = (hex: string) =>
  "#" + [1, 3, 5].map((i) => Math.round((parseInt(hex.slice(i, i + 2), 16) + 255) / 2).toString(16).padStart(2, "0")).join("");

export const Card = forwardRef<HTMLDivElement, { children: ReactNode; className?: string }>(function Card({ children, className = "" }, ref) {
  return <div ref={ref} className={`rounded-2xl bg-white ${className}`}>{children}</div>;
});

export function Bar({ pct, color }: { pct: number; color: string }) {
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-line">
      <div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, pct))}%`, background: color }} />
    </div>
  );
}

/** 화면 전체를 덮는 판. 왼쪽 끝에서 밀면 뒤로 (v0.12). 겹쳐 띄우면 밀 때 뒤 화면이 보여요 */
export function Layer({ label, onBack, children }: { label: string; onBack: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useSwipeBack(box, onBack);
  return (
    <div ref={box} data-scroll="layer" className="fixed inset-0 z-40 overflow-y-auto overflow-x-hidden overscroll-none bg-ground" role="dialog" aria-modal="true" aria-label={label}>
      <div className="safe-top safe-bottom mx-auto flex min-h-full max-w-md flex-col gap-3 px-5">
        {children}
      </div>
      <Gap />
    </div>
  );
}

/** 닫기 버튼이 있는 창 (빠른 입력 · 일정 · 할 일 · 업데이트 내역) */
export function Sheet({ title, onClose, children, right, heading, back = "닫기" }: { title: string; onClose: () => void; children: ReactNode; right?: ReactNode; heading?: string; back?: string }) {
  return (
    <Layer label={title} onBack={onClose}>
      <div className="relative flex min-h-11 items-center justify-between">
        {heading && <h1 className="pointer-events-none absolute inset-x-16 text-center text-base font-bold">{heading}</h1>}
        <button onClick={onClose} className="min-h-11 pr-4 text-[15px] text-accent">{back}</button>
        {right}
      </div>
      {children}
    </Layer>
  );
}

/** 켜고 끄기 */
export function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: () => void; label: string; disabled?: boolean }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className={`relative h-[30px] w-[50px] shrink-0 rounded-full transition-colors disabled:opacity-50 ${on ? "bg-lavStrong" : "bg-line"}`}
    >
      <span className={`absolute top-[3px] h-6 w-6 rounded-full bg-white shadow transition-all ${on ? "left-[23px]" : "left-[3px]"}`} />
    </button>
  );
}

/** 몇 개 중 하나 고르기 (인생 · 할 일) */
export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-1 rounded-[12px] bg-[#ECE8E0] p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => (
        <button
          key={o.id}
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={`h-10 rounded-[9px] text-sm ${value === o.id ? "bg-white font-bold" : "text-sub"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
