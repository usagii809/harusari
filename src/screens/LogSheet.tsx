import { useEffect, useMemo, useRef, useState } from "react";
import { RATINGS, visibleCats, cat, label, subsOf } from "../lib/categories";
import { catMemos, clip, endOf, frequentCats, gapsIn, memoKey, nearNow, newId, nextHour, startBase, place, replaceDay, roomAt, running, startAt, startDue, withSub } from "../lib/blocks";
import { HOUR, STEP, addDays, ceilHour, ceilStep, dateShort, durKo, endOfDay, floorHour, floorStep, hm, lastHour, startOfDay } from "../lib/time";
import { canDrag, cutForPlan, dragEdge, dragRoom, keyOf, plansOn, retime } from "../lib/plans";
import { setBlocks, setPlans, update, useData, useNow } from "../lib/store";
import type { Block, Plan, Rating } from "../lib/types";
import { Card, Dot, Sheet, tint } from "../ui/parts";
import { MemoBox } from "../ui/MemoBox";
import { Wheel } from "../ui/Wheel";
import PlanSheet, { type PlanTarget } from "./PlanSheet";

// 빠른 입력 (v0.6.0, 시안 "A+B안")
// - 위: 하루 세로 타임라인 (10분 눈금). 빈 곳을 끌어 고르기 · 빈 시간 한 번 누르면 통째로 · 고른 칸 위아래 손잡이로 늘이고 줄이기
//   끄는 동안 왼쪽에 시작 · 끝 시각표가 같이 움직여요
// - 아래: 시작 · 끝 버튼 → 휠로 정확히 (타임라인과 같이 바뀌어요) → 분류 → 세부 → 비고 칩 → 저장
// - 비고 칸 · 평가는 늘 보여요 (v0.9.49 · v0.9.50, 탱이)
// - 이미 적은 기록 위로는 끌 수 없어요 (v0.7.30). 고칠 땐 그 기록을 눌러서. 예전엔 새 칸이 이겨서 겹친 기록이 잘려 나갔어요
// - 오른쪽 위에도 "저장" 버튼 (v0.10.70, 탱이: 다른 앱처럼 오른쪽 위를 습관적으로 눌러서). 분류를 고르기 전엔 흐리게
// - 저장하면 창이 닫히고 오늘 화면에서 "저장했어요" 알림이 떠요 (v0.10.58, 탱이 #19. 예전엔 창이 그대로라 몰아 쓰기 좋았지만 저장됐는지 헷갈렸어요)
// - 끌어서 새 칸 고르기는 오른쪽 위 "추가"를 누른 뒤에만 (v0.8.34). 그 전엔 타임라인 안을 끌어도 화면이 스크롤돼요.
//   한 번 누르기(빈 시간 · 기록 · 일정) · 손잡이 끌기는 언제나 돼요. 끌어서 고르면 추가 모드는 저절로 꺼져요
// - 지금 선 바로 아래를 누르거나 거기서 끌면 지금부터 잡혀요 (v0.12.78, blocks.ts nearNow)
// - 지금 뒤 일정을 한 번 누르면 그 자리에서 손잡이가 생겨요 (v0.12.80, 탱이). 끌어 옮긴 시각은 저장을 눌러야 저장돼요 (v0.12.83, 탱이),
//   한 번 더 누르면 일정 고치기. 고르던 기록 칸은 풀려요 (둘 다 고른 것처럼 보이지 않게, v0.12.81).
//   아래 카드는 저장하기 · 이 일정 지우기 (v0.12.82). 오늘 화면에서 일정을 눌러도 이렇게 열려요
//   반복 · 이미 시작한 · 자정을 넘기는 일정은 바로 일정 고치기 (plans.ts canDrag)
// - 지금 뒤 시간도 고를 수 있고, 그것도 그냥 기록으로 저장돼요 (v0.10.65, 탱이. v0.8.34 ~ v0.10.64엔 예약이라는 일정이었어요).
//   합계 · 목표 · 정각 알림은 지금까지만 세고, 시작 시각이 되면 지금 하는 일 + 끝 예정이 돼요 (blocks.ts startDue).
//   타임라인에서는 분류 색을 연하게 해서 이어진 칸으로 그려요 (v0.10, 탱이 #6). 일정 탭에는 안 나와요
// - 지금을 걸쳐 고르면 (예: 21:00~24:00 독서, 지금 21:30) 시작부터 "지금 하는 일"로 켜고 끝 예정(until)을 달아요 (v0.10).
//   끝 10분 전에 알려드리고, 그 시각이 되면 저절로 끝나요. 예전(v0.9.41)엔 "독서 끝" 일정을 따로 만들었어요.
//   지금 하는 일이 있으면 그 시작보다 앞으로는 못 가고, 그 안에서 고르면 지금을 꼭 넘겨요 (지금 하는 일을 중간만 덮어쓰지 않게)

export type LogTarget =
  | { kind: "new"; cat?: string; day?: number; next?: boolean } // next: "+ 기록 추가"를 누른 것 (지금 하는 일이 끝난 뒤를 골라둬요, 알림에서 온 건 지난 빈 칸) · day: 지난 날 화면에서 "+ 기록 추가"를 눌렀을 때 그날로 열어요 (v0.11)
  | { kind: "range"; start: number; end: number }
  | { kind: "plan"; id: string } // 오늘 화면에서 지금 뒤 일정을 눌렀을 때 그 일정을 고른 채로 (v0.12.81, 끌 수 있는 것만)
  | { kind: "edit"; id: string; day?: number }; // day: 지난 날 화면에서 눌렀으면 그날 부분으로 열어요

/**
 * 고른 칸 (editId가 있으면 그 기록을 고치는 중, overId는 날을 넘는 기록의 그날 부분을 고칠 때 그 기록 id)
 */
