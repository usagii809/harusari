// 하루살이 데이터 구조

/** "이 시간은 어땠나요?" */
export type Rating = "best" | "good" | "meh" | "worst";

/** 기록 한 칸: start ~ end. end가 null이면 "지금 하는 일" (진행 중). start가 지금 뒤면 미리 적은 기록 (합계 · 목표 · 알림은 지금까지만 세요, v0.10.65) */
export interface Block {
  id: string;
  /** 시작 시각 (ms) · 5분 단위 (v0.10 전 기록은 10분 단위) */
  start: number;
  /** 끝 시각 (ms) · 5분 단위 · null이면 진행 중 */
  end: number | null;
  /**
   * 진행 중인 칸의 끝 예정 (ms, v0.10). 빠른 입력에서 지금을 걸쳐 고르거나, 일정 · 미리 적은 기록이 시작되면 생겨요.
   * 타임라인에 이 시각까지 이어서 그려지고, 이 시각이 되면 저절로 끝나요 (auto.ts settle). 끝난 칸에는 없어요
   */
  until?: number;
  /** 분류 id (categories.ts) */
  cat: string;
  /** 세부 id (분류 목록의 subs, 예: meal → lunch). 안 골라도 돼요 (v0.6.0) */
  sub?: string;
  /** 비고 */
  memo: string;
  rating?: Rating;
}

/**
 * 분류. id는 한 번 정하면 안 바꿔요 (이미 적은 기록이 이름 · 색을 따라오게).
 * 지우기 대신 숨기기: 빠른 입력에는 안 나오고, 이미 적은 기록은 그대로 보여요 (v0.7.0)
 */
export interface Category {
  id: string;
  name: string;
  color: string;
  hidden?: boolean;
  /** 세부 (순서대로 보여요) */
  subs: Sub[];
}

/** 분류 밑 세부 (예: 운동 → 헬스 · 산책). id는 한 번 정하면 안 바꿔요. 지우면 숨겨요 (기록에 이름이 남게) */
export interface Sub {
  id: string;
  name: string;
  hidden?: boolean;
}

/** 목표: 화면은 v1.22.121에 뺐어요. 계정에 저장된 값만 그대로 둬요 (profile 문서를 통째로 써서) */
export interface Goal {
  id: string;
  cat: string;
  /** day = 하루 minutes분 / weekMinutes = 주 minutes분 / weekCount = 주 count일 (그 분류를 기록한 날 수) */
  kind: "day" | "weekMinutes" | "weekCount";
  minutes?: number;
  count?: number;
}

/** 반복: 없음 · 매주(같은 요일) · 매년(같은 날짜, 생일 같은 것) */
export type Repeat = "none" | "weekly" | "yearly";

/**
 * 일정 하나. 날짜 · 시각은 문자열로 저장해요 (기기 시간대가 달라져도, Worker가 UTC로 돌아도 같은 날로 읽히게).
 * - 종일: date ~ endDate 날짜 위 띠로만 보여요 (타임라인 칸은 차지하지 않아요). 내일 브리핑에 들어가요
 * - 시간: date · time에 시작, minutes분 동안. remind면 10분 전 알림
 */
export interface Plan {
  id: string;
  title: string;
  allDay: boolean;
  /** 시작 날짜 "YYYY-MM-DD" */
  date: string;
  /** 종일 여러 날일 때 끝 날짜 (그날 포함). 하루짜리면 없음 */
  endDate?: string;
  /** 시간 일정의 시작 "HH:MM" (식당 예약 18:45처럼 아무 분이나 돼요) */
  time?: string;
  /** 시간 일정의 길이 (분) */
  minutes?: number;
  repeat: Repeat;
  memo: string;
  /** 시간 일정: 10분 전 알림 */
  remind?: boolean;
  /** 시간 일정: 시작 시각이 되면 이 분류로 "지금 하는 일"이 저절로 바뀌어요 (v0.10, 예전엔 시작 버튼) */
  cat?: string;
  /** 세부 (예전 예약만) */
  sub?: string;
  /**
   * 예전 예약 (v0.10.57 ~ v0.10.64): 빠른 입력에서 지금 뒤에 넣은 칸. 지금은 바로 기록(Block)으로 저장해서 새로 안 생겨요.
   * 남아 있으면 앱이 열릴 때 기록으로 옮기고 지워요 (auto.ts). memo = 기록 비고, title = 비고 또는 분류 이름
   */
  slot?: boolean;
  /** 자동 시작한 회차의 첫날들 "YYYY-MM-DD" (최근 20개). 시작한 기록을 지워도 다시 안 생기게 */
  started?: string[];
}

/** 영양제 하나 (예: 오메가3). 이름을 바꿔도 체크가 따라오게 id로 (v0.10.69) */
export interface Pill {
  id: string;
  name: string;
}

/**
 * 챙기기 하나 (v0.9.0, 나 → 챙기기). 정한 시각에 알림이 오고, 한 시각을 done에 쌓아요.
 * - pill(영양제): 매일 time에 "영양제 드셨어요?" · 그 시간 영양제를 그날 다 먹었으면 안 울려요
 * - plant(식물): 마지막으로 물 준 날부터 every일이 지나면 time에 "식물 물 줄 시간이에요" · 그날 물 줬으면 안 울려요.
 *   "내일 다시"를 누르면 snooze 날짜로 옮겨요 (그날까지는 요일 알림 대신 그날만)
 */
