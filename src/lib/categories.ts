import type { Category, Rating } from "./types";

// 분류는 "무엇으로"가 아니라 "무엇을 위해"로 나눠요
// (유튜브 지식인사이드 → 공부 + 비고 "유튜브 지식인사이드", 그냥 쇼츠 → 휴식 + 비고 "유튜브")
export const CATEGORIES: Category[] = [
  { id: "work", name: "회사", color: "#A5B8F0" },
  { id: "study", name: "공부", color: "#C3B1F0" },
  { id: "read", name: "독서", color: "#8FCFD4" },
  { id: "exercise", name: "운동", color: "#A8DCB0" },
  { id: "meal", name: "식사", color: "#F6BE9A" },
  { id: "move", name: "이동", color: "#C9CDD2" },
  { id: "chore", name: "집안일", color: "#DCC3A0" },
  { id: "rest", name: "휴식", color: "#F7D98B" },
  { id: "social", name: "약속", color: "#F2B1C6" },
  { id: "sleep", name: "수면", color: "#B9BEC9" }
];

const byId = new Map(CATEGORIES.map((c) => [c.id, c]));
export const cat = (id: string): Category => byId.get(id) ?? { id, name: id, color: "#C9CDD2" };

export const RATINGS: { id: Rating; label: string }[] = [
  { id: "best", label: "최고야" },
  { id: "good", label: "좋아" },
  { id: "meh", label: "그저 그래" },
  { id: "worst", label: "최악이야" }
];
export const ratingLabel = (r?: Rating) => RATINGS.find((x) => x.id === r)?.label ?? "";
