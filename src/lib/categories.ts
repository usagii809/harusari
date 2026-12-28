import { getData, update } from "./store";
import type { Category, Rating, Sub } from "./types";
export { cleanCats } from "./catsCore";

// 분류는 "무엇으로"가 아니라 "무엇을 위해"로 나눠요 (기준: 나중에 돌아볼 때 뭐라고 묶어서 보고 싶은지)
// - 유튜브 지식인사이드 → 공부 + 비고, 그냥 쇼츠 → 휴식 + 비고 "유튜브"
// - 휴식 = 쉬려고 (넷플릭스 · 낮잠) / 취미 = 즐기려고 (게임 · 피크민)
// - 살림 = 집 굴러가게 하는 일 (설거지 · 청소 · 장보기) / 씻기 = 샤워 · 양치 · 세수
// - 프로젝트 = 개인 프로젝트, 비고에 프로젝트 이름 / 모임 = 친구 · 약속
// - 가족 분류는 없어요: 와이프와 거의 모든 걸 같이 해서, 같이 한 일도 하는 일로 분류해요
// 기본 목록 (v0.7.0부터 탱이가 나 → 분류 관리에서 바꿀 수 있어요. 바꾸면 계정에 저장돼요)
// 순서 = 분류 관리 · 일정 분류 칸 순서, 위에서 8개가 위젯 버튼. 예전 위젯 버튼 8개와 같도록 휴식을 씻기 앞에 뒀어요
// 세부: 기록에는 세부 id가 들어가요 (이름을 바꿔도 이미 적은 기록이 따라오게). 회사는 일이 방대해서 세부는 일하는 곳(롤텍 · 신세계 …)만, 할 일은 비고에 (12/20 → 12/21 탱이 #30)
const C = (id: string, name: string, color: string, subs: [string, string][] = []): Category =>
  ({ id, name, color, subs: subs.map(([sid, sname]) => ({ id: sid, name: sname })) });
export const DEFAULT_CATS: Category[] = [
  C("work", "회사", "#A5B8F0", [["roltek", "롤텍"], ["sinsegye", "신세계"]]),
  C("project", "프로젝트", "#8EC3E6"),
  C("study", "공부", "#C3B1F0", [["lecture", "강의"], ["book", "책"], ["video", "영상"]]),
  C("read", "독서", "#8FCFD4"),
  C("exercise", "운동", "#A8DCB0", [["gym", "헬스"], ["walk", "산책"], ["run", "러닝"]]),
  C("meal", "식사", "#F6BE9A", [["breakfast", "아침"], ["lunch", "점심"], ["dinner", "저녁"], ["snack", "간식"]]),
  C("rest", "휴식", "#F7D98B", [["netflix", "넷플릭스"], ["youtube", "유튜브"], ["nap", "낮잠"]]),
  // id는 예전 그대로(chore · social)라 이미 적은 기록도 새 이름으로 보여요
  C("chore", "살림", "#DCC3A0", [["dishes", "설거지"], ["clean", "청소"], ["groceries", "장보기"]]),
  C("wash", "씻기", "#D4E8A8"),
  C("move", "이동", "#C9CDD2"),
  C("hobby", "취미", "#E7B7E3", [["game", "게임"], ["pikmin", "피크민"]]),
  C("social", "모임", "#F2B1C6"),
  C("sleep", "수면", "#B9BEC9")
];

/** 고를 수 있는 색 21개 (v0.10.64에 7개 더) (파스텔, tailwind.config.js와 같은 톤) */
export const SWATCHES = [
  "#A5B8F0", "#8EC3E6", "#C3B1F0", "#8FCFD4", "#A8DCB0", "#F6BE9A", "#D4E8A8",
  "#DCC3A0", "#C9CDD2", "#F7D98B", "#E7B7E3", "#F2B1C6", "#B9BEC9", "#E8C4A8",
  "#9FB4E8", "#7FD1B9", "#F2A6A0", "#CDE7F0", "#E9D8A6", "#BFA2DB", "#A3A9B8"
];

