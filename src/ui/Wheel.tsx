import { useEffect, useLayoutEffect, useRef } from "react";

const IH = 44; // 휠 한 칸 높이

/** 시각 휠: 위아래로 굴려 고르기 (스크롤 스냅). 고를 수 없는 값이면 저절로 제자리로 돌아가요 */
export function Wheel({ items, index, onChange, label }: { items: string[]; index: number; onChange: (i: number) => void; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const idx = useRef(index);
  idx.current = index;
  const cb = useRef(onChange);
  cb.current = onChange;
  const timer = useRef(0);

  useLayoutEffect(() => {
    const el = ref.current;
    if (el && Math.round(el.scrollTop / IH) !== index) el.scrollTop = index * IH;
  }, [index]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const settle = () => {
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const el = ref.current;
      if (!el) return;
      const i = Math.max(0, Math.min(items.length - 1, Math.round(el.scrollTop / IH)));
      if (i !== idx.current) cb.current(i);
      timer.current = window.setTimeout(() => {
        const el2 = ref.current;
        if (el2 && Math.round(el2.scrollTop / IH) !== idx.current) el2.scrollTo({ top: idx.current * IH, behavior: "smooth" });
      }, 150);
    }, 120);
  };

  return (
    <div ref={ref} onScroll={settle} role="listbox" aria-label={label} className="wheel relative h-[132px] w-20 snap-y snap-mandatory overflow-y-scroll">
      <div className="h-11" />
      {items.map((t, i) => (
        <button
          key={t}
          role="option"
          aria-selected={i === index}
          onClick={() => ref.current?.scrollTo({ top: i * IH, behavior: "smooth" })}
          className={`flex h-11 w-full snap-center items-center justify-center ${i === index ? "text-2xl font-bold text-ink" : "text-lg font-medium text-[#77736B]"}`}
        >
          {t}
        </button>
      ))}
      <div className="h-11" />
    </div>
  );
}
