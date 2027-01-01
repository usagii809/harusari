import { describe, expect, it } from "vitest";
import { catMemos, freePart, memoKey, dayTimeline, fillGaps, gapsIn, place, ratingTotals, replaceDay, roomAt, bedAhead, sleepButton, sleepGuess, sleepRange, sleptFrom, startAt, startBase, startDue, stopRunning, subTotals, switchTo, totals, undoChange, wakeUp, bedAt, editDay } from "./blocks";
import { blank, initialWin, selOf, unsaved } from "./logOpen";
import { hmEnd, lastHour, roundStep, startOfWeek } from "./time";
import type { Block } from "./types";

const at = (h: number, m = 0, day = 20) => new Date(2026, 11, day, h, m).getTime();
const blk = (id: string, s: number, e: number | null, cat = "work", memo = ""): Block => ({ id, start: s, end: e, cat, memo });

describe("시간", () => {
  it("5분 반올림 (v0.10, 예전엔 10분)", () => {
    expect(roundStep(at(11, 32))).toBe(at(11, 30));
    expect(roundStep(at(11, 33))).toBe(at(11, 35));
  });
  it("지난 한 시간", () => {
    expect(lastHour(at(11, 32))).toEqual([at(10), at(11)]);
  });
  it("주는 월요일부터 (12/20은 일요일)", () => {
    expect(startOfWeek(at(11))).toBe(new Date(2026, 11, 14).getTime());
  });
});

describe("freePart: 창을 연 뒤에 들어온 기록과 안 겹치게 (v1.20.118)", () => {
  const now = at(11, 0) + 20_000;
  const late = [blk("c", at(10), at(10, 15)), blk("d", at(10, 15), at(10, 30))];
  it("안 겹치면 그대로, 겹치면 남는 가장 긴 자리, 없으면 null", () => {
    expect(freePart([blk("b", at(9), at(10))], at(10), at(11), now)).toEqual([at(10), at(11)]);
    expect(freePart(late, at(10), at(11), now)).toEqual([at(10, 30), at(11)]);
    expect(freePart(late, at(10), at(12), now)).toEqual([at(10, 30), at(12)]);
    expect(freePart(late, at(10), at(10, 25), now)).toBeNull();
  });
  it("지금 하는 일 안에서 시작해 지금을 넘기는 건 바꾸기라 괜찮고, 지난 부분만 고른 건 겹친 거예요", () => {
    const run = [blk("r", at(9), null)];
    expect(freePart(run, at(10), at(11, 30), now)).toEqual([at(10), at(11, 30)]);
    expect(freePart(run, at(10), at(11), now)).toBeNull();
    expect(freePart([blk("r", at(10, 30), null)], at(10), at(11), now)).toEqual([at(10), at(10, 30)]);
  });
});

describe("place: 겹치면 그 부분만 잘라요", () => {
  it("가운데를 덮으면 앞뒤로 나뉘어요", () => {
    const out = place([blk("a", at(9), at(12))], [blk("n", at(10), at(11), "read")], at(20));
    expect(out.map((b) => [b.cat, b.start, b.end])).toEqual([
      ["work", at(9), at(10)],
      ["read", at(10), at(11)],
      ["work", at(11), at(12)]
    ]);
    expect(new Set(out.map((b) => b.id)).size).toBe(3);
  });
  it("통째로 덮으면 사라져요", () => {
    const out = place([blk("a", at(10), at(11))], [blk("n", at(9), at(12), "rest")], at(20));
    expect(out).toHaveLength(1);
    expect(out[0].cat).toBe("rest");
  });
  it("진행 중인 칸 앞부분을 덮으면 진행 중 칸이 뒤로 밀려요", () => {
    const out = place([blk("r", at(10), null, "read")], [blk("n", at(10), at(10, 30), "study")], at(20));
    expect(out.map((b) => [b.cat, b.start, b.end])).toEqual([
      ["study", at(10), at(10, 30)],
      ["read", at(10, 30), null]
    ]);
  });
  it("같은 id로 다시 넣으면 고친 것으로 봐요", () => {
    const out = place([blk("a", at(9), at(10))], [blk("a", at(9), at(10, 30), "meal")], at(20));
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
  it("5분 안에 다시 누르면 분류만 바꿔요 (잘못 눌렀을 때)", () => {
    const out = switchTo([blk("r", at(11, 20), null, "read")], "rest", at(11, 22));
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ cat: "rest", start: at(11, 20), end: null });
  });
  it("같은 분류를 누르면 그대로", () => {
    const b = [blk("r", at(10), null, "read")];
    expect(switchTo(b, "read", at(11))).toBe(b);
  });
  it("진행 중이 없으면 5분 내림부터 시작", () => {
    const out = switchTo([], "work", at(9, 4));
    expect(out[0]).toMatchObject({ start: at(9), end: null, cat: "work" });
  });
  it("끝내기", () => {
    const out = stopRunning([blk("r", at(10), null)], at(10, 52));
    expect(out[0].end).toBe(at(10, 50));
  });
});

