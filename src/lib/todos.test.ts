import { describe, expect, it } from "vitest";
import { place, switchTo } from "./blocks";
import { dayNo, doingMs, doingOf, finishTodo, listsOf, placeOf, putTodo, readTodo, reopenTodo, sameTodo, startTodo, todoToDoc, toToday } from "./todos";
import type { AppData, Block, Todo } from "./types";

const at = (h: number, m = 0, d = 28) => new Date(2026, 11, d, h, m).getTime();
const todo = (id: string, x: Partial<Todo> = {}): Todo => ({ id, title: id, memo: "", at: at(9), ...x });
const blk = (id: string, start: number, end: number | null, cat = "work", x: Partial<Block> = {}): Block => ({ id, start, end, cat, memo: "", ...x });
const data = (todos: Todo[], blocks: Block[] = []): AppData => ({ v: 1, blocks, goals: [], plans: [], care: [], todos });
const KEY = "2026-12-28";
const run = (d: AppData) => d.blocks.find((b) => b.end === null);

describe("목록", () => {
  it("다시 볼 날이 되면 오늘 할 일로, 아직이면 나중에 할 일 맨 아래 가까운 날부터", () => {
    const ts = [todo("먼날", { later: "2027-01-11", level: "high" }), todo("새것", { at: at(12) }), todo("옛것"), todo("내일", { later: "2026-12-29" }), todo("오늘 됨", { later: KEY }), todo("상", { level: "high" })];
    expect(placeOf(ts[0], KEY)).toBe("later");
    expect(listsOf(ts, at(13), KEY).today.map((t) => t.id)).toEqual(["오늘 됨"]);
    expect(listsOf(ts, at(13), KEY).later.map((t) => t.id)).toEqual(["상", "새것", "옛것", "내일", "먼날"]);
    expect(listsOf(ts, at(13), "2026-12-29").today.map((t) => t.id).sort()).toEqual(["내일", "오늘 됨"]);
  });
  it("며칠째: 오늘 할 일에 들어온 날이 1일째", () => {
    expect(dayNo(todo("a", { today: true, from: KEY }), KEY)).toBe(1);
    expect(dayNo(todo("a", { today: true, from: "2026-12-26" }), KEY)).toBe(3);
    expect(dayNo(todo("a", { today: true }), "2026-12-30")).toBe(3);
    expect(dayNo(todo("a", { today: true, at: 0 }), KEY)).toBe(1);
    expect(dayNo(todo("a", { later: "2026-12-31" }), "2027-01-01")).toBe(2);
    expect(dayNo(todo("a"), "2027-01-05")).toBe(1);
    expect(dayNo(toToday(todo("a"), "2027-01-05"), "2027-01-05")).toBe(1);
    expect(dayNo(toToday(todo("a", { later: "2026-12-26" }), KEY), KEY)).toBe(3);
  });
  it("오늘 할 일은 상 → 중 → 하 → 없음, 같으면 먼저 적은 것부터", () => {
    const ts = [todo("없음", { at: 1 }), todo("하", { level: "low" }), todo("상2", { level: "high", at: 9 }), todo("중", { level: "mid" }), todo("상1", { level: "high", at: 2 })].map((t) => toToday(t, KEY));
    expect(listsOf(ts, at(13), KEY).today.map((t) => t.id)).toEqual(["상1", "상2", "중", "하", "없음"]);
  });
  it("못 끝낸 오늘 일은 다음 날에도 오늘, 어제 끝낸 건 안 보여요", () => {
    const l = listsOf([todo("a", { today: true, at: 1 }), todo("b", { today: true, level: "high" }), todo("c", { today: true, done: at(23, 0, 27) }), todo("d", { done: at(8) })], at(9), KEY);
    expect(l.today.map((t) => t.id)).toEqual(["b", "a"]);
    expect(l.done.map((t) => t.id)).toEqual(["d"]);
  });
  it("오늘로 이동하면 다시 볼 날은 없어지고 중요도는 남아요", () => {
    expect(toToday(todo("d", { later: "2027-01-11", level: "mid" }), KEY)).toEqual(todo("d", { today: true, from: KEY, level: "mid" }));
    expect(putTodo([todo("a"), todo("b")], todo("a", { memo: "x" })).map((t) => t.memo)).toEqual(["x", ""]);
  });
});

