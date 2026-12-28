// 확인 창에 보여줄 "전 → 후" 계산 (v1.21.119, 12/28 탱이). 화면은 ui/Confirm.tsx
import type { Block } from "./types";

/** 바뀐 것 한 줄. color가 있으면 글자 대신 색 동그라미 */
export interface Row { label: string; from: string; to: string; color?: boolean }

const NONE = "없음";
const LONG = 60; // 이보다 긴 글은 바뀐 곳 앞뒤만
const LEAD = 12;

/** 긴 글은 바뀐 곳이 보이게 앞을 줄여요 (앞이 같으면 어디가 바뀌었는지 안 보여서) */
export function around(a: string, b: string): [string, string] {
  if (a.length <= LONG && b.length <= LONG) return [a, b];
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const at = i > LEAD * 2 ? i - LEAD : 0;
  const cut = (s: string) => (at ? "…" : "") + s.slice(at, at + LONG) + (s.length > at + LONG ? "…" : "");
  return [cut(a), cut(b)];
}

/** [이름, 전, 후] 중에 바뀐 것만. 비어 있으면 "없음" */
export function rowsOf(items: [label: string, from: string, to: string, color?: boolean][]): Row[] {
  return items.flatMap(([label, from, to, color]) => {
    if (from === to) return [];
    const [a, b] = around(from, to);
    return [{ label, from: a || NONE, to: b || NONE, ...(color ? { color } : {}) }];
  });
}

/** 저장하면 같이 바뀌는 다른 기록 */
export interface Hit { before: Block; /** 없으면 통째로 사라져요 */ after?: Block }

/**
 * 저장하기 전(before) · 뒤(next)를 견줘서, 고치는 기록(skip) 말고 같이 사라지거나 줄어드는 기록.
 * 지금 하는 일을 지금 끝내고 새로 시작하는 건 평소 바꾸기라 안 세요 (recEnd = 지금 5분 내림까지는 그대로 남으니까)
 */
export function hitsOf(before: Block[], next: Block[], skip: string | undefined, recEnd: number): Hit[] {
  const left = new Map(next.map((b) => [b.id, b]));
  return before.flatMap((b): Hit[] => {
    if (b.id === skip) return [];
    const n = left.get(b.id);
    if (!n) return [{ before: b }];
    // 지금 하는 일과 같은 시각에 시작하면 같은 id로 내용만 바뀌어요 (startAt)
    if (n.cat !== b.cat || (n.sub ?? "") !== (b.sub ?? "") || n.memo !== b.memo) return [{ before: b }];
    if (n.start !== b.start) return [{ before: b, after: n }];
    if (n.end !== null && n.end < (b.end ?? recEnd)) return [{ before: b, after: n }];
    return [];
  });
}