interface Sel { start: number; end: number | null; cat: string; sub: string; memo: string; rating?: Rating; editId?: string; overId?: string }

const RH = 6; // 5분 한 줄 높이 (px). 10분에 12px로 예전과 같은 길이예요 (v0.10)
const WIN = 4 * HOUR; // 처음 보여줄 길이
const MORE = 3 * HOUR; // "더 보기" 한 번에 늘어나는 길이
const EDGE = 14; // 손잡이를 잡았다고 볼 거리 (px)

const blank = (start: number, end: number | null): Sel => ({ start, end, cat: "", sub: "", memo: "" });
/** 끝 예정이 있는 지금 하는 일은 그 시각까지 고른 걸로 (v0.10) */
const fromBlock = (b: Block, keepId: boolean): Sel => ({
  start: b.start, end: b.end === null && b.until ? b.until : b.end, cat: b.cat, sub: b.sub ?? "", memo: b.memo, rating: b.rating, ...(keepId ? { editId: b.id } : {})
});

/** 기록 하나를 그날 안에서 고를 때: 날을 넘는 칸(밤 수면)은 그날 부분만 새 칸으로 (저장하면 그날 부분만 바뀌어요) */
function selOf(b: Block, ds: number): Sel {
  const de = endOfDay(ds);
  if (b.end === null && b.until && b.until > de) b = { ...b, until: de };
  if (b.start >= ds && (b.end === null || b.end <= de)) return fromBlock(b, true);
  return { ...fromBlock({ ...b, start: Math.max(b.start, ds), end: b.end === null ? null : Math.min(b.end, de) }, false), overId: b.id };
}

/**
 * "+ 기록 추가" · "+ 추가"를 누르면 골라둘 칸 (v0.12.84, 탱이 · 막 끝난 뒤에도 v0.12.85)
 * - 지금 하는 일에 끝 예정이 있으면 그 뒤 한 시간
 * - 없으면 지난 한두 시간의 빈 칸 (10분 이상). 빈 칸도 없으면 방금 끝난 시각 (지금)부터 한 시간
 * 이미 적은 기록 · 아직 시작 안 한 일정은 피해요
 */
function nextSpan(blocks: Block[], plans: Plan[], now: number): [number, number] | null {
  const today = startOfDay(now);
  const until = running(blocks)?.until;
  let from = until ?? startBase(blocks, now);
  if (!until) {
    const gaps = gapsIn(blocks, Math.max(today, lastHour(now)[0]), now, now);
    const g = gaps.slice().sort((a, b) => b[1] - b[0] - (a[1] - a[0]))[0];
    if (g && g[1] - g[0] >= 2 * STEP) return g;
    // 5분 전에 끝났으면 그 끝부터 (5분짜리 빈 칸이 남지 않게)
    const last = gaps.at(-1);
    if (last && last[1] === from) from = last[0];
  }
  const busy = [
    ...blocks.flatMap((b) => (b.end === null ? [] : [{ start: b.start, end: b.end }])),
    ...plansOn(plans, keyOf(today)).timed.filter((o) => o.start > now && !o.plan.slot && !o.plan.started?.includes(o.startKey))
  ];
  return nextHour(busy, from, endOfDay(today));
}

/** 처음 열 때: 어느 날 · 어느 칸을 고를지 */
function opening(target: LogTarget, blocks: Block[], plans: Plan[], now: number): { day: number; sel: Sel | null } {
  const today = startOfDay(now);
  if (target.kind === "edit") {
    const b = blocks.find((x) => x.id === target.id);
    if (b) {
      const day = target.day !== undefined ? startOfDay(target.day) : endOf(b, now) > today ? today : startOfDay(b.start);
      return { day, sel: selOf(b, day) };
    }
  }
  if (target.kind === "plan") return { day: today, sel: null };
  if (target.kind === "range") return { day: startOfDay(target.start), sel: blank(target.start, target.end) };
  // 지난 날 화면에서 열면 그날의 가장 긴 빈 칸을 골라둬요
  if (target.kind === "new" && target.day !== undefined && startOfDay(target.day) < today) {
    const d = startOfDay(target.day);
    const g = gapsIn(blocks, d, endOfDay(d), now).sort((a, b) => b[1] - b[0] - (a[1] - a[0]))[0];
    return { day: d, sel: g ? blank(g[0], g[1]) : null };
  }
  if (target.kind === "new" && target.next) {
    const r = nextSpan(blocks, plans, now);
    return { day: today, sel: r ? blank(r[0], r[1]) : null };
  }
  // 지난 한 시간에서 가장 긴 빈 칸. 지금 하는 일이 그 시간을 채우고 있으면 그 앞까지만
  let [s, e] = lastHour(now);
  const cur = running(blocks);
  if (cur && cur.start < e && cur.start > s) e = cur.start;
  const longest = (gs: [number, number][]) => gs.slice().sort((a, b) => b[1] - b[0] - (a[1] - a[0]))[0];
  const g = longest(gapsIn(blocks, s, e, now)) ?? gapsIn(blocks, today, now, now).at(-1);
  // 알림에서 분류가 정해져 왔으면 (12시 점심 → 식사) 그 분류를 골라둬요. 숨긴 · 없는 분류면 안 골라요
  const pre = target.kind === "new" && target.cat && visibleCats().some((c) => c.id === target.cat) ? target.cat : "";
  return g ? { day: startOfDay(g[0]), sel: { ...blank(g[0], g[1]), cat: pre } } : { day: today, sel: null };
}