describe("시작 · 완료", () => {
  it("시작하면 하던 일이 끝나고, 제목이 비고로 들어가요", () => {
    const d = startTodo(data([todo("a", { cat: "work", sub: "sinsegye" })], [blk("x", at(12), null, "meal", { until: at(14) })]), "a", at(13, 1));
    expect(d.blocks.find((b) => b.id === "x")).toMatchObject({ end: at(13) });
    expect(run(d)).toMatchObject({ start: at(13), cat: "work", sub: "sinsegye", memo: "a" });
    expect(run(d)!.until).toBeUndefined();
    expect(d.todos![0].today).toBe(true);
    expect(doingOf(d.todos!, d.blocks)?.id).toBe("a");
  });
  it("가운데에 다른 기록을 넣으면 그 시간만 빼고 나뉜 앞쪽까지 더해요", () => {
    // 아침에 같은 제목으로 적은 기록은 이번에 시작한 게 아니라 안 세요
    const d = startTodo(data([todo("a", { cat: "work" })], [blk("old", at(10), at(11), "work", { memo: "a" })]), "a", at(14));
    const t = d.todos![0];
    expect(doingMs(t, d.blocks, at(15, 30))).toBe(90 * 60_000);
    const cut = place(d.blocks, [blk("r", at(14, 30), at(14, 45), "rest")], at(15, 30));
    expect(doingMs(t, cut, at(15, 30))).toBe(75 * 60_000);
    const twice = place(cut, [blk("s", at(15), at(15, 10), "meal")], at(15, 30));
    expect(doingMs(t, twice, at(15, 30))).toBe(65 * 60_000);
    // 앞부분을 덮거나 다른 일로 바꿨을 때
    expect(doingMs(t, place(d.blocks, [blk("r", at(14), at(14, 30), "rest")], at(15, 30)), at(15, 30))).toBe(60 * 60_000);
    expect(doingMs(t, switchTo(d.blocks, "rest", at(15)), at(15, 30))).toBe(0);
  });
  it("분류가 없으면 시작 안 해요", () => {
    const d = data([todo("a")]);
    expect(startTodo(d, "a", at(13))).toBe(d);
  });
  it("완료하면 기록과 할 일이 같이 끝나요", () => {
    const d = finishTodo(startTodo(data([todo("a", { cat: "work", today: true, level: "high" })]), "a", at(13)), "a", at(13, 41));
    expect(d.blocks).toMatchObject([{ start: at(13), end: at(13, 40) }]);
    expect(d.todos![0]).toMatchObject({ done: at(13, 41), level: "high" });
  });
  it("시작 안 한 할 일을 완료하면 다른 기록은 그대로", () => {
    const d = data([todo("a")], [blk("x", at(12), null)]);
    expect(finishTodo(d, "a", at(13)).blocks).toBe(d.blocks);
  });
  it("다른 일로 바꾸면 할 일은 오늘에 남아요 (5분 안에 바꿔 같은 칸이어도)", () => {
    const d = startTodo(data([todo("a", { cat: "work" })]), "a", at(13));
    for (const t of [at(13, 1), at(13, 30)]) {
      const blocks = switchTo(d.blocks, "rest", t);
      expect(doingOf(d.todos!, blocks)).toBeUndefined();
      expect(finishTodo({ ...d, blocks }, "a", t).blocks).toBe(blocks);
    }
    expect(listsOf(d.todos!, at(14), KEY).today).toHaveLength(1);
  });
  it("할 일을 이어서 바꾸면 하는 중은 하나만", () => {
    const d = startTodo(startTodo(data([todo("a", { cat: "work" }), todo("b", { cat: "work" })]), "a", at(13)), "b", at(13, 1));
    expect(d.todos!.filter((t) => t.run).map((t) => t.id)).toEqual(["b"]);
    expect(d.blocks).toMatchObject([{ memo: "b", end: null }]);
  });
  it("방금 끝낸 짧은 기록을 덮지 않아요", () => {
    let d = startTodo(data([todo("a", { cat: "work" }), todo("b", { cat: "read" })]), "a", at(13));
    d = finishTodo(d, "a", at(13, 2));
    d = startTodo(d, "b", at(13, 3));
    expect(d.blocks).toMatchObject([{ memo: "a", start: at(13), end: at(13, 5) }, { memo: "b", start: at(13, 5), end: null }]);
  });
  it("미리 적은 뒤 기록은 완료해도 안 겹쳐요", () => {
    let d = startTodo(data([todo("a", { cat: "work" })], [blk("n", at(13, 5), at(14), "meal")]), "a", at(13));
    d = finishTodo(d, "a", at(13, 4));
    expect(d.blocks).toMatchObject([{ memo: "a", end: at(13, 5) }, { id: "n", start: at(13, 5), end: at(14) }]);
  });
  it("가운데에 다른 기록을 끼워 넣어 칸이 나뉘어도 하는 중", () => {
    const d = startTodo(data([todo("a", { cat: "work" })]), "a", at(13));
    expect(doingOf(d.todos!, [{ ...run(d)!, id: "new", start: at(13, 40) }])?.id).toBe("a");
  });
});

