import { describe, expect, it } from "vitest";
import type { Block, Plan } from "./types";
import { addKey, canDrag, cutForPlan, diffDays, dragEdge, dragRoom, hitsBlock, isKey, keyOf, monthGrid, occStartOn, parseKey, plansOn, retime, spanDays, upcoming } from "./plans";

const P = (p: Partial<Plan> & { id: string; date: string }): Plan => ({ title: p.id, allDay: true, repeat: "none", memo: "", ...p });

describe("날짜 문자열", () => {
  it("keyOf ↔ parseKey 왕복", () => {
    expect(keyOf(parseKey("2026-12-31"))).toBe("2026-12-31");
  });
  it("addKey · diffDays는 달 · 해를 넘어가요", () => {
    expect(addKey("2026-12-30", 3)).toBe("2027-01-02");
    expect(addKey("2028-03-01", -1)).toBe("2028-02-29");
    expect(diffDays("2026-12-20", "2027-01-02")).toBe(13);
    expect(diffDays("2026-12-20", "2026-12-19")).toBe(-1);
  });
  it("isKey는 없는 날짜를 걸러요", () => {
    expect(isKey("2027-02-29")).toBe(false);
    expect(isKey("2028-02-29")).toBe(true);
    expect(isKey("2026-1-5")).toBe(false);
  });
  it("달력은 월요일부터 42칸", () => {
    const g = monthGrid(2026, 11); // 2026년 12월 (1일이 화요일)
    expect(g).toHaveLength(42);
    expect(g[0]).toBe("2026-11-30");
    expect(g[1]).toBe("2026-12-01");
  });
});

describe("반복 펼치기", () => {
  it("한 번짜리 여러 날 (여행 3일)", () => {
    const trip = P({ id: "trip", date: "2026-12-24", endDate: "2026-12-26" });
    expect(spanDays(trip)).toBe(3);
    expect(occStartOn(trip, "2026-12-23")).toBeNull();
    expect(occStartOn(trip, "2026-12-25")).toBe("2026-12-24");
    expect(occStartOn(trip, "2026-12-27")).toBeNull();
  });
  it("매년 (생일): 시작한 해 이전에는 없어요", () => {
    const bday = P({ id: "bday", date: "2026-12-23", repeat: "yearly" });
    expect(occStartOn(bday, "2027-12-23")).toBe("2027-12-23");
    expect(occStartOn(bday, "2025-12-23")).toBeNull();
    expect(occStartOn(bday, "2027-12-24")).toBeNull();
  });
  it("매년 여러 날은 해를 넘어가도 이어져요 (12/31~1/2)", () => {
    const p = P({ id: "ny", date: "2026-12-31", endDate: "2027-01-02", repeat: "yearly" });
    expect(occStartOn(p, "2028-01-01")).toBe("2027-12-31");
  });
  it("2월 29일 매년은 윤년에만", () => {
    const p = P({ id: "leap", date: "2028-02-29", repeat: "yearly" });
    expect(occStartOn(p, "2029-02-28")).toBeNull();
    expect(occStartOn(p, "2032-02-29")).toBe("2032-02-29");
  });
  it("매주는 같은 요일마다", () => {
    const p = P({ id: "w", date: "2026-12-21", allDay: false, time: "19:00", repeat: "weekly" });
    expect(occStartOn(p, "2026-12-28")).toBe("2026-12-28");
    expect(occStartOn(p, "2026-12-29")).toBeNull();
    expect(occStartOn(p, "2026-12-14")).toBeNull();
  });
});

describe("그날 일정 · 다가오는 일정", () => {
  const plans: Plan[] = [
    P({ id: "dinner", date: "2026-12-23", allDay: false, time: "19:00", minutes: 90, remind: true }),
    P({ id: "cake", date: "2026-12-23", allDay: false, time: "09:30" }),
    P({ id: "bday", date: "2026-12-23", repeat: "yearly" }),
    P({ id: "trip", date: "2026-12-22", endDate: "2026-12-24" })
  ];

  it("종일은 먼저 시작한 것부터, 시간은 시각 순", () => {
    const { allDay, timed } = plansOn(plans, "2026-12-23");
    expect(allDay.map((o) => o.plan.id)).toEqual(["trip", "bday"]);
    expect(timed.map((o) => o.plan.id)).toEqual(["cake", "dinner"]);
    expect(timed[1].end - timed[1].start).toBe(90 * 60_000);
  });

  it("여러 날짜리는 한 번만, 끝난 시간 일정은 빼요", () => {
    const now = new Date(2026, 11, 23, 12, 0).getTime();
    const ids = upcoming(plans, "2026-12-23", now, 3).map((o) => `${o.plan.id}@${o.startKey}`);
    expect(ids).toEqual(["trip@2026-12-22", "bday@2026-12-23", "dinner@2026-12-23"]);
  });

  it("매년 일정은 다음 해에도 나와요", () => {
    const now = parseKey("2027-12-20");
    expect(upcoming(plans, "2027-12-20", now, 10).map((o) => o.plan.id)).toEqual(["bday"]);
  });
});

