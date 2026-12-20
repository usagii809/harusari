import { useMemo, useState } from "react";
import { CATEGORIES, RATINGS, cat } from "../lib/categories";
import { clip, frequentCats, newId, place, recentMemos, running } from "../lib/blocks";
import { HOUR, STEP, endOfDay, floorStep, hm, lastHour, startOfDay } from "../lib/time";
import { setBlocks, useData } from "../lib/store";
import type { Block, Rating } from "../lib/types";
import { Card, Dot, Sheet } from "../ui/parts";

export type LogTarget = { kind: "new" } | { kind: "range"; start: number; end: number } | { kind: "edit"; id: string };

interface Seg { key: string; id?: string; start: number; end: number | null; cat: string; memo: string; rating?: Rating }

const key = () => Math.random().toString(36).slice(2, 9);

/** 처음 보여줄 칸들: 범위 안에 이미 적은 게 있으면 그대로, 빈 곳은 빈 칸으로 */
function initial(target: LogTarget, blocks: Block[], now: number): { segs: Seg[]; editing?: Block } {
  if (target.kind === "edit") {
    const b = blocks.find((x) => x.id === target.id);
    if (b) return { segs: [{ ...b, key: key() }], editing: b };
  }
  let [s, e] = target.kind === "range" ? [target.start, target.end] : lastHour(now);
  // 지금 하는 일이 이미 그 시간을 기록하고 있으면 그 앞까지만 물어봐요
  const cur = running(blocks);
  if (target.kind === "new" && cur && cur.start < e && cur.start > s) e = cur.start;
  const segs: Seg[] = [];
  let t = s;
  for (const b of clip(blocks.filter((x) => x.end !== null), s, e, now)) {
    if (b.start > t) segs.push({ key: key(), start: t, end: b.start, cat: "", memo: "" });
    // 범위 밖까지 이어진 칸일 수 있어서 id는 새로 (저장하면 겹친 부분만 바뀌어요)
    segs.push({ key: key(), start: b.start, end: b.end, cat: b.cat, memo: b.memo, rating: b.rating });
    t = b.end ?? e;
  }
  if (t < e) segs.push({ key: key(), start: t, end: e, cat: "", memo: "" });
  if (segs.length === 0) segs.push({ key: key(), start: s, end: Math.max(e, s + STEP), cat: "", memo: "" });
  return { segs };
}