describe("타임라인 · 합계", () => {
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
  it("지난 날을 볼 때: 자정을 넘어 이어지는 진행 중 기록은 그날 끝(24:00)까지만, 뒤에 빈 칸이 안 생겨요", () => {
    // 20일 23:00부터 지금(21일 07:00)까지 이어지는 수면, 20일 화면
    const tl = dayTimeline([blk("x", at(23), null, "sleep")], at(0, 0, 20), at(7, 0, 21));
    expect(tl.at(-1)).toMatchObject({ kind: "block", start: at(23), end: at(0, 0, 21) });
    expect(tl.some((x) => x.kind === "gap" && x.start >= at(23))).toBe(false);
    // 21일 화면에는 0시부터 지금까지
    const next = dayTimeline([blk("x", at(23), null, "sleep")], at(0, 0, 21), at(7, 0, 21));
    expect(next[0]).toMatchObject({ kind: "block", start: at(0, 0, 21), end: at(7, 0, 21) });
  });
  it("분류별 시간 (진행 중은 지금까지)", () => {
    const t = totals(blocks, at(0), at(24), at(11, 10));
    expect(t.get("read")).toBe(30 * 60_000);
    expect(t.get("sleep")).toBe(8 * 3_600_000);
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
    expect(gapsIn([], at(0), at(8), at(7, 27))).toEqual([[at(0), at(7, 25)]]);
  });
  it("빈 칸이 없으면 그대로", () => {
    const blocks = [blk("a", at(0), at(8), "sleep")];
    expect(fillGaps(blocks, at(0), at(8), "sleep", at(9))).toBe(blocks);
  });
});

describe("startAt: 시작 칩 (지금 · 10분 전 · 30분 전)", () => {
  const cut = (bs: Block[]) => bs.map((b) => [b.cat, b.sub ?? "", b.start, b.end]);
  it("30분 전부터: 진행 중인 칸은 그때 끝나고 새 칸이 시작해요", () => {
    const out = startAt([blk("w", at(9), null)], "meal", at(11, 50), at(12), "lunch");
    expect(cut(out)).toEqual([["work", "", at(9), at(11, 50)], ["meal", "lunch", at(11, 50), null]]);
  });
  it("진행 중인 칸 시작보다 앞이면 그 칸을 통째로 바꿔요 (비고는 비워요)", () => {
    const out = startAt([blk("a", at(11), at(12)), blk("w", at(12), null, "work", "메일")], "meal", at(11, 40), at(12, 10));
    expect(cut(out)).toEqual([["work", "", at(11), at(11, 40)], ["meal", "", at(11, 40), null]]);
    expect(out[1].id).toBe("w");
    expect(out[1].memo).toBe("");
  });
  it("같은 분류 · 같은 세부를 더 앞에서: 시작만 당기고 비고는 그대로", () => {
    const out = startAt([blk("w", at(12), null, "work", "메일")], "work", at(11, 30), at(12, 10));
    expect(cut(out)).toEqual([["work", "", at(11, 30), null]]);
    expect(out[0].memo).toBe("메일");
  });
  it("같은 분류 · 같은 세부를 지금 누르면 그대로", () => {
    const bs = [blk("w", at(12), null)];
    expect(startAt(bs, "work", at(12, 30), at(12, 30))).toBe(bs);
  });
  it("세부만 바꿔도 새 칸으로 나눠요", () => {
    const bs = [{ ...blk("e", at(18), null, "exercise"), sub: "walk" }];
    expect(cut(startAt(bs, "exercise", at(18, 30), at(18, 30), "run"))).toEqual([["exercise", "walk", at(18), at(18, 30)], ["exercise", "run", at(18, 30), null]]);
  });
  it("기준 시각: 진행 중이면 반올림, 없으면 내림", () => {
    expect(startBase([blk("w", at(9), null)], at(12, 28))).toBe(at(12, 30));
    expect(startBase([], at(12, 28))).toBe(at(12, 25));
  });
  it("잘못 눌러 분류만 바꾸면 세부도 같이 지워요 (switchTo)", () => {
    const out = switchTo([{ ...blk("m", at(12), null, "meal"), sub: "lunch" }], "work", at(12, 2));
    expect(out[0].cat).toBe("work");
    expect(out[0].sub).toBeUndefined();
  });
});

