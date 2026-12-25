import { describe, expect, it } from "vitest";
import { ageIn, eraAt, isDate, lastYear, makeDate, scaleOf, whenIs, whenLabel, within, yearAt } from "./life";
import type { LifeEntry, LifeEra } from "./types";

const e = (id: string, date: string): LifeEntry => ({ id, date, title: id, memo: "" });

describe("나이", () => {
  it("태어난 해가 1살, 100살까지", () => {
    expect(ageIn(1996, 1996)).toBe(1);
    expect(ageIn(2026, 1996)).toBe(31);
    expect(yearAt(25, 1996)).toBe(2020);
    expect(lastYear(1996)).toBe(2095);
  });
});

describe("날짜", () => {
  it("길이로 크기를 알아요", () => expect(["2020", "2020-03", "2020-03-14"].map(scaleOf)).toEqual(["year", "month", "day"]));
  it("이상한 날짜는 걸러요", () => {
    expect(["2020", "2020-12", "2020-02-29"].every(isDate)).toBe(true);
    expect(["2020-13", "2021-02-29", "20", "2020-3", null, 2020].some(isDate)).toBe(false);
  });
  it("그 달에 없는 날은 마지막 날로", () => {
    expect(makeDate("day", 2021, 2, 31)).toBe("2021-02-28");
    expect(makeDate("month", 2021, 2, 31)).toBe("2021-02");
    expect(makeDate("year", 2021, 2, 31)).toBe("2021");
  });
  it("올해 · 이번 달 · 오늘은 지금", () => {
    const t = "2026-12-25";
    expect(["2025", "2026", "2027"].map((d) => whenIs(d, t))).toEqual(["past", "now", "future"]);
    expect(["2026-11", "2026-12", "2027-01"].map((d) => whenIs(d, t))).toEqual(["past", "now", "future"]);
    expect(["2026-12-24", "2026-12-25", "2026-12-26"].map((d) => whenIs(d, t))).toEqual(["past", "now", "future"]);
  });
  it("때 이름", () => expect(["2020", "2020-03", "2020-03-04"].map(whenLabel)).toEqual(["1년", "3월", "3월 4일"]));
});

it("그 해 기록은 큰 것부터 날짜 순", () => {
  const list = [e("d", "2020-03-14"), e("x", "2021"), e("m", "2020-03"), e("y", "2020"), e("j", "2020-01-02")];
  expect(within(list, "2020").map((x) => x.id)).toEqual(["y", "j", "m", "d"]);
  expect(within(list, "2020-03").map((x) => x.id)).toEqual(["m", "d"]);
});

describe("시기", () => {
  const eras: LifeEra[] = [
    { id: "work", name: "회사", color: "#F4B39A", from: 2020, to: null },
    { id: "uni", name: "대학", color: "#D8D0EE", from: 2015, to: 2020 }
  ];
  it("겹치는 해는 늦게 시작한 것", () => expect(eraAt(eras, 2020, 2026)?.id).toBe("work"));
  it("지금도 이어지면 올해까지만", () => {
    expect(eraAt(eras, 2026, 2026)?.id).toBe("work");
    expect(eraAt(eras, 2027, 2026)).toBeUndefined();
  });
  it("시기가 없는 해", () => expect(eraAt(eras, 2010, 2026)).toBeUndefined());
});
