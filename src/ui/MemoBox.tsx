import { useLayoutEffect, useRef } from "react";
import { reveal } from "./useReveal";

const MEMO_MIN = 76; // 두 줄쯤
const MEMO_MAX = 172; // 여섯 줄쯤. 더 길면 칸 안에서 스크롤

/** 비고 칸: 쓰는 만큼 아래로 늘어나요 (v0.12, 12/22 탱이). x는 적은 글만 비워요 (v0.12.76). 추천 알약의 x는 LogSheet (v0.12.86) */
export function MemoBox({ value, onChange, label = "비고", placeholder = "설명을 입력하세요" }: { value: string; onChange: (v: string) => void; label?: string; placeholder?: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const top = el.scrollTop;
    const was = el.offsetHeight;
    el.style.height = `${MEMO_MIN}px`; // 줄어들 때도 맞게 다시 재요
    const h = el.scrollHeight + 2; // 위아래 테두리
    el.style.height = `${Math.max(MEMO_MIN, Math.min(MEMO_MAX, h))}px`;
    el.style.overflowY = h > MEMO_MAX ? "auto" : "hidden";
    el.scrollTop = top;
    // 쓰는 중에 늘어난 줄이 키보드 뒤로 들어가지 않게 (v1.20.114). 글자를 넣은 직후엔 브라우저가 커서를 맞추며 스크롤을 끊어서 다음 그리기 때
    if (el.offsetHeight > was && document.activeElement === el) requestAnimationFrame(() => reveal(el));
  }, [value]);
  return (
    <div className="relative shrink-0">
      <textarea
        ref={ref}
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="block w-full resize-none rounded-[10px] border border-[#D9D4C9] bg-white py-2.5 pl-3 pr-11 text-[15px] leading-6 outline-none focus:border-lavStrong"
      />
      {value && (
        <button type="button" aria-label={`${label} 지우기`} onClick={() => onChange("")} className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center">
          <span aria-hidden className="flex h-5 w-5 items-center justify-center rounded-full bg-[#B9B4A9]">
            <svg width="8" height="8" viewBox="0 0 8 8" stroke="#fff" strokeWidth="1.6" strokeLinecap="round"><path d="M1 1l6 6M7 1L1 7" /></svg>
          </span>
        </button>
      )}
    </div>
  );
}
