import { describe, expect, it } from "vitest";
import { agoKo, ateOn, commonRule, doneOn, eatAll, markDone, moveDone, pillCount, pillsOf, plantDueOn, plantRule, plantWaitingOn, removeDone, setPills, setRule, snoozeToTomorrow, sortCare, STARTER_CARE, togglePill, unsnooze } from "./care";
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

describe("지난 시간", () => {
  it("5일 몇 시간 전까지", () => {
    expect(agoKo(20_000)).toBe("방금");
    expect(agoKo(20 * 60_000)).toBe("20분 전");
    expect(agoKo(3 * H + 20 * 60_000)).toBe("3시간 20분 전");
    expect(agoKo(2 * H)).toBe("2시간 전");
    expect(agoKo(5 * D + 3 * H + 59 * 60_000)).toBe("5일 3시간 전");
    expect(agoKo(9 * D + 20 * 60_000)).toBe("9일 전");
  });
});

describe("며칠마다 (v1.17.104)", () => {
  const p = plant({ every: 10, done: [at("2026-12-10", "23:50")] });
  it("마지막으로 물 준 날부터 세고, 줄 때까지 계속 차례예요", () => {
    expect(plantDueOn(p, "2026-12-19")).toBe(false);
    expect(plantDueOn(p, "2026-12-20")).toBe(true);
    expect(plantDueOn(p, "2026-12-23")).toBe(true);
    expect(plantDueOn(markDone(p, at("2026-12-20", "09:00")), "2026-12-29")).toBe(false);
    expect(plantDueOn(plant({ every: 10 }), "2026-12-21")).toBe(true);
    expect(plantDueOn(snoozeToTomorrow(p, "2026-12-20"), "2026-12-20")).toBe(false);
  });
  it("규칙 바꾸기 · 문구 · 가장 많이 쓰는 규칙", () => {
    expect(plantRule(p)).toBe("10일마다 13:00");
    const back = setRule(p, { days: [3, 0], time: "09:30" });
    expect("every" in back).toBe(false);
    expect(plantRule(back)).toBe("매주 일 · 수 09:30");
    expect(back.done).toEqual(p.done);
    expect(plantRule(commonRule([p, plant(), plant({ id: "q" })]))).toBe("매주 일요일 13:00");
    expect(plantRule(commonRule([]))).toBe("매주 일요일 13:00");
  });
});

describe("물 준 기록", () => {
  it("지난 날도 넣고 고치고 지워요. 같은 시각은 한 번만", () => {
    const t = at("2026-12-23", "19:00");
    let p = markDone(markDone(plant({ done: [at("2026-12-25", "10:00")] }), t), t);
    expect(p.done).toEqual([t, at("2026-12-25", "10:00")]);
    p = moveDone(p, t, at("2026-12-22", "08:00"));
    expect(doneOn(p, "2026-12-23")).toBe(false);
    expect(doneOn(p, "2026-12-22")).toBe(true);
    expect(removeDone(p, at("2026-12-22", "08:00")).done).toHaveLength(1);
  });
  it("옛날 걸 채워 넣으면 내일 다시는 그대로, 미룬 날 하루 전부터면 풀려요", () => {
    const s = snoozeToTomorrow(plant(), "2026-12-20");
    expect(markDone(s, at("2026-12-13", "13:00")).snooze).toBe("2026-12-21");
    expect(markDone(s, at("2026-12-20", "13:00")).snooze).toBeUndefined();
  });

  it("60개까지만 남겨요 (오래된 것부터 빠져요)", () => {
    let p = pill();
    for (let i = 0; i < 70; i++) p = markDone(p, at("2026-10-01") + i * D);
    expect(p.done).toHaveLength(60);
    expect(p.done[0]).toBe(at("2026-10-01") + 10 * D);
  });
});

