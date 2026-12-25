import { describe, expect, it } from "vitest";
import { axisOf, lands, nextStop, swiped } from "./swipe";

describe("밀어서 넘기기", () => {
  it("오늘은 목록 → 원형 → 일정 순서로 넘어가요", () => {
    expect(nextStop("today", "list", 1)).toEqual({ tab: "today", view: "ring" });
    expect(nextStop("today", "ring", 1)).toEqual({ tab: "schedule" });
    expect(nextStop("schedule", "list", 1)).toEqual({ tab: "life" });
    expect(nextStop("life", "list", 1)).toEqual({ tab: "review" });
    expect(nextStop("schedule", "list", -1)).toEqual({ tab: "today", view: "ring" });
    expect(nextStop("today", "ring", -1)).toEqual({ tab: "today", view: "list" });
  });
  it("양 끝에서는 안 넘어가요", () => {
    expect(nextStop("today", "list", -1)).toBeNull();
    expect(nextStop("me", "list", 1)).toBeNull();
    expect(nextStop("me", "ring", -1)).toEqual({ tab: "review" });
  });
  it("비스듬한 스크롤은 위아래로 봐요", () => {
    expect(axisOf(5, 5)).toBeNull();
    expect(axisOf(20, 15)).toBe("v");
    expect(axisOf(-30, 10)).toBe("h");
  });
  it("탭은 40% 넘게 밀거나 튕기면 넘어가고, 되돌리면 제자리예요", () => {
    expect(lands(200, 0, 390)).toBe(true);
    expect(lands(150, 0, 390)).toBe(false);
    expect(lands(60, 0.6, 390)).toBe(true);
    expect(lands(250, -0.6, 390)).toBe(false);
    expect(lands(-50, 1, 390)).toBe(false);
  });
  it("멀리 밀거나 짧아도 빠르게 밀면 넘어가요", () => {
    expect(swiped(80, 900, 70)).toBe(true);
    expect(swiped(40, 80, 70)).toBe(true);
    expect(swiped(40, 600, 70)).toBe(false);
    expect(swiped(-90, 100, 70)).toBe(false);
  });
});
