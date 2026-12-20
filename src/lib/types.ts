// 하루살이 데이터 구조

/** "이 시간은 어땠나요?" */
export type Rating = "best" | "good" | "meh" | "worst";

/** 기록 한 칸: start ~ end. end가 null이면 "지금 하는 일" (진행 중) */
export interface Block {
  id: string;
  /** 시작 시각 (ms) · 항상 10분 단위 */
  start: number;
  /** 끝 시각 (ms) · 10분 단위 · null이면 진행 중 */
  end: number | null;
  /** 분류 id (categories.ts) */
  cat: string;
  /** 비고 */
  memo: string;
  rating?: Rating;
}

export interface Category {
  id: string;
  name: string;
  color: string;
}

/** 목표: 기록한 분류에서 자동으로 채워져요 */
export interface Goal {
  id: string;
  cat: string;
  /** day = 하루 minutes분 / weekMinutes = 주 minutes분 / weekCount = 주 count일 (그 분류를 기록한 날 수) */
  kind: "day" | "weekMinutes" | "weekCount";
  minutes?: number;
  count?: number;
}

export interface AppData {
  v: 1;
  blocks: Block[];
  goals: Goal[];
  /** 마지막으로 본 업데이트 내역 버전 (NEW 표시용) */
  seenVersion?: string;
  name?: string;
}