export default function LogSheet({ target, onClose }: { target: LogTarget; onClose: () => void }) {
  const { blocks } = useData();
  const [now] = useState(() => Date.now());
  const [{ segs: init, editing }] = useState(() => initial(target, blocks, now));
  const [segs, setSegs] = useState<Seg[]>(init);
  const [active, setActive] = useState(() => Math.max(0, init.findIndex((x) => !x.cat)));
  const seg = segs[Math.min(active, segs.length - 1)];
  const isRunning = editing?.end === null;
  const from = segs[0].start;
  const to = segs[segs.length - 1].end;
  const total = (to ?? floorStep(now)) - from;

  const prev = useMemo(
    () => blocks.filter((b) => b.end !== null && b.end <= from && b.id !== editing?.id).sort((a, b) => b.start - a.start)[0],
    [blocks, from, editing]
  );
  const cats = useMemo(() => frequentCats(blocks, now, CATEGORIES.map((c) => c.id)), [blocks, now]);
  const memos = recentMemos(blocks, seg.memo);

  const patch = (p: Partial<Seg>) => setSegs((ss) => ss.map((x, i) => (i === active ? { ...x, ...p } : x)));

  /** 경계 i (0 = 시작, segs.length = 끝)를 10분 옮기기 */
  const bounds = [...segs.map((x) => x.start), to];
  const canMove = (i: number, d: number) => {
    const v = (bounds[i] ?? 0) + d * STEP;
    const lo = i > 0 ? (bounds[i - 1] ?? 0) : startOfDay(from) - HOUR * 24;
    const hi = i < segs.length ? (bounds[i + 1] ?? floorStep(now)) : endOfDay(from);
    return bounds[i] !== null && v > lo && v < (i === segs.length ? hi + 1 : hi);
  };
  const move = (i: number, d: number) => {
    if (!canMove(i, d)) return;
    setSegs((ss) => ss.map((x, j) => {
      if (j === i) return { ...x, start: x.start + d * STEP };
      if (j === i - 1) return { ...x, end: (x.end ?? 0) + d * STEP };
      return x;
    }));
  };
  const split = () => {
    const s = seg.start, e = seg.end ?? floorStep(now);
    if (e - s < 2 * STEP) return;
    const mid = Math.max(s + STEP, floorStep((s + e) / 2));
    setSegs((ss) => {
      const out = ss.slice();
      out.splice(active, 1, { ...seg, end: mid }, { key: key(), start: mid, end: seg.end, cat: "", memo: "" });
      return out;
    });
    setActive(active + 1);
  };
  const removeSeg = () => {
    if (segs.length < 2) return;
    setSegs((ss) => {
      const out = ss.slice();
      const [gone] = out.splice(active, 1);
      if (active > 0) out[active - 1] = { ...out[active - 1], end: gone.end };
      else out[0] = { ...out[0], start: gone.start };
      return out;
    });
    setActive(Math.max(0, active - 1));
  };

  const ready = segs.every((x) => x.cat);
  const save = () => {
    if (!ready) return;
    const add: Block[] = segs.map((x, i) => ({
      id: editing && i === 0 ? editing.id : newId(),
      start: x.start, end: x.end, cat: x.cat, memo: x.memo.trim(), ...(x.rating ? { rating: x.rating } : {})
    }));
    setBlocks((b) => place(b, add));
    onClose();
  };
  const remove = () => {
    if (!editing) return;
    setBlocks((b) => b.filter((x) => x.id !== editing.id));
    onClose();
  };

  return (
    <Sheet
      title="기록"
      onClose={onClose}
      right={<span className="text-[15px] text-sub">{hm(from)} – {to === null ? "지금" : hm(to, startOfDay(from))}</span>}
    >
      <h1 className="text-[26px] font-bold tracking-tight">{isRunning ? "지금 하는 일" : editing ? "기록 고치기" : "이 시간엔 뭐 했어요?"}</h1>

      {prev && !editing && (
        <button
          onClick={() => patch({ cat: prev.cat, memo: prev.memo })}
          className="flex h-14 items-center justify-center gap-2 rounded-[14px] bg-lav px-4 text-base font-bold"
        >
          <Dot id={prev.cat} size={10} />
          <span className="truncate">이전이랑 같아요 · {cat(prev.cat).name}{prev.memo ? <span className="font-normal text-lavInk"> · {prev.memo}</span> : null}</span>
        </button>
      )}

      {/* 칸 나누기: 막대를 눌러 칸을 고르고, 경계는 ± 로 10분씩 */}
      <Card className="flex flex-col gap-2.5 p-3.5">
        <div className="flex items-center justify-between">
          <div className="text-sm font-medium">시간 <span className="font-normal text-sub">· 10분 단위</span></div>
          <div className="flex gap-1.5">
            {segs.length > 1 && <button onClick={removeSeg} className="min-h-9 rounded-lg border border-line px-3 text-[13px]">칸 합치기</button>}
            {!isRunning && <button onClick={split} className="min-h-9 rounded-lg border border-line px-3 text-[13px]">+ 나누기</button>}
          </div>
        </div>
        <div className="flex h-10 gap-0.5 overflow-hidden rounded-lg">
          {segs.map((x, i) => (
            <button
              key={x.key}
              onClick={() => setActive(i)}
              aria-pressed={i === active}
              aria-label={`${hm(x.start)}부터 ${x.cat ? cat(x.cat).name : "비어 있음"}`}
              className={`min-w-0 truncate px-2 text-left text-[13px] ${i === active ? "outline outline-2 -outline-offset-2 outline-lavStrong" : ""}`}
              style={{ flex: Math.max(1, ((x.end ?? floorStep(now)) - x.start) / STEP), background: x.cat ? cat(x.cat).color : "#F1EEE8" }}
            >
              {x.cat ? cat(x.cat).name : "?"}
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-1.5">
          {bounds.map((b, i) =>
            b === null ? null : (
              <div key={i} className="flex items-center justify-between text-sm">
                <span className="text-sub">{i === 0 ? "시작" : i === segs.length ? "끝" : `${i}번째 경계`}</span>
                <span className="flex items-center gap-2">
                  <button aria-label="10분 앞으로" disabled={!canMove(i, -1)} onClick={() => move(i, -1)} className="h-9 w-9 rounded-lg border border-line disabled:opacity-30">−</button>
                  <span className="w-12 text-center font-medium">{hm(b, startOfDay(from))}</span>
                  <button aria-label="10분 뒤로" disabled={!canMove(i, 1)} onClick={() => move(i, 1)} className="h-9 w-9 rounded-lg border border-line disabled:opacity-30">+</button>
                </span>
              </div>
            )
          )}
        </div>
        <div className="text-xs text-sub">{segs.length > 1 ? `${active + 1}번째 칸을 고치는 중 · ` : ""}총 {Math.round(total / 60000)}분</div>
      </Card>

      <div className="grid grid-cols-4 gap-2">
        {cats.map((id) => (
          <button
            key={id}
            onClick={() => patch({ cat: id })}
            aria-pressed={seg.cat === id}
            className={`flex h-12 items-center justify-center gap-1.5 rounded-[10px] bg-white text-sm ${seg.cat === id ? "border-2 border-lavStrong font-bold" : "border border-line"}`}
          >
            <Dot id={id} />{cat(id).name}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor="memo" className="text-sm font-medium">비고</label>
        <input
          id="memo"
          value={seg.memo}
          onChange={(e) => patch({ memo: e.target.value })}
          placeholder="예) 유튜브 지식인사이드 · 경제 편"
          className="h-[46px] rounded-[10px] border border-[#D9D4C9] bg-white px-3 text-[15px] outline-none focus:border-lavStrong"
        />
        {memos.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {memos.map((m) => (
              <button key={m} onClick={() => patch({ memo: m })} className="min-h-8 rounded-full bg-lav px-2.5 text-[13px] text-lavInk">{m}</button>
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <div className="text-sm font-medium">이 시간은 어땠나요? <span className="font-normal text-sub">· 안 골라도 돼요</span></div>
        <div className="grid grid-cols-4 gap-2">
          {RATINGS.map((r) => (
            <button
              key={r.id}
              onClick={() => patch({ rating: seg.rating === r.id ? undefined : r.id })}
              aria-pressed={seg.rating === r.id}
              className={`h-12 rounded-[10px] text-sm font-medium ${seg.rating === r.id ? "border-2 border-lavStrong bg-lav" : "border border-line bg-white"}`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-auto flex flex-col gap-2 pt-2">
        <button
          onClick={save}
          disabled={!ready}
          className="h-[54px] rounded-[14px] bg-peach text-base font-bold text-peachInk disabled:opacity-50"
        >
          {ready ? "저장" : "분류를 골라주세요"}
        </button>
        {editing && <button onClick={remove} className="min-h-11 text-sm text-sub">이 기록 지우기</button>}
      </div>
    </Sheet>
  );
}
