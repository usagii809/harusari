import type { Block } from "./types";
import { endOf } from "./blocks";

/**
 * 기록 찾기 (v0.13.92): 비고 · 분류 · 세부 이름에서 찾아요. 띄어 쓴 말은 모두 들어간 것만 (예: "신세계 회의").
 * 최근 것부터. 대소문자는 안 가려요
 */
export function findBlocks(blocks: Block[], query: string, labelOf: (b: Block) => string): Block[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return blocks
    .filter((b) => {
      const text = `${labelOf(b)} ${b.memo}`.toLowerCase();
      return words.every((w) => text.includes(w));
    })
    .sort((a, b) => b.start - a.start);
}

/** 찾은 기록의 시간 합 (ms, 지금까지만) */
export const foundTime = (blocks: Block[], now: number) => blocks.reduce((n, b) => n + Math.max(0, Math.min(endOf(b, now), now) - b.start), 0);
