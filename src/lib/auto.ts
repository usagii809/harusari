// 저절로 바뀌는 것들 (v0.10, 12/21 탱이 #6 · #8 · #9 · #21 · #33)
// - 진행 중인 칸에 끝 예정(until)이 있고 그 시각이 지났으면 그때 끝내요
// - 분류가 있는 시간 일정 · 예약은 시작 시각이 되면 기록이 돼요 (시작 버튼 없이)
//   하던 일은 그 시각에 끝나고, 일정 끝까지 지금 하는 일(until = 일정 끝). 끝나면 빈 시간 (탱이가 고름)
//   이미 지났으면 거슬러 채워요. 그 시각 뒤에 직접 적은 기록이 있으면 그게 이겨요 (빈 칸만 채워요)
//   예약은 기록이 되면 지워져요. 일정은 남고 started에 그 회차를 적어둬요 (기록을 지워도 다시 안 생기게)
// - 예전 "○○ 끝" 일정(v0.9.41 ~ v0.9.56, 빠른 입력에서 지금을 걸쳐 고르면 생기던 것)은 지워요.
//   아직 안 온 거면 지금 하는 일의 until로 옮겨요
// 폰 · 노트북이 둘 다 채워도 하나만 생기게 기록 id는 일정 id + 회차 날짜로 정해요.
import { close, gapsIn, place, running } from "./blocks";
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

/** 회차 하나를 기록으로: 하던 일은 시작에 끝내고, 빈 칸만 채워요. 지금 걸쳐 있으면 마지막 칸은 지금 하는 일 + until */
export function applyOcc(blocks: Block[], o: Due, now: number, catName: (id: string) => string): Block[] {
  const s = floorStep(o.start);
  const e = Math.max(s + STEP, ceilStep(o.end));
  const p = o.plan;
  const memo = p.slot ? p.memo : p.title === catName(p.cat as string) ? "" : p.title;
  const base = { cat: p.cat as string, memo, ...(p.sub ? { sub: p.sub } : {}) };
  const id = (i: number | string) => `a${p.id}-${o.key}-${i}`;
  // 일정 시작 전에 켜둔 일은 일정이 끊어요
  const cur = running(blocks);
  let bs = cur && cur.start < s ? blocks.map((b) => (b.id === cur.id ? close(b, s) : b)) : blocks;
  const gaps = gapsIn(bs, s, e, now);
  const nowF = floorStep(now);
  const stillRunning = running(bs);
  const add: Block[] = [];
  gaps.forEach(([a, c], i) => {
    // 지금에 닿은 마지막 빈 칸은, 일정이 아직 안 끝났으면 지금 하는 일로
    if (e > now && !stillRunning && c >= nowF && i === gaps.length - 1) add.push({ id: id("r"), start: a, end: null, until: e, ...base });
    else add.push({ id: id(i), start: a, end: c, ...base });
  });
  // 일정이 지금 막 시작해서 빈 칸이 아직 없을 때 (시작 = 지금 5분 칸)
  if (!gaps.length && e > now && !stillRunning && s >= nowF) add.push({ id: id("r"), start: s, end: null, until: e, ...base });
  return add.length ? place(bs, add) : bs;
}

/** 끝 예정이 지난 지금 하는 일은 그 시각에 끝내요 */
export function endExpired(blocks: Block[], now: number): Block[] {
  const cur = running(blocks);
  if (!cur || cur.until === undefined || cur.until > now) return blocks;
  return blocks.map((b) => (b.id === cur.id ? close(b, Math.max(b.start + STEP, cur.until as number)) : b));
}

/** 위 세 가지를 한 번에. 바뀐 게 없으면 같은 객체를 돌려줘요 (store.update가 그냥 넘어가게) */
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

  // 2) 끝 예정 지난 것 → 3) 시작한 일정 · 예약 → 다시 2)
  blocks = endExpired(blocks, now);
  const due = dueOccs(plans, now, opts.autoFrom);
  if (due.length) {
    const done = new Map<string, string[]>();
    for (const o of due) {
      blocks = endExpired(blocks, o.start);
      blocks = applyOcc(blocks, o, now, opts.catName);
      done.set(o.plan.id, [...(done.get(o.plan.id) ?? []), o.key]);
    }
    plans = plans
      .filter((p) => !(p.slot && done.has(p.id)))
      .map((p) => (done.has(p.id) ? { ...p, started: [...(p.started ?? []), ...(done.get(p.id) as string[])].slice(-20) } : p));
    blocks = endExpired(blocks, now);
  }

  if (blocks === d.blocks && plans === d.plans) return d;
  return { ...d, blocks, plans };
}
