import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { RATINGS, visibleCats, cat, label, subsOf } from "../lib/categories";
import { catMemos, clip, endOf, frequentCats, gapsIn, newId, place, roomAt, running, withSub } from "../lib/blocks";
import { HOUR, STEP, addDays, ceilHour, dateShort, durKo, endOfDay, floorHour, floorStep, hm, lastHour, startOfDay } from "../lib/time";
import { setBlocks, useData, useNow } from "../lib/store";
import type { Block, Rating } from "../lib/types";
import { Card, Dot, Sheet } from "../ui/parts";

// 빠른 입력 (v0.6.0, 시안 "A+B안")
// - 위: 하루 세로 타임라인 (10분 눈금). 빈 곳을 끌어 고르기 · 빈 시간 한 번 누르면 통째로 · 고른 칸 위아래 손잡이로 늘이고 줄이기
//   끄는 동안 왼쪽에 시작 · 끝 시각표가 같이 움직여요
// - 아래: 시작 · 끝 버튼 → 휠로 정확히 (타임라인과 같이 바뀌어요) → 분류 → 세부 → 비고 칩 → 저장
// - 평가 · 긴 비고는 "+ 더 적기"로 접어둬요
// - 이미 적은 기록 위로는 끌 수 없어요 (v0.7.30). 고칠 땐 그 기록을 눌러서. 예전엔 새 칸이 이겨서 겹친 기록이 잘려 나갔어요
// - 저장하면 창은 그대로라서 지난 기록을 이어서 몰아 쓸 수 있어요 (기록을 눌러 고치러 왔을 때만 닫혀요)

export type LogTarget = { kind: "new" } | { kind: "range"; start: number; end: number } | { kind: "edit"; id: string };

/** 고른 칸 (editId가 있으면 그 기록을 고치는 중, overId는 날을 넘는 기록의 그날 부분을 고칠 때 그 기록 id) */
interface Sel { start: number; end: number | null; cat: string; sub: string; memo: string; rating?: Rating; editId?: string; overId?: string }

const RH = 12; // 10분 한 줄 높이 (px)
const WIN = 4 * HOUR; // 처음 보여줄 길이
const MORE = 3 * HOUR; // "더 보기" 한 번에 늘어나는 길이
const IH = 44; // 휠 한 칸 높이
const EDGE = 14; // 손잡이를 잡았다고 볼 거리 (px)

const blank = (start: number, end: number | null): Sel => ({ start, end, cat: "", sub: "", memo: "" });
const fromBlock = (b: Block, keepId: boolean): Sel => ({
  start: b.start, end: b.end, cat: b.cat, sub: b.sub ?? "", memo: b.memo, rating: b.rating, ...(keepId ? { editId: b.id } : {})
});

/** 기록 하나를 그날 안에서 고를 때: 날을 넘는 칸(밤 수면)은 그날 부분만 새 칸으로 (저장하면 겹친 부분만 바뀌어요) */
function selOf(b: Block, ds: number): Sel {
  const de = endOfDay(ds);
  if (b.start >= ds && (b.end === null || b.end <= de)) return fromBlock(b, true);
  return { ...fromBlock({ ...b, start: Math.max(b.start, ds), end: b.end === null ? null : Math.min(b.end, de) }, false), overId: b.id };
}

/** 처음 열 때: 어느 날 · 어느 칸을 고를지 */
function opening(target: LogTarget, blocks: Block[], now: number): { day: number; sel: Sel | null } {
  const today = startOfDay(now);
  if (target.kind === "edit") {
    const b = blocks.find((x) => x.id === target.id);
    if (b) {
      const day = endOf(b, now) > today ? today : startOfDay(b.start);
      return { day, sel: selOf(b, day) };
    }
  }
  if (target.kind === "range") return { day: startOfDay(target.start), sel: blank(target.start, target.end) };
  // 지난 한 시간에서 가장 긴 빈 칸. 지금 하는 일이 그 시간을 채우고 있으면 그 앞까지만
  let [s, e] = lastHour(now);
  const cur = running(blocks);
  if (cur && cur.start < e && cur.start > s) e = cur.start;
  const longest = (gs: [number, number][]) => gs.slice().sort((a, b) => b[1] - b[0] - (a[1] - a[0]))[0];
  const g = longest(gapsIn(blocks, s, e, now)) ?? gapsIn(blocks, today, now, now).at(-1);
  return g ? { day: startOfDay(g[0]), sel: blank(g[0], g[1]) } : { day: today, sel: null };
}