describe("세부 · 비고 칩", () => {
  it("세부별 시간 (세부 없는 건 빼요)", () => {
    const bs: Block[] = [
      { ...blk("a", at(8), at(8, 30), "meal"), sub: "breakfast" },
      { ...blk("b", at(12), at(13), "meal"), sub: "lunch" },
      blk("c", at(15), at(15, 10), "meal")
    ];
    const t = subTotals(bs, at(0), at(24), at(23));
    expect(t.get("meal")?.get("lunch")).toBe(60 * 60_000);
    expect(t.get("meal")?.get("breakfast")).toBe(30 * 60_000);
    expect(t.get("meal")?.size).toBe(2);
  });
  it("그 분류에서 자주 쓴 비고 먼저, 같으면 최근 것", () => {
    const bs: Block[] = [
      blk("a", at(9, 0, 18), at(10, 0, 18), "work", "리콘 주간 점검"),
      blk("b", at(9, 0, 19), at(10, 0, 19), "work", "리콘 주간 점검"),
      blk("c", at(11, 0, 19), at(12, 0, 19), "work", "메일 작성"),
      blk("d", at(13, 0, 19), at(14, 0, 19), "work", "회의"),
      blk("e", at(13, 0, 19), at(14, 0, 19), "read", "독서 메모")
    ];
    expect(catMemos(bs, "work", at(15))).toEqual(["리콘 주간 점검", "회의", "메일 작성"]);
    expect(catMemos(bs, "work", at(15), [memoKey("work", "회의")])).toEqual(["리콘 주간 점검", "메일 작성"]);
  });
});

describe("roomAt (빠른 입력이 기록을 넘지 않게, v0.7.30)", () => {
  const H0 = 3_600_000;
  const bs = [
    { id: "a", start: 1 * H0, end: 2 * H0, cat: "work", memo: "" },
    { id: "b", start: 4 * H0, end: 5 * H0, cat: "meal", memo: "" }
  ];
  it("빈 자리는 앞 기록 끝 ~ 뒤 기록 시작", () => {
    expect(roomAt(bs, 3 * H0, 10 * H0)).toEqual([2 * H0, 4 * H0]);
    expect(roomAt(bs, 2 * H0, 10 * H0)).toEqual([2 * H0, 4 * H0]);
  });
  it("기록 안이면 null, 앞뒤가 없으면 Infinity", () => {
    expect(roomAt(bs, 1.5 * H0, 10 * H0)).toBeNull();
    expect(roomAt(bs, 0, 10 * H0)).toEqual([-Infinity, 1 * H0]);
    expect(roomAt(bs, 6 * H0, 10 * H0)).toEqual([5 * H0, Infinity]);
  });
  it("지금 하는 일은 지금까지 막아요", () => {
    const run = [{ id: "r", start: 6 * H0, end: null, cat: "read", memo: "" }];
    expect(roomAt(run, 7 * H0, 8 * H0)).toBeNull();
    expect(roomAt(run, 5 * H0, 8 * H0)).toEqual([-Infinity, 6 * H0]);
  });
});