describe("완료 취소", () => {
  const started = (until?: number) => {
    const d = startTodo(data([todo("a", { cat: "work" })]), "a", at(13));
    return until ? { ...d, blocks: d.blocks.map((b) => ({ ...b, until })) } : d;
  };
  it("같이 끝난 기록이 다시 이어져요", () => {
    const d = started();
    const r = reopenTodo(finishTodo(d, "a", at(13, 41)), "a", at(13, 43));
    expect(r.resumed).toBe(true);
    expect(r.data).toEqual(d);
    expect(doingOf(r.data.todos!, r.data.blocks)?.id).toBe("a");
  });
  it("저장했다 다시 읽어도 이어져요, 끝 예정도 그대로", () => {
    const d = started(at(15));
    const f = finishTodo(d, "a", at(13, 41));
    const r = reopenTodo({ ...f, todos: f.todos!.map((t) => readTodo(t.id, { ...todoToDoc(t) })!) }, "a", at(13, 43));
    expect(r.data).toEqual(d);
  });
  it("끝 예정이 그새 지났으면 그 시각까지만", () => {
    const r = reopenTodo(finishTodo(started(at(14)), "a", at(13, 41)), "a", at(14, 10));
    expect(r.resumed).toBe(false);
    expect(r.data.blocks).toMatchObject([{ start: at(13), end: at(14) }]);
  });
  it("그 사이 다른 일을 했거나 · 기록을 고쳤거나 · 한 시간이 지났으면 할 일만 돌아와요", () => {
    const f = finishTodo(started(), "a", at(13, 41));
    const cases: [AppData, number][] = [
      [{ ...f, blocks: [...f.blocks, blk("x", at(13, 45), null)] }, at(13, 50)],
      [{ ...f, blocks: [...f.blocks, blk("x", at(13, 45), at(13, 50))] }, at(13, 55)],
      [{ ...f, blocks: f.blocks.map((b) => ({ ...b, end: at(13, 30) })) }, at(13, 50)],
      [{ ...f, blocks: [] }, at(13, 50)],
      [f, at(15)]
    ];
    for (const [d, now] of cases) {
      const r = reopenTodo(d, "a", now);
      expect(r.resumed).toBe(false);
      expect(r.data.blocks).toBe(d.blocks);
      expect(r.data.todos![0]).toEqual(todo("a", { cat: "work", today: true, from: KEY }));
    }
  });
  it("미리 적은 뒤 기록은 안 덮어요", () => {
    const d = started();
    const r = reopenTodo(finishTodo({ ...d, blocks: [...d.blocks, blk("n", at(14), at(15), "meal")] }, "a", at(13, 41)), "a", at(13, 43));
    expect(r.resumed).toBe(true);
    expect(r.data.blocks.find((b) => b.id === "n")).toEqual(blk("n", at(14), at(15), "meal"));
  });
  it("시작 안 한 할 일은 기록이 그대로", () => {
    const d = data([todo("a", { today: true, level: "low" })], [blk("x", at(12), null)]);
    const r = reopenTodo(finishTodo(d, "a", at(13)), "a", at(13, 1));
    expect(r).toEqual({ data: d, resumed: false });
  });
});

describe("저장 모양", () => {
  it("올렸다 받아도 그대로", () => {
    for (const t of [todo("a"), todo("b", { today: true, from: KEY, level: "mid", cat: "work", sub: "x", run: { id: "r", cat: "work" } }), todo("e", { done: 5, run: { id: "r", cat: "work", end: 5, until: 9 } }), todo("c", { later: KEY, memo: "메모" }), todo("d", { done: 5 })])
      expect(readTodo(t.id, { ...todoToDoc(t) })).toEqual(t);
    // 예전 "제일 중요"는 상으로 (오늘 할 일만). 새로 저장한 건 중요도만 봐요
    expect(readTodo("x", { title: "x", at: 1, today: true, top: true })?.level).toBe("high");
    expect(readTodo("x", { title: "x", at: 1, today: false, top: true })?.level).toBeUndefined();
    expect(todoToDoc(readTodo("x", { title: "x", at: 1, today: true, top: true })!)).toMatchObject({ level: "high" });
    expect(readTodo("x", { title: "x", at: 1, level: "??" })?.level).toBeUndefined();
    expect(readTodo("x", { deleted: true })).toBeNull();
    expect(readTodo("x", { memo: "제목 없음" })).toBeNull();
    expect(sameTodo(todo("a", { run: { id: "r", cat: "c" } }), todo("a", { run: { cat: "c", id: "r" } }))).toBe(true);
  });
});
