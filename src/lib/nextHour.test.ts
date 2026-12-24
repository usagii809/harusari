import { describe, expect, it } from "vitest";
import { nextHour } from "./blocks";

const at = (h: number, m = 0) => new Date(2026, 11, 24, h, m).getTime();
const de = new Date(2026, 11, 25).getTime();
const b = (s: number, e: number) => ({ start: s, end: e });

describe("지금 하는 일이 끝난 뒤 한 시간 (v0.12.84)", () => {
  it("비어 있으면 그대로 한 시간", () => {
    expect(nextHour([], at(9, 40), de)).toEqual([at(9, 40), at(10, 40)]);
    expect(nextHour([b(at(8, 20), at(9, 40)), b(at(12, 20), at(15))], at(9, 40), de)).toEqual([at(9, 40), at(10, 40)]);
  });
  it("다음 것 앞까지만, 바로 이어지면 그 뒤부터", () => {
    expect(nextHour([b(at(10), at(11))], at(9, 40), de)).toEqual([at(9, 40), at(10)]);
    expect(nextHour([b(at(10), at(11)), b(at(9, 40), at(10))], at(9, 40), de)).toEqual([at(11), at(12)]);
  });
  it("5분에 안 맞는 일정과도 안 겹쳐요", () => {
    expect(nextHour([b(at(9, 42), at(10, 13))], at(9, 40), de)).toEqual([at(10, 15), at(11, 15)]);
    expect(nextHour([b(at(10, 13), at(11))], at(9, 40), de)).toEqual([at(9, 40), at(10, 10)]);
  });
  it("그날 끝을 안 넘어요", () => {
    expect(nextHour([], at(23, 30), de)).toEqual([at(23, 30), de]);
    expect(nextHour([], de, de)).toBeNull();
  });
});