describe("잘 거예요 · 일어났어요", () => {
  it("버튼: 수면 중이면 언제나 기상, 20시 ~ 04시면 취침, 낮에는 없어요", () => {
    expect(sleepButton([blk("s", at(23, 30, 20), null, "sleep")], at(7, 0, 21))).toBe("wake");
    expect(sleepButton([], at(22, 50))).toBe("sleep");
    expect(sleepButton([], at(1, 0))).toBe("sleep");
    expect(sleepButton([], at(20, 0))).toBe("sleep");
    expect(sleepButton([], at(3, 59))).toBe("sleep");
    for (const t of [at(12, 0), at(15, 0), at(19, 59)]) expect(sleepButton([], t)).toBeNull();
    expect(sleepButton([blk("n", at(14, 0), null, "sleep")], at(15, 0))).toBe("wake");
  });
  it("버튼: 아침에 수면 기록이 없으면 잔 시각 고르기, 이미 일어났으면 안 보여요", () => {
    expect(sleepButton([blk("r", at(21, 0, 20), at(23, 0, 20), "rest")], at(7, 40, 21))).toBe("pick");
    // 수면 뒤에 다른 기록이 있으면 일어난 거예요
    expect(sleepButton([blk("s", at(23, 30, 20), at(6, 50, 21), "sleep"), blk("w", at(6, 50, 21), at(7, 10, 21), "wash")], at(7, 40, 21))).toBeNull();
    // 그저께 수면은 상관없어요
    expect(sleepButton([blk("s", at(23, 0, 19), at(7, 0, 20), "sleep")], at(7, 40, 21))).toBe("pick");
  });
  it("일어났어요: 수면을 지금(반올림)에 끝내요, 수면이 아니면 그대로", () => {
    const out = wakeUp([blk("s", at(23, 30, 20), null, "sleep")], at(7, 38, 21));
    expect(out[0].end).toBe(at(7, 40, 21));
    const b = [blk("r", at(7, 0, 21), null, "rest")];
    expect(wakeUp(b, at(7, 36, 21))).toBe(b);
  });
  it("잔 시각 기본값: 밤 마지막 기록 끝, 없으면 23:30", () => {
    expect(sleepGuess([blk("r", at(21, 0, 20), at(23, 50, 20), "rest")], at(7, 40, 21))).toBe(at(23, 50, 20));
    expect(sleepGuess([], at(7, 40, 21))).toBe(at(23, 30, 20));
    expect(sleepRange(at(7, 43, 21))).toEqual([at(18, 0, 20), at(7, 35, 21)]);
  });
  it("일어난 뒤엔 버튼이 다시 안 나오고, 기상 시각도 안 바뀌어요 (v0.12.79, 탱이 12/24)", () => {
    const picked = sleptFrom([], at(23, 30, 20), at(7, 43, 21));
    const woke = wakeUp([blk("s", at(0, 30, 21), null, "sleep")], at(7, 43, 21));
    for (const b of [picked, woke]) {
      for (const t of [at(7, 43, 21), at(7, 50, 21), at(8, 40, 21), at(11, 59, 21)]) {
        expect(sleepButton(b, t)).toBeNull();
        expect(wakeUp(b, t)).toBe(b);
      }
      expect(sleepButton(b, at(12, 0, 21))).toBeNull();
      expect(sleepButton(b, at(20, 0, 21))).toBe("sleep");
    }
  });
  it("어제 저녁 낮잠은 간밤 수면으로 안 쳐요", () => {
    expect(sleepButton([blk("n", at(16, 30, 20), at(17, 30, 20), "sleep")], at(7, 40, 21))).toBe("pick");
  });
  it("깜빡하고 잔 날: 아침에 적은 기록 뒤 빈 시간은 수면으로 안 채워요", () => {
    const out = sleptFrom([blk("m", at(7, 30, 21), at(8, 0, 21), "meal")], at(23, 30, 20), at(9, 2, 21));
    expect(out.map((b) => [b.cat, b.start, b.end])).toEqual([
      ["sleep", at(23, 30, 20), at(7, 30, 21)],
      ["meal", at(7, 30, 21), at(8, 0, 21)]
    ]);
  });
  it("깜빡하고 잔 날: 23:30 뒤에 켜둔 일도 아침까지 안 이어져요", () => {
    const b = [blk("r", at(23, 45, 20), null, "rest")];
    expect(sleepGuess(b, at(7, 40, 21))).toBe(at(23, 50, 20));
    const out = sleptFrom(b, at(23, 30, 20), at(7, 40, 21));
    expect(out.map((x) => [x.cat, x.start, x.end])).toEqual([
      ["sleep", at(23, 30, 20), at(23, 45, 20)],
      ["rest", at(23, 45, 20), at(23, 50, 20)],
      ["sleep", at(23, 50, 20), at(7, 40, 21)]
    ]);
  });
  it("날을 넘는 수면의 기상 시각을 앞당기면 뒤에 수면이 안 남아요", () => {
    const nb = blk("n", at(0, 0, 21), at(7, 0, 21), "sleep");
    const go = (end: number | null) => replaceDay([blk("s", at(23, 30, 20), end, "sleep")], "s", at(0, 0, 21), at(0, 0, 22), nb, at(9, 0, 21));
    for (const end of [at(8, 40, 21), null]) {
      expect(go(end).map((x) => [x.id, x.start, x.end])).toEqual([["s", at(23, 30, 20), at(0, 0, 21)], ["n", at(0, 0, 21), at(7, 0, 21)]]);
    }
  });
  describe("야간 작업: 자정을 넘는 기록 (v1.20)", () => {
    const d20 = at(0, 0, 20);
    const d21 = at(0, 0, 21);
    const night = blk("w", at(22, 0, 20), at(3, 0, 21), "project", "점검");
    const part = (end: number | null, memo = "점검", start = d21): Block => ({ id: "n", start, end, cat: "project", memo });
    const span = (bs: Block[]) => bs.map((b) => [b.id, b.start, b.end, b.until]);

    it("시작한 날 화면에서는 통째로, 다음 날 화면에서는 그날 부분만 골라요", () => {
      expect(selOf(night, d20)).toMatchObject({ start: at(22, 0, 20), end: at(3, 0, 21), editId: "w" });
      expect(selOf(night, d21)).toMatchObject({ start: d21, end: at(3, 0, 21), overId: "w" });
      expect(selOf({ ...night, end: null, until: at(3, 0, 21) }, d20)).toMatchObject({ end: at(3, 0, 21), editId: "w" });
    });
    it("다음 날 화면에 전날이 펼쳐져 있으면 통째로 (v1.24)", () => {
      const s = selOf(night, d21, night.start);
      expect(s).toMatchObject({ start: at(22, 0, 20), end: at(3, 0, 21), editId: "w" });
      expect(unsaved(s, [night], d21)).toBe(false);
      expect(unsaved({ ...s, start: at(22, 30, 20) }, [night], d21)).toBe(true);
    });
    it("취침 버튼으로 잔 잠을 나눠도 0시에서 다시 이어지지 않아요 (v1.24)", () => {
      const bed = blk("bed-x", at(23, 0, 20), at(7, 0, 21), "sleep");
      const out = editDay([bed], "bed-x", d21, at(0, 0, 22), { id: "n", start: at(0, 30, 21), end: at(7, 0, 21), cat: "sleep", memo: "" }, at(8, 24, 21));
      expect(out.map((b) => [b.start, b.end])).toEqual([[at(23, 0, 20), d21], [at(0, 30, 21), at(7, 0, 21)]]);
    });
    it("고른 칸이 0시에 닿으면 전날 한 시간부터 보여줘요 (v1.24)", () => {
      const now = at(8, 24, 21);
      expect(initialWin(d21, blank(d21, at(3, 50, 21)), now)[0]).toBe(at(23, 0, 20));
      expect(initialWin(d21, blank(at(1, 0, 21), at(3, 50, 21)), now)[0]).toBe(at(1, 0, 21));
      // 날을 넘는 기록의 그날 부분만 고칠 땐 0시부터
      expect(initialWin(d21, selOf(night, d21), now)[0]).toBe(d21);
    });
    it("자정이 막 지났으면 전날 화면도 지금까지 보여줘요 (v1.24.129)", () => {
      const s = blank(at(20, 35), at(23, 50));
      expect(initialWin(d20, s, at(0, 20, 21))).toEqual([at(20), at(1, 0, 21)]);
      expect(initialWin(d20, null, at(1, 20, 21))).toEqual([at(20), at(2, 0, 21)]);
      // 두 시간이 지나면 · 더 지난 날이면 예전처럼 24:00까지
      expect(initialWin(d20, s, at(2, 0, 21))).toEqual([at(20), d21]);
      expect(initialWin(d20, s, at(0, 20, 22))).toEqual([at(20), d21]);
    });
    it("다음 날 낮 12시보다 길면 예전처럼 그날 부분만", () => {
      expect(selOf({ ...night, end: at(13, 0, 21) }, d20)).toMatchObject({ end: d21, overId: "w" });
    });
    it("다음 날 화면에서 끝만 바꾸면 한 기록 그대로", () => {
      expect(span(editDay([night], "w", d21, at(0, 0, 22), part(at(4, 0, 21)), at(9, 0, 21)))).toEqual([["w", at(22, 0, 20), at(4, 0, 21), undefined]]);
      expect(span(editDay([night], "w", d21, at(0, 0, 22), part(at(2, 0, 21)), at(9, 0, 21)))).toEqual([["w", at(22, 0, 20), at(2, 0, 21), undefined]]);
    });
    it("자정 넘어 일하는 중에 끝 예정을 늘려요", () => {
      const run: Block = { ...night, end: null, until: at(3, 0, 21) };
      expect(span(editDay([run], "w", d21, at(0, 0, 22), part(at(5, 0, 21)), at(1, 0, 21)))).toEqual([["w", at(22, 0, 20), null, at(5, 0, 21)]]);
      const list = [run];
      expect(editDay(list, "w", d21, at(0, 0, 22), part(null), at(1, 0, 21))).toBe(list);
    });
    it("비고나 시작까지 바꾸면 그날 부분만 바뀌어요", () => {
      expect(span(editDay([night], "w", d21, at(0, 0, 22), part(at(3, 0, 21), "회의"), at(9, 0, 21)))).toEqual([["w", at(22, 0, 20), d21, undefined], ["n", d21, at(3, 0, 21), undefined]]);
      expect(span(editDay([night], "w", d21, at(0, 0, 22), part(at(3, 0, 21), "점검", at(1, 0, 21)), at(9, 0, 21)))).toEqual([["w", at(22, 0, 20), d21, undefined], ["n", at(1, 0, 21), at(3, 0, 21), undefined]]);
    });
    it("미리 적은 야간 작업은 시작하면 끝 예정이 다음 날로, 자정에 안 끊기고 그때 끝나요", () => {
      const on = startDue([night], at(22, 1, 20));
      expect(span(on)).toEqual([["w", at(22, 0, 20), null, at(3, 0, 21)]]);
      expect(startDue(on, at(0, 30, 21))).toBe(on);
      expect(span(startDue(on, at(3, 1, 21)))).toEqual([["w", at(22, 0, 20), at(3, 0, 21), undefined]]);
    });
    it("합계는 날마다 나눠 세요", () => {
      expect(totals([night], d20, d21, at(9, 0, 21)).get("project")).toBe(2 * 3_600_000);
      expect(totals([night], d21, at(0, 0, 22), at(9, 0, 21)).get("project")).toBe(3 * 3_600_000);
    });
    it("끝 시각 글자", () => {
      expect(hmEnd(d21, d20)).toBe("24:00");
      expect(hmEnd(at(3, 0, 21), d20)).toBe("다음 날 03:00");
    });
  });
  it("날을 넘는 기록의 전날 부분을 고치면 다음 날 부분은 남아요", () => {
    const nb = blk("n", at(23, 50, 20), at(0, 0, 21), "sleep");
    const out = replaceDay([blk("s", at(23, 30, 20), at(7, 0, 21), "sleep")], "s", at(0, 0, 20), at(0, 0, 21), nb, at(9, 0, 21));
    expect(out.map((x) => [x.start, x.end])).toEqual([[at(23, 50, 20), at(0, 0, 21)], [at(0, 0, 21), at(7, 0, 21)]]);
  });
  it("깜빡하고 잔 날: 잔 시각 ~ 지금 빈 칸을 수면으로, 밤에 켜둔 일은 그때 끝내요", () => {
    const out = sleptFrom([blk("r", at(22, 0, 20), null, "rest")], at(23, 30, 20), at(7, 43, 21));
    expect(out.map((b) => [b.cat, b.start, b.end])).toEqual([
      ["rest", at(22, 0, 20), at(23, 30, 20)],
      ["sleep", at(23, 30, 20), at(7, 40, 21)]
    ]);
  });
  it("깜빡하고 잔 날: 아침에 켠 일은 그대로, 그 앞까지만 수면", () => {
    const out = sleptFrom([blk("w", at(7, 20, 21), null, "wash")], at(0, 10, 21), at(7, 43, 21));
    expect(out.map((b) => [b.cat, b.start, b.end])).toEqual([
      ["sleep", at(0, 10, 21), at(7, 20, 21)],
      ["wash", at(7, 20, 21), null]
    ]);
  });
});

