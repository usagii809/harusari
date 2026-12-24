// 위젯 계산 부분 테스트: 앱(blocks.ts)과 같은 규칙인지 (Scriptable 화면 쪽은 빼고)
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { startDue as appStartDue } from "../src/lib/blocks";

const m = { exports: {} };
new Function("module", readFileSync(new URL("./harusari.js", import.meta.url), "utf8"))(m);
const { startDue, pressPlan, todayTotal } = m.exports;

const at = (h, mi = 0) => new Date(2026, 11, 21, h, mi).getTime();
const blk = (id, start, end, cat = "work", until = null) => ({ id, start, end, until, cat, sub: null, memo: "", rating: null });
const rows = (bs) => bs.map((b) => [b.id, b.start, b.end, b.until ?? null]);

describe("지금 뒤에 미리 적은 기록 (앱 v0.10.65)", () => {
  const bs = [blk("w", at(13), null), blk("c", at(14), at(15), "read"), blk("d", at(20), at(21), "meal")];

  it("앱의 startDue와 결과가 같아요", () => {
    for (const now of [at(13, 30), at(14), at(14, 2), at(14, 57), at(15), at(16), at(20, 10), at(22)]) {
      const app = bs.map(({ until, ...b }) => (until ? { ...b, until } : b));
      expect(rows(startDue(bs, now))).toEqual(rows(appStartDue(app, now)));
    }
  });
  it("오늘 합계는 겹쳐 세지 않고 지금까지만", () => {
    expect(todayTotal(startDue(bs, at(14, 30)), at(14, 30))).toBe(90 * 60_000);
  });
  it("앱을 안 연 사이 시작한 기록이 있어도 버튼을 누르면 순서대로 끝나요", () => {
    const out = pressPlan(bs, "rest", at(14, 30));
    expect(rows(out.slice(0, 2))).toEqual([["w", at(13), at(14), null], ["c", at(14), at(14, 30), null]]);
    expect(out[2]).toMatchObject({ start: at(14, 30), end: null, cat: "rest" });
    expect(out).toHaveLength(3);
  });
  it("미리 적은 기록이 없으면 예전과 같이 두 개만 써요", () => {
    expect(pressPlan([blk("w", at(13), null)], "rest", at(14, 30))).toHaveLength(2);
  });
});

it("시작 5분 안에 분류를 바꾸면 앞 분류의 평가 · 세부는 떼요 (앱과 같게)", () => {
  const cur = { ...blk("w", at(13), null), sub: "sinsegye", rating: "good" };
  expect(pressPlan([cur], "rest", at(13, 2))).toEqual([{ ...cur, cat: "rest", sub: null, rating: null }]);
});