/** 처음 보여줄 타임라인 범위: 고른 칸을 넣고 4시간쯤 (오늘은 지금 다음 정시까지) */
function initialWin(day: number, sel: Sel | null, now: number): [number, number] {
  const de = endOfDay(day);
  const limit = now < de ? Math.min(de, floorHour(now) + HOUR) : de;
  // 고른 칸이 지금에서 멀지 않으면 지금까지 보여줘요 (지금 하는 일 · 지금 선이 같이 보이게)
  let end = sel && limit - floorHour(sel.start) > WIN + 2 * HOUR ? Math.min(limit, ceilHour(sel.end ?? now) + HOUR) : limit;
  end = Math.min(limit, Math.max(end, day + WIN));
  const start = Math.max(day, Math.min(end - WIN, sel ? floorHour(sel.start) : end));
  return [start, Math.max(end, start + STEP)];
}

/** 파스텔 색을 흰색과 반반 섞어 더 연하게 (고른 칸 바탕) */
const tint = (hex: string) =>
  "#" + [1, 3, 5].map((i) => Math.round((parseInt(hex.slice(i, i + 2), 16) + 255) / 2).toString(16).padStart(2, "0")).join("");

export default function LogSheet({ target, onClose }: { target: LogTarget; onClose: () => void }) {
  const { blocks, cats: catList0 } = useData();
  const now = useNow(30_000);
  const [first] = useState(() => opening(target, blocks, Date.now()));
  const [day, setDay] = useState(first.day);
  const [sel, setSel] = useState<Sel | null>(first.sel);
  const [win, setWin] = useState<[number, number]>(() => initialWin(first.day, first.sel, Date.now()));
  const [wheel, setWheel] = useState<"start" | "end" | null>(null);
  const [allCats, setAllCats] = useState(false);
  const [extra, setExtra] = useState(false);
  const [done, setDone] = useState("");

  const ds = day;
  const de = endOfDay(day);
  const today = startOfDay(now);
  const isToday = ds === today;
  /** 고를 수 있는 끝 (오늘은 지금까지) */
  const maxEnd = isToday ? floorStep(now) : de;
  const winLimit = isToday ? Math.min(de, floorHour(now) + HOUR) : de;
  const selEnd = sel ? (sel.end ?? Math.max(sel.start + STEP, Math.min(floorStep(now), de))) : 0;

  // 휠로 타임라인 밖까지 옮기면 보이는 범위를 넓혀요
  useEffect(() => {
    if (!sel) return;
    const s = Math.max(ds, floorHour(sel.start));
    const e = Math.min(de, ceilHour(selEnd));
    if (s < win[0] || e > win[1]) setWin(([a, b]) => [Math.min(a, s), Math.max(b, e)]);
  }, [sel, selEnd, ds, de, win]);

  // 그날 보여줄 칸 · 빈 시간 (고치는 중인 기록은 빼고 그 자리에 고른 칸을 그려요)
  const others = useMemo(() => blocks.filter((b) => b.id !== sel?.editId), [blocks, sel?.editId]);
  const shown = useMemo(() => clip(others, ds, de, now), [others, ds, de, now]);
  const gaps = useMemo(() => gapsIn(others, ds, de, now), [others, ds, de, now]);

  // 고른 칸이 넘으면 안 되는 기록들 (고치는 기록 · 날을 넘는 기록 자신은 빼요)
  const walls = useMemo(() => others.filter((b) => b.id !== sel?.overId), [others, sel?.overId]);
  /** t가 들어 있는 빈 자리 (그날 · 지금까지로 자름). 기록 안이면 null */
  const room = (t: number): [number, number] | null => {
    const r = roomAt(walls, t, now);
    return r ? [Math.max(ds, r[0]), Math.min(maxEnd, r[1])] : null;
  };

  const rows = Math.round((win[1] - win[0]) / STEP);
  const height = rows * RH;
  const yOf = (t: number) => ((Math.max(win[0], Math.min(win[1], t)) - win[0]) / STEP) * RH;

  const changeDay = (d: number) => {
    setDay(d);
    setSel(null);
    setWin(initialWin(d, null, Date.now()));
    setWheel(null);
    setDone("");
    setExtra(false);
  };

  // ---- 타임라인 끌기 ----
  const track = useRef<HTMLDivElement>(null);
  type Drag = { mode: "start" } | { mode: "end" } | { mode: "new"; anchor: number; r: number; moved: boolean; keep: Omit<Sel, "start" | "end"> };
  const drag = useRef<Drag | null>(null);
  const rowAt = (clientY: number) => {
    const r = track.current!.getBoundingClientRect();
    return Math.max(0, Math.min(rows - 0.001, (clientY - r.top) / RH));
  };
  const tAt = (row: number) => win[0] + row * STEP;
  const snap = (row: number) => win[0] + Math.round(row) * STEP;

  const pickBlock = (id: string) => {
    const b = blocks.find((x) => x.id === id);
    if (!b) return;
    setSel(selOf(b, ds));
    setWheel(null);
    setDone("");
    setExtra(false);
  };

  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button > 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const r = rowAt(e.clientY);
    const y = r * RH;
    if (sel) {
      const dS = Math.abs(y - yOf(sel.start));
      const dE = sel.end === null ? Infinity : Math.abs(y - yOf(sel.end));
      if (Math.min(dS, dE) <= EDGE + (handleOff - 9)) {
        // 짧은 칸은 가운데보다 위면 시작, 아래면 끝
        const mid = (yOf(sel.start) + yOf(selEnd)) / 2;
        const mode = sel.end === null ? "start" : selH < 34 ? (y < mid ? "start" : "end") : dS <= dE ? "start" : "end";
        drag.current = { mode };
        return;
      }
    }
    // 새로 끌면 고른 분류는 그대로 둬요 (분류 먼저 누르고 시간을 고쳐도 되게). 고치던 기록이면 새로
    const keep = sel && !sel.editId ? { cat: sel.cat, sub: sel.sub, memo: sel.memo, rating: sel.rating } : { cat: "", sub: "", memo: "" };
    drag.current = { mode: "new", anchor: Math.floor(r), r, moved: false, keep };
  };

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const r = rowAt(e.clientY);
    if (d.mode === "start") {
      setSel((s) => {
        if (!s) return s;
        const hi = s.end === null ? Math.max(s.start, floorStep(now)) : s.end - STEP;
        const v = Math.max(room(s.start)?.[0] ?? ds, Math.min(snap(r), hi));
        return v === s.start ? s : { ...s, start: v };
      });
      return;
    }
    if (d.mode === "end") {
      setSel((s) => {
        if (!s || s.end === null) return s;
        const v = Math.min(room(s.start)?.[1] ?? maxEnd, Math.max(snap(r), s.start + STEP));
        return v === s.end ? s : { ...s, end: v };
      });
      return;
    }
    const rr = Math.floor(r);
    if (rr === d.anchor && !d.moved) return;
    // 기록 위에서 시작한 끌기는 새 칸을 만들지 않아요 (그 기록을 고치려면 한 번 누르기)
    d.moved = true; // 끌었으면 손을 떼도 "한 번 누르기"로 치지 않아요
    const rm = room(tAt(d.anchor));
    if (!rm) return;
    const s = Math.max(rm[0], tAt(Math.min(d.anchor, rr)));
    const en = Math.min(rm[1], tAt(Math.max(d.anchor, rr) + 1));
    if (en > s) {
      setSel({ start: s, end: en, ...d.keep });
      setDone("");
      setWheel(null);
    }
  };

  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.mode !== "new" || d.moved) return;
    // 한 번 누르기: 칸이면 그 기록 고치기, 빈 시간이면 통째로 고르기
    const t = tAt(Math.floor(d.r)) + 1;
    if (sel && t >= sel.start && t < selEnd) return;
    const b = shown.find((x) => x.start <= t && t < endOf(x, now));
    if (b) return pickBlock(b.id);
    const g = gaps.find(([a, c]) => a <= t && t < c);
    if (g) {
      setSel(blank(g[0], g[1]));
      setWheel(null);
      setDone("");
      setExtra(false);
    }
  };

  // ---- 휠 ----
  const setStart = (v: number) =>
    setSel((s) => {
      if (!s) return s;
      const rm = room(s.start) ?? [ds, maxEnd];
      const hi = s.end === null ? Math.max(s.start, floorStep(now)) : rm[1] - STEP;
      const start = Math.max(rm[0], Math.min(v, hi));
      let end = s.end;
      if (end !== null && end <= start) end = Math.min(rm[1], start + STEP);
      return { ...s, start, end };
    });
  const setEnd = (v: number) =>
    setSel((s) => {
      if (!s || s.end === null) return s;
      const rm = room(s.start) ?? [ds, maxEnd];
      const end = Math.max(rm[0] + STEP, Math.min(v, rm[1]));
      return { ...s, start: Math.min(s.start, end - STEP), end };
    });
  const wheelVal = sel ? (wheel === "end" ? selEnd : sel.start) : ds;
  // 한국은 서머타임이 없어서 0시 + 시간으로 계산해도 돼요
  const H = Math.floor((wheelVal - ds) / HOUR);
  const M = Math.round(((wheelVal - ds) % HOUR) / STEP);
  const hourCount = wheel === "end" && maxEnd >= de ? 25 : 24;
  const toVal = (h: number, m: number) => (h >= 24 ? de : ds + h * HOUR + m * STEP);
  const setVal = (v: number) => (wheel === "end" ? setEnd(v) : setStart(v));

  // ---- 분류 · 세부 · 비고 ----
  const cats = useMemo(() => frequentCats(blocks, now, visibleCats().map((c) => c.id)), [blocks, now, catList0]);
  const top = cats.slice(0, 7);
  if (sel?.cat && !top.includes(sel.cat)) top[6] = sel.cat;
  const catList = allCats ? cats : top;
  const subs = sel ? subsOf(sel.cat, sel.sub) : [];
  const memoChips = useMemo(() => (sel?.cat ? catMemos(blocks, sel.cat, now) : []), [blocks, sel?.cat, now]);
  const forced = !!sel && (!!sel.rating || (!!sel.memo && !memoChips.includes(sel.memo)));
  const showExtra = extra || forced;

  const patch = (p: Partial<Sel>) => setSel((s) => (s ? { ...s, ...p } : s));
  const pickCat = (id: string) =>
    setSel((s) => (s ? { ...s, cat: id, sub: s.cat === id ? s.sub : "", memo: s.cat === id || s.editId ? s.memo : "" } : s));

  const finish = (msg: string) => {
    if (target.kind === "edit") return onClose();
    setDone(msg);
    setSel(null);
    setWheel(null);
    setExtra(false);
  };
  const range = sel ? `${hm(sel.start)}–${sel.end === null ? "지금" : hm(sel.end, ds)}` : "";
  const save = () => {
    if (!sel?.cat) return;
    const b = withSub(
      { id: sel.editId ?? newId(), start: sel.start, end: sel.end, cat: sel.cat, memo: sel.memo.trim(), ...(sel.rating ? { rating: sel.rating } : {}) },
      sel.sub
    );
    setBlocks((bs) => place(bs, [b]));
    finish(`${range} ${label(sel.cat, sel.sub)} 저장했어요`);
  };
  const remove = () => {
    if (!sel?.editId) return;
    const id = sel.editId;
    setBlocks((bs) => bs.filter((x) => x.id !== id));
    finish(`${range} 기록을 지웠어요`);
  };

  // 짧은 칸(10 · 20분)이면 시각표 · 손잡이가 겹치지 않게 위아래로 벌려요
  const selH = sel ? yOf(selEnd) - yOf(sel.start) : 0;
  const spread = Math.max(0, (22 - selH) / 2);
  const handleOff = selH < 34 ? 17 : 9;

  const hours: number[] = [];
  for (let t = ceilHour(win[0]); t <= win[1]; t += HOUR) hours.push(t);

  return (
    <Sheet
      title="기록"
      onClose={onClose}
      right={
        <div className="flex items-center">
          <button aria-label="전날" onClick={() => changeDay(addDays(ds, -1))} className="h-11 w-10 text-lg text-sub">‹</button>
          <span className="text-[14px] text-sub">{dateShort(ds)}</span>
          <button aria-label="다음 날" disabled={isToday} onClick={() => changeDay(addDays(ds, 1))} className="h-11 w-10 text-lg text-sub disabled:opacity-30">›</button>
        </div>
      }
    >
      <Card className="flex flex-col py-1.5 pl-1.5 pr-3">
        {win[0] > ds && (
          <button onClick={() => setWin(([a, b]) => [Math.max(ds, a - MORE), b])} className="ml-[56px] min-h-9 text-left text-[13px] text-sub">
            ▲ 더 이른 시간 보기
          </button>
        )}
        <div className="flex gap-1 py-2.5">
          {/* 왼쪽: 시각 · 끄는 동안 시작 · 끝 시각표 */}
          <div className="relative w-[52px] shrink-0" style={{ height }} aria-hidden>
            {hours.map((t) => (
              <div key={t} className="absolute right-1.5 text-[11px] text-sub" style={{ top: yOf(t) - 7 }}>{hm(t, ds)}</div>
            ))}
            {sel && (
              <>
                <div className="absolute right-0.5 -mt-2.5 flex h-5 items-center rounded-md bg-lavStrong px-1.5 text-xs font-bold text-white" style={{ top: yOf(sel.start) - spread }}>{hm(sel.start)}</div>
                <div className="absolute right-0.5 -mt-2.5 flex h-5 items-center rounded-md bg-lavStrong px-1.5 text-xs font-bold text-white" style={{ top: yOf(selEnd) + spread }}>
                  {sel.end === null ? "지금" : hm(sel.end, ds)}
                </div>
              </>
            )}
          </div>

          {/* 오른쪽: 끌어서 고르는 곳 */}
          <div
            ref={track}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={() => { drag.current = null; }}
            className="relative flex-1 touch-none select-none"
            style={{ height }}
            role="group"
            aria-label="타임라인. 끌어서 시간을 고르거나 칸을 눌러요"
          >
            {Array.from({ length: rows + 1 }, (_, i) => (
              <div
                key={i}
                className={`absolute inset-x-0 border-t ${(win[0] + i * STEP - ds) % HOUR === 0 ? "border-line" : "border-[#F3F0EA]"}`}
                style={{ top: i * RH }}
              />
            ))}
            {isToday && maxEnd < win[1] && (
              <div className="absolute inset-x-0 bottom-0 bg-[#F6F4EF]/70" style={{ top: yOf(maxEnd) }} />
            )}
            {gaps.filter(([a, b]) => b > win[0] && a < win[1] && b - a >= 2 * STEP).map(([a, b]) => {
              const h = yOf(b) - yOf(a) - 2;
              return (
                <div key={a} className="absolute inset-x-0 flex items-center justify-center rounded-lg border-[1.5px] border-dashed border-[#D9D4C9] text-xs text-sub" style={{ top: yOf(a) + 1, height: h }}>
                  {h >= 18 ? `빈 시간 · ${durKo(b - a)}` : ""}
                </div>
              );
            })}
            {shown.filter((b) => endOf(b, now) > win[0] && b.start < win[1]).map((b) => {
              const h = Math.max(4, yOf(endOf(b, now)) - yOf(b.start) - 2);
              return (
                <div
                  key={b.id + b.start}
                  className="absolute inset-x-0 flex items-baseline gap-1.5 overflow-hidden rounded-lg px-2 text-[13px]"
                  style={{ top: yOf(b.start) + 1, height: h, background: cat(b.cat).color, paddingTop: h >= 20 ? 3 : 0 }}
                >
                  {h >= 14 && (
                    <>
                      <span className="shrink-0 font-bold">{label(b.cat, b.sub)}</span>
                      <span className="truncate text-xs text-[#4A4740]">{b.end === null ? "지금 하는 일" : b.memo}</span>
                    </>
                  )}
                </div>
              );
            })}
            {isToday && now >= win[0] && now <= win[1] && (
              <>
                <div className="pointer-events-none absolute -left-1.5 right-0 border-t-2 border-accent" style={{ top: yOf(now) }} />
                <div className="pointer-events-none absolute right-0 bg-white px-1 text-[11px] font-bold text-accent" style={{ top: yOf(now) - 15 }}>지금 {hm(now)}</div>
              </>
            )}
            {sel && (
              <div
                className="pointer-events-none absolute -inset-x-0.5 rounded-[10px] border-[2.5px] border-lavStrong px-3 pt-0.5 text-[13px] font-bold"
                style={{ top: yOf(sel.start), height: Math.max(RH, yOf(selEnd) - yOf(sel.start)), background: sel.cat ? tint(cat(sel.cat).color) : "#F3F0FA" }}
              >
                {yOf(selEnd) - yOf(sel.start) >= 20 && (sel.cat ? label(sel.cat, sel.sub) : "")}
                <div className="absolute left-1/2 -ml-[22px] flex h-4 w-11 items-center justify-center rounded-lg bg-lavStrong" style={{ top: -handleOff }}><span className="h-0.5 w-[18px] rounded-sm bg-white" /></div>
                {sel.end !== null && (
                  <div className="absolute left-1/2 -ml-[22px] flex h-4 w-11 items-center justify-center rounded-lg bg-lavStrong" style={{ bottom: -handleOff }}><span className="h-0.5 w-[18px] rounded-sm bg-white" /></div>
                )}
              </div>
            )}
          </div>
        </div>
        {win[1] < winLimit && (
          <button onClick={() => setWin(([a, b]) => [a, Math.min(winLimit, b + MORE)])} className="ml-[56px] min-h-9 text-left text-[13px] text-sub">
            ▼ 더 늦은 시간 보기
          </button>
        )}
      </Card>

      {sel ? (
        <Card className="flex flex-col gap-2.5 p-3">
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => setWheel(wheel === "start" ? null : "start")}
              aria-pressed={wheel === "start"}
              className={`flex h-14 flex-col items-start justify-center gap-px rounded-xl px-3.5 ${wheel === "start" ? "border-2 border-lavStrong bg-[#F7F4FD]" : "border border-line bg-white"}`}
            >
              <span className="text-xs text-sub">시작</span>
              <span className="text-[22px] font-bold leading-tight">{hm(sel.start)}</span>
            </button>
            <button
              onClick={() => setWheel(wheel === "end" ? null : "end")}
              disabled={sel.end === null}
              aria-pressed={wheel === "end"}
              className={`flex h-14 flex-col items-start justify-center gap-px rounded-xl px-3.5 ${wheel === "end" ? "border-2 border-lavStrong bg-[#F7F4FD]" : "border border-line bg-white"}`}
            >
              <span className="text-xs text-sub">끝 · {durKo(selEnd - sel.start)}</span>
              <span className="text-[22px] font-bold leading-tight">{sel.end === null ? "지금" : hm(sel.end, ds)}</span>
            </button>
          </div>

          {wheel && (
            <div className="relative flex h-[132px] justify-center gap-2">
              <div className="pointer-events-none absolute inset-x-0 top-11 h-11 rounded-[10px] bg-lav" />
              <Wheel
                label={wheel === "end" ? "끝 시" : "시작 시"}
                items={Array.from({ length: hourCount }, (_, h) => String(h).padStart(2, "0"))}
                index={Math.min(H, hourCount - 1)}
                onChange={(h) => setVal(toVal(h, h >= 24 ? 0 : M))}
              />
              <div className="relative flex items-center text-[22px] font-bold">:</div>
              <Wheel
                label={wheel === "end" ? "끝 분" : "시작 분"}
                items={["00", "10", "20", "30", "40", "50"]}
                index={M}
                onChange={(m) => setVal(toVal(H, m))}
              />
            </div>
          )}

          <div className="grid grid-cols-4 gap-1.5">
            {catList.map((id) => (
              <button
                key={id}
                onClick={() => pickCat(id)}
                aria-pressed={sel.cat === id}
                className={`flex h-[42px] items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] bg-white px-0.5 text-[13px] tracking-tight ${sel.cat === id ? "border-2 border-lavStrong font-bold" : "border border-line"}`}
              >
                <Dot id={id} />{cat(id).name}
              </button>
            ))}
            <button onClick={() => setAllCats(!allCats)} className="h-[42px] rounded-[10px] border border-dashed border-line bg-white text-[13px] text-sub">
              {allCats ? "접기" : "더 보기"}
            </button>
          </div>

          {subs.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="w-[30px] text-[13px] text-sub">세부</span>
              {subs.map((s) => (
                <button
                  key={s.id}
                  onClick={() => patch({ sub: sel.sub === s.id ? "" : s.id })}
                  aria-pressed={sel.sub === s.id}
                  className={`min-h-8 rounded-full px-3 text-[13px] ${sel.sub === s.id ? "border-2 border-lavStrong bg-lav" : "border border-line bg-white"}`}
                >
                  {s.name}
                </button>
              ))}
            </div>
          )}

          {sel.cat && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="w-[30px] text-[13px] text-sub">비고</span>
              {memoChips.map((m) => (
                <button
                  key={m}
                  onClick={() => patch({ memo: sel.memo === m ? "" : m })}
                  aria-pressed={sel.memo === m}
                  className={`min-h-8 max-w-full truncate rounded-full px-3 text-[13px] text-lavInk ${sel.memo === m ? "bg-[#D8D0EE] font-bold" : "bg-lav"}`}
                >
                  {m}
                </button>
              ))}
              {!forced && (
                <button onClick={() => setExtra(!extra)} className="min-h-8 rounded-full border border-dashed border-[#D9D4C9] bg-white px-3 text-[13px] text-sub">
                  {extra ? "접기" : "+ 더 적기"}
                </button>
              )}
            </div>
          )}

          {sel.cat && showExtra && (
            <div className="flex flex-col gap-2.5">
              <input
                aria-label="비고"
                value={sel.memo}
                onChange={(e) => patch({ memo: e.target.value })}
                placeholder={sel.cat === "work" ? "예) 리콘 주간 점검 · 메일 작성" : "예) 유튜브 지식인사이드 · 경제 편"}
                className="h-[46px] rounded-[10px] border border-[#D9D4C9] bg-white px-3 text-[15px] outline-none focus:border-lavStrong"
              />
              <div className="text-[13px] font-medium">이 시간은 어땠나요? <span className="font-normal text-sub">· 안 골라도 돼요</span></div>
              <div className="grid grid-cols-4 gap-1.5">
                {RATINGS.map((r) => (
                  <button
                    key={r.id}
                    onClick={() => patch({ rating: sel.rating === r.id ? undefined : r.id })}
                    aria-pressed={sel.rating === r.id}
                    className={`h-11 rounded-[10px] text-[13px] font-medium ${sel.rating === r.id ? "border-2 border-lavStrong bg-lav" : "border border-line bg-white"}`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <button onClick={save} disabled={!sel.cat} className="h-[50px] rounded-[14px] bg-peach text-base font-bold text-peachInk disabled:opacity-50">
            {sel.cat ? "저장" : "분류를 골라주세요"}
          </button>
          {sel.editId && <button onClick={remove} className="-mt-1 min-h-10 text-sm text-sub">이 기록 지우기</button>}
        </Card>
      ) : (
        <Card className="px-3.5 py-[18px] text-center text-sm leading-[22px] text-sub">
          <div className="text-base font-bold text-ink">{done || "시간을 골라주세요"}</div>
          빈 곳을 끌거나, 빈 시간을 한 번 눌러요
          <br />
          적은 칸을 누르면 고칠 수 있어요
        </Card>
      )}
    </Sheet>
  );
}

/** 시각 휠: 위아래로 굴려 고르기 (스크롤 스냅). 고를 수 없는 값이면 저절로 제자리로 돌아가요 */
function Wheel({ items, index, onChange, label }: { items: string[]; index: number; onChange: (i: number) => void; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const idx = useRef(index);
  idx.current = index;
  const cb = useRef(onChange);
  cb.current = onChange;
  const timer = useRef(0);

  useLayoutEffect(() => {
    const el = ref.current;
    if (el && Math.round(el.scrollTop / IH) !== index) el.scrollTop = index * IH;
  }, [index]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const settle = () => {
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const el = ref.current;
      if (!el) return;
      const i = Math.max(0, Math.min(items.length - 1, Math.round(el.scrollTop / IH)));
      if (i !== idx.current) cb.current(i);
      timer.current = window.setTimeout(() => {
        const el2 = ref.current;
        if (el2 && Math.round(el2.scrollTop / IH) !== idx.current) el2.scrollTo({ top: idx.current * IH, behavior: "smooth" });
      }, 150);
    }, 120);
  };

  return (
    <div ref={ref} onScroll={settle} role="listbox" aria-label={label} className="wheel relative h-[132px] w-20 snap-y snap-mandatory overflow-y-scroll">
      <div className="h-11" />
      {items.map((t, i) => (
        <button
          key={t}
          role="option"
          aria-selected={i === index}
          onClick={() => ref.current?.scrollTo({ top: i * IH, behavior: "smooth" })}
          className={`flex h-11 w-full snap-center items-center justify-center ${i === index ? "text-2xl font-bold text-ink" : "text-lg font-medium text-[#77736B]"}`}
        >
          {t}
        </button>
      ))}
      <div className="h-11" />
    </div>
  );
}