describe("지금 뒤에 미리 적은 기록 (v0.10.65)", () => {
  const rows = (bs: Block[]) => bs.map((b) => [b.cat, b.start, b.end, b.until ?? null]);
  const now = at(14, 2);

  it("합계 · 평가 · 세부는 지금까지만 세요", () => {
    const bs: Block[] = [
      { ...blk("a", at(13), at(13, 30), "read"), rating: "good", sub: "x" },
      { ...blk("b", at(14), at(15), "read"), rating: "good", sub: "x" },
      { ...blk("c", at(20), at(21), "exercise"), rating: "best", sub: "run" }
    ];
    const to = at(24);
    expect([...totals(bs, at(0), to, now)]).toEqual([["read", 32 * 60_000]]);
    expect([...ratingTotals(bs, at(0), to, now)]).toEqual([["good", 32 * 60_000]]);
    expect([...subTotals(bs, at(0), to, now).keys()]).toEqual(["read"]);
  });
  it("타임라인에는 나오고, 그 앞은 빈 시간으로 안 채워요", () => {
    const items = dayTimeline([blk("a", at(0), at(14)), blk("c", at(20), at(21))], now, now);
    expect(items.map((i) => [i.kind, i.start, i.end])).toEqual([["block", at(0), at(14)], ["block", at(20), at(21)]]);
  });
  it("지금 하는 일이 있어도 나란히 저장돼요 (하던 일이 쪼개지거나 밀리지 않아요)", () => {
    const out = place([blk("w", at(13), null)], [blk("c", at(20), at(21), "read")], now);
    expect(rows(out)).toEqual([["work", at(13), null, null], ["read", at(20), at(21), null]]);
  });
  it("지금 하는 일을 새로 시작해도 미리 적은 기록은 그대로", () => {
    const bs = [blk("w", at(13), null), blk("c", at(20), at(21), "read")];
    expect(rows(switchTo(bs, "sleep", now))).toEqual([["work", at(13), at(14), null], ["sleep", at(14), null, null], ["read", at(20), at(21), null]]);
    expect(rows(startAt(bs, "rest", at(13, 30), now))).toEqual([["work", at(13), at(13, 30), null], ["rest", at(13, 30), null, null], ["read", at(20), at(21), null]]);
  });
  it("끝 예정 쪽만 겹치면 끝 예정만 당겨요", () => {
    const out = place([{ ...blk("w", at(13), null), until: at(16) }], [blk("c", at(15), at(17), "read")], now);
    expect(rows(out)).toEqual([["work", at(13), null, at(15)], ["read", at(15), at(17), null]]);
  });
  it("시작 시각이 되면 하던 일이 끝나고 지금 하는 일 + 끝 예정", () => {
    const bs = [blk("w", at(13), null), blk("c", at(14), at(15), "read")];
    expect(startDue(bs, at(13, 59))).toBe(bs);
    const on = startDue(bs, now);
    expect(rows(on)).toEqual([["work", at(13), at(14), null], ["read", at(14), null, at(15)]]);
    expect(startDue(on, now)).toBe(on);
    expect(rows(startDue(on, at(15, 1)))).toEqual([["work", at(13), at(14), null], ["read", at(14), at(15), null]]);
  });
  it("앱을 늦게 열어도 결과가 같아요 (끝난 뒤는 빈 시간)", () => {
    const late = startDue([blk("w", at(13), null), blk("c", at(14), at(15), "read")], at(16));
    expect(rows(late)).toEqual([["work", at(13), at(14), null], ["read", at(14), at(15), null]]);
  });
  it("방금 끝낸 일(5분 올림)은 다시 켜지지 않아요", () => {
    const bs = stopRunning([blk("s", at(6), null, "sleep")], at(8, 3));
    expect(bs[0].end).toBe(at(8, 5));
    expect(startDue(bs, at(8, 3))).toBe(bs);
  });
  it("위젯에서 바꾼 뒤에 겹친 앞 기록은 새 일 시작까지만", () => {
    const bs = [blk("c", at(14), at(15), "read"), blk("x", at(14, 30), null, "rest")];
    expect(rows(startDue(bs, at(15, 30)))).toEqual([["read", at(14), at(14, 30), null], ["rest", at(14, 30), null, null]]);
  });
  it("미리 적은 수면은 아침 일어났어요 버튼을 가리지 않아요", () => {
    expect(sleepButton([blk("s", at(23), at(24), "sleep")], at(8))).toBe("pick");
  });
});

