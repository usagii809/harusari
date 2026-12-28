import { describe, expect, it } from "vitest";
import { settle, isLegacyEnd } from "./auto";
import { cutAtSpots, planSpots, startedAfterEdit } from "./plans";
import type { AppData, Block, Plan } from "./types";

const at = (h: number, m = 0, d = 21) => new Date(2026, 11, d, h, m).getTime();
const blk = (id: string, start: number, end: number | null, cat = "work", extra: Partial<Block> = {}): Block => ({ id, start, end, cat, memo: "", ...extra });
const plan = (id: string, time: string, minutes: number, extra: Partial<Plan> = {}): Plan => ({
  id, title: "회의", allDay: false, date: "2026-12-21", time, minutes, repeat: "none", memo: "", remind: true, cat: "work", ...extra
});
const data = (blocks: Block[], plans: Plan[] = []): AppData => ({ v: 1, blocks, goals: [], plans, care: [] });
const opts = { autoFrom: at(0, 0, 1), catName: (id: string) => ({ work: "회사", wash: "씻기", project: "프로젝트" })[id] ?? id };
const rows = (d: AppData) => d.blocks.map((b) => [b.cat, b.start, b.end, b.until ?? null]);

describe("끝 예정 (until)", () => {
  it("끝 예정이 지나면 그 시각에 끝나요", () => {
    const d = settle(data([blk("r", at(21), null, "read", { until: at(22) })]), at(22, 3), opts);
    expect(rows(d)).toEqual([["read", at(21), at(22), null]]);
  });
  it("아직이면 그대로 (같은 객체)", () => {
    const d0 = data([blk("r", at(21), null, "read", { until: at(22) })]);
    expect(settle(d0, at(21, 30), opts)).toBe(d0);
  });
});

describe("분류 있는 일정 자동 시작 (탱이 #33)", () => {
  it("시작 시각이 되면 하던 일은 끝나고 일정이 지금 하는 일 (끝 예정 = 일정 끝)", () => {
    const d = settle(data([blk("w", at(13), null)], [plan("p", "14:00", 60)]), at(14, 2), opts);
    expect(rows(d)).toEqual([
      ["work", at(13), at(14), null],
      ["work", at(14), null, at(15)]
    ]);
    expect(d.blocks[1].memo).toBe("회의");
    expect(d.plans[0].started).toEqual(["2026-12-21"]);
  });
  it("앱을 늦게 열면 거슬러 채우고, 일정 끝 뒤는 빈 시간 (탱이가 고름)", () => {
    const d = settle(data([blk("w", at(13), null)], [plan("p", "14:00", 60)]), at(16, 0), opts);
    expect(rows(d)).toEqual([
      ["work", at(13), at(14), null],
      ["work", at(14), at(15), null]
    ]);
  });
  it("일정 시작 뒤에 직접 바꾼 기록이 있으면 그게 이겨요 (빈 칸만 채워요)", () => {
    const d = settle(data([blk("w", at(13), at(14, 20)), blk("r", at(14, 20), null, "rest")], [plan("p", "14:00", 60)]), at(14, 30), opts);
    expect(rows(d)).toEqual([
      ["work", at(13), at(14, 20), null],
      ["rest", at(14, 20), null, null]
    ]);
    expect(d.plans[0].started).toEqual(["2026-12-21"]);
  });
  it("한 번 시작한 회차는 기록을 지워도 다시 안 생겨요", () => {
    const d1 = settle(data([], [plan("p", "14:00", 60)]), at(14, 10), opts);
    const d2 = settle({ ...d1, blocks: [] }, at(14, 20), opts);
    expect(d2.blocks).toEqual([]);
  });
  it("분류 없는 일정 · 종일 일정은 안 건드려요", () => {
    const d0 = data([], [plan("p", "14:00", 60, { cat: undefined }), { ...plan("q", "14:00", 60), allDay: true, time: undefined }]);
    expect(settle(d0, at(14, 10), opts)).toBe(d0);
  });
  it("이 기기에서 처음 켜기 전 회차는 안 건드려요", () => {
    const d0 = data([], [plan("p", "14:00", 60)]);
    expect(settle(d0, at(14, 10), { ...opts, autoFrom: at(14, 5) })).toBe(d0);
  });
  it("폰 · 노트북이 따로 채워도 같은 id라 하나만 생겨요", () => {
    const a = settle(data([], [plan("p", "14:00", 60)]), at(16), opts);
    const b = settle(data([], [plan("p", "14:00", 60)]), at(16, 30), opts);
    expect(a.blocks.map((x) => x.id)).toEqual(b.blocks.map((x) => x.id));
  });
  it("일정 제목이 분류 이름과 같으면 비고는 비워요", () => {
    const d = settle(data([], [plan("p", "14:00", 60, { title: "회사" })]), at(14, 10), opts);
    expect(d.blocks[0].memo).toBe("");
  });
  it("매주 반복 일정은 회차마다 따로", () => {
    const p = plan("p", "14:00", 60, { date: "2026-12-14", repeat: "weekly" });
    const d = settle(data([], [p]), at(16), opts);
    expect(d.blocks).toHaveLength(1);
    expect(d.plans[0].started).toEqual(["2026-12-21"]);
  });
});