describe("일정이 기록과 겹치는지 (v0.10.65)", () => {
  const now = new Date(2026, 11, 21, 14, 2).getTime();
  const t = (h: number, m = 0, d = 21) => new Date(2026, 11, d, h, m).getTime();
  const p = (time: string, minutes = 60, extra: Partial<Plan> = {}): Plan => ({ id: "p", title: "", allDay: false, date: "2026-12-21", time, minutes, repeat: "none", memo: "", ...extra });
  const b = (start: number, end: number | null, extra: Partial<Block> = {}): Block => ({ id: "b", start, end, cat: "work", memo: "", ...extra });

  it("조금이라도 겹치면 막고, 딱 붙은 건 괜찮아요", () => {
    const bs = [b(t(20), t(21))];
    expect(hitsBlock(p("19:30"), bs, now)).toBe(true);
    expect(hitsBlock(p("20:59"), bs, now)).toBe(true);
    expect(hitsBlock(p("19:00"), bs, now)).toBe(false);
    expect(hitsBlock(p("21:00"), bs, now)).toBe(false);
  });
  it("지금 하는 일은 지금 · 끝 예정까지", () => {
    expect(hitsBlock(p("14:00"), [b(t(13), null)], now)).toBe(true);
    expect(hitsBlock(p("15:00"), [b(t(13), null)], now)).toBe(false);
    expect(hitsBlock(p("15:00"), [b(t(13), null, { until: t(15, 30) })], now)).toBe(true);
  });
  it("종일 일정 · 그 일정이 만든 기록은 안 막아요", () => {
    expect(hitsBlock({ ...p("14:00"), allDay: true }, [b(t(13), t(15))], now)).toBe(false);
    expect(hitsBlock(p("14:00"), [b(t(14), null, { id: "ap-2026-12-21-0" })], now)).toBe(false);
  });
  it("자정을 넘기는 일정", () => {
    expect(hitsBlock(p("23:30", 60, { date: "2026-12-20" }), [b(t(0, 10), t(1))], now)).toBe(true);
  });
  it("매주 반복은 오늘부터의 회차만", () => {
    const weekly = { date: "2026-12-14", repeat: "weekly" as const };
    expect(hitsBlock(p("10:00", 60, weekly), [b(t(10, 0, 14), t(11, 0, 14))], now)).toBe(false);
    expect(hitsBlock(p("10:00", 60, weekly), [b(t(10), t(11))], now)).toBe(true);
  });
});

describe("타임라인에서 일정 끌기 (v0.12.80)", () => {
  const at = (h: number, m = 0) => new Date(2026, 11, 24, h, m).getTime();
  const de = new Date(2026, 11, 25).getTime();
  const plan = P({ id: "y", date: "2026-12-24", allDay: false, time: "12:00", minutes: 180, remind: true, cat: "etc" });
  const occ = (p: Plan) => plansOn([p], "2026-12-24").timed[0];
  const B = (start: number, end: number | null, more: Partial<Block> = {}): Block => ({ id: String(start), start, end, cat: "work", memo: "", ...more });

  it("반복 · 이미 시작한 · 자정을 넘기는 일정은 못 끌어요", () => {
    expect(canDrag(occ(plan), at(8, 55), de)).toBe(true);
    expect(canDrag(occ({ ...plan, repeat: "weekly" }), at(8, 55), de)).toBe(false);
    expect(canDrag(occ(plan), at(12, 5), de)).toBe(false);
    expect(canDrag(occ({ ...plan, time: "23:00" }), at(8, 55), de)).toBe(false);
    expect(canDrag(occ({ ...plan, time: "21:00" }), at(8, 55), de)).toBe(true); // 24:00에 딱 끝남
  });
  it("앞뒤 기록은 못 넘고, 처음부터 겹친 기록은 안 봐요", () => {
    const now = at(8, 52);
    expect(dragRoom(occ(plan), [], at(8, 55), de, now)).toEqual([at(0), de]);
    expect(dragRoom(occ({ ...plan, cat: undefined }), [], at(8, 55), de, now)).toEqual([at(8, 55), de]);
    expect(dragRoom(occ(plan), [B(at(8), null, { until: at(10) }), B(at(16), at(17))], at(8, 55), de, now)).toEqual([at(8, 5), at(16)]);
    const bare = occ({ ...plan, cat: undefined });
    expect(dragRoom(bare, [B(at(8), null, { until: at(10) }), B(at(16), at(17))], at(8, 55), de, now)).toEqual([at(10), at(16)]);
    expect(dragRoom(occ(plan), [B(at(13), at(14))], at(8, 55), de, now)).toEqual([at(0), de]);
  });
  it("앞으로 당기면 앞 기록을 새 시작에서 끝내요", () => {
    const now = at(11, 46);
    const done = B(at(11), at(11, 50));
    expect(cutForPlan([done], at(11, 30), at(11, 50), now)).toEqual([{ ...done, end: at(11, 30) }]);
    const run = B(at(11), null, { until: at(11, 50) });
    expect(cutForPlan([run], at(11, 30), at(11, 50), now)[0]).toMatchObject({ end: at(11, 30) });
    expect(cutForPlan([run], at(11, 48), at(11, 50), now)[0]).toMatchObject({ end: null, until: at(11, 48) });
    expect(cutForPlan([done], at(12), at(11, 50), now)).toEqual([done]);
  });
  it("한쪽만 움직이고 10분보다 짧아지지 않아요", () => {
    const o = occ(plan);
    const room: [number, number] = [at(10), at(16)];
    expect(dragEdge(o, "start", at(11, 30), room)).toEqual({ start: at(11, 30), end: at(15) });
    expect(dragEdge(o, "start", at(9), room).start).toBe(at(10));
    expect(dragEdge(o, "start", at(15, 30), room).start).toBe(at(14, 50));
    expect(dragEdge(o, "end", at(18), room).end).toBe(at(16));
    expect(dragEdge(o, "end", at(11), room).end).toBe(at(12, 10));
  });
  it("시각 · 길이만 바뀌어요", () => {
    expect(retime(plan, at(9, 5), at(14, 30))).toEqual({ ...plan, time: "09:05", minutes: 325 });
    expect(retime(plan, at(21), de).minutes).toBe(180);
  });
});