describe("진행 중 평가 (v0.12)", () => {
  const now = new Date(2026, 11, 22, 20, 2).getTime();
  const start = new Date(2026, 11, 22, 20, 0).getTime();
  const cur = { id: "x", start, end: null, cat: "work", memo: "", rating: "good" as const };
  it("시작하자마자 다른 분류로 바꾸면 평가를 떼요", () => {
    expect(switchTo([cur], "read", now)[0].rating).toBeUndefined();
    expect(startAt([cur], "read", start, now)[0].rating).toBeUndefined();
  });
  it("끝나도 평가는 남아요", () => {
    expect(stopRunning([cur], now + 3_600_000)[0].rating).toBe("good");
  });
});

describe("같은 분류로 비고만 다르게 (v0.12.91)", () => {
  const cur = blk("w", at(9), null, "work", "메일");
  it("새 비고를 적으면 그 시각에서 나눠요", () => {
    const out = startAt([cur], "work", at(10, 30), at(11), "", "회의");
    expect(out.map((b) => [b.memo, b.start, b.end])).toEqual([["메일", at(9), at(10, 30)], ["회의", at(10, 30), null]]);
  });
  it("비고를 비웠거나 같으면 하던 일 그대로", () => {
    expect(startAt([cur], "work", at(10, 30), at(11), "", "")[0]).toBe(cur);
    expect(startAt([cur], "work", at(10, 30), at(11), "", "메일")[0]).toBe(cur);
  });
  it("시작 시각부터 고르면 새 비고로 바뀌어요", () => {
    expect(startAt([cur], "work", at(9), at(11), "", "회의").map((b) => [b.id, b.memo])).toEqual([["w", "회의"]]);
  });
});

