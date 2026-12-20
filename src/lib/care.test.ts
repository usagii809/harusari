import { describe, expect, it } from "vitest";
import { agoKo, doneOn, intervalDays, markDone, plantDueOn, plantRule, plantWaitingOn, snoozeToTomorrow, sortCare, STARTER_CARE, thirst, undoOn, unsnooze, weeksOf } from "./care";
import type { CareItem } from "./types";

const H = 3_600_000;
const D = 24 * H;
const at = (key: string, hm = "00:00") => {
  const [y, m, d] = key.split("-").map(Number);
  const [h, mi] = hm.split(":").map(Number);
  return new Date(y, m - 1, d, h, mi).getTime();
};
const plant = (over: Partial<CareItem> = {}): CareItem => ({ id: "p", kind: "plant", name: "팔팔이", time: "13:00", days: [0], done: [], order: 0, ...over });
const pill = (over: Partial<CareItem> = {}): CareItem => ({ id: "a", kind: "pill", name: "아침 영양제", time: "08:40", what: "종합비타민", done: [], order: 0, ...over });

// 2026-12-20 = 일요일
describe("식물 차례", () => {
  it("물 주는 요일에만 차례예요", () => {
    expect(plantDueOn(plant(), "2026-12-20")).toBe(true);
    expect(plantDueOn(plant(), "2026-12-21")).toBe(false);
  });

  it("내일 다시: 다음 날이 차례가 되고, 미뤄둔 날까지 요일 알림은 쉬어요", () => {
    const p = snoozeToTomorrow(plant(), "2026-12-20");
    expect(p.snooze).toBe("2026-12-21");
    expect(plantDueOn(p, "2026-12-21")).toBe(true);
    // 일요일 아침에 미리 미뤘으면 그 일요일은 안 울려요
    expect(plantDueOn(p, "2026-12-20")).toBe(false);
    // 미룬 날이 지나면 원래 요일대로
    expect(plantDueOn(p, "2026-12-27")).toBe(true);
    expect(plantDueOn(unsnooze(p), "2026-12-21")).toBe(false);
  });

  it("물을 주면 내일 다시가 풀리고, 그날은 기다리는 식물이 아니에요", () => {
    const p = markDone(snoozeToTomorrow(plant(), "2026-12-20"), at("2026-12-21", "13:05"));
    expect(p.snooze).toBeUndefined();
    expect(doneOn(p, "2026-12-21")).toBe(true);
    expect(plantWaitingOn(plant(), "2026-12-20")).toBe(true);
    expect(plantWaitingOn(markDone(plant(), at("2026-12-20", "13:01")), "2026-12-20")).toBe(false);
  });

  it("규칙 문구", () => {
    expect(plantRule(plant())).toBe("매주 일요일 13:00");
    expect(plantRule(plant({ days: [3, 0] }))).toBe("매주 일 · 수 13:00");
    expect(plantRule(plant({ days: [] }))).toBe("요일을 골라주세요");
  });
});

describe("목마름 · 지난 시간", () => {
  it("매주 한 번이면 7일에 가득 차요. 기록이 없으면 목마른 걸로", () => {
    const now = at("2026-12-20", "13:00");
    expect(intervalDays(plant())).toBe(7);
    expect(intervalDays(plant({ days: [0, 3] }))).toBe(3.5);
    expect(thirst(plant({ done: [now - 3.5 * D] }), now)).toBeCloseTo(0.5);
    expect(thirst(plant({ done: [now - 9 * D] }), now)).toBe(1);
    expect(thirst(plant(), now)).toBe(1);
  });

  it("5일 몇 시간 전까지", () => {
    expect(agoKo(20_000)).toBe("방금");
    expect(agoKo(20 * 60_000)).toBe("20분 전");
    expect(agoKo(3 * H + 20 * 60_000)).toBe("3시간 20분 전");
    expect(agoKo(2 * H)).toBe("2시간 전");
    expect(agoKo(5 * D + 3 * H + 59 * 60_000)).toBe("5일 3시간 전");
    expect(agoKo(9 * D + 20 * 60_000)).toBe("9일 전");
  });
});

describe("먹었어요 · 취소", () => {
  it("그날 것만 하나 빼요", () => {
    const p = markDone(markDone(pill(), at("2026-12-19", "08:41")), at("2026-12-20", "08:45"));
    expect(doneOn(p, "2026-12-20")).toBe(true);
    const u = undoOn(p, "2026-12-20");
    expect(doneOn(u, "2026-12-20")).toBe(false);
    expect(doneOn(u, "2026-12-19")).toBe(true);
    expect(undoOn(u, "2026-12-20")).toBe(u);
  });

  it("60개까지만 남겨요 (오래된 것부터 빠져요)", () => {
    let p = pill();
    for (let i = 0; i < 70; i++) p = markDone(p, at("2026-10-01") + i * D);
    expect(p.done).toHaveLength(60);
    expect(p.done[0]).toBe(at("2026-10-01") + 10 * D);
  });
});

describe("8주 그래프", () => {
  it("월요일부터 이번 주까지 56칸, 오늘 뒤는 future", () => {
    const cells = weeksOf(plant({ done: [at("2026-12-13", "13:00"), at("2026-12-20", "14:00")] }), "2026-12-20");
    expect(cells).toHaveLength(56);
    expect(cells[0].key).toBe("2026-10-26"); // 8주 전 월요일
    expect(cells[55].key).toBe("2026-12-20"); // 일요일이라 오늘이 마지막 칸
    expect(cells.filter((c) => c.done).map((c) => c.key)).toEqual(["2026-12-13", "2026-12-20"]);
    const mid = weeksOf(plant(), "2026-12-16"); // 수요일
    expect(mid.filter((c) => c.future)).toHaveLength(4);
  });
});

describe("기본 목록 · 순서", () => {
  it("영양제 3번(시각 순) 다음 식물 7개", () => {
    const s = sortCare([...STARTER_CARE].reverse());
    expect(s.map((c) => c.name)).toEqual(["아침 영양제", "점심 영양제", "저녁 영양제", "팔팔이", "보람이", "바질", "막내", "투투", "박쥐", "플로리다"]);
    expect(new Set(STARTER_CARE.map((c) => c.id)).size).toBe(10);
  });
});
