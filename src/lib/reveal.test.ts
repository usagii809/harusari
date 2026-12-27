import { describe, expect, it } from "vitest";
import { moveFor } from "./reveal";

const view = { top: 0, bottom: 500 };

describe("moveFor", () => {
  it("다 보이면 안 움직여요 (가장자리에 딱 붙어 있어도)", () => {
    expect(moveFor({ top: 100, bottom: 300 }, view)).toBe(0);
    expect(moveFor({ top: 0, bottom: 500 }, view)).toBe(0);
  });
  it("아래가 가리면 가린 만큼 + 여백만", () => {
    expect(moveFor({ top: 400, bottom: 560 }, view)).toBe(72);
  });
  it("화면보다 긴 칸은 윗부분이 보이는 데까지만", () => {
    expect(moveFor({ top: 200, bottom: 1200 }, view)).toBe(188);
    expect(moveFor({ top: 5, bottom: 1200 }, view)).toBe(0);
    expect(moveFor({ top: -50, bottom: 1200 }, view)).toBe(0);
  });
  it("누른 칸이 화면 밖으로 나가지 않게", () => {
    expect(moveFor({ top: 480, bottom: 800 }, view, { top: 150, bottom: 190 })).toBe(138);
    expect(moveFor({ top: 480, bottom: 520 }, view, { top: 150, bottom: 190 })).toBe(32);
  });
  it("위로 가렸으면 위로, 아래가 밀려나지는 않게", () => {
    expect(moveFor({ top: -30, bottom: 100 }, view)).toBe(-42);
    expect(moveFor({ top: -30, bottom: 480 }, view)).toBe(-8);
  });
  it("키보드가 떠서 보이는 범위가 줄고 밀려 있을 때", () => {
    expect(moveFor({ top: 300, bottom: 400 }, { top: 60, bottom: 370 })).toBe(42);
  });
});