describe("되돌리기 (undoChange, v0.12.91)", () => {
  const before = [blk("w", at(9), null)];
  const after = switchTo(before, "sleep", at(11));
  it("바꾼 것만 돌아가고, 그 사이 다른 기기에서 온 기록은 남아요", () => {
    const now = [blk("phone", at(7), at(8), "meal"), ...after];
    expect(undoChange(now, before, after)).toEqual([now[0], before[0]]);
  });
  it("그새 또 바뀐 칸은 안 건드리고, 지금 하는 일은 하나만 남아요", () => {
    const now = after.map((b) => (b.end === null ? { ...b, memo: "고침" } : b));
    const out = undoChange(now, before, after);
    expect(out.filter((b) => b.end === null).map((b) => b.memo)).toEqual(["고침"]);
  });
});

describe("잘 시각 정하기", () => {
  const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();
  const bed = () => bedAt([], at(24, 23, 30), at(24, 21));
  it("시각이 되면 끝 예정 없이 수면 중, 아침에 열어도 이어져요", () => {
    for (const now of [at(24, 23, 40), at(24, 23, 58), at(25, 8)]) {
      const [b] = startDue(bed(), now);
      expect(b.end).toBeNull();
      expect(b.until).toBeUndefined();
    }
  });
  it("다시 정하면 앞서 정한 건 없어지고, 끝을 줄인 잠은 그 시각까지", () => {
    expect(bedAt(bed(), at(24, 23), at(24, 21))).toHaveLength(1);
    const [b] = startDue([{ ...bed()[0], end: at(24, 23, 50) }], at(24, 23, 40));
    expect(b.until).toBe(at(24, 23, 50));
  });
  it("자정 뒤에 고르면: 하던 일은 그때까지, 일어났어요를 누른 때 끝나요", () => {
    const set = bedAt([blk("p", at(28, 0), null, "project")], at(28, 0, 40), at(28, 0, 33));
    expect(bedAhead(set[1], at(28, 0, 33))).toBe(true);
    const on = startDue(set, at(28, 7, 30));
    expect(on.map((b) => [b.cat, b.end])).toEqual([["project", at(28, 0, 40)], ["sleep", null]]);
    expect(sleepButton(on, at(28, 7, 30))).toBe("wake");
    expect(wakeUp(on, at(28, 7, 30))[1].end).toBe(at(28, 7, 30));
  });
  it("자정 뒤에 골라도 낮에 미리 적어둔 기록은 안 지워요", () => {
    const work = blk("w", at(28, 9), at(28, 18), "work");
    const set = bedAt([work], at(28, 0, 40), at(28, 0, 33));
    expect(set.map((b) => [b.cat, b.start, b.end])).toEqual([["sleep", at(28, 0, 40), at(28, 9)], ["work", at(28, 9), at(28, 18)]]);
    const on = startDue(set, at(28, 7));
    expect(sleepButton(on, at(28, 7))).toBe("wake");
    expect(wakeUp(on, at(28, 7))[0].end).toBe(at(28, 7));
  });
});