/** 처음 보여줄 타임라인 범위: 고른 칸을 넣고 4시간쯤 (오늘은 지금 뒤 두 시간까지, 일정도 바로 고를 수 있게) */
function initialWin(day: number, sel: Sel | null, now: number): [number, number] {
  const de = endOfDay(day);
  const limit = now < de ? Math.min(de, floorHour(now) + 2 * HOUR) : de;
  // 고른 칸이 지금에서 멀지 않으면 지금까지 보여줘요 (지금 하는 일 · 지금 선이 같이 보이게)
  let end = sel && limit - floorHour(sel.start) > WIN + 2 * HOUR ? Math.min(limit, ceilHour(sel.end ?? now) + HOUR) : limit;
  end = Math.min(limit, Math.max(end, day + WIN));
  const start = Math.max(day, Math.min(end - WIN, sel ? floorHour(sel.start) : end));
  return [start, Math.max(end, start + STEP)];
}

/** 칸 위아래 손잡이: 잡는 곳은 보이는 것보다 넓게 (위아래 8px · 좌우 10px), 여기만 touch-none */
function Handles({ off, prefix = "" }: { off: number; prefix?: string }) {
  return (
    <>
      {(["start", "end"] as const).map((k) => (
        <div key={k} data-h={prefix + k} className="pointer-events-auto absolute left-1/2 -ml-8 flex h-8 w-16 touch-none items-center justify-center" style={{ [k === "start" ? "top" : "bottom"]: -off - 8 }}>
          <div className="flex h-4 w-11 items-center justify-center rounded-lg bg-lavStrong"><span className="h-0.5 w-[18px] rounded-sm bg-white" /></div>
        </div>
      ))}
    </>
  );
}

/** 일정을 고른 채로 열 때: 일정 앞뒤로 한 시간, 지금이 가까우면 지금부터 보여줘요 */
function planWin(o: { start: number; end: number }, now: number): [number, number] {
  const day = startOfDay(now);
  const near = o.start - now <= 4 * HOUR;
  return [Math.max(day, near ? floorHour(now) : floorHour(o.start) - HOUR), Math.min(endOfDay(day), ceilHour(o.end) + HOUR)];
}