describe("예약 (빠른 입력에서 지금 뒤, 탱이 #9 · #21)", () => {
  it("기록이 되면 예약은 지워져요 (찌꺼기 없음) · 세부 · 비고도 그대로", () => {
    const slot = plan("s", "23:00", 10, { slot: true, cat: "wash", sub: "teeth", memo: "", title: "씻기 · 양치" });
    const d = settle(data([blk("p", at(21), null, "project")], [slot]), at(23, 1), opts);
    expect(d.plans).toEqual([]);
    expect(rows(d)).toEqual([
      ["project", at(21), at(23), null],
      ["wash", at(23), null, at(23, 10)]
    ]);
    expect(d.blocks[1].sub).toBe("teeth");
    expect(d.blocks[1].memo).toBe("");
  });
  it("예약이 끝나면 저절로 끝나고 다음 예약이 이어서", () => {
    const a = plan("a", "23:00", 10, { slot: true, cat: "wash", title: "씻기" });
    const b = plan("b", "23:10", 20, { slot: true, cat: "rest", title: "휴식" });
    const d = settle(data([], [a, b]), at(23, 40), opts);
    expect(rows(d)).toEqual([
      ["wash", at(23), at(23, 10), null],
      ["rest", at(23, 10), at(23, 30), null]
    ]);
    expect(d.plans).toEqual([]);
  });
});

describe("미리 적은 기록 · 예전 예약 옮기기 (v0.10.65)", () => {
  it("아직 안 온 예약은 바로 기록으로 옮기고 지워요 (이미 적은 기록이 있으면 빈 곳만)", () => {
    const slot = plan("s", "20:00", 60, { slot: true, cat: "read", sub: "book", memo: "소설", title: "소설" });
    const d = settle(data([blk("w", at(13), null), blk("m", at(20, 30), at(22), "meal")], [slot]), at(14), opts);
    expect(d.plans).toEqual([]);
    expect(rows(d)).toEqual([["work", at(13), null, null], ["read", at(20), at(20, 30), null], ["meal", at(20, 30), at(22), null]]);
    expect(d.blocks[1]).toMatchObject({ id: "as-2026-12-21-0", sub: "book", memo: "소설" });
  });
  it("미리 적은 기록이 시각이 되면 지금 하는 일로, 바뀔 게 없으면 같은 객체", () => {
    const d0 = data([blk("w", at(13), null), blk("c", at(14), at(15), "read")]);
    expect(settle(d0, at(13, 30), opts)).toBe(d0);
    expect(rows(settle(d0, at(14, 1), opts))).toEqual([["work", at(13), at(14), null], ["read", at(14), null, at(15)]]);
  });
  it("일정 시간 안에 미리 적은 기록이 있으면 그게 이겨요: 일정은 그 앞뒤 빈 곳만", () => {
    const d0 = data([blk("c", at(14, 30), at(15), "read")], [plan("p", "14:00", 120)]);
    const live = settle(d0, at(14, 1), opts);
    expect(rows(live)).toEqual([["work", at(14), null, at(14, 30)], ["read", at(14, 30), at(15), null], ["work", at(15), at(16), null]]);
    // 켜둔 채로 지나가도, 다 지나서 열어도 같아요
    const end = settle(settle(settle(live, at(14, 31), opts), at(15, 1), opts), at(17), opts);
    expect(end.blocks).toEqual(settle(d0, at(17), opts).blocks);
  });
});