export interface CareItem {
  id: string;
  kind: "pill" | "plant";
  name: string;
  /** 알림 시각 "HH:MM" */
  time: string;
  /** 영양제: 먹는 것 이름을 이은 글 (예: 종합비타민 · 오메가3). 알림 문구용, pills에서 만들어요 */
  what?: string;
  /** 영양제: 이 시간에 먹는 것 하나하나 (v0.10.69. 옛 항목은 없어서 what을 나눠 읽어요 → care.ts pillsOf) */
  pills?: Pill[];
  /** 영양제: 날짜 "YYYY-MM-DD" → 그날 먹은 영양제 id (v0.10.69, 시각은 안 남겨요. 최근 60일) */
  ate?: Record<string, string[]>;
  /** 식물: 예전에 정한 물 주는 요일 (0 = 일 ~ 6 = 토). every가 없을 때 주기로 바꿔 읽기만 해요 (care.ts plantEvery) */
  days?: number[];
  /** 식물: 물 주는 주기, 며칠마다 (마지막으로 물 준 날부터) */
  every?: number;
  /** 식물: "내일 다시" → 이 날짜 "YYYY-MM-DD"에 다시 알려요 */
  snooze?: string;
  /** 물 준 시각들 (ms, 오래된 것부터, 최근 60개까지). 영양제는 그날 다 먹었다는 표시 (그날 정오, 알림 서버가 봐요) */
  done: number[];
  /** 같은 종류 안에서 보이는 순서 (식물). 영양제는 시각 순 */
  order: number;
}

/**
 * 인생 기록 하나 (v0.16.99, 인생 탭). 크기는 date 길이로 알아요 (따로 저장하지 않아서 어긋날 일이 없어요)
 * "2020" = 1년 / "2020-03" = 한 달 / "2020-03-14" = 하루
 */
export interface LifeEntry {
  id: string;
  date: string;
  title: string;
  memo: string;
  /** 하고 싶은 일이면 true. "했어요"를 누르면 없어져요 */
  wish?: boolean;
}

/**
 * 할 일 하나 (v1.22.121). 시간을 안 정한 일이에요 (시각이 있으면 일정)
 * today면 오늘 할 일, 아니면 나중에 할 일
 */
export interface Todo {
  id: string;
  title: string;
  memo: string;
  /** 적은 시각 (ms) */
  at: number;
  /** 오늘 할 일. 못 끝내면 다음 날에도 오늘에 남아요 */
  today?: boolean;
  /** 오늘 할 일에 들어온 날 "YYYY-MM-DD" (며칠째 표시, v1.23.123). 없으면 적은 날 */
  from?: string;
  /** 중요도 상 · 중 · 하. 없으면 표시 없음 (v1.23.122, 예전 "제일 중요" top은 상으로 읽어요) */
  level?: Level;
  /** 나중에 할 일: 다시 볼 날 "YYYY-MM-DD". 그날부터 오늘 할 일 */
  later?: string;
  cat?: string;
  sub?: string;
  /** 끝낸 시각 (ms) */
  done?: number;
  /** 시작해서 만든 기록 (지금 하는 일이면 "하는 중"). end = 완료하면서 같이 끝낸 시각, until = 그때 있던 끝 예정 (완료 취소 때 이어 써요) */
  run?: { id: string; cat: string; end?: number; until?: number };
}

/** 할 일 중요도: 상 · 중 · 하 */
export type Level = "high" | "mid" | "low";

/** 인생 시기 (예: 학교 · 회사). 해 단위예요. to가 null이면 지금도 이어지는 중 */
export interface LifeEra {
  id: string;
  name: string;
  color: string;
  from: number;
  to: number | null;
}

export interface AppData {
  v: 1;
  blocks: Block[];
  goals: Goal[];
  /** 일정 (v0.4.0부터. 옛 데이터에는 없어서 불러올 때 []로 채워요) */
  plans: Plan[];
  /** 마지막으로 본 업데이트 내역 버전 (NEW 표시용) */
  seenVersion?: string;
  name?: string;
  /** 프로필 사진 (240px 정사각 JPEG data URL, 20KB쯤. v0.9.46, 계정 meta/profile에 같이 저장) */
  photo?: string;
  /** 분류 · 세부 목록 (순서 = 보이는 순서). 없으면 기본 13개 (v0.7.0, 계정 meta/profile에 같이 저장) */
  cats?: Category[];
  /** 빠른 입력 비고 알약에서 뺀 것 (`memoKey`, v0.12.86, 계정 meta/profile에 같이 저장). 같은 비고를 다시 저장하면 빠져요 */
  hiddenMemos?: string[];
  /** 챙기기: 영양제 · 식물 (v0.9.0. 옛 데이터에는 없어서 불러올 때 []로 채워요) */
  care: CareItem[];
  /** 인생 기록 · 시기 (v0.16.99. 옛 데이터 · 백업에는 없어요) */
  lifeEntries?: LifeEntry[];
  lifeEras?: LifeEra[];
  /** 할 일 (v1.22.121. 옛 데이터 · 백업에는 없어요) */
  todos?: Todo[];
  /** 태어난 해 (세는나이로 1살인 해, 계정 meta/profile에 같이 저장). 없으면 life.ts DEFAULT_BIRTH */
  birth?: number;
}
