import type { Category, Rating, Sub } from "./types";

// 분류는 "무엇으로"가 아니라 "무엇을 위해"로 나눠요 (기준: 나중에 돌아볼 때 뭐라고 묶어서 보고 싶은지)
// - 유튜브 지식인사이드 → 공부 + 비고, 그냥 쇼츠 → 휴식 + 비고 "유튜브"
// - 휴식 = 쉬려고 (넷플릭스 · 낮잠) / 취미 = 즐기려고 (게임 · 피크민)
// - 살림 = 집 굴러가게 하는 일 (설거지 · 청소 · 장보기) / 씻기 = 샤워 · 양치 · 세수
// - 프로젝트 = 개인 프로젝트, 비고에 프로젝트 이름 / 모임 = 친구 · 약속
// - 가족 분류는 없어요: 와이프와 거의 모든 걸 같이 해서, 같이 한 일도 하는 일로 분류해요
export const CATEGORIES: Category[] = [
  { id: "work", name: "회사", color: "#A5B8F0" },
  { id: "project", name: "프로젝트", color: "#8EC3E6" },
  { id: "study", name: "공부", color: "#C3B1F0" },
  { id: "read", name: "독서", color: "#8FCFD4" },
  { id: "exercise", name: "운동", color: "#A8DCB0" },
  { id: "meal", name: "식사", color: "#F6BE9A" },
  { id: "wash", name: "씻기", color: "#D4E8A8" },
  // id는 예전 그대로(chore · social)라 이미 적은 기록도 새 이름으로 보여요
  { id: "chore", name: "살림", color: "#DCC3A0" },
  { id: "move", name: "이동", color: "#C9CDD2" },
  { id: "rest", name: "휴식", color: "#F7D98B" },
  { id: "hobby", name: "취미", color: "#E7B7E3" },
  { id: "social", name: "모임", color: "#F2B1C6" },
  { id: "sleep", name: "수면", color: "#B9BEC9" }
];

const byId = new Map(CATEGORIES.map((c) => [c.id, c]));
export const cat = (id: string): Category => byId.get(id) ?? { id, name: id, color: "#C9CDD2" };

// 세부: 분류 밑 한 단계 (v0.6.0). 기록에는 세부 id가 들어가요 (이름을 바꿔도 이미 적은 기록이 따라오게)
// - 회사는 일이 너무 방대해서 세부 대신 비고에 적어요 (12/20 탱이)
// - 지금은 기본값만. 추가 · 이름 바꾸기 · 지우기는 4-2에서 (계정에 저장)
export const SUBS: Record<string, Sub[]> = {
  meal: [{ id: "breakfast", name: "아침" }, { id: "lunch", name: "점심" }, { id: "dinner", name: "저녁" }, { id: "snack", name: "간식" }],
  exercise: [{ id: "gym", name: "헬스" }, { id: "walk", name: "산책" }, { id: "run", name: "러닝" }],
  rest: [{ id: "netflix", name: "넷플릭스" }, { id: "youtube", name: "유튜브" }, { id: "nap", name: "낮잠" }],
  study: [{ id: "lecture", name: "강의" }, { id: "book", name: "책" }, { id: "video", name: "영상" }],
  chore: [{ id: "dishes", name: "설거지" }, { id: "clean", name: "청소" }, { id: "groceries", name: "장보기" }],
  hobby: [{ id: "game", name: "게임" }, { id: "pikmin", name: "피크민" }]
};
export const subsOf = (catId: string): Sub[] => SUBS[catId] ?? [];
export const subName = (catId: string, subId?: string): string =>
  subId ? subsOf(catId).find((s) => s.id === subId)?.name ?? subId : "";
/** "식사 · 점심" (세부가 없으면 "식사") */
export const label = (catId: string, subId?: string): string => {
  const s = subName(catId, subId);
  return s ? `${cat(catId).name} · ${s}` : cat(catId).name;
};

/** 받침이 있으면 "은", 없으면 "는" (회사는 · 운동은) */
export function eunNeun(word: string): string {
  const c = word.charCodeAt(word.length - 1);
  if (c >= 0xac00 && c <= 0xd7a3) return (c - 0xac00) % 28 ? "은" : "는";
  return "는";
}

export const RATINGS: { id: Rating; label: string }[] = [
  { id: "best", label: "최고예요" },
  { id: "good", label: "좋아요" },
  { id: "meh", label: "그저 그래요" },
  { id: "worst", label: "최악이에요" }
];
export const ratingLabel = (r?: Rating) => RATINGS.find((x) => x.id === r)?.label ?? "";
