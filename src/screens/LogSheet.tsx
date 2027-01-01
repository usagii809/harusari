import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { RATINGS, ratingLabel, visibleCats, cat, label, subsOf } from "../lib/categories";
import { hitsOf, rowsOf, type Hit } from "../lib/diff";
import { catMemos, clip, endOf, freePart, frequentCats, gapsIn, memoKey, nearNow, newId, place, editDay, roomAt, running, startAt, startDue, unbed, withSub } from "../lib/blocks";
import { DAY, HOUR, MIN, NEXT, PREV, STEP, addDays, ceilHour, ceilStep, dateShort, dayBefore, durKo, endOfDay, floorHour, floorStep, hm, hmEnd, hmStart, startOfDay } from "../lib/time";
import { blank, initialWin, nextSpan, opening, planWin, selOf, type LogTarget, type Sel, unsaved } from "../lib/logOpen";
import { canDrag, cutAtSpots, cutForPlan, dragEdge, dragRoom, keyOf, planSpots, plansOn, retime } from "../lib/plans";
import { getData, setBlocks, setPlans, update, useData, useNow } from "../lib/store";
import { isFresh, whenFresh } from "../lib/syncState";
import type { Block } from "../lib/types";
import { CatGrid, Colon, NudgeRow, SubChips, TimeButton, WheelBox } from "../ui/entry";
import { ask, askEdit, askRemove, askReplace } from "../ui/Confirm";
import { Card, Sheet, tint } from "../ui/parts";
import { MemoBox } from "../ui/MemoBox";
import { useReveal } from "../ui/useReveal";
import { Wheel } from "../ui/Wheel";
import LogTimeline, { PlanChips, RH, yIn } from "./LogTimeline";
import PlanSheet, { type PlanTarget } from "./PlanSheet";

// 빠른 입력 (v0.6.0, 시안 "A+B안")
// - 위: 하루 세로 타임라인 (10분 눈금). 빈 곳을 끌어 고르기 · 빈 시간 한 번 누르면 통째로 · 고른 칸 위아래 손잡이로 늘이고 줄이기
//   끄는 동안 왼쪽에 시작 · 끝 시각표가 같이 움직여요
// - 아래: 시작 · 끝 버튼 → 휠로 정확히 (타임라인과 같이 바뀌어요) → 분류 → 세부 → 비고 칩 → 저장
//   휠 위에 −1시간 · −5분 · +5분 · +1시간 버튼 (v1.19.106, 탱이: 끌기만으로는 미세하게 맞추기 힘들어서)
// - 비고 칸 · 평가는 분류를 고르기 전에도 늘 보여요 (v0.9.49 · v0.9.50 · v0.14.95, 탱이)
// - 이미 적은 기록 위로는 끌 수 없어요 (v0.7.30). 고칠 땐 그 기록을 눌러서. 예전엔 새 칸이 이겨서 겹친 기록이 잘려 나갔어요
// - 오른쪽 위에도 "저장" 버튼 (v0.10.70, 탱이: 다른 앱처럼 오른쪽 위를 습관적으로 눌러서). 분류를 고르기 전엔 흐리게
// - 저장하면 창이 닫히고 오늘 화면에서 "저장했어요" 알림이 떠요 (v0.10.58, 탱이 #19. 예전엔 창이 그대로라 몰아 쓰기 좋았지만 저장됐는지 헷갈렸어요)
// - 끌어서 새 칸 고르기는 오른쪽 위 "추가"를 누른 뒤에만 (v0.8.34). 그 전엔 타임라인 안을 끌어도 화면이 스크롤돼요.
//   한 번 누르기(빈 시간 · 기록 · 일정) · 손잡이 끌기는 언제나 돼요. 끌어서 고르면 추가 모드는 저절로 꺼져요
// - 지금 선 바로 아래를 누르거나 거기서 끌면 지금부터 잡혀요 (v0.12.78, blocks.ts nearNow)
// - 지금 뒤 일정을 한 번 누르면 그 자리에서 손잡이가 생겨요 (v0.12.80, 탱이). 끌어 옮긴 시각은 저장을 눌러야 저장돼요 (v0.12.83, 탱이),
//   한 번 더 누르면 일정 고치기. 고르던 기록 칸은 풀려요 (둘 다 고른 것처럼 보이지 않게, v0.12.81).
//   아래 카드는 저장 · 일정 삭제 (v0.12.82). 오늘 화면에서 일정을 눌러도 이렇게 열려요
//   반복 · 이미 시작한 · 자정을 넘기는 일정은 바로 일정 고치기 (plans.ts canDrag)
// - 지금 뒤 시간도 고를 수 있고, 그것도 그냥 기록으로 저장돼요 (v0.10.65, 탱이. v0.8.34 ~ v0.10.64엔 예약이라는 일정이었어요).
//   합계 · 정각 알림은 지금까지만 세고, 시작 시각이 되면 지금 하는 일 + 끝 예정이 돼요 (blocks.ts startDue).
//   타임라인에서는 분류 색을 연하게 해서 이어진 칸으로 그려요 (v0.10, 탱이 #6). 일정 탭에는 안 나와요
// - 지금을 걸쳐 고르면 (예: 21:00~24:00 독서, 지금 21:30) 시작부터 "지금 하는 일"로 켜고 끝 예정(until)을 달아요 (v0.10).
//   끝 10분 전에 알려드리고, 그 시각이 되면 저절로 끝나요. 예전(v0.9.41)엔 "독서 끝" 일정을 따로 만들었어요.
//   지금 하는 일이 있으면 그 시작보다 앞으로는 못 가고, 그 안에서 고르면 지금을 꼭 넘겨요 (지금 하는 일을 중간만 덮어쓰지 않게)
// - 시작은 전날 낮 12시까지 거슬러 갈 수 있어요 (v1.24, 탱이 "다음 날에도 이전 기록을 보고"). 0시에서도 "▲ 더보기"로 전날이 이어지고,
//   고른 칸이 0시에 닿으면 전날 한 시간이 저절로 보여요. 전날이 펼쳐져 있으면 날을 넘는 기록도 눌러서 통째로 고쳐요
// - 끝은 24:00을 넘어 다음 날 낮 12시까지 (v1.20, 탱이: 야간 작업). 끝이 24:00에 닿으면
//   타임라인이 다음 날로 한 시간씩 저절로 늘어나요. 다음 날에 시작한 기록을 누르면 그날 화면으로 가서 골라요 (v1.23.125)
// - 고른 칸 오른쪽 위 Now: 끝을 지금(5분 내림)으로 (v1.23.126, 탱이). 지금까지 이어질 수 있는 칸에만 보여요. 저장은 저장 버튼으로
// - 분류 있는 일정은 시작하면 하던 일을 끊으니까, 기록 칸도 그 시작에서 끝나 보이고 못 넘어요 (v1.20.117, 탱이 "식사 일정이었다면?").
//   분류 없는 일정은 기록과 겹쳐도 돼서, 겹치면 기록 위 오른쪽에 작은 점선 칸으로 보여요

