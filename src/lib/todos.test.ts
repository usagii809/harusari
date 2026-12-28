import { describe, expect, it } from "vitest";
import { switchTo } from "./blocks";
import { doingOf, finishTodo, listsOf, placeOf, putTodo, readTodo, reopenTodo, sameTodo, startTodo, todoToDoc, toToday } from "./todos";
import type { AppData, Block, Todo } from "./types";

const at = (h: number, m = 0, d = 28) => new Date(2026, 11, d, h, m).getTime();
const todo = (id: string, x: Partial<Todo> = {}): Todo => ({ id, title: id, memo: "", at: at(9), ...x });
const blk = (id: string, start: number, end: number | null, cat = "work", x: Partial<Block> = {}): Block => ({ id, start, end, cat, memo: "", ...x });
const data = (todos: Todo[], blocks: Block[] = []): AppData => ({ v: 1, blocks, goals: [], plans: [], care: [], todos });
const KEY = "2026-12-28";
const run = (d: AppData) => d.blocks.find((b) => b.end === null);

describe("목록", () => {
  it("다시 볼 날이 되면 수집함 맨 위로", () => {
    const a = todo("a", { later: "2026-12-29" });
    expect(placeOf(a, KEY)).toBe("later");
    expect(placeOf(a, "2026-12-29")).toBe("inbox");
    const l = listsOf([todo("새것", { at: at(12) }), todo("옛것"), { ...a, later: KEY }], at(13), KEY);
    expect(l.inbox.map((t) => t.id)).toEqual(["a", "새것", "옛것"]);
  });
  it("못 끝낸 오늘 일은 다음 날에도 오늘, 어제 끝낸 건 안 보여요", () => {
    const l = listsOf([todo("a", { today: true, at: 1 }), todo("b", { today: true, top: true }), todo("c", { today: true, done: at(23, 0, 27) }), todo("d", { done: at(8) })], at(9), KEY);
    expect(l.today.map((t) => t.id)).toEqual(["b", "a"]);
    expect(l.done.map((t) => t.id)).toEqual(["d"]);
  });
  it("제일 중요는 오늘 할 일 중 하나만", () => {
    const ts = putTodo([todo("a", { today: true, top: true }), todo("b", { today: true })], todo("b", { today: true, top: true }));
    expect(ts.filter((t) => t.top).map((t) => t.id)).toEqual(["b"]);
    expect(putTodo([], todo("c", { top: true }))[0].top).toBeUndefined();
    expect(toToday(todo("d", { later: KEY }))).toEqual(todo("d", { today: true }));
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
  it("분류가 없으면 시작 안 해요", () => {
    const d = data([todo("a")]);
    expect(startTodo(d, "a", at(13))).toBe(d);
  });
  it("완료하면 기록과 할 일이 같이 끝나요", () => {
    const d = finishTodo(startTodo(data([todo("a", { cat: "work", today: true, top: true })]), "a", at(13)), "a", at(13, 41));
    expect(d.blocks).toMatchObject([{ start: at(13), end: at(13, 40) }]);
    expect(d.todos![0]).toMatchObject({ done: at(13, 41) });
    expect(d.todos![0].top).toBeUndefined();
    expect(reopenTodo(d, "a").todos![0].done).toBeUndefined();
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

describe("저장 모양", () => {
  it("올렸다 받아도 그대로", () => {
    for (const t of [todo("a"), todo("b", { today: true, top: true, cat: "work", sub: "x", run: { id: "r", cat: "work" } }), todo("c", { later: KEY, memo: "메모" }), todo("d", { done: 5 })])
      expect(readTodo(t.id, { ...todoToDoc(t) })).toEqual(t);
    expect(readTodo("x", { deleted: true })).toBeNull();
    expect(readTodo("x", { memo: "제목 없음" })).toBeNull();
    expect(sameTodo(todo("a", { run: { id: "r", cat: "c" } }), todo("a", { run: { cat: "c", id: "r" } }))).toBe(true);
  });
});