export default function LogSheet({ target, onClose }: { target: LogTarget; onClose: (msg?: string) => void }) {
  const { blocks: stored, plans, cats: catList0, hiddenMemos } = useData();
  const now = useNow(30_000);
  // 끝 예정이 막 지난 일은 저절로 정리되기(20초마다) 전에도 끝난 걸로 봐요. 안 그러면 그 끝부터 새로 고를 수 없어요 (v0.12.78)
  const blocks = useMemo(() => startDue(stored, now), [stored, now]);
  const [first] = useState(() => opening(target, blocks, plans, Date.now()));
  const [day, setDay] = useState(first.day);
  const [sel, setSel] = useState<Sel | null>(first.sel);
  const [win, setWin] = useState<[number, number]>(() => {
    const t = Date.now();
    const o = target.kind === "plan" ? plansOn(plans, keyOf(t)).timed.find((x) => x.plan.id === target.id) : undefined;
    // 끝 예정이 멀면 거기부터 (지금부터 다 그리면 너무 길어요)
    const s = first.sel;
    if (target.kind === "new" && target.next && s?.end && s.start - t > 2 * HOUR) return planWin({ start: s.start, end: s.end }, t);
    return o ? planWin(o, t) : initialWin(first.day, first.sel, t);
  });
  const [wheel, setWheel] = useState<"start" | "end" | null>(null);
  const [allCats, setAllCats] = useState(false);
  /** "추가"를 누른 뒤에만 타임라인을 끌어 새 칸을 골라요 (그 전엔 화면 스크롤) */
  const [adding, setAdding] = useState(false);
  const [plan, setPlan] = useState<PlanTarget | null>(null);
  /** 타임라인에서 고른 일정 (손잡이로 시간을 옮겨요) · 끄는 동안의 시작 · 끝 */
  const [pickedId, setPickedId] = useState<string | null>(target.kind === "plan" ? target.id : null);
  const [preview, setPreview] = useState<{ start: number; end: number } | null>(null);
  const pickPlan = (id: string | null) => {
    setPickedId(id);
    setPreview(null);
  };

  const ds = day;
  const de = endOfDay(day);
  const today = startOfDay(now);
  const isToday = ds === today;
  /** 지난 시간은 여기까지 (오늘은 지금 5분 내림) */
  const recEnd = isToday ? floorStep(now) : de;
  /** 지금 뒤 시간은 여기부터 (오늘은 지금 5분 올림) */
  const planFrom = isToday ? Math.min(de, ceilStep(now)) : de;
  const winLimit = de;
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
  // 지금 뒤 일정 (시간 일정만, 지금 뒤 부분만 그려요). 이미 기록으로 바뀐 회차는 빼요
  const futurePlans = useMemo(
    () =>
      isToday
        ? plansOn(plans, keyOf(ds)).timed.filter(
            (o) => o.end > planFrom && o.start < de && !o.plan.slot && !o.plan.started?.includes(o.startKey)
          )
        : [],
    [plans, isToday, ds, de, planFrom]
  );

  const picked = futurePlans.find((o) => o.plan.id === pickedId && canDrag(o, planFrom, de));
  /** 고른 일정의 지금 보이는 시작 · 끝 */
  const pv = picked ? preview ?? { start: picked.start, end: picked.end } : null;

  // 고른 칸이 넘으면 안 되는 기록들 (고치는 기록 · 날을 넘는 기록 자신은 빼요)
  const walls = useMemo(() => others.filter((b) => b.id !== sel?.overId), [others, sel?.overId]);
  // 고치는 기록은 빼고 봐요 (지금 하는 일을 고칠 때는 그 칸이 늘릴 수 있는 칸이라서, v0.9.47)
  const cur = running(walls);
  /**
   * 지금을 걸쳐 고를 수 있는 아래쪽 끝 (오늘만, v0.9.41 · 고칠 때도 v0.9.47)
   * 지금 하는 일이 있으면 그 시작, 없으면 지금에 닿은 빈 칸의 시작. 지금 바로 앞이 다 끝난 기록이면 null (걸칠 수 없어요)
   */
  const crossLo = (() => {
    if (!isToday || sel?.overId) return null;
    if (cur) return Math.max(ds, cur.start);
    if (recEnd <= ds) return ds;
    const r = roomAt(walls, recEnd - 1, now);
    if (r && r[1] >= recEnd) return Math.max(ds, r[0]);
    // 바로 앞 칸이 지금(5분 내림)에 딱 끝나면 지금부터는 걸칠 수 있어요.
    // 이번 5분 칸 안에서 시작한 지금 하는 일을 고칠 때 끝이 지금으로 튕기던 문제 (v0.10, 탱이 #15)
    const at = roomAt(walls, recEnd, now);
    return at && at[0] >= recEnd - STEP && at[1] > recEnd ? recEnd : null;
  })();
  /** 걸친 칸은 지금 뒤에 이미 적어둔 기록 앞까지만 (v0.10.65) */
  const crossHi = walls.reduce((m, b) => (b.start > recEnd && b.start < m ? b.start : m), de);
  /** 지금 하는 일 안에서 고르면 끝은 적어도 여기 (지금 다음 5분 칸) */
  const minCross = Math.min(crossHi, Math.max(planFrom, recEnd + STEP));
  const forceCross = (s: Sel): Sel =>
    cur && crossLo !== null && s.end !== null && s.start >= crossLo && s.start < recEnd && s.end < minCross ? { ...s, end: minCross } : s;
  /**
   * t가 들어 있는 빈 자리 (기록 안이면 null). 지난 시간이면 지금까지, 지금 뒤면 지금부터 그날 끝까지로 잘라요.
   * 일정과는 겹쳐도 돼서 막지 않아요. 지금 5분 칸 안이면 null
   */
  const room = (t: number): [number, number] | null => {
    // 지금을 걸칠 수 있는 곳 (지금 하는 일 안 · 지금에 닿은 빈 칸 · 지금 5분 칸 · 지금 뒤)이면 그 시작부터 다음 기록 앞까지
    // 지금 하는 일의 끝 예정 뒤는 걸치지 않고 따로 (v0.10.65)
    if (crossLo !== null && t >= crossLo && t < crossHi && !(cur?.until && t >= cur.until)) {
      if (cur || t >= recEnd) return [crossLo, crossHi];
      const r = roomAt(walls, t, now);
      if (r && r[1] >= recEnd) return [crossLo, crossHi];
    }
    if (isToday && t >= planFrom) {
      const r = roomAt(walls, t, now);
      return r ? [Math.max(planFrom, r[0]), Math.min(de, r[1])] : null;
    }
    if (t >= recEnd) return null;
    const r = roomAt(walls, t, now);
    return r ? [Math.max(ds, r[0]), Math.min(recEnd, r[1])] : null;
  };

  const rows = Math.round((win[1] - win[0]) / STEP);
  const height = rows * RH;
  const yOf = (t: number) => ((Math.max(win[0], Math.min(win[1], t)) - win[0]) / STEP) * RH;

  const changeDay = (d: number) => {
    setDay(d);
    setSel(null);
    setWin(initialWin(d, null, Date.now()));
    setWheel(null);
    setAdding(false);
    pickPlan(null);
  };

  // ---- 타임라인 끌기 ----
  const track = useRef<HTMLDivElement>(null);
  type Drag = { mode: "plan"; edge: "start" | "end"; id: string; before: { start: number; end: number } | null } | { mode: "start" } | { mode: "end" } | { mode: "new"; anchor: number; r: number; moved: boolean; made?: boolean; keep: Omit<Sel, "start" | "end"> };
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
  };

  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button > 0) return;
    const r = rowAt(e.clientY);
    const y = r * RH;
    // 손잡이는 언제나 잡을 수 있어요 (손잡이만 touch-none이라 화면이 같이 안 움직여요)
    const h = (e.target as HTMLElement).closest<HTMLElement>("[data-h]")?.dataset.h;
    if (picked && (h === "plan-start" || h === "plan-end")) {
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current = { mode: "plan", edge: h === "plan-start" ? "start" : "end", id: picked.plan.id, before: preview };
      return;
    }
    if (sel && (h === "start" || h === "end")) {
      e.currentTarget.setPointerCapture(e.pointerId);
      // 지금 하는 일의 끝 손잡이를 잡으면 끝을 지금으로 두고 늘려요 (지금 뒤로 끌면 끝 알림, v0.9.47)
      if (h === "end" && sel.end === null) setSel({ ...sel, end: selEnd });
      drag.current = { mode: h };
      return;
    }
    // 추가 모드가 아니면 화면 스크롤에 맡겨요 (손을 떼면 한 번 누르기로만 봐요)
    if (adding) e.currentTarget.setPointerCapture(e.pointerId);
    if (adding && sel) {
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
    if (d.mode === "plan") {
      if (!picked || !pv || picked.plan.id !== d.id) return;
      setPreview(dragEdge(pv, d.edge, snap(r), dragRoom(picked, blocks, planFrom, de, now)));
      return;
    }
    if (d.mode === "start") {
      setSel((s) => {
        if (!s) return s;
        const hi = s.end === null ? Math.max(s.start, floorStep(now)) : s.end - STEP;
        const v = Math.max(room(s.start)?.[0] ?? ds, Math.min(snap(r), hi));
        return v === s.start ? s : forceCross({ ...s, start: v });
      });
      return;
    }
    if (d.mode === "end") {
      setSel((s) => {
        if (!s || s.end === null) return s;
        const v = Math.min(room(s.start)?.[1] ?? recEnd, Math.max(snap(r), s.start + STEP));
        return v === s.end ? s : forceCross({ ...s, end: v });
      });
      return;
    }
    const rr = Math.floor(r);
    if (rr === d.anchor && !d.moved) return;
    // 기록 위에서 시작한 끌기는 새 칸을 만들지 않아요 (그 기록을 고치려면 한 번 누르기)
    d.moved = true; // 끌었으면 손을 떼도 "한 번 누르기"로 치지 않아요
    if (!adding) return; // 추가 모드 밖에서는 스크롤이에요
    // 지금 선 바로 아래에서 아래로 끌면 지금부터 (v0.12.78)
    const from = (isToday && rr > d.anchor ? nearNow(blocks, tAt(d.anchor), now) : null) ?? tAt(d.anchor);
    const rm = room(from);
    if (!rm) return;
    const s = Math.max(rm[0], Math.min(from, tAt(rr)));
    const en = Math.min(rm[1], tAt(Math.max(d.anchor, rr) + 1));
    if (en > s) {
      d.made = true;
      setSel(forceCross({ start: s, end: en, ...d.keep }));
      setWheel(null);
    }
  };

  /** 일정을 한 번 누르면 그 자리에서 고르고, 고른 걸 또 누르거나 끌 수 없는 일정이면 일정 고치기 */
  const tapPlan = (o: (typeof futurePlans)[number]) => {
    if (o.plan.id === picked?.plan.id || !canDrag(o, planFrom, de)) {
      pickPlan(null);
      // 옮기던 시각이 있으면 일정 고치기에도 그대로 (거기서 저장해야 저장돼요)
      return setPlan({ kind: "edit", id: o.plan.id, ...(preview && o.plan.id === pickedId ? { at: retime(o.plan, preview.start, preview.end) } : {}) });
    }
    pickPlan(o.plan.id);
    setSel(null);
    setWheel(null);
    setAdding(false);
    // 끝 손잡이까지 보이게 늘려요 (한 시간 더 여유 있게)
    setWin(([a, b]) => [a, Math.max(b, Math.min(de, ceilHour(o.end) + HOUR))]);
  };
  /** 저장을 눌러야만 옮긴 시각이 저장돼요 (v0.12.83). 닫거나 다른 곳을 누르면 그대로 */
  const savePlan = () => {
    if (!picked || !pv) return;
    const id = picked.plan.id;
    // 앞으로 당겨서 앞 기록에 걸치면 그 기록을 먼저 줄여요. 시작이 지났으면 저절로 기록돼요 (App useAutoSettle)
    if (picked.plan.cat) setBlocks((bs) => cutForPlan(bs, pv.start, picked.start, Date.now()));
    setPlans((ps) => ps.map((p) => (p.id === id ? retime(p, pv.start, pv.end) : p)));
    onClose(`${hm(pv.start)}–${hm(pv.end, ds)} ${picked.plan.title} 저장했어요`);
  };
  const removePlan = () => {
    if (!picked) return;
    const { id, title } = picked.plan;
    if (!confirm(`${hm(picked.start)}–${hm(picked.end, ds)} ${title} 일정을 지울까요? 지우면 되돌릴 수 없어요`)) return;
    setPlans((ps) => ps.filter((p) => p.id !== id));
    onClose(`${title} 일정을 지웠어요`);
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.mode !== "new") return setAdding(false); // 골라둔 칸을 늘이고 줄였으면 다 고른 거예요
    if (d.moved) {
      // 끌어서 새 칸을 골랐으면 추가 모드를 꺼요 (다시 화면이 스크롤되게)
      if (adding && d.made) setAdding(false);
      return;
    }
    // 한 번 누르기: 칸이면 그 기록 고치기, 빈 시간이면 통째로 고르기, 지금 뒤면 그 기록 · 일정 보기, 비어 있으면 한 시간 고르기
    const t = tAt(Math.floor(d.r)) + 1;
    if (picked && pv) {
      const at = tAt(d.r);
      if (pv.start <= at && at < pv.end) return tapPlan(picked);
      if (picked.start <= at && at < picked.end) return; // 옮기기 전 자리
      const other = futurePlans.find((x) => Math.max(x.start, planFrom) <= at && at < x.end);
      if (other) return tapPlan(other);
      pickPlan(null);
    }
    if (sel && t >= sel.start && t < selEnd) return;
    const pick = (s: Sel) => {
      setSel(s);
      setWheel(null);
      setAdding(false);
    };
    const exact = tAt(d.r);
    // 지금 선 바로 아래를 누르면 지금부터 한 시간 (v0.12.78). 일정이 있는 자리면 아래에서 일정을 열어요
    const near = isToday && exact > now && !futurePlans.some((x) => x.start <= exact && exact < x.end) ? nearNow(blocks, exact, now) : null;
    if (near !== null) {
      const next = blocks.reduce((m, b) => (b.start > near && b.start < m ? b.start : m), de);
      if (next > near) return pick(blank(near, Math.min(next, near + HOUR)));
    }
    if (isToday && t >= planFrom) {
      // 끝 예정까지 이어진 지금 하는 일의 뒷부분을 누르면 그 기록 고치기
      const run = running(blocks);
      if (run?.until && exact < run.until) return pickBlock(run.id);
      const ahead = shown.find((x) => x.end !== null && x.start <= exact && exact < x.end);
      if (ahead) return pickBlock(ahead.id);
      const o = futurePlans.find((x) => Math.max(x.start, planFrom) <= exact && exact < x.end);
      if (o) return tapPlan(o);
      const s = Math.max(planFrom, tAt(Math.floor(d.r)));
      const rm = s < de ? room(s) : null;
      if (rm) pick(blank(s, Math.min(rm[1], s + HOUR)));
      return;
    }
    const b = shown.find((x) => x.start <= t && t < endOf(x, now));
    if (b) return pickBlock(b.id);
    const g = gaps.find(([a, c]) => a <= t && t < c);
    if (g) pick(blank(g[0], g[1]));
  };

  // ---- 휠 ----
  const setStart = (v: number) =>
    setSel((s) => {
      if (!s) return s;
      const rm = room(s.start) ?? [ds, recEnd];
      const hi = s.end === null ? Math.max(s.start, floorStep(now)) : rm[1] - STEP;
      const start = Math.max(rm[0], Math.min(v, hi));
      let end = s.end;
      if (end !== null && end <= start) end = Math.min(rm[1], start + STEP);
      return forceCross({ ...s, start, end });
    });
  const setEnd = (v: number) =>
    setSel((s) => {
      if (!s || s.end === null) return s;
      const rm = room(s.start) ?? [ds, recEnd];
      const end = Math.max(rm[0] + STEP, Math.min(v, rm[1]));
      return forceCross({ ...s, start: Math.min(s.start, end - STEP), end });
    });
  const wheelVal = sel ? (wheel === "end" ? selEnd : sel.start) : ds;
  // 한국은 서머타임이 없어서 0시 + 시간으로 계산해도 돼요
  const H = Math.floor((wheelVal - ds) / HOUR);
  const M = Math.round(((wheelVal - ds) % HOUR) / STEP);
  const hourCount = wheel === "end" && (room(sel?.start ?? ds)?.[1] ?? recEnd) >= de ? 25 : 24;
  const toVal = (h: number, m: number) => (h >= 24 ? de : ds + h * HOUR + m * STEP);
  const setVal = (v: number) => (wheel === "end" ? setEnd(v) : setStart(v));

  // ---- 분류 · 세부 · 비고 ----
  const cats = useMemo(() => frequentCats(blocks, now, visibleCats().map((c) => c.id)), [blocks, now, catList0]);
  const top = cats.slice(0, 7);
  if (sel?.cat && !top.includes(sel.cat)) top[6] = sel.cat;
  const catList = allCats ? cats : top;
  const subs = sel ? subsOf(sel.cat, sel.sub) : [];
  const memoChips = useMemo(() => (sel?.cat ? catMemos(blocks, sel.cat, now, hiddenMemos) : []), [blocks, sel?.cat, now, hiddenMemos]);

  /** 알약의 x: 추천에서만 빼요. 적은 기록의 비고는 그대로 (v0.12.86). 확인창 없이 바로 (v0.12.88, 12/24 탱이) */
  const hideMemo = (m: string) => {
    if (!sel?.cat) return;
    const key = memoKey(sel.cat, m);
    update((d) => ({ ...d, hiddenMemos: [...(d.hiddenMemos ?? []).filter((k) => k !== key), key].slice(-200) }));
  };

  const patch = (p: Partial<Sel>) => setSel((s) => (s ? { ...s, ...p } : s));
  const pickCat = (id: string) =>
    setSel((s) => (s ? { ...s, cat: id, sub: s.cat === id ? s.sub : "", memo: s.cat === id || s.editId ? s.memo : "" } : s));

  /** 저장 · 지우기가 끝나면 창을 닫고 오늘 화면에서 한마디 알려줘요 (v0.10.58, 탱이 #19) */
  const finish = (msg: string) => onClose(msg);
  const range = sel ? `${hm(sel.start)}–${sel.end === null ? "지금" : hm(sel.end, ds)}` : "";
  /** 지금을 걸친 칸이면 지금 하는 일로 시작 + 끝 예정 */
  const isCross = !!sel && crossLo !== null && sel.end !== null && sel.start < planFrom && sel.end > recEnd;
  /** 시작한 일이면 진행 중이어도 평가할 수 있어요 (v0.12). 아직 안 온 시간이면 안 물어요 */
  const showRating = !!sel && !(isToday && sel.start >= planFrom);
  const save = () => {
    if (!sel?.cat) return;
    const name = label(sel.cat, sel.sub);
    const memo = sel.memo.trim();
    const rating = showRating ? sel.rating : undefined;
    // 지웠던 추천도 다시 적어 저장하면 되살아나요
    const key = memoKey(sel.cat, memo);
    update((d) => (d.hiddenMemos?.includes(key) ? { ...d, hiddenMemos: d.hiddenMemos.filter((k) => k !== key) } : d));
    if (isCross && sel.end !== null) {
      const until = sel.end;
      if (sel.editId) {
        // 고치던 기록을 늘린 거면 그 칸(같은 id)을 시작부터 지금 하는 일로 (v0.9.47)
        const id = sel.editId;
        const nb = withSub({ id, start: sel.start, end: null, until, cat: sel.cat, memo, ...(rating ? { rating } : {}) }, sel.sub);
        setBlocks((bs) => place(bs.filter((b) => b.id !== id), [nb], Date.now()));
      } else {
        setBlocks((bs) => {
          const next = startAt(bs, sel.cat, sel.start, Date.now(), sel.sub, memo);
          return next.map((b) => (b.end === null ? { ...b, until, ...(rating ? { rating } : {}) } : b));
        });
      }
      // 이미 하고 있던 일을 고친 거면 (평가 · 비고) "시작했어요"가 아니라 "저장했어요"
      return finish(editing?.end === null ? `${name} 저장했어요` : `${name} 시작했어요 · ${hm(until, ds)}까지`);
    }
    const b = withSub(
      { id: sel.editId ?? newId(), start: sel.start, end: sel.end, cat: sel.cat, memo, ...(rating ? { rating } : {}) },
      sel.sub
    );
    const over = sel.overId;
    setBlocks((bs) => (over ? replaceDay(bs, over, ds, de, b, Date.now()) : place(bs, [b], Date.now())));
    finish(`${range} ${name} 저장했어요`);
  };
  const remove = () => {
    if (!sel?.editId) return;
    if (!confirm(`${range} ${label(editing?.cat ?? sel.cat, editing ? editing.sub : sel.sub)} 기록을 지울까요? 지우면 되돌릴 수 없어요`)) return;
    const id = sel.editId;
    setBlocks((bs) => bs.filter((x) => x.id !== id));
    finish(`${range} 기록을 지웠어요`);
  };

  // 제목: 새로 적을 땐 "기록 추가", 이미 적은 기록을 누르면 "기록 수정", 진행 중인 칸을 누르면 "지금 하는 일 수정" (v0.10.58, 탱이 #17 · #18)
  const editing = sel?.editId ? blocks.find((b) => b.id === sel.editId) : undefined;
  const title = picked ? "일정 수정" : editing ? (editing.end === null ? "지금 하는 일 수정" : "기록 수정") : "기록 추가";

  // 짧은 칸(10 · 20분)이면 시각표 · 손잡이가 겹치지 않게 위아래로 벌려요
  const selH = sel ? yOf(selEnd) - yOf(sel.start) : 0;
  const spread = Math.max(0, (22 - selH) / 2);
  const handleOff = selH < 34 ? 17 : 9;

  const planH = pv ? yOf(pv.end) - yOf(pv.start) : 0;
  const planSpread = Math.max(0, (22 - planH) / 2);
  const planOff = planH < 34 ? 17 : 9;

  const hours: number[] = [];
  for (let t = ceilHour(win[0]); t <= win[1]; t += HOUR) hours.push(t);

  return (
    <>
    <Sheet
      title={title}
      onClose={() => onClose()}
      right={
        <div className="flex items-center">
          <button aria-label="전날" onClick={() => changeDay(addDays(ds, -1))} className="h-11 w-8 text-lg text-sub">‹</button>
          <span className="text-[14px] text-sub">{dateShort(ds)}</span>
          <button aria-label="다음 날" disabled={isToday} onClick={() => changeDay(addDays(ds, 1))} className="h-11 w-8 text-lg text-sub disabled:opacity-30">›</button>
          <button
            onClick={() => {
              setAdding(!adding);
              pickPlan(null);
              if (!adding) {
                // 바로 적을 수 있게 하나 골라두고, 끌면 새로 골라요 (v0.12.85)
                const r = isToday ? nextSpan(blocks, plans, Date.now()) : null;
                setSel(r ? blank(r[0], r[1]) : null);
                setWheel(null);
              }
            }}
            aria-pressed={adding}
            className={`ml-1 h-9 rounded-full px-3.5 text-[14px] font-bold ${adding ? "bg-lavStrong text-white" : "bg-lav text-lavInk"}`}
          >
            {adding ? "취소" : "+ 추가"}
          </button>
          <button
            onClick={picked ? savePlan : save}
            disabled={!picked && !sel?.cat}
            className="ml-1 h-9 rounded-full bg-peach px-3.5 text-[14px] font-bold text-peachInk disabled:opacity-40"
          >
            저장
          </button>
        </div>
      }
    >
      <h2 className="text-[22px] font-bold tracking-tight">{title}</h2>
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
            {pv && [pv.start, pv.end].map((t, i) => (
              <div key={i} className="absolute right-0.5 -mt-2.5 flex h-5 items-center rounded-md bg-lavStrong px-1.5 text-xs font-bold text-white" style={{ top: yOf(t) + (i ? planSpread : -planSpread) }}>{hm(t, ds)}</div>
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
            onPointerCancel={() => { if (drag.current?.mode === "plan") setPreview(drag.current.before); drag.current = null; }}
            className={`relative flex-1 select-none ${adding ? "touch-none rounded-lg outline outline-2 outline-offset-2 outline-lavStrong/50" : "touch-pan-y"}`}
            style={{ height }}
            role="group"
            aria-label={adding ? "타임라인. 끌어서 시간을 골라요" : "타임라인. 칸을 눌러 고르거나 고쳐요"}
          >
            {Array.from({ length: rows + 1 }, (_, i) => {
              const off = (win[0] + i * STEP - ds) % HOUR;
              // 줄은 10분마다 (5분마다 그리면 너무 빽빽해요)
              if (off % (2 * STEP) !== 0) return null;
              return <div key={i} className={`absolute inset-x-0 border-t ${off === 0 ? "border-line" : "border-[#F3F0EA]"}`} style={{ top: i * RH }} />;
            })}
            {/* 지금 뒤 (연한 보라 바탕) */}
            {isToday && planFrom < win[1] && planFrom < de && (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-[#F9F7FD]" style={{ top: yOf(now) }} />
            )}
            {futurePlans.map((o) => {
              const top = yOf(Math.max(o.start, planFrom));
              const h = Math.max(6, yOf(o.end) - top - 2);
              if (o.end <= win[0] || o.start >= win[1] || o === picked) return null;
              const c = o.plan.cat;
              // 분류가 있으면(자동 시작 일정) 기록처럼 연한 분류 색, 없으면 점선 (그냥 일정)
              return (
                <div
                  key={o.plan.id + o.start}
                  className={`pointer-events-none absolute inset-x-0 flex items-baseline gap-1.5 overflow-hidden rounded-lg px-2 text-[13px] ${c ? "" : "border-[1.5px] border-dashed border-lavStrong bg-white/80"}`}
                  style={{ top: top + 1, height: h, paddingTop: h >= 20 ? 3 : 0, ...(c ? { background: tint(cat(c).color) } : {}) }}
                >
                  {h >= 14 && (
                    <>
                      <span className="min-w-0 truncate font-bold">{o.plan.title}</span>
                      <span className="truncate text-xs text-[#4A4740]">{c ? cat(c).name : ""}</span>
                      {/* 보이는 범위에서 잘리면 끝 시각을 적어요 (v0.12.80, 15시까지인데 13시에 끝나 보이던 것) */}
                      {o.end > win[1] && <span className="ml-auto shrink-0 text-xs text-[#4A4740]">~{hm(o.end, ds)}</span>}
                    </>
                  )}
                </div>
              );
            })}
            {gaps.filter(([a, b]) => b > win[0] && a < win[1] && b - a >= 2 * STEP).map(([a, b]) => {
              const h = yOf(b) - yOf(a) - 2;
              return (
                <div key={a} className="absolute inset-x-0 flex items-center justify-center rounded-lg border-[1.5px] border-dashed border-[#D9D4C9] text-xs text-sub" style={{ top: yOf(a) + 1, height: h }}>
                  {h >= 18 ? `빈 시간 · ${durKo(b - a)}` : ""}
                </div>
              );
            })}
            {shown.filter((b) => Math.max(endOf(b, now), b.until ?? 0) > win[0] && b.start < win[1]).map((b) => {
              // 끝 예정이 있는 지금 하는 일은 그 시각까지 한 칸으로: 지금까지는 진하게, 그 뒤는 연하게 (v0.10)
              const until = b.end === null && b.until && isToday ? Math.min(de, b.until) : 0;
              const end = Math.max(endOf(b, now), until);
              const h = Math.max(4, yOf(end) - yOf(b.start) - 2);
              const color = cat(b.cat).color;
              // 지금 뒤에 미리 적은 기록은 통째로 연하게 (v0.10.65)
              const cut = b.end !== null && b.start > now ? 0 : until > now ? Math.max(0, Math.min(100, ((yOf(now) - yOf(b.start) - 1) / h) * 100)) : 100;
              return (
                <div
                  key={b.id + b.start}
                  className="absolute inset-x-0 flex items-baseline gap-1.5 overflow-hidden rounded-lg px-2 text-[13px]"
                  style={{
                    top: yOf(b.start) + 1,
                    height: h,
                    background: cut < 100 ? `linear-gradient(to bottom, ${color} ${cut}%, ${tint(color)} ${cut}%)` : color,
                    paddingTop: h >= 20 ? 3 : 0
                  }}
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
                <Handles off={handleOff} />
              </div>
            )}
            {picked && pv && (
              <div
                className="pointer-events-none absolute -inset-x-0.5 flex items-baseline gap-1.5 overflow-visible rounded-[10px] border-[2.5px] border-lavStrong px-2 text-[13px]"
                style={{ top: yOf(pv.start), height: Math.max(RH, planH), paddingTop: planH >= 34 ? 9 : planH >= 20 ? 2 : 0, background: picked.plan.cat ? tint(cat(picked.plan.cat).color) : "#fff" }}
              >
                {planH >= 20 && (
                  <>
                    <span className="min-w-0 truncate font-bold">{picked.plan.title}</span>
                    <span className="ml-auto shrink-0 text-xs text-[#4A4740]">{durKo(pv.end - pv.start)}</span>
                  </>
                )}
                <Handles off={planOff} prefix="plan-" />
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

      {picked ? (
        <Card className="flex flex-col gap-1.5 p-3">
          <button onClick={savePlan} className="h-[50px] rounded-[14px] bg-peach text-base font-bold text-peachInk">저장하기</button>
          <button onClick={removePlan} className="min-h-10 text-sm text-sub">이 일정 지우기</button>
        </Card>
      ) : sel ? (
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
              onClick={() => {
                if (sel.end === null) patch({ end: selEnd }); // 지금 하는 일도 끝을 정할 수 있어요 (v0.9.47)
                setWheel(wheel === "end" ? null : "end");
              }}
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
                items={Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, "0"))}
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
            <div className="flex flex-col gap-2.5">
              {memoChips.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="w-[30px] text-[13px] text-sub">비고</span>
                  {memoChips.map((m) => (
                    <span key={m} className={`flex min-h-8 items-stretch rounded-full text-[13px] text-lavInk ${sel.memo === m ? "bg-[#D8D0EE] font-bold" : "bg-lav"}`}>
                      <button onClick={() => patch({ memo: sel.memo === m ? "" : m })} aria-pressed={sel.memo === m} className="max-w-[148px] truncate pl-3 pr-1">
                        {m}
                      </button>
                      <button type="button" aria-label={`${m} 추천 지우기`} onClick={() => hideMemo(m)} className="flex w-8 shrink-0 items-center justify-center rounded-r-full">
                        <svg aria-hidden width="8" height="8" viewBox="0 0 8 8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" className="opacity-60"><path d="M1 1l6 6M7 1L1 7" /></svg>
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <MemoBox value={sel.memo} onChange={(memo) => patch({ memo })} />
              {showRating && <div className="text-[13px] font-medium">이 시간은 어땠나요?</div>}
              {showRating && <div className="grid grid-cols-4 gap-1.5">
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
              </div>}
            </div>
          )}

          <button onClick={save} disabled={!sel.cat} className="h-[50px] rounded-[14px] bg-peach text-base font-bold text-peachInk disabled:opacity-50">
            {!sel.cat ? "분류를 골라주세요" : "저장하기"}
          </button>
          {sel.editId && <button onClick={remove} className="-mt-1 min-h-10 text-sm text-sub">이 기록 지우기</button>}
        </Card>
      ) : (
        <Card className="px-3.5 py-[18px] text-center text-sm leading-[22px] text-sub">
          {adding ? (
            <>
              <div className="text-base font-bold text-ink">타임라인을 끌어서 골라주세요</div>
            </>
          ) : (
            <>
              <div className="text-base font-bold text-ink">시간을 골라주세요</div>
            </>
          )}
        </Card>
      )}
    </Sheet>
    {plan && <PlanSheet target={plan} onClose={() => setPlan(null)} />}
    </>
  );
}