// - 창을 연 뒤에 다른 기기 기록이 들어와 고른 칸과 겹치면 (v1.20.118, 탱이 "기존 기록이 덮혀"): 저절로 골라둔 칸이면 다시 고르고,
//   직접 고친 칸이면 안 겹치는 데까지 줄여요. 분류 · 비고는 그대로. 남는 자리가 없으면 저장을 막아요
//   알림에서 왔을 땐 서버 기록을 잠깐 (WAIT) 기다렸다가 골라요

const WAIT = 2_000;
const MORE = 3 * HOUR; // "더 보기" 한 번에 늘어나는 길이
const EDGE = 14; // 손잡이를 잡았다고 볼 거리 (px)

/**
 * 칸 위아래 손잡이 (가운데, v1.23.126 탱이. v1.20.117 ~ v1.23.125엔 오른쪽): 잡는 곳은 보이는 것보다 넓게 (위아래 8px · 좌우 10px)
 * 손잡이가 아니어도 위아래 테두리 어디든 잡아서 끌 수 있어요 (data-edge). 테두리를 끌지 않고 누르기만 하면 그 자리를 누른 걸로 봐요
 */
function Handles({ off, h, prefix = "" }: { off: number; h: number; prefix?: string }) {
  const inner = Math.min(8, h / 2);
  return (
    <>
      {(["start", "end"] as const).map((k) => {
        const side = k === "start" ? "top" : "bottom";
        return (
          <Fragment key={k}>
            <div data-h={prefix + k} data-edge className="pointer-events-auto absolute inset-x-0 touch-none" style={{ [side]: -12, height: 12 + inner }} />
            <div data-h={prefix + k} className="pointer-events-auto absolute left-1/2 z-10 -ml-8 flex h-8 w-16 touch-none items-center justify-center" style={{ [side]: -off - 8 }}>
              <div className="flex h-4 w-11 items-center justify-center rounded-lg bg-lavStrong"><span className="h-0.5 w-[18px] rounded-sm bg-white" /></div>
            </div>
          </Fragment>
        );
      })}
    </>
  );
}

