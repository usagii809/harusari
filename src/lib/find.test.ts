import { expect, it } from "vitest";
import { findBlocks, foundTime } from "./find";
import type { Block } from "./types";

const H = 3_600_000;
const blk = (id: string, s: number, e: number | null, cat: string, memo: string): Block => ({ id, start: s * H, end: e === null ? null : e * H, cat, memo });
const name = (b: Block) => ({ work: "회사 · 신세계", study: "공부" })[b.cat] ?? b.cat;
const bs = [blk("a", 1, 2, "work", "리콘 회의"), blk("b", 3, 5, "study", "Python 강의"), blk("c", 6, null, "work", "메일")];
const ids = (q: string) => findBlocks(bs, q, name).map((b) => b.id);

it("비고 · 분류 · 세부 이름에서 최근 것부터 찾아요", () => {
  expect(ids("회의")).toEqual(["a"]);
  expect(ids("신세계")).toEqual(["c", "a"]);
  expect(ids("python")).toEqual(["b"]);
});
it("띄어 쓴 말은 모두 들어간 것만, 빈 말이면 아무것도", () => {
  expect(ids("신세계  회의")).toEqual(["a"]);
  expect(ids("신세계 강의")).toEqual([]);
  expect(ids("  ")).toEqual([]);
});
it("시간 합은 지금까지만 (미리 적은 기록은 0)", () => {
  expect(foundTime(bs, 7 * H)).toBe(4 * H);
  expect(foundTime([blk("f", 9, 10, "work", "")], 7 * H)).toBe(0);
});
