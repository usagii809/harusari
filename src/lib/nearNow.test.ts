import { describe, expect, it } from "vitest";
import { nearNow } from "./blocks";
import type { Block } from "./types";

const at = (h: number, m: number, s = 0) => new Date(2026, 11, 23, h, m, s).getTime();
const rest = (p: Partial<Block> = {}): Block => ({ id: "r", start: at(12, 0), end: null, cat: "rest", memo: "", ...p });

describe("nearNow: 지금 선 바로 아래는 지금부터", () => {
  const now = at(12, 15, 30);
  it("하던 일이 있어도, 막 끝났어도 12:15부터", () => {
    for (const b of [rest(), rest({ end: at(12, 15) })])
      for (const m of [16, 20, 29]) expect(nearNow([b], at(12, m), now)).toBe(at(12, 15));
  });
  it("멀리 고르면 그대로", () => {
    expect(nearNow([rest()], at(12, 30), now)).toBeNull();
    expect(nearNow([rest()], at(12, 10), now)).toBeNull();
  });
  it("하던 일이 있으면 가까운 5분으로 (바꾸기와 같게)", () => {
    expect(nearNow([rest()], at(12, 21), at(12, 18))).toBe(at(12, 20));
  });
  it("끝 예정이 남았거나 이번 칸에 막 시작했으면 안 해요", () => {
    expect(nearNow([rest({ until: at(12, 25) })], at(12, 26), now)).toBeNull();
    expect(nearNow([rest({ start: at(12, 15) })], at(12, 21), now)).toBeNull();
  });
  it("사이에 이미 적은 기록이 있으면 안 해요", () => {
    const b: Block = { id: "x", start: at(12, 20), end: at(12, 25), cat: "meal", memo: "" };
    expect(nearNow([rest(), b], at(12, 26), now)).toBeNull();
    expect(nearNow([rest(), b], at(12, 17), now)).toBe(at(12, 15));
  });
});