describe("영양제 하나하나 (v0.10.69)", () => {
  const T = "2026-12-21";
  const noon = pill({ id: "n", what: "종합비타민 · 오메가3 · 코큐텐" });
  const eaten = (it: CareItem, key = T) => pillsOf(it).filter((p) => ateOn(it, p.id, key)).map((p) => p.name);

  it("옛 항목은 먹는 것 글을 나눠 읽어요. 비어 있으면 이름 하나로", () => {
    expect(pillsOf(noon)).toEqual([{ id: "p0", name: "종합비타민" }, { id: "p1", name: "오메가3" }, { id: "p2", name: "코큐텐" }]);
    expect(pillsOf(pill({ what: "" }))).toEqual([{ id: "p0", name: "아침 영양제" }]);
  });

  it("하나씩 체크하고, 다 먹어야 그날 done이 생겨요 (알림 서버용). 누른 시각은 안 남아요", () => {
    let p = togglePill(noon, "p1", T);
    expect(eaten(p)).toEqual(["오메가3"]);
    expect(doneOn(p, T)).toBe(false);
    p = togglePill(togglePill(p, "p0", T), "p2", T);
    expect(p.done).toEqual([at(T, "12:00")]);
    p = togglePill(p, "p0", T);
    expect(eaten(p)).toEqual(["오메가3", "코큐텐"]);
    expect(p.done).toEqual([]);
    expect(eaten(p, "2026-12-22")).toEqual([]);
  });

  it("모두 먹었어요 · 다시 다 풀기", () => {
    let p = eatAll(togglePill(noon, "p1", T), T);
    expect(p.done).toHaveLength(1);
    for (const id of ["p0", "p1", "p2"]) p = togglePill(p, id, T);
    expect(eaten(p)).toEqual([]);
    expect(p.ate).toEqual({});
    expect(p.done).toEqual([]);
  });

  it("예전 먹었어요 기록은 다 먹은 걸로 보고, 하나만 풀 수도 있어요. 어제 건 그대로", () => {
    const old = { ...noon, done: [at("2026-12-20", "13:05"), at(T, "13:02")] };
    expect(eaten(old)).toHaveLength(3);
    const p = togglePill(old, "p2", T);
    expect(eaten(p)).toEqual(["종합비타민", "오메가3"]);
    expect(p.done).toEqual([at("2026-12-20", "13:05")]);
    expect(eaten(p, "2026-12-20")).toHaveLength(3);
  });

  it("추가 · 이름 · 지우기: 오늘 체크는 남고, 새로 넣은 건 안 먹은 걸로", () => {
    const old = { ...noon, done: [at(T, "13:02")] };
    const added = setPills(old, [...pillsOf(old), { id: "pnew", name: "마그네슘" }], T);
    expect(added.what).toBe("종합비타민 · 오메가3 · 코큐텐 · 마그네슘");
    expect(eaten(added)).toEqual(["종합비타민", "오메가3", "코큐텐"]);
    expect(doneOn(added, T)).toBe(false);
    const renamed = setPills(added, added.pills!.map((p) => (p.id === "p1" ? { ...p, name: "크릴오일" } : p)), T);
    expect(eaten(renamed)).toContain("크릴오일");
    // 안 먹은 걸 지우면 남은 건 다 먹은 거예요
    const removed = setPills(renamed, renamed.pills!.filter((p) => p.id !== "pnew"), T);
    expect(doneOn(removed, T)).toBe(true);
  });

  it("몇 개 중 몇 개 · 60일까지만", () => {
    expect(pillCount([pill(), togglePill(noon, "p0", T), plant()], T)).toEqual({ done: 1, total: 4 });
    let p = noon;
    for (let i = 0; i < 70; i++) p = togglePill(p, "p0", `2026-${String(1 + Math.floor(i / 28)).padStart(2, "0")}-${String(1 + (i % 28)).padStart(2, "0")}`);
    expect(Object.keys(p.ate!)).toHaveLength(60);
  });
});

describe("기본 목록 · 순서", () => {
  it("영양제 3번(시각 순) 다음 식물 7개", () => {
    const s = sortCare([...STARTER_CARE].reverse());
    expect(s.map((c) => c.name)).toEqual(["아침 영양제", "점심 영양제", "저녁 영양제", "팔팔이", "보람이", "바질", "막내", "투투", "박쥐", "플로리다"]);
    expect(new Set(STARTER_CARE.map((c) => c.id)).size).toBe(10);
  });
});
