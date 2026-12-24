// 저절로 바뀌는 것들 (v0.10, 12/21 탱이 #6 · #8 · #9 · #21 · #33)
// - 진행 중인 칸에 끝 예정(until)이 있고 그 시각이 지났으면 그때 끝내요
// - 지금 뒤에 미리 적은 기록은 시작 시각이 되면 지금 하는 일 + 끝 예정이 돼요 (v0.10.65, blocks.ts startDue)
// - 분류가 있는 시간 일정은 시작 시각이 되면 기록이 돼요 (시작 버튼 없이)
//   하던 일은 그 시각에 끝나고, 일정 끝까지 지금 하는 일(until = 일정 끝). 끝나면 빈 시간 (탱이가 고름)
//   이미 지났으면 거슬러 채워요. 직접 적은 기록이 있으면 그게 이겨요 (빈 칸만 채워요)
//   일정은 남고 started에 그 회차를 적어둬요 (기록을 지워도 다시 안 생기게)
// - 예전 예약(slot, v0.10.57 ~ v0.10.64 빠른 입력에서 지금 뒤에 넣은 것)은 기록으로 옮기고 지워요 (v0.10.65부터는 바로 기록으로 저장)
// - 예전 "○○ 끝" 일정(v0.9.41 ~ v0.9.56, 빠른 입력에서 지금을 걸쳐 고르면 생기던 것)은 지워요.
//   아직 안 온 거면 지금 하는 일의 until로 옮겨요
// 폰 · 노트북이 둘 다 채워도 하나만 생기게 기록 id는 일정 id + 회차 날짜로 정해요.
import { close, freeIn, gapsIn, place, running, startDue } from "./blocks";
import { addKey, keyOf, occStartOn } from "./plans";
import { ceilStep, floorStep, STEP } from "./time";
import type { AppData, Block, Plan } from "./types";

/** 예전 "○○ 끝" 일정인지 */
export const isLegacyEnd = (p: Plan) =>
  !p.allDay && !p.cat && p.repeat === "none" && p.minutes === 10 && / 끝$/.test(p.title) && /^\d{2}:\d{2}부터 /.test(p.memo);

/** 그 날짜 회차의 시작 · 끝 (ms) */
function occTimes(p: Plan, key: string): [number, number] {
  const [y, m, d] = key.split("-").map(Number);
  const [h, mi] = (p.time ?? "00:00").split(":").map(Number);
  const s = new Date(y, m - 1, d, h, mi).getTime();
  return [s, s + Math.max(STEP / 60_000, p.minutes ?? 60) * 60_000];
}

export interface AutoOpts {
  /** 이 시각 전에 시작한 회차는 건드리지 않아요 (처음 켠 날의 옛 일정이 한꺼번에 채워지지 않게) */
  autoFrom: number;
  /** 분류 이름 (비고에 일정 제목이 분류 이름과 같으면 안 넣으려고) */
  catName: (id: string) => string;
}

/** 자동으로 기록이 될 회차 하나 */
interface Due { plan: Plan; key: string; start: number; end: number }

