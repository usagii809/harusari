import { describe, expect, it } from "vitest";
import { place, startAt } from "./blocks";
import { around, hitsOf, rowsOf } from "./diff";
import type { Block } from "./types";

const at = (h: number, m = 0) => new Date(2026, 11, 28, h, m).getTime();
const b = (id: string, start: number, end: number | null, cat = "work", memo = ""): Block => ({ id, start, end, cat, memo });

describe("rowsOf", () => {
  it("바뀐 것만, 비어 있으면 없음", () => {
    expect(rowsOf([["제목", "회의", "회의"], ["비고", "", "메일"], ["평가", "좋아요", ""]])).toEqual([
      { label: "비고", from: "없음", to: "메일" },
      { label: "평가", from: "좋아요", to: "없음" }
    ]);
  });
  it("바뀐 게 없으면 빈 목록", () => {
    expect(rowsOf([["제목", "회의", "회의"]])).toEqual([]);
  });
});

describe("around", () => {
  it("짧은 글은 그대로", () => expect(around("가", "나")).toEqual(["가", "나"]));
  it("긴 글은 끝만 바뀌어도 바뀐 곳이 보여요", () => {
    const [x, y] = around(`${"가".repeat(200)}하나`, `${"가".repeat(200)}둘`);
    expect(x.startsWith("…") && x.endsWith("하나")).toBe(true);
    expect(y.endsWith("둘")).toBe(true);
  });
});

describe("hitsOf", () => {
  const now = at(11, 27);
  const rec = at(11, 25);
  const run = b("run", at(10), null);
  it("지금 하는 일을 지금부터 바꾸는 건 평소처럼 (안 물어요)", () => {
    expect(hitsOf([run], startAt([run], "read", rec, now), undefined, rec)).toEqual([]);
  });
  it("지난 시간을 가져가면 줄어드는 기록으로", () => {
    const hits = hitsOf([run], startAt([run], "read", at(10, 30), now), undefined, rec);
    expect(hits).toHaveLength(1);
    expect(hits[0].after?.end).toBe(at(10, 30));
  });
  it("시작이 같으면 통째로 사라져요 (id가 같아도)", () => {
    expect(hitsOf([run], startAt([run], "read", at(10), now), undefined, rec)).toEqual([{ before: run }]);
  });
  it("고치는 기록 자신은 빼고, 덮인 기록만", () => {
    const [x, y] = [b("x", at(8), at(9)), b("y", at(9), at(10))];
    expect(hitsOf([x, y], place([x, y], [{ ...x, end: at(10) }], now), "x", rec)).toEqual([{ before: y }]);
    expect(hitsOf([x, y], place([x, y], [{ ...x, memo: "메일" }], now), "x", rec)).toEqual([]);
  });
});