export default function LogSheet({ target, onClose }: { target: LogTarget; onClose: (msg?: string) => void }) {
  const { blocks: stored, plans, cats: catList0, hiddenMemos } = useData();
  const now = useNow(30_000);
  // 끝 예정이 막 지난 일은 저절로 정리되기(20초마다) 전에도 끝난 걸로 봐요. 안 그러면 그 끝부터 새로 고를 수 없어요 (v0.12.78)
  const spots = useMemo(() => planSpots(plans, now), [plans, now]);
  const blocks = useMemo(() => cutAtSpots(startDue(stored, now), spots), [stored, now, spots]);
  const [openedAt] = useState(() => Date.now());
  const [first] = useState(() => opening(target, blocks, plans, openedAt));
  /** 알림에서 왔는데 서버 기록을 아직 다 못 받았어요: 받고 나서 빈 칸을 골라요 */
  const [waiting, setWaiting] = useState(() => target.kind === "new" && !target.next && target.day === undefined && !isFresh());
  const [day, setDay] = useState(first.day);
  const [sel, setSel] = useState<Sel | null>(waiting ? null : first.sel);
  const [win, setWin] = useState<[number, number]>(() => {
    const t = Date.now();
    const o = target.kind === "plan" ? plansOn(plans, keyOf(t)).timed.find((x) => x.plan.id === target.id) : undefined;
    // 끝 예정이 멀면 거기부터 (지금부터 다 그리면 너무 길어요)
    const s = first.sel;
    // 잘 시각 한 시간 앞부터 24:00까지 (끝 손잡이가 보이게)
    if (target.kind === "new" && target.next && s?.end && s.start - t > 2 * HOUR) return planWin({ start: s.start, end: s.end }, t);
    return o ? planWin(o, t) : initialWin(first.day, first.sel, t);
  });
  const [wheel, setWheel] = useState<"start" | "end" | null>(null);
  const [allCats, setAllCats] = useState(false);
  // 새로 나온 칸이 가리면 그만큼만 내려가요 (v1.20.114): 휠 · 타임라인 ▼ 더보기 · 분류를 고르면 나오는 세부와 비고 추천 · 비고 칸
  // 타임라인을 눌러 칸을 고를 땐 안 움직여요 (바로 손잡이를 끌 수 있게)
  const wheelBox = useReveal<HTMLDivElement>();
  const moreBox = useReveal<HTMLDivElement>();
  const extraBox = useReveal<HTMLDivElement>('[data-cats] [aria-pressed="true"]');
  const memoBox = useReveal<HTMLDivElement>();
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
  /** 끝을 옮길 수 있는 · 타임라인을 볼 수 있는 마지막 시각 (다음 날 낮 12시, v1.20) */
  const lim = de + NEXT;
  /** 타임라인을 볼 수 있는 첫 시각 (전날 낮 12시, v1.24). 고치는 기록이 더 앞에서 시작했으면 거기부터 */
  const own0 = sel?.editId ? blocks.find((b) => b.id === sel.editId)?.start : undefined;
  const top = Math.min(ds - PREV, floorHour(own0 ?? ds), win[0]);
  /** 시작을 옮길 수 있는 첫 시각. 날을 넘는 기록의 그날 부분만 고칠 땐 0시부터 */
  const lo = sel?.overId ? ds : top;
  /** 타임라인에 전날이 펼쳐져 있어요 */
  const prevOpen = win[0] < ds;
  const selEnd = sel ? (sel.end ?? Math.max(sel.start + STEP, Math.min(floorStep(now), lim))) : 0;

  // 휠 · 버튼으로 타임라인 밖까지 옮기면 보이는 범위를 넓혀요.
  // 위쪽이 길어진 만큼 화면도 같이 내려서, 연달아 누르던 버튼이 손가락 밑에서 밀려나지 않게 해요 (v1.19.106)
  const picker = wheelBox.ref;
  const keepTop = useRef<number | null>(null);
  /** 끌던 손을 뗀 횟수 (끄는 동안 미뤄둔 위쪽 늘리기를 손을 떼면 하려고) */
  const [drops, setDrops] = useState(0);
  /** 안 움직여야 하는 자리의 화면 높이: 휠이 열려 있으면 휠, 전날로 늘어날 땐 고른 칸의 시작 */
  const keepY = (w: [number, number]) =>
    picker.current?.getBoundingClientRect().top ??
    (sel && !sel.overId && sel.start <= ds && track.current ? track.current.getBoundingClientRect().top + yIn(w, sel.start) : null);
  useEffect(() => {
    if (!sel) return;
    // 시작이 0시에 닿으면 전날 한 시간을 더 보여줘서 이어서 끌 수 있게 (v1.24). 끄는 중에 위가 늘어나면 칸이 손가락 밑에서 밀려서, 손을 떼면
    const s = drag.current ? win[0] : Math.max(lo, floorHour(sel.start) - (sel.start <= ds ? HOUR : 0));
    // 끝이 24:00에 닿으면 다음 날 한 시간을 더 보여줘서 이어서 끌 수 있게 (v1.20)
    const e = Math.min(lim, ceilHour(selEnd) + (selEnd >= de ? HOUR : 0));
    if (s < win[0] || e > win[1]) {
      // 손가락으로 끄는 중에는 화면을 안 움직여요 (타임라인이 손가락 밑에서 밀리지 않게)
      if (!drag.current) keepTop.current = keepY(win);
      setWin(([a, b]) => [Math.min(a, s), Math.max(b, e)]);
    }
  }, [sel, selEnd, ds, de, lim, lo, win, drops]);
  useLayoutEffect(() => {
    const before = keepTop.current;
    keepTop.current = null;
    const box = track.current?.closest<HTMLElement>('[role="dialog"]');
    const after = before === null ? null : keepY(win);
    if (box && before !== null && after !== null) box.scrollTop += after - before;
  }, [win]);

  // 그날 보여줄 칸 · 빈 시간 (고치는 중인 기록은 빼고 그 자리에 고른 칸을 그려요)
  const others = useMemo(() => blocks.filter((b) => b.id !== sel?.editId), [blocks, sel?.editId]);
  const shown = useMemo(() => clip(others, top, lim, now), [others, top, lim, now]);
  // 전날이 펼쳐져 있으면 자정을 넘는 빈 시간도 한 칸으로 (v1.24)
  const gapFrom = prevOpen ? top : ds;
  // 전날 낮 12시까지 아무 기록도 없으면 보이는 데부터만 (안 보이는 낮까지 한꺼번에 골라지지 않게)
  const gapTop = Math.min(ds, win[0]);
  const gaps = useMemo(() => gapsIn(others, gapFrom, de, now).map(([a, b]): [number, number] => [prevOpen && a === gapFrom && b > gapTop ? gapTop : a, b]), [others, gapFrom, gapTop, prevOpen, de, now]);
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
  /** 다음 날 일정 (끝을 늘릴 때 보이기만 해요, v1.20) */
  const nextPlans = useMemo(
    () => (isToday ? plansOn(plans, keyOf(de)).timed.filter((o) => o.start >= de && o.start < lim && !o.plan.slot && !o.plan.started?.includes(o.startKey)) : []),
    [plans, isToday, de, lim]
  );

  const picked = futurePlans.find((o) => o.plan.id === pickedId && canDrag(o, planFrom, de));
  /** 고른 일정의 지금 보이는 시작 · 끝 */
  const pv = picked ? preview ?? { start: picked.start, end: picked.end } : null;

  // 고른 칸이 넘으면 안 되는 기록들 (고치는 기록 · 날을 넘는 기록 자신은 빼요)
  // 분류 있는 일정도 기록처럼 막아요. 고른 칸이 그 일정 안에서 시작하면(미리 적은 기록) 일정 시작보다 앞으로만 못 가게
  const selStart = sel?.start;
  const walls = useMemo(
    () => [
      ...others.filter((b) => b.id !== sel?.overId),
      ...spots.map(([s, e], i): Block => {
        const inside = selStart !== undefined && s <= selStart && selStart < e;
        return { id: `plan-${i}`, start: inside ? s - 1 : s, end: inside ? s : e, cat: "", memo: "" };
      })
    ],
    [others, sel?.overId, spots, selStart]
  );
  // 고치는 기록은 빼고 봐요 (지금 하는 일을 고칠 때는 그 칸이 늘릴 수 있는 칸이라서, v0.9.47)
  const cur = running(walls);
  /**
   * 지금을 걸쳐 고를 수 있는 아래쪽 끝 (오늘만, v0.9.41 · 고칠 때도 v0.9.47)
   * 지금 하는 일이 있으면 그 시작, 없으면 지금에 닿은 빈 칸의 시작. 지금 바로 앞이 다 끝난 기록이면 null (걸칠 수 없어요)
   */
  const crossLo = (() => {
    // 전날부터 이어지는 지금 하는 일은 끝을 지금 뒤로 옮길 수 있어요 (v1.20, 자정 넘어 일하는 중에)
    if (!isToday || (sel?.overId && running(blocks)?.id !== sel.overId)) return null;
    if (cur) return Math.max(lo, cur.start);
    if (recEnd <= lo) return ds;
    const r = roomAt(walls, recEnd - 1, now);
    if (r && r[1] >= recEnd) return Math.max(lo, r[0]);
    if (recEnd <= ds) return ds;
    // 바로 앞 칸이 지금(5분 내림)에 딱 끝나면 지금부터는 걸칠 수 있어요.
    // 이번 5분 칸 안에서 시작한 지금 하는 일을 고칠 때 끝이 지금으로 튕기던 문제 (v0.10, 탱이 #15)
    const at = roomAt(walls, recEnd, now);
    return at && at[0] >= recEnd - STEP && at[1] > recEnd ? recEnd : null;
  })();
  /** 걸친 칸은 지금 뒤에 이미 적어둔 기록 앞까지만 (v0.10.65) */
  const crossHi = walls.reduce((m, b) => (b.start > recEnd && b.start < m ? b.start : m), lim);
  /** 지금 하는 일 안에서 고르면 끝은 적어도 여기 (지금 다음 5분 칸) */
  const minCross = Math.min(crossHi, Math.max(planFrom, recEnd + STEP));
  const forceCross = (s: Sel): Sel =>
    cur && crossLo !== null && s.end !== null && s.start >= crossLo && s.start < recEnd && s.end < minCross ? { ...s, end: minCross } : s;
  /**
   * t가 들어 있는 빈 자리 (기록 안이면 null). 지난 시간이면 지금까지, 지금 뒤면 지금부터 다음 날 낮 12시까지로 잘라요.
   * 일정과는 겹쳐도 돼서 막지 않아요. 지금 5분 칸 안이면 null
   */
  const room = (t: number): [number, number] | null => {
    if (t >= de) return null; // 다음 날에서 시작하는 기록은 그날 화면에서
    // 지금을 걸칠 수 있는 곳 (지금 하는 일 안 · 지금에 닿은 빈 칸 · 지금 5분 칸 · 지금 뒤)이면 그 시작부터 다음 기록 앞까지
    // 지금 하는 일의 끝 예정 뒤는 걸치지 않고 따로 (v0.10.65)
    if (crossLo !== null && t >= crossLo && t < crossHi && !(cur?.until && t >= cur.until)) {
      if (cur || t >= recEnd) return [crossLo, crossHi];
      const r = roomAt(walls, t, now);
      if (r && r[1] >= recEnd) return [crossLo, crossHi];
    }
    if (isToday && t >= planFrom) {
      const r = roomAt(walls, t, now);
      return r ? [Math.max(planFrom, r[0]), Math.min(lim, r[1])] : null;
    }
    if (t >= recEnd) return null;
    const r = roomAt(walls, t, now);
    return r ? [Math.max(lo, r[0]), Math.min(isToday ? recEnd : lim, r[1])] : null;
  };

  const rows = Math.round((win[1] - win[0]) / STEP);
  const height = rows * RH;
  const yOf = (t: number) => yIn(win, t);

  // ---- 창을 연 뒤에 들어온 기록 (v1.20.118) ----
  /** 저절로 골라둔 칸. 시각을 하나도 안 바꿨으면 새로 온 기록에 맞춰 다시 골라요 */
  const auto = useRef(waiting ? null : first.sel);
  const known = useRef(stored);
  /** 고른 칸이 넘보면 안 되는 기록 (고치는 기록 자신은 빼고) */
  const rivals = (bs: Block[], s: Sel) => bs.filter((b) => b.id !== s.editId && b.id !== s.overId);
  const clear = (bs: Block[], s: Sel) => {
    const f = s.end === null ? null : freePart(rivals(bs, s), s.start, s.end, now);
    return s.end === null || (!!f && f[0] === s.start && f[1] === s.end);
  };
  /** 새로 적는 칸이 이미 적은 기록과 겹쳐 있어요 (줄일 자리도 없을 때). 저장을 막아요 */
  const taken = !!sel && !sel.editId && !sel.overId && !clear(blocks, sel);

  useEffect(() => {
    if (!waiting) return;
    let on = true;
    void whenFresh(WAIT).then(() => { if (on) setWaiting(false); });
    return () => { on = false; };
  }, [waiting]);
  const wasWaiting = useRef(waiting);
  useEffect(() => {
    if (waiting) return;
    const before = known.current;
    known.current = stored;
    const again = () => {
      const r = opening(target, blocks, plans, openedAt);
      auto.current = r.sel;
      if (r.day !== day) { setDay(r.day); setWin(initialWin(r.day, r.sel, openedAt)); }
      return r.sel;
    };
    if (wasWaiting.current) {
      wasWaiting.current = false;
      // 기다리는 동안 직접 고른 게 있으면 그대로
      if (!sel && !adding && !pickedId && day === first.day) setSel(again());
      return;
    }
    if (before === stored || !sel || sel.end === null || clear(blocks, sel) || !clear(before, sel)) return;
    const a = auto.current;
    if (target.kind === "new" && a && !sel.editId && sel.start === a.start && sel.end === a.end) {
      const next = again();
      const draft = sel.cat !== a.cat || !!sel.memo || !!sel.rating;
      if (next) setSel({ ...next, cat: sel.cat, sub: sel.sub, memo: sel.memo, rating: sel.rating });
      else if (!draft) setSel(null);
      return; // 적던 게 있는데 자리가 없으면 그대로 두고 저장만 막아요 (taken)
    }
    const f = freePart(rivals(blocks, sel), sel.start, sel.end, now);
    if (f) setSel({ ...sel, start: f[0], end: f[1] });
  }, [stored, waiting]);

  /** ▲ 더보기. 날을 넘는 기록의 그날 부분을 고치던 중에 전날이 펼쳐지면 그 기록 통째로 (적던 건 그대로, v1.24) */
  const moreUp = () => {
    const a = Math.max(top, win[0] - MORE);
    setWin([a, win[1]]);
    const b = a < ds && sel?.overId && sel.start === ds ? blocks.find((x) => x.id === sel.overId) : undefined;
    const w = b && b.start >= ds - DAY ? selOf(b, ds, b.start) : null;
    if (sel && w?.editId) setSel({ ...sel, start: w.start, editId: w.editId, overId: undefined });
  };

  const changeDay = (d: number) => {
    setDay(d);
    setSel(null);
    setWin(initialWin(d, null, Date.now()));
    setWheel(null);
    setAdding(false);
    pickPlan(null);
  };

  /** 다음 날에 시작한 기록을 누르면 그날 화면으로 가서 골라요 (v1.23.125, 탱이 "오늘의 수면 시간 수정을 못 하네?") */
  const openNextDay = async (b: Block) => {
    if ((picked && preview) || unsaved(sel, blocks, ds)) {
      const ok = await ask({ title: `${dateShort(de)}로 이동할까요?`, note: "저장하지 않은 내용은 사라져요", yes: "이동" });
      if (!ok) return;
    }
    const s = selOf(b, de);
    changeDay(de);
    setSel(s);
    setWin(initialWin(de, s, Date.now()));
  };

  // ---- 타임라인 끌기 ----
  const track = useRef<HTMLDivElement>(null);
  type Tap = { mode: "new"; plan?: string; anchor: number; r: number; moved: boolean; made?: boolean; keep: Omit<Sel, "start" | "end"> };
  /** off = 잡은 곳과 실제 시각의 차이 (줄 수, 잡자마자 튀지 않게) · tap = 테두리를 잡았다가 안 끌고 떼면 이 자리를 누른 걸로 */
  type Grab = { off?: number; y?: number; tap?: Tap };
  type Drag = ({ mode: "plan"; edge: "start" | "end"; id: string; before: { start: number; end: number } | null } & Grab) | ({ mode: "start" } & Grab) | ({ mode: "end" } & Grab) | Tap;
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
    // 전날이 펼쳐져 있으면 보이는 그대로 통째로 (하루보다 더 앞에서 시작해 이어지는 기록은 그날 부분만)
    const whole = (prevOpen && b.start >= ds - DAY) || endOf(b, now) <= ds;
    setSel(selOf(b, ds, whole ? b.start : ds));
    setWheel(null);
  };

  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button > 0) return;
    const r = rowAt(e.clientY);
    const y = r * RH;
    // 손잡이는 언제나 잡을 수 있어요 (손잡이만 touch-none이라 화면이 같이 안 움직여요)
    const grip = (e.target as HTMLElement).closest<HTMLElement>("[data-h]");
    const h = grip?.dataset.h;
    // 새로 끌면 고른 분류는 그대로 둬요 (분류 먼저 누르고 시간을 고쳐도 되게). 고치던 기록이면 새로
    const keep = sel && !sel.editId ? { cat: sel.cat, sub: sel.sub, memo: sel.memo, rating: sel.rating } : { cat: "", sub: "", memo: "" };
    const tap: Tap = { mode: "new", anchor: Math.floor(r), r, moved: false, keep };
    const grab = (t: number): Grab => ({ off: r - (t - win[0]) / STEP, y: e.clientY, ...(grip?.dataset.edge !== undefined ? { tap } : {}) });
    if (picked && pv && (h === "plan-start" || h === "plan-end")) {
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current = { mode: "plan", edge: h === "plan-start" ? "start" : "end", id: picked.plan.id, before: preview, ...grab(h === "plan-start" ? pv.start : pv.end) };
      return;
    }
    if (sel && (h === "start" || h === "end")) {
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current = { mode: h, ...grab(h === "start" ? sel.start : selEnd) };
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
    const chip = (e.target as HTMLElement).closest<HTMLElement>("[data-plan]")?.dataset.plan;
    drag.current = { ...tap, plan: chip };
  };

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    if (d.mode !== "new" && d.y !== undefined) {
      if (Math.abs(e.clientY - d.y) < 4) return; // 손가락이 조금 떨린 건 끌기로 안 봐요
      d.y = undefined;
      d.tap = undefined;
      // 지금 하는 일의 끝을 끌면 끝을 지금으로 두고 늘려요 (지금 뒤로 끌면 끝 알림, v0.9.47)
      if (d.mode === "end") setSel((s) => (s && s.end === null ? { ...s, end: selEnd } : s));
    }
    const r = rowAt(e.clientY) - (d.mode === "new" ? 0 : d.off ?? 0);
    if (d.mode === "plan") {
      if (!picked || !pv || picked.plan.id !== d.id) return;
      setPreview(dragEdge(pv, d.edge, snap(r), dragRoom(picked, blocks, planFrom, de, now)));
      return;
    }
    if (d.mode === "start") {
      setSel((s) => {
        if (!s) return s;
        const hi = Math.min(de, s.end === null ? Math.max(s.start, floorStep(now)) + STEP : s.end) - STEP;
        const v = Math.max(room(s.start)?.[0] ?? lo, Math.min(snap(r), hi));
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
  /** 확인 창에 쓰는 기록 시간 · 같이 바뀌는 기록 */
  const spanOf = (b: { start: number; end: number | null }) => `${hmStart(b.start, ds)} – ${b.end === null ? "지금" : hmEnd(b.end, ds)}`;
  const hitRows = (hits: Hit[]): [string, string, string][] => hits.map(({ before, after }) => [`${label(before.cat, before.sub)} 기록`, spanOf(before), after ? spanOf(after) : "사라져요"]);
  /** 저장을 눌러야만 옮긴 시각이 저장돼요 (v0.12.83). 닫거나 다른 곳을 누르면 그대로 */
  const savePlan = async () => {
    if (!picked || !pv) return;
    const id = picked.plan.id;
    const cut = (bs: Block[]) => (picked.plan.cat ? cutForPlan(bs, pv.start, picked.start, Date.now()) : bs);
    const base = startDue(getData().blocks, Date.now());
    const time = (o: { start: number; end: number }) => `${hm(o.start)} – ${hm(o.end, ds)}`;
    if (!(await askEdit(rowsOf([[picked.plan.title, time(picked), time(pv)], ...hitRows(hitsOf(base, cut(base), undefined, floorStep(Date.now())))])))) return;
    // 앞으로 당겨서 앞 기록에 걸치면 그 기록을 먼저 줄여요. 시작이 지났으면 저절로 기록돼요 (App useAutoSettle)
    if (picked.plan.cat) setBlocks(cut);
    setPlans((ps) => ps.map((p) => (p.id === id ? retime(p, pv.start, pv.end) : p)));
    onClose(`${hm(pv.start)} – ${hm(pv.end, ds)} ${picked.plan.title} 저장했어요`);
  };
  const removePlan = async () => {
    if (!picked) return;
    const { id, title } = picked.plan;
    if (!(await askRemove(`${hm(picked.start)} – ${hm(picked.end, ds)} ${title} 일정을 지울까요?`))) return;
    setPlans((ps) => ps.filter((p) => p.id !== id));
    onClose(`${title} 일정을 지웠어요`);
  };
  const onUp = () => {
    const held = drag.current;
    drag.current = null;
    setDrops((n) => n + 1);
    const d = held && held.mode !== "new" && held.tap ? held.tap : held;
    if (!d) return;
    if (d.mode !== "new") return setAdding(false); // 골라둔 칸을 늘이고 줄였으면 다 고른 거예요
    if (d.moved) {
      // 끌어서 새 칸을 골랐으면 추가 모드를 꺼요 (다시 화면이 스크롤되게)
      if (adding && d.made) setAdding(false);
      return;
    }
    // 한 번 누르기: 칸이면 그 기록 고치기, 빈 시간이면 통째로 고르기, 지금 뒤면 그 기록 · 일정 보기, 비어 있으면 한 시간 고르기
    const t = tAt(Math.floor(d.r)) + 1;
    // 기록 위에 뜬 일정 칸
    const chip = d.plan && chips.find((x) => x.plan.id === d.plan);
    if (chip) return tapPlan(chip);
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
      setSel(taken ? { ...s, ...d.keep } : s); // 자리를 뺏긴 칸을 옮기는 거면 적던 건 그대로
      setWheel(null);
      setAdding(false);
    };
    const exact = tAt(d.r);
    // 다음 날 자리: 그날부터 이어진 기록은 여기서, 다음 날에 시작한 기록은 그날 화면으로 가서
    if (exact >= de) {
      const over = shown.find((x) => x.start < de && t < Math.max(endOf(x, now), x.until ?? 0));
      if (over) return pickBlock(over.id);
      // 눌린 시각으로 찾아요. 아직 안 온 날(오늘의 다음 날)은 못 가요
      const next = !isToday && blocks.find((x) => x.start >= de && x.start <= exact && exact < endOf(x, now));
      if (next) void openNextDay(next);
      return;
    }
    // 지금 선 바로 아래를 누르면 지금부터 한 시간 (v0.12.78). 일정이 있는 자리면 아래에서 일정을 열어요
    const near = isToday && exact > now && !futurePlans.some((x) => x.start <= exact && exact < x.end) ? nearNow(blocks, exact, now) : null;
    if (near !== null) {
      const next = walls.reduce((m, b) => (b.start > near && b.start < m ? b.start : m), de);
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
      const rm = room(s.start) ?? [lo, recEnd];
      const hi = Math.min(de, s.end === null ? Math.max(s.start, floorStep(now)) + STEP : rm[1]) - STEP;
      const start = Math.max(rm[0], Math.min(v, hi));
      let end = s.end;
      if (end !== null && end <= start) end = Math.min(rm[1], start + STEP);
      return forceCross({ ...s, start, end });
    });
  const setEnd = (v: number) =>
    setSel((s) => {
      if (!s || s.end === null) return s;
      const rm = room(s.start) ?? [lo, recEnd];
      const end = Math.max(rm[0] + STEP, Math.min(v, rm[1]));
      return forceCross({ ...s, start: Math.min(s.start, end - STEP), end });
    });
  const wheelVal = sel ? (wheel === "end" ? selEnd : sel.start) : ds;
  // 한국은 서머타임이 없어서 0시 + 시간으로 계산해도 돼요
  const H = Math.floor((wheelVal - ds) / HOUR);
  const M = Math.round((wheelVal - ds - H * HOUR) / STEP);
  // 전날로 갈 수 있으면 00 앞에 23, 22 … 가 이어져요 (0시 앞은 음수, v1.24)
  const H0 = Math.min(0, Math.floor((((sel && room(sel.start)?.[0]) || ds) - ds) / HOUR));
  // 끝은 24 다음에 01, 02 … 로 이어져요 (다음 날, v1.20)
  const hourCount = wheel === "end" ? Math.max(24, Math.floor(((room(sel?.start ?? ds)?.[1] ?? recEnd) - ds) / HOUR) + 1) : 24;
  const hourText = (h: number) => String(h < 0 ? ((h % 24) + 24) % 24 : h < 24 || (h === 24 && !M) ? h : h - 24).padStart(2, "0");
  const toVal = (h: number, m: number) => ds + h * HOUR + m * STEP;
  const setVal = (v: number) => (wheel === "end" ? setEnd(v) : setStart(v));

  // ---- −1시간 · −5분 · +5분 · +1시간 (v1.19.106) ----
  /** 딱 그만큼 옮길 수 있을 때만 새 시각, 아니면 null (다른 기록에 걸리거나 시작 · 끝이 뒤바뀌면) */
  const nudged = (min: number): number | null => {
    if (!sel) return null;
    const v = wheelVal + min * MIN;
    const [from, hi] = room(sel.start) ?? [lo, recEnd];
    if (wheel === "end") {
      const ok = v >= sel.start + STEP && v <= hi && forceCross({ ...sel, end: v }).end === v;
      return ok ? v : null;
    }
    const last = Math.min(de, sel.end === null ? Math.max(sel.start, floorStep(now)) + STEP : sel.end) - STEP;
    return v >= from && v <= last ? v : null;
  };

  // ---- Now (v1.23.126, 탱이) ----
  /** 고른 칸의 끝을 지금(5분 내림)으로 옮길 수 있으면 그 시각. 사이에 다른 기록이 있거나 · 너무 지난 날이거나 · 이미 지금이거나 · 아직 시작 전이면 null */
  const nowEnd = (() => {
    const t = floorStep(now); // 전날 화면에서도 다음 날 낮 12시 전이면 돼요 (v1.24.129)
    if (!sel || sel.end === null || sel.end === t || t < sel.start + STEP) return null;
    const rm = room(sel.start);
    return rm && rm[1] >= t && forceCross({ ...sel, end: t }).end === t ? t : null;
  })();

  // ---- 분류 · 세부 · 비고 ----
  const cats = useMemo(() => frequentCats(blocks, now, visibleCats().map((c) => c.id)), [blocks, now, catList0]);
  const subs = sel ? subsOf(sel.cat, sel.sub) : [];
  const memoChips = useMemo(() => (sel?.cat ? catMemos(blocks, sel.cat, now, hiddenMemos) : []), [blocks, sel?.cat, now, hiddenMemos]);

  /** 알약의 x: 추천에서만 빼요. 적은 기록의 비고는 그대로 (v0.12.86). 확인창 없이 바로 (v0.12.88, 12/24 탱이) */
  const hideMemo = (m: string) => {
    if (!sel?.cat) return;
    const key = memoKey(sel.cat, m);
    update((d) => ({ ...d, hiddenMemos: [...(d.hiddenMemos ?? []).filter((k) => k !== key), key].slice(-200) }));
  };

  const toggleWheel = (k: "start" | "end") => {
    const next = wheel === k ? null : k;
    setWheel(next);
    if (next) wheelBox.show();
    else wheelBox.hold();
  };

  const patch = (p: Partial<Sel>) => setSel((s) => (s ? { ...s, ...p } : s));
  const pickCat = (id: string) => {
    setSel((s) => (s ? { ...s, cat: id, sub: s.cat === id ? s.sub : "" } : s));
    extraBox.show();
  };

  /** 저장 · 지우기가 끝나면 창을 닫고 오늘 화면에서 한마디 알려줘요 (v0.10.58, 탱이 #19) */
  const finish = (msg: string) => onClose(msg);
  const range = sel ? `${hmStart(sel.start, ds)} – ${sel.end === null ? "지금" : hmEnd(sel.end, ds)}` : "";
  /** 지금을 걸친 칸이면 지금 하는 일로 시작 + 끝 예정 */
  const isCross = !!sel && crossLo !== null && sel.end !== null && sel.start < planFrom && sel.end > recEnd;
  /** 시작한 일이면 진행 중이어도 평가할 수 있어요 (v0.12). 아직 안 온 시간이면 안 물어요 */
  const showRating = !!sel && !(isToday && sel.start >= planFrom);
  const save = async () => {
    if (!sel?.cat || taken) return;
    const name = label(sel.cat, sel.sub);
    const memo = sel.memo.trim();
    const rating = showRating ? sel.rating : undefined;
    const over = sel.overId;
    const until = sel.end;
    const id = sel.editId ?? newId();
    const rated = rating ? { rating } : {};
    /** 저장하면 기록 목록이 이렇게 돼요 (확인 창도 이걸로 미리 계산해요) */
    const apply = (bs: Block[]): Block[] => {
      const t = Date.now();
      // 전날에서 넘어온 기록 (끝만 바꿨으면 한 기록 그대로, v1.20)
      if (over) return editDay(bs, over, ds, de, withSub({ id, start: sel.start, end: sel.end, cat: sel.cat, memo, ...rated }, sel.sub), t);
      if (isCross && until !== null) {
        // 고치던 기록을 늘린 거면 그 칸(같은 id)을 시작부터 지금 하는 일로 (v0.9.47)
        if (sel.editId) return place(bs.filter((b) => b.id !== id), [withSub({ id, start: sel.start, end: null, until, cat: sel.cat, memo, ...rated }, sel.sub)], t);
        return startAt(bs, sel.cat, sel.start, t, sel.sub, memo).map((b) => (b.end === null ? { ...b, until, ...rated } : b));
      }
      // 어제 화면에서 끝을 지금 뒤로 잡았으면 바로 지금 하는 일 + 끝 예정이 되게 startDue까지 (v1.20)
      return startDue(place(bs.filter((b) => b.id !== id), [unbed(withSub({ id, start: sel.start, end: sel.end, cat: sel.cat, memo, ...rated }, sel.sub), t)], t), t);
    };

    // ---- 물어볼 것: 고친 기록의 전 → 후 · 같이 줄거나 사라지는 다른 기록 (v1.21.119) ----
    const own = sel.editId ?? over;
    const look = () => {
      const t = Date.now();
      const base = startDue(getData().blocks, t);
      const hits = hitsOf(base, apply(base), own, floorStep(t));
      const o = own ? cutAtSpots(base, spots).find((b) => b.id === own) : undefined;
      const was = o && selOf(o, ds, sel.editId ? o.start : ds);
      const rows = rowsOf([
        ...(was
          ? ([["시간", spanOf(was), range], ["분류", label(was.cat, was.sub), name], ["비고", was.memo.trim(), memo], ["평가", ratingLabel(was.rating), ratingLabel(rating)]] as [string, string, string][])
          : []),
        ...hitRows(hits)
      ]);
      return { rows, whole: !own && hits.length === 1 && !hits[0].after ? hits[0].before : null };
    };
    // 묻는 사이 다른 기기 기록이 들어와서 달라졌으면 다시 물어요
    for (let q = look(); q.rows.length; ) {
      const ok = q.whole ? await askReplace(`${spanOf(q.whole)} ${label(q.whole.cat, q.whole.sub)} 기록을 바꿀까요?`) : await askEdit(q.rows);
      if (!ok) return;
      const again = look();
      if (JSON.stringify(again.rows) === JSON.stringify(q.rows)) break;
      q = again;
    }

    // 지웠던 추천도 다시 적어 저장하면 되살아나요
    const key = memoKey(sel.cat, memo);
    update((d) => (d.hiddenMemos?.includes(key) ? { ...d, hiddenMemos: d.hiddenMemos.filter((k) => k !== key) } : d));
    setBlocks(apply);
    // 이미 하고 있던 일을 고친 거면 (평가 · 비고) "시작했어요"가 아니라 "저장했어요"
    if (!over && isCross && until !== null) return finish(editing?.end === null ? `${name} 저장했어요` : `${name} 시작했어요 · ${hmEnd(until, ds)}까지`);
    finish(`${range} ${name} 저장했어요`);
  };
  const remove = async () => {
    if (!sel?.editId) return;
    const id = sel.editId;
    const extra = [editing?.memo && "비고", editing?.rating && "평가"].filter(Boolean).join(" · ");
    const text = `${spanOf(editing ?? sel)} ${label(editing?.cat ?? sel.cat, editing ? editing.sub : sel.sub)} 기록을 지울까요?`;
    if (!(await askRemove(text, extra ? `${extra}도 같이 사라지고, 되돌릴 수 없어요` : undefined))) return;
    setBlocks((bs) => bs.filter((x) => x.id !== id));
    finish(`${range} 기록을 지웠어요`);
  };

  // 제목: 새로 적을 땐 "기록 추가", 이미 적은 기록을 누르면 "기록 수정", 진행 중인 칸을 누르면 "지금 하는 일 수정" (v0.10.58, 탱이 #17 · #18)
  const editing = sel ? blocks.find((b) => b.id === (sel.editId ?? sel.overId)) : undefined;
  const title = picked ? "일정 수정" : editing ? (editing.end === null ? "지금 하는 일 수정" : "기록 수정") : "기록 추가";

  // 짧은 칸(10 · 20분)이면 시각표 · 손잡이가 겹치지 않게 위아래로 벌려요
  const selH = sel ? yOf(selEnd) - yOf(sel.start) : 0;
  const spread = Math.max(0, (22 - selH) / 2);
  const handleOff = selH < 34 ? 17 : 9;

  const planH = pv ? yOf(pv.end) - yOf(pv.start) : 0;
  const planSpread = Math.max(0, (22 - planH) / 2);
  const planOff = planH < 34 ? 17 : 9;

  /** 기록 · 고른 칸과 겹친 분류 없는 일정 (오늘 것만) */
  const chips = futurePlans.filter((o) => {
    if (o === picked || o.plan.cat) return false;
    const from = Math.max(o.start, planFrom);
    return (!!sel && sel.start < o.end && selEnd > from) || shown.some((b) => b.start < o.end && Math.max(endOf(b, now), b.until ?? 0) > from);
  });
  /** 고른 칸 끝이 지금 선 바로 위아래면 손잡이가 "지금" 글자를 가려요 */
  const nearLine = [sel?.start, sel && selEnd, pv?.start, pv?.end].some((t) => typeof t === "number" && Math.abs(yOf(t) - yOf(now)) < 30);

  /** 시각 밑에 어느 날인지 (전날 · 오늘). 시각표가 덮는 자리면 빼요 */
  const dayTag = (t: number, text: string) =>
    [sel && yOf(sel.start) - spread, sel && yOf(selEnd) + spread, pv && yOf(pv.start) - planSpread, pv && yOf(pv.end) + planSpread].some((y) => typeof y === "number" && Math.abs(y - yOf(t) - 16) < 19) ? null : (
      <div className="absolute right-1.5 text-[11px] font-bold text-lavInk" style={{ top: yOf(t) + 8 }}>{text}</div>
    );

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
            disabled={!picked && (!sel?.cat || taken)}
            className="ml-1 h-9 rounded-full bg-peach px-3.5 text-[14px] font-bold text-peachInk disabled:opacity-40"
          >
            저장
          </button>
        </div>
      }
    >
      <h2 className="text-[22px] font-bold tracking-tight">{title}</h2>
      <Card className="flex flex-col py-1.5 pl-1.5 pr-3">
        {win[0] > top && (
          <button onClick={moreUp} className="ml-[56px] min-h-9 text-left text-[13px] text-sub">
            ▲ 더보기
          </button>
        )}
        <div className="flex gap-1 py-2.5">
          {/* 왼쪽: 시각 · 끄는 동안 시작 · 끝 시각표 */}
          <div className="relative w-[52px] shrink-0" style={{ height }} aria-hidden>
            {hours.map((t) => (
              <div key={t} className="absolute right-1.5 text-[11px] text-sub" style={{ top: yOf(t) - 7 }}>{hm(t, ds)}</div>
            ))}
            {prevOpen && dayTag(win[0], "전날")}
            {prevOpen && dayTag(ds, isToday ? "오늘" : dateShort(ds).replace(/ \(.*/, ""))}
            {/* 끝 시각표가 글자를 반쯤 덮는 자리(00:10 ~ 00:25)면 빼요 */}
            {win[1] > de && !(sel && selEnd >= de + 2 * STEP && yOf(selEnd) + spread - yOf(de) < 35) && <div className="absolute right-1.5 text-[11px] font-bold text-lavInk" style={{ top: yOf(de) + (sel && Math.abs(selEnd - de) < 2 * STEP ? 9 + spread : 8) }}>다음 날</div>}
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
            onPointerCancel={() => { if (drag.current?.mode === "plan") setPreview(drag.current.before); drag.current = null; setDrops((n) => n + 1); }}
            className={`relative isolate flex-1 select-none ${adding ? "touch-none rounded-lg outline outline-2 outline-offset-2 outline-lavStrong/50" : "touch-pan-y"}`}
            style={{ height }}
            role="group"
            aria-label={adding ? "타임라인. 끌어서 시간을 골라요" : "타임라인. 칸을 눌러 고르거나 고쳐요"}
          >
            <LogTimeline win={win} ds={ds} de={de} now={now} planFrom={planFrom} plans={[...futurePlans.filter((o) => o !== picked && !chips.includes(o)), ...nextPlans]} gaps={gaps} blocks={shown} hideNow={nearLine} />
            {sel && (
              <div
                className="pointer-events-none absolute -inset-x-0.5 rounded-[10px] border-[2.5px] border-lavStrong px-3 pt-0.5 text-[13px] font-bold"
                style={{ top: yOf(sel.start), height: Math.max(RH, yOf(selEnd) - yOf(sel.start)), background: taken ? "transparent" : sel.cat ? tint(cat(sel.cat).color) : "#F3F0FA" }}
              >
                {!taken && yOf(selEnd) - yOf(sel.start) >= 20 && (sel.cat ? label(sel.cat, sel.sub) : "")}
                <Handles off={handleOff} h={selH} />
                {nowEnd !== null && (
                  <button
                    type="button"
                    aria-label={`끝을 지금 ${hm(nowEnd, ds)}으로`}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => setEnd(nowEnd)}
                    className="pointer-events-auto absolute -right-0.5 -top-[22px] z-10 flex h-10 w-16 items-center justify-center"
                  >
                    <span className="flex h-6 items-center rounded-full bg-lavStrong px-3 text-xs font-bold text-white">Now</span>
                  </button>
                )}
              </div>
            )}
            <PlanChips win={win} planFrom={planFrom} plans={chips} />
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
                <Handles off={planOff} h={planH} prefix="plan-" />
              </div>
            )}
          </div>
        </div>
        <div ref={moreBox.ref} className="flex flex-col">
          {win[1] < lim && (
            <button onClick={() => { setWin(([a, b]) => [a, Math.min(lim, b + MORE)]); moreBox.show(); }} className="ml-[56px] min-h-9 text-left text-[13px] text-sub">
              ▼ 더보기
            </button>
          )}
        </div>
      </Card>

      {picked ? (
        <Card className="flex flex-col gap-1.5 p-3">
          <button onClick={savePlan} className="h-[50px] rounded-[14px] bg-peach text-base font-bold text-peachInk">저장</button>
          <button onClick={removePlan} className="min-h-10 text-sm text-sub">일정 삭제</button>
        </Card>
      ) : sel ? (
        <Card className="flex flex-col gap-2.5 p-3">
          <div className="grid grid-cols-2 gap-2">
            <TimeButton label={`${dayBefore(sel.start, ds)}시작`} value={hm(sel.start)} on={wheel === "start"} onClick={() => toggleWheel("start")} />
            <TimeButton
              label={`${selEnd > de ? "다음 날 " : selEnd < ds ? "전날 " : ""}끝 · ${durKo(selEnd - sel.start)}`}
              value={sel.end === null ? "지금" : hm(sel.end, ds)}
              on={wheel === "end"}
              onClick={() => {
                if (sel.end === null) patch({ end: selEnd }); // 지금 하는 일도 끝을 정할 수 있어요 (v0.9.47)
                toggleWheel("end");
              }}
            />
          </div>

          {wheel && (
            <div ref={wheelBox.ref} className="flex flex-col gap-2.5">
            <NudgeRow
              label={wheel === "end" ? "끝" : "시작"}
              can={(min) => nudged(min) !== null}
              onNudge={(min) => {
                const v = nudged(min);
                if (v !== null) setVal(v);
              }}
            />
            <WheelBox>
              <Wheel
                label={wheel === "end" ? "끝 시" : "시작 시"}
                items={Array.from({ length: hourCount - H0 }, (_, i) => hourText(i + H0))}
                index={Math.max(0, Math.min(H, hourCount - 1) - H0)}
                onChange={(i) => setVal(toVal(i + H0, M))}
              />
              <Colon />
              <Wheel
                label={wheel === "end" ? "끝 분" : "시작 분"}
                items={Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, "0"))}
                index={M}
                onChange={(m) => setVal(toVal(H, m))}
              />
            </WheelBox>
            </div>
          )}

          <div data-cats><CatGrid ids={cats} value={sel.cat} onPick={pickCat} open={allCats} onToggle={() => setAllCats(!allCats)} /></div>
          {sel.cat && (
            <div ref={extraBox.ref} className="flex flex-col gap-2.5">
              <SubChips catId={sel.cat} subs={subs} value={sel.sub} onPick={(sub) => patch({ sub })} />
              {memoChips.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="w-[30px] text-[13px] text-sub">비고</span>
                  {memoChips.map((m) => (
                    <span key={m} className={`flex min-h-8 items-stretch rounded-full text-[13px] text-lavInk ${sel.memo === m ? "bg-[#D8D0EE] font-bold" : "bg-lav"}`}>
                      <button onClick={() => { patch({ memo: sel.memo === m ? "" : m }); if (sel.memo === m) memoBox.hold(); else memoBox.show(); }} aria-pressed={sel.memo === m} className="max-w-[148px] truncate pl-3 pr-1">
                        {m}
                      </button>
                      <button type="button" aria-label={`${m} 추천 삭제`} onClick={() => hideMemo(m)} className="flex w-8 shrink-0 items-center justify-center rounded-r-full">
                        <svg aria-hidden width="8" height="8" viewBox="0 0 8 8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" className="opacity-60"><path d="M1 1l6 6M7 1L1 7" /></svg>
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="flex flex-col gap-2.5">
            <div ref={memoBox.ref}><MemoBox value={sel.memo} onChange={(memo) => patch({ memo })} /></div>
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

          <button onClick={save} disabled={!sel.cat || taken} className="h-[50px] rounded-[14px] bg-peach text-base font-bold text-peachInk disabled:opacity-50">
            {taken ? "이미 기록이 있는 시간이에요" : !sel.cat ? "분류를 골라주세요" : "저장"}
          </button>
          {sel.editId && <button onClick={remove} className="-mt-1 min-h-10 text-sm text-sub">삭제</button>}
        </Card>
      ) : (
        <Card className="px-3.5 py-[18px] text-center text-sm leading-[22px] text-sub">
          {adding ? (
            <>
              <div className="text-base font-bold text-ink">타임라인을 끌어서 골라주세요</div>
            </>
          ) : (
            <>
              <div className="text-base font-bold text-ink">{waiting ? "기록을 불러오는 중이에요" : "시간을 골라주세요"}</div>
            </>
          )}
        </Card>
      )}
    </Sheet>
    {plan && <PlanSheet target={plan} onClose={() => setPlan(null)} />}
    </>
  );
}
