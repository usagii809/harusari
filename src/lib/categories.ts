import type { Category, Rating } from "./types";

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

export const RATINGS: { id: Rating; label: string }[] = [
  { id: "best", label: "최고예요" },
  { id: "good", label: "좋아요" },
  { id: "meh", label: "그저 그래요" },
  { id: "worst", label: "최악이에요" }
];
export const ratingLabel = (r?: Rating) => RATINGS.find((x) => x.id === r)?.label ?? "";
