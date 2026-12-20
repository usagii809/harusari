import { describe, expect, it } from "vitest";
import { dayTimeline, fillGaps, gapsIn, goalProgress, place, recentMemos, stopRunning, switchTo, totals } from "./blocks";
import { lastHour, roundStep, startOfWeek } from "./time";
import type { Block } from "./types";

const at = (h: number, m = 0, day = 20) => new Date(2026, 11, day, h, m).getTime();
const blk = (id: string, s: number, e: number | null, cat = "work", memo = ""): Block => ({ id, start: s, end: e, cat, memo });

describe("시간", () => {
  it("10분 반올림", () => {
    expect(roundStep(at(11, 34))).toBe(at(11, 30));
    expect(roundStep(at(11, 35))).toBe(at(11, 40));
  });
  it("지난 한 시간", () => {
    expect(lastHour(at(11, 32))).toEqual([at(10), at(11)]);
  });
  it("주는 월요일부터 (12/20은 일요일)", () => {
    expect(startOfWeek(at(11))).toBe(new Date(2026, 11, 14).getTime());
  });
});

describe("place: 겹치면 그 부분만 잘라요", () => {
  it("가운데를 덮으면 앞뒤로 나뉘어요", () => {
    const out = place([blk("a", at(9), at(12))], [blk("n", at(10), at(11), "read")]);
    expect(out.map((b) => [b.cat, b.start, b.end])).toEqual([
      ["work", at(9), at(10)],
      ["read", at(10), at(11)],
      ["work", at(11), at(12)]
    ]);
    expect(new Set(out.map((b) => b.id)).size).toBe(3);
  });
  it("통째로 덮으면 사라져요", () => {
    const out = place([blk("a", at(10), at(11))], [blk("n", at(9), at(12), "rest")]);
    expect(out).toHaveLength(1);
    expect(out[0].cat).toBe("rest");
  });
  it("진행 중인 칸 앞부분을 덮으면 진행 중 칸이 뒤로 밀려요", () => {
    const out = place([blk("r", at(10), null, "read")], [blk("n", at(10), at(10, 30), "study")]);
    expect(out.map((b) => [b.cat, b.start, b.end])).toEqual([
      ["study", at(10), at(10, 30)],
      ["read", at(10, 30), null]
    ]);
  });
  it("같은 id로 다시 넣으면 고친 것으로 봐요", () => {
    const out = place([blk("a", at(9), at(10))], [blk("a", at(9), at(10, 30), "meal")]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ cat: "meal", end: at(10, 30) });
  });
});

describe("switchTo: 지금 하는 일 바꾸기", () => {
  it("앞 칸은 지금(10분 반올림)에 끝나고 새 칸이 시작돼요", () => {
    const out = switchTo([blk("r", at(10, 40), null, "read")], "rest", at(11, 22));
    expect(out.map((b) => [b.cat, b.start, b.end])).toEqual([
      ["read", at(10, 40), at(11, 20)],
      ["rest", at(11, 20), null]
    ]);
  });
  it("10분 안에 다시 누르면 분류만 바꿔요 (잘못 눌렀을 때)", () => {
    const out = switchTo([blk("r", at(11, 20), null, "read")], "rest", at(11, 23));
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ cat: "rest", start: at(11, 20), end: null });
  });
  it("같은 분류를 누르면 그대로", () => {
    const b = [blk("r", at(10), null, "read")];
    expect(switchTo(b, "read", at(11))).toBe(b);
  });
  it("진행 중이 없으면 10분 내림부터 시작", () => {
    const out = switchTo([], "work", at(9, 7));
    expect(out[0]).toMatchObject({ start: at(9), end: null, cat: "work" });
  });
  it("끝내기", () => {
    const out = stopRunning([blk("r", at(10), null)], at(10, 52));
    expect(out[0].end).toBe(at(10, 50));
  });
});

describe("타임라인 · 합계 · 목표", () => {
  const blocks = [
    blk("s", at(0, 0), at(8), "sleep"),
    blk("m", at(8), at(9), "meal"),
    blk("r", at(10, 40), null, "read", "사피엔스")
  ];
  it("빈 시간이 보여요 (지금까지만)", () => {
    const tl = dayTimeline(blocks, at(11), at(11, 22));
    expect(tl.map((x) => [x.kind, x.start, x.end])).toEqual([
      ["block", at(0), at(8)],
      ["block", at(8), at(9)],
      ["gap", at(9), at(10, 40)],
      ["block", at(10, 40), at(11, 22)]
    ]);
  });
  it("자정을 넘긴 칸은 오늘 부분만", () => {
    const tl = dayTimeline([blk("x", at(23, 0, 19), at(7), "sleep")], at(12), at(12));
    expect(tl[0]).toMatchObject({ kind: "block", start: at(0), end: at(7) });
  });
  it("분류별 시간 (진행 중은 지금까지)", () => {
    const t = totals(blocks, at(0), at(24), at(11, 10));
    expect(t.get("read")).toBe(30 * 60_000);
    expect(t.get("sleep")).toBe(8 * 3_600_000);
  });
  it("독서 하루 30분", () => {
    const p = goalProgress({ id: "g", cat: "read", kind: "day", minutes: 30 }, blocks, at(11, 22));
    expect(p).toMatchObject({ done: 42, target: 30, unit: "min" });
    expect(p.days[6]).toBe(true);
  });
  it("운동 주 3회는 기록한 날 수", () => {
    const ex = [blk("a", at(7, 0, 16), at(8, 0, 16), "exercise"), blk("b", at(7, 0, 16), at(7, 30, 16), "exercise"), blk("c", at(19, 0, 18), at(20, 0, 18), "exercise")];
    const p = goalProgress({ id: "g", cat: "exercise", kind: "weekCount", count: 3 }, place([], ex), at(11));
    expect(p.done).toBe(2);
  });
  it("비고 자동완성", () => {
    const b = [blk("1", at(9), at(10), "study", "유튜브 지식인사이드"), blk("2", at(10), at(11), "rest", "유튜브")];
    expect(recentMemos(b, "지식")).toEqual(["유튜브 지식인사이드"]);
    expect(recentMemos(b, "")).toEqual(["유튜브", "유튜브 지식인사이드"]);
  });
});

describe("빈 칸 채우기 (아침 8시 수면 알림)", () => {
  it("빈 칸만 수면으로 채우고 적어둔 칸은 그대로", () => {
    const blocks = [blk("a", at(0, 0), at(2), "rest"), blk("b", at(5), at(6), "wash")];
    expect(gapsIn(blocks, at(0), at(8), at(9))).toEqual([[at(2), at(5)], [at(6), at(8)]]);
    const out = fillGaps(blocks, at(0), at(8), "sleep", at(9));
    expect(out.map((b) => [b.cat, b.start, b.end])).toEqual([
      ["rest", at(0), at(2)],
      ["sleep", at(2), at(5)],
      ["wash", at(5), at(6)],
      ["sleep", at(6), at(8)]
    ]);
  });
  it("지금 하는 일은 지금까지 채운 걸로 · 지금 이후는 안 채워요", () => {
    expect(gapsIn([blk("s", at(23, 0, 19), null, "sleep")], at(0), at(8), at(9))).toEqual([]);
    expect(gapsIn([], at(0), at(8), at(7, 25))).toEqual([[at(0), at(7, 20)]]);
  });
  it("빈 칸이 없으면 그대로", () => {
    const blocks = [blk("a", at(0), at(8), "sleep")];
    expect(fillGaps(blocks, at(0), at(8), "sleep", at(9))).toBe(blocks);
  });
});
