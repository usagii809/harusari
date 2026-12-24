import { expect, it } from "vitest";
import { EMPTY, findBlocks, foundTime, memoList, periodRange, type Filter } from "./find";
import type { Block } from "./types";

const H = 3_600_000;
const blk = (id: string, s: number, e: number | null, cat: string, memo: string): Block => ({ id, start: s * H, end: e === null ? null : e * H, cat, memo });
const name = (b: Block) => ({ work: "회사 · 신세계", study: "공부" })[b.cat] ?? b.cat;
const bs: Block[] = [
  { ...blk("a", 1, 2, "work", "리콘 회의"), sub: "sinsegye", rating: "good" },
  blk("b", 3, 5, "study", "Python 강의"),
  { ...blk("c", 6, null, "work", "메일"), sub: "roltek" }
];
const ids = (f: Partial<Filter>) => findBlocks(bs, { ...EMPTY, ...f }, name, 7 * H).map((b) => b.id);

it("아무것도 안 고르면 전체, 최근 것부터", () => {
  expect(ids({})).toEqual(["c", "b", "a"]);
});
it("검색어는 비고 · 분류 이름에서, 띄어 쓴 말은 모두", () => {
  expect(ids({ q: "python" })).toEqual(["b"]);
  expect(ids({ q: "신세계  회의" })).toEqual(["a"]);
  expect(ids({ q: "신세계 강의" })).toEqual([]);
});
it("분류 · 세부: 세부를 고른 분류는 그 세부만, 나머지 고른 분류는 통째로", () => {
  expect(ids({ cats: ["work"] })).toEqual(["c", "a"]);
  expect(ids({ subs: ["work/roltek"] })).toEqual(["c"]);
  expect(ids({ cats: ["work", "study"], subs: ["work/sinsegye"] })).toEqual(["b", "a"]);
});
it("평가 · 비고", () => {
  expect(ids({ ratings: ["good"] })).toEqual(["a"]);
  expect(ids({ ratings: ["none"] })).toEqual(["c", "b"]);
  expect(ids({ memos: ["메일", "리콘 회의"] })).toEqual(["c", "a"]);
});
it("비고 목록은 많이 쓴 순, 같으면 최근 순", () => {
  expect(memoList([...bs, blk("d", 0, 1, "work", "리콘 회의 "), blk("e", 8, 9, "work", "")])).toEqual([
    { memo: "리콘 회의", count: 2 }, { memo: "메일", count: 1 }, { memo: "Python 강의", count: 1 }
  ]);
});
it("지난달은 1월이면 작년 12월", () => {
  const now = new Date(2027, 0, 5).getTime();
  expect(periodRange("lastMonth", now)).toEqual([new Date(2026, 11, 1).getTime(), new Date(2027, 0, 1).getTime()]);
});
it("시간 합은 지금까지만 (미리 적은 기록은 0)", () => {
  expect(foundTime(bs, 7 * H)).toBe(4 * H);
  expect(foundTime([blk("f", 9, 10, "work", "")], 7 * H)).toBe(0);
});