/** 위젯 버튼 수 (분류 관리에서 위에서 이만큼이 위젯에 나와요) */
export const WIDGET_SLOTS = 8;

/** 지금 분류 목록 (숨긴 것 포함, 순서대로) */
export const allCats = (): Category[] => getData().cats ?? DEFAULT_CATS;
/** 빠른 입력 · 일정 · 할 일에서 고를 수 있는 분류 (숨긴 것 빼고) */
export const visibleCats = (): Category[] => allCats().filter((c) => !c.hidden);

let mapSrc: Category[] | null = null;
let map = new Map<string, Category>();
function find(id: string): Category | undefined {
  const list = allCats();
  if (list !== mapSrc) { mapSrc = list; map = new Map(list.map((c) => [c.id, c])); }
  return map.get(id);
}
export const cat = (id: string): Category => find(id) ?? { id, name: id, color: "#C9CDD2", subs: [] };

/** 고를 수 있는 세부 (숨긴 것 빼고). keep에 지금 고른 세부 id를 주면 숨긴 것이어도 같이 보여요 (옛 기록 고칠 때) */
export const subsOf = (catId: string, keep?: string): Sub[] =>
  (find(catId)?.subs ?? []).filter((s) => !s.hidden || (keep && s.id === keep));
/** 세부 이름 (숨긴 세부도 이름이 나와요) */
export const subName = (catId: string, subId?: string): string =>
  subId ? find(catId)?.subs.find((s) => s.id === subId)?.name ?? subId : "";
/** "식사 · 점심" (세부가 없으면 "식사") */
export const label = (catId: string, subId?: string): string => {
  const s = subName(catId, subId);
  return s ? `${cat(catId).name} · ${s}` : cat(catId).name;
};

/** 분류 목록 바꾸기 (계정에 저장돼요) */
export const setCats = (fn: (c: Category[]) => Category[]) => update((d) => ({ ...d, cats: fn(d.cats ?? DEFAULT_CATS) }));

/** 새 id (분류 · 세부). 기존 id와 안 겹치게 */
export function newCatId(taken: Iterable<string>, prefix = "c"): string {
  const used = new Set(taken);
  for (;;) {
    const id = prefix + Math.random().toString(36).slice(2, 8);
    if (!used.has(id)) return id;
  }
}

/** 이름으로 세부 더하기. 같은 이름이 있으면 그걸 쓰고(지운 거면 되살려요), 세부 id를 돌려줘요. 빈 이름이면 "" */
export function addSubByName(catId: string, raw: string): string {
  const name = raw.trim().slice(0, 12);
  const c = find(catId);
  if (!name || !c) return "";
  const same = c.subs.find((s) => s.name === name);
  if (same && !same.hidden) return same.id;
  const id = same?.id ?? newCatId(c.subs.map((s) => s.id), "s");
  const rest = c.subs.filter((s) => s.id !== id);
  const subs = [...rest.filter((s) => !s.hidden), { id, name }, ...rest.filter((s) => s.hidden)];
  setCats((cs) => cs.map((x) => (x.id === catId ? { ...x, subs } : x)));
  return id;
}

/** 받침이 있으면 "은", 없으면 "는" (회사는 · 운동은) */
export function eunNeun(word: string): string {
  const c = word.charCodeAt(word.length - 1);
  if (c >= 0xac00 && c <= 0xd7a3) return (c - 0xac00) % 28 ? "은" : "는";
  return "는";
}

/** 받침이 있으면 "을", 없으면 "를" (팔팔이를 · 바질을). 한글이 아니면 "을(를)" */
export function eulReul(word: string): string {
  const c = word.charCodeAt(word.length - 1);
  return c >= 0xac00 && c <= 0xd7a3 ? ((c - 0xac00) % 28 ? "을" : "를") : "을(를)";
}

export const RATINGS: { id: Rating; label: string }[] = [
  { id: "best", label: "최고예요" },
  { id: "good", label: "좋아요" },
  { id: "meh", label: "그저 그래요" },
  { id: "worst", label: "최악이에요" }
];
export const ratingLabel = (r?: Rating) => RATINGS.find((x) => x.id === r)?.label ?? "";