describe("예전 \"○○ 끝\" 일정 정리", () => {
  const end = (time: string): Plan => ({ id: "e", title: "프로젝트 끝", allDay: false, date: "2026-12-21", time, minutes: 10, repeat: "none", memo: "20:30부터 프로젝트", remind: true });
  it("알아봐요", () => {
    expect(isLegacyEnd(end("23:00"))).toBe(true);
    expect(isLegacyEnd({ ...end("23:00"), title: "프로젝트 회의" })).toBe(false);
  });
  it("지난 건 지우고, 안 온 건 지금 하는 일의 끝 예정으로 옮겨요", () => {
    const d1 = settle(data([], [end("20:00")]), at(22), opts);
    expect(d1.plans).toEqual([]);
    const d2 = settle(data([blk("p", at(20, 30), null, "project")], [end("23:00")]), at(22), opts);
    expect(d2.plans).toEqual([]);
    expect(d2.blocks[0].until).toBe(at(23));
  });
});

describe("이미 시작한 일정을 같은 날 뒤로 미루면 (v0.12.91)", () => {
  it("새 시각에 다시 저절로 시작하고, 앞서 한 기록은 남아요", () => {
    const d1 = settle(data([], [plan("p", "14:00", 60)]), at(14, 2), opts);
    const moved = { ...d1.plans[0], time: "17:00" };
    const started = startedAfterEdit(moved, d1.plans[0].started, at(15, 30));
    expect(started).toBeUndefined();
    const { started: _s, ...p } = moved;
    const d2 = settle({ ...d1, plans: [p] }, at(17, 1), opts);
    expect(rows(d2)).toEqual([["work", at(14), at(15), null], ["work", at(17), null, at(18)]]);
    expect(new Set(d2.blocks.map((b) => b.id)).size).toBe(2);
  });
  it("제목만 고치거나 지난 시각으로 옮기거나 반복 일정이면 다시 시작하지 않아요", () => {
    const k = ["2026-12-21"];
    expect(startedAfterEdit(plan("p", "14:00", 60), k, at(15))).toEqual(k);
    expect(startedAfterEdit(plan("p", "17:00", 60, { repeat: "weekly" }), k, at(15))).toEqual(k);
  });
});

describe("기록 창에서 분류 있는 일정 앞까지만 (v1.20.117)", () => {
  const meal = plan("m", "11:45", 60, { cat: "meal", title: "식사" });
  const now = at(10, 30);
  it("보이는 끝이 실제로 끝나는 시각과 같아요 (지금 하는 일 · 미리 적은 기록)", () => {
    for (const w of [blk("w", at(10, 15), null, "work", { until: at(12, 30) }), blk("w", at(11), at(12, 30))]) {
      const seen = cutAtSpots([w], planSpots([meal], now))[0];
      expect(seen.end ?? seen.until).toBe(at(11, 45));
      const real = settle(data([w], [meal]), at(11, 46), opts).blocks;
      expect(real.map((b) => [b.cat, b.end ?? b.until])).toEqual([["work", at(11, 45)], ["meal", at(12, 45)]]);
    }
  });
  it("분류 없는 일정 · 이미 시작한 일정은 안 막아요", () => {
    expect(planSpots([{ ...meal, cat: undefined }], now)).toEqual([]);
    expect(planSpots([meal], at(12))).toEqual([]);
  });
  it("일정 안에서 시작한 기록 · 끝 예정 없는 일은 그대로", () => {
    const bs = [blk("a", at(10, 15), null), blk("b", at(12), at(13))];
    expect(cutAtSpots(bs, planSpots([meal], now))).toEqual(bs);
  });
});