/** 지금까지 시작했는데 아직 기록으로 안 바꾼 회차들 (오늘 · 어제만, 시작 순) */
export function dueOccs(plans: Plan[], now: number, autoFrom: number): Due[] {
  const today = keyOf(now);
  const out: Due[] = [];
  for (const p of plans) {
    if (p.allDay || !p.cat || isLegacyEnd(p)) continue;
    for (const key of [addKey(today, -1), today]) {
      if (occStartOn(p, key) !== key || p.started?.includes(key)) continue;
      const [start, end] = occTimes(p, key);
      if (start > now || start < autoFrom) continue;
      out.push({ plan: p, key, start, end });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

/** 회차에서 기록을 만들 재료: 5분에 맞춘 시작 · 끝, 분류 · 비고 · 세부, 기록 id */
function parts(p: Plan, o: { key: string; start: number; end: number }, catName: (id: string) => string, blocks: Block[]) {
  const s = floorStep(o.start);
  const e = Math.max(s + STEP, ceilStep(o.end));
  const memo = p.slot ? p.memo : p.title === catName(p.cat as string) ? "" : p.title;
  // 같은 날 미룬 일정이면 앞서 만든 기록이 남아 있어서 그다음 번호부터 (덮어쓰지 않게, v0.12.91)
  const used = new Set(blocks.map((b) => b.id));
  let n = 0;
  const nextId = () => {
    while (used.has(`a${p.id}-${o.key}-${n}`)) n++;
    return `a${p.id}-${o.key}-${n++}`;
  };
  const make = (spans: [number, number][]): Block[] =>
    spans.map(([start, end]) => ({ id: nextId(), start, end, cat: p.cat as string, memo, ...(p.sub ? { sub: p.sub } : {}) }));
  return { s, e, make };
}

/** 시작한 회차 하나를 기록으로: 하던 일은 시작에 끝내고, 빈 칸만 채워요. 지금 걸친 칸은 startDue가 지금 하는 일로 바꿔요 */
export function applyOcc(blocks: Block[], o: Due, now: number, catName: (id: string) => string): Block[] {
  const { s, e, make } = parts(o.plan, o, catName, blocks);
  // 일정 시작 전에 켜둔 일은 일정이 끊어요
  const cur = running(blocks);
  const bs = cur && cur.start < s ? blocks.map((b) => (b.id === cur.id ? close(b, s) : b)) : blocks;
  // 일정 시작 뒤에 직접 바꾼 일이 이어지고 있으면 그 앞 빈 칸만 (지금 뒤를 채우면 하던 일이 끊겨요)
  const add = make(running(bs) ? gapsIn(bs, s, e, now) : freeIn(bs, s, e, now));
  return add.length ? place(bs, add, now) : bs;
}

/** 아직 시작 안 한 예전 예약을 지금 뒤 기록으로 (v0.10.65). 이미 적은 기록이 있으면 빈 곳만 */
function moveSlot(blocks: Block[], p: Plan, now: number, catName: (id: string) => string): Block[] {
  const [start, end] = occTimes(p, p.date);
  const { s, e, make } = parts(p, { key: p.date, start, end }, catName, blocks);
  const add = make(freeIn(blocks, s, e, now));
  return add.length ? place(blocks, add, now) : blocks;
}

/** 위 것들을 한 번에. 바뀐 게 없으면 같은 객체를 돌려줘요 (store.update가 그냥 넘어가게) */
export function settle(d: AppData, now: number, opts: AutoOpts): AppData {
  let blocks = d.blocks;
  let plans = d.plans;

  // 1) 예전 "○○ 끝" 일정 정리
  const legacy = plans.filter(isLegacyEnd);
  if (legacy.length) {
    const cur = running(blocks);
    for (const p of legacy) {
      const [t] = occTimes(p, p.date);
      if (cur && cur.until === undefined && t > now && t > cur.start) blocks = blocks.map((b) => (b.id === cur.id ? { ...b, until: t } : b));
    }
    plans = plans.filter((p) => !isLegacyEnd(p));
  }

  // 2) 예전 예약 중 아직 안 온 것 → 지금 뒤 기록으로
  const early = plans.filter((p) => p.slot && p.cat && !p.allDay && occTimes(p, p.date)[0] > now);
  if (early.length) {
    for (const p of early) blocks = moveSlot(blocks, p, now, opts.catName);
    plans = plans.filter((p) => !early.includes(p));
  }

  // 3) 시작한 일정을 시각 순으로 (그 시각까지 먼저 정리하고) → 4) 지금에 맞춰 정리
  const due = dueOccs(plans, now, opts.autoFrom);
  if (due.length) {
    const done = new Map<string, string[]>();
    for (const o of due) {
      blocks = startDue(blocks, o.start);
      blocks = applyOcc(blocks, o, now, opts.catName);
      done.set(o.plan.id, [...(done.get(o.plan.id) ?? []), o.key]);
    }
    plans = plans
      .filter((p) => !(p.slot && done.has(p.id)))
      .map((p) => (done.has(p.id) ? { ...p, started: [...(p.started ?? []), ...(done.get(p.id) as string[])].slice(-20) } : p));
  }
  blocks = startDue(blocks, now);

  if (blocks === d.blocks && plans === d.plans) return d;
  return { ...d, blocks, plans };
}
