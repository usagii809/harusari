import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { cat, label, ratingLabel } from "../lib/categories";
import { dayTimeline, goalProgress, SLEEP, sleepButton, sleepGuess, sleepRange, sleptFrom, switchTo, startDue, bedAt, dropBed, undoChange, WAKE_TO, wakeUp, wokeAt, isBed, bedAhead, WAKE_FROM } from "../lib/blocks";
import { ceilStep, floorStep, addDays, dateKo, durKo, endOfDay, hm, startOfDay, STEP } from "../lib/time";
import { getData, setBlocks, useData, useNow } from "../lib/store";
import type { LogTarget } from "../lib/logOpen";
import { canDrag, keyOf, planInfo, plansOn } from "../lib/plans";
import PlanSheet from "./PlanSheet";
import DayRing from "./DayRing";
import { AllDayBand } from "./Schedule";
import { Bar, Card } from "../ui/parts";
import GoalSheet, { goalTitle } from "./GoalSheet";
import { Wheel } from "../ui/Wheel";
import { useSync } from "../lib/syncState";
import type { TodayView } from "../lib/swipe";
import type { Block } from "../lib/types";

/** 오늘 남은 시간 "1:55:32" (초까지, 1초마다 이 부분만 다시 그려요, v0.9.49) */
function Left() {
  const now = useNow(1000);
  const s = Math.max(0, Math.floor((endOfDay(now) - now) / 1000));
  const p = (n: number) => String(n).padStart(2, "0");
  return <span className="text-accent tabular-nums">{Math.floor(s / 3600)}:{p(Math.floor(s / 60) % 60)}:{p(s % 60)}</span>;
}

/** wake: 아침 8시 알림을 눌러 왔어요 (일어났어요를 대신 눌러줘요, v0.10 탱이 #32). 하고 나면 onWoke */
export default function Today({ onLog, view, peekView, onView, wake = false, onWoke }: { onLog: (t: LogTarget) => void; view: TodayView; peekView?: TodayView; onView: (v: TodayView) => void; wake?: boolean; onWoke?: () => void }) {
  const { blocks, goals, plans } = useData();
  const [planId, setPlanId] = useState<string | null>(null);
  /** 목표 창: null = 닫힘, "new" = 새 목표, 그 밖 = 고칠 목표 id */
  const [goal, setGoal] = useState<string | null>(null);
  const [pickSleep, setPickSleep] = useState(false);
  const [pickBed, setPickBed] = useState(false);
  const now = useNow();
  const today = startOfDay(now);
  // 보고 있는 날: null = 오늘 (자정이 지나면 새 오늘로 넘어가요). ‹ › 로 지난 날 기록을 볼 수 있어요 (v0.11)
  const [viewDay, setViewDay] = useState<number | null>(null);
  const day = viewDay !== null && viewDay < today ? viewDay : today;
  const past = day < today;
  const ds = day;
  const passed = ((now - today) / (endOfDay(now) - today)) * 100;
  const timeline = dayTimeline(blocks, day, now);
  const todayKey = keyOf(day);
  const todayPlans = useMemo(() => plansOn(plans, todayKey), [plans, todayKey]);
  // 아직 안 끝난 오늘 시간 일정은 기록과 시각 순으로 섞어서 (v0.10: "예정" 글자 · 시작 버튼 없이, 분류가 있으면 시간이 되면 저절로 기록이 돼요)
  // 이미 기록으로 바뀐 회차는 빼요. 같은 시각이면 기록 먼저
  const ahead = past ? [] : todayPlans.timed.filter((o) => o.end > now && !o.plan.slot && !o.plan.started?.includes(o.startKey));
  const rows = [...timeline, ...ahead.map((o) => ({ kind: "plan" as const, o, start: o.start }))].sort((a, b) => a.start - b.start);
  // 목록은 지금 줄이 가운데쯤 보이게 맞춰요 (v0.10.67). 화면을 열 때 · 목록으로 바꿀 때 · 앱을 다시 볼 때 · 지금 줄이 바뀔 때만
  // (지난 기록을 보는 중에 저절로 움직이지 않게 매 분마다는 안 해요)
  const listRef = useRef<HTMLDivElement>(null);
  const listBox = useRef<HTMLDivElement>(null);
  // 옆으로 미는 동안엔 목록 · 원형을 같이 그려요 (peekView = 옆에서 나오는 쪽, v0.12.74)
  const showList = view === "list" || peekView === "list";
  const showRing = view === "ring" || peekView === "ring";
  // 옆에서 나오는 목록은 넘어간 뒤와 같은 높이로 (화면 높이 - 위 자리 - 아래 탭 자리 7rem, 적어도 220px)
  useLayoutEffect(() => {
    const el = listBox.current;
    if (!el) return;
    el.style.height = view === "list" ? "" : `${Math.max(220, window.innerHeight - (el.parentElement!.getBoundingClientRect().top + window.scrollY) - 112)}px`;
  }, [view, showList]);
  const nowRow = past ? -1 : rows.reduce((at, r, i) => (r.start <= now ? i : at), -1);
  const nowStart = nowRow < 0 ? 0 : rows[nowRow].start;
  useLayoutEffect(() => {
    if (past) { if (listRef.current) listRef.current.scrollTop = 0; return; } // 지난 날은 맨 위부터
    const toNow = () => {
      const box = listRef.current;
      const el = box?.querySelector<HTMLElement>("[data-now]");
      if (!box || !el) return;
      const top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
      box.scrollTop = top - (box.clientHeight - el.offsetHeight) / 2;
    };
    const onShow = () => { if (!document.hidden) toNow(); };
    toNow();
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [showList, nowStart, past, day]);
  const sleepBtn = sleepButton(blocks, now);
  // 잘못 눌렀을 때: 8초 동안 "되돌리기" (잘 거예요 v0.10.63 탱이 #1, 일어났어요 v0.12.79)
  const [undo, setUndo] = useState<{ before: Block[]; after: Block[]; text: string } | null>(null);
  const undoTimer = useRef(0);
  useEffect(() => () => clearTimeout(undoTimer.current), []);
  const change = useCallback((text: string, fn: (b: Block[]) => Block[]) => {
    const before = getData().blocks;
    setBlocks(fn);
    if (getData().blocks === before) return;
    setUndo({ before, after: getData().blocks, text });
    clearTimeout(undoTimer.current);
    undoTimer.current = window.setTimeout(() => setUndo(null), 8000);
  }, []);
  const wakeNow = useCallback(() => change("기상 되돌리기", (b) => wakeUp(startDue(b, Date.now()), Date.now())), [change]);
  const onSleep = () => {
    // 화면이 잠깐 옛 상태일 수 있어서 누른 순간 기준으로 다시 봐요 (밤새 켜둔 화면 · 두 번 누르기)
    const b = sleepButton(startDue(getData().blocks, Date.now()), Date.now());
    if (b === "wake" && sleepBtn !== "sleep") wakeNow();
    else if (b === "pick") setPickSleep(true);
    else if (b === "sleep" && sleepBtn === "sleep") setPickBed(true);
  };
  // 아침 8시 알림 "일어나셨어요?"를 누르면: 수면 중이면 끝내고, 수면 기록이 없으면 잔 시각 고르기. 이미 일어났으면 그대로
  // 처음 맞추는 중엔 기다려요 (다른 기기에서 적은 수면을 모르고 또 적지 않게)
  const sync = useSync();
  const ready = sync.status !== "loading" && sync.status !== "linking";
  useEffect(() => {
    if (!wake || !ready) return;
    setViewDay(null);
    onWoke?.();
    if (new Date().getHours() >= WAKE_TO) return; // 늦게 누른 아침 알림이 낮잠 · 밤잠을 끝내지 않게
    const b = sleepButton(startDue(getData().blocks, Date.now()), Date.now());
    if (b === "wake") wakeNow();
    else if (b === "pick") setPickSleep(true);
  }, [wake, ready, onWoke, wakeNow]);

  return (
    <div className={`flex flex-col gap-3.5 pt-6 ${view === "list" ? "fit-screen" : ""}`}>
      <header className="flex flex-col gap-1.5">
        <div className="flex items-center gap-2">
          <img src="./icon-192.png" alt="" className="h-7 w-7 rounded-lg" />
          <div className="leading-tight">
            <div className="text-[15px] font-bold">하루살이</div>
            <div className="text-xs text-sub">오늘 하루가 마지막인 것처럼, 모든 순간을 알차게</div>
          </div>
        </div>
        <div className="flex items-center justify-between">
          <div className="-ml-2 flex items-center text-sm text-sub">
            <button aria-label="전날" onClick={() => setViewDay(addDays(day, -1))} className="h-11 w-9 text-lg">‹</button>
            <span>{dateKo(day)}</span>
            <button aria-label="다음 날" disabled={!past} onClick={() => { const n = addDays(day, 1); setViewDay(n >= today ? null : n); }} className="h-11 w-9 text-lg disabled:opacity-30">›</button>
          </div>
          {past && <button onClick={() => setViewDay(null)} className="min-h-11 pl-3 text-sm font-medium text-accent">오늘</button>}
        </div>
        {!past && (
          <div className="flex items-center justify-between gap-1">
            <h1 className="min-w-0 whitespace-nowrap text-[24px] font-bold tracking-tight min-[400px]:text-[26px]">
              오늘 남은 시간 <Left />
            </h1>
            {sleepBtn && (
              <button onClick={onSleep} className="min-h-9 shrink-0 whitespace-nowrap rounded-lg bg-lav px-2 text-[13px] font-bold text-lavInk">
                {sleepBtn === "sleep" ? "잘 거예요" : "일어났어요"}
              </button>
            )}
          </div>
        )}
        {!past && <Bar pct={passed} color="#F4B39A" />}
        {!past && undo && (
          <button
            onClick={() => { const snap = undo; setUndo(null); clearTimeout(undoTimer.current); setBlocks((b) => undoChange(b, snap.before, snap.after)); }}
            className="min-h-9 self-start text-[13px] font-medium text-accent"
          >
            {undo.text}
          </button>
        )}
        {todayPlans.allDay.length > 0 && (
          <div className="flex flex-col gap-1.5 pt-1" aria-label="오늘 종일 일정">
            {todayPlans.allDay.map((o) => <AllDayBand key={o.plan.id} o={o} dayKey={todayKey} compact onClick={() => setPlanId(o.plan.id)} />)}
          </div>
        )}
      </header>

      {/* 목표: 누르면 고치기 · 지우기, +로 추가 (v0.16.99, 목표 탭 대신). 셋부터는 옆으로 넘겨 봐요 */}
      {!past && (
        <div data-hscroll className="chips -mx-5 flex shrink-0 gap-2 overflow-x-auto px-5" role="group" aria-label="목표">
          {goals.map((g) => {
            const p = goalProgress(g, blocks, now);
            const [done, target] =
              p.unit === "count" ? [`${p.done}`, `${p.target}일`]
              : g.kind === "weekMinutes" ? [`${Math.floor(p.done / 60)}:${String(p.done % 60).padStart(2, "0")}`, `${Math.round(p.target / 60)}시간`]
              : [`${p.done}`, `${p.target}분`];
            return (
              <button key={g.id} onClick={() => setGoal(g.id)} aria-label={`${goalTitle(g)}, ${done} / ${target}`} className="flex min-h-[52px] min-w-[128px] flex-1 flex-col justify-center gap-2 rounded-2xl bg-white px-3.5 text-left">
                <span className="flex w-full items-baseline justify-between gap-2 whitespace-nowrap">
                  <span className="text-[13px] text-sub">{cat(g.cat).name}</span>
                  <span className="text-[15px] font-bold">{done}<span className="text-xs font-normal text-sub"> / {target}</span></span>
                </span>
                <span className="block w-full"><Bar pct={(p.done / Math.max(1, p.target)) * 100} color={cat(g.cat).color} /></span>
              </button>
            );
          })}
          <button onClick={() => setGoal("new")} aria-label="새 목표" className={`min-h-[52px] shrink-0 rounded-2xl border border-dashed border-[#B9B3A6] text-sub ${goals.length ? "w-11 text-lg" : "flex-1 text-sm"}`}>{goals.length ? "+" : "+ 목표"}</button>
        </div>
      )}

      <div className="flex items-baseline justify-between pt-1">
        <h2 className="text-[17px] font-bold">{!past ? "오늘 기록" : day === addDays(today, -1) ? "어제 기록" : "기록"}</h2>
        <div className="ml-2 mr-auto flex self-center rounded-full bg-[#EFECE5] p-0.5 text-[13px]" role="tablist">
          {(["list", "ring"] as const).map((v) => (
            <button key={v} role="tab" aria-selected={view === v} onClick={() => onView(v)} className={`min-h-7 rounded-full px-2.5 ${view === v ? "bg-white font-bold shadow-sm" : "text-sub"}`}>
              {v === "list" ? "목록" : "원형"}
            </button>
          ))}
        </div>
        <button onClick={() => onLog(past ? { kind: "new", day } : { kind: "new", next: true })} className="min-h-11 text-sm font-medium text-accent">+ 기록 추가</button>
      </div>
      <div className={`relative flex flex-col ${view === "list" ? "min-h-0 flex-[1_1_220px]" : ""}`}>
      {showRing && (
        <div key="ring" data-view={view === "ring" ? "cur" : "next"} className={view === "ring" ? "" : "absolute inset-x-0 top-0"}>
        <Card className="px-3.5">
          <DayRing
            items={timeline.filter((it) => it.kind !== "block" || !bedAhead(it.block, now))}
            ds={ds}
            now={now}
            onPick={(it) => onLog(it.kind === "block" ? { kind: "edit", id: it.block.id, ...(past ? { day } : {}) } : { kind: "range", start: it.start, end: it.end })}
          />
        </Card>
        </div>
      )}
      {/* 목록 카드는 화면에 남은 높이까지만 (fit-screen). 페이지는 안 움직이고 카드 안만 스크롤돼요. 자리가 모자라면 220px은 지켜요 */}
      {showList && (
      <div key="list" ref={listBox} data-view={view === "list" ? "cur" : "next"} className={`flex flex-col ${view === "list" ? "min-h-0 flex-1" : "absolute inset-x-0 top-0"}`}>
      <Card ref={listRef} className="min-h-0 overflow-y-auto overscroll-contain px-3.5 py-1.5">
        {timeline.length === 0 && <div className={`py-6 text-center text-sm text-sub ${rows.length ? "border-b border-[#EFECE5]" : ""}`}>아직 기록이 없어요</div>}
        {rows.map((it, i) => {
          const last = i === rows.length - 1;
          if (it.kind === "plan") {
            const o = it.o;
            const c = o.plan.cat;
            // 분류 있는 일정은 기록처럼 분류 색(연하게), 그냥 일정은 점선
            return (
              <button
                data-now={i === nowRow || undefined}
                key={`p${o.plan.id}`}
                // 끌 수 있는 일정은 타임라인에서 고른 채로, 반복 · 이미 시작한 건 일정 고치기로 (v0.12.81)
                onClick={() => (canDrag(o, ceilStep(Date.now()), endOfDay(ds)) ? onLog({ kind: "plan", id: o.plan.id }) : setPlanId(o.plan.id))}
                className={`flex w-full items-center gap-3 py-2.5 text-left ${last ? "" : "border-b border-[#EFECE5]"}`}
              >
                <span className="w-[88px] shrink-0 text-[13px] text-sub">{hm(o.start)}–{hm(o.end, ds)}</span>
                {c ? (
                  <span className="w-1 self-stretch rounded-full opacity-50" style={{ background: cat(c).color }} />
                ) : (
                  <span className="w-1 self-stretch rounded-full border border-dashed border-lavStrong" />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-medium text-[#77736B]">{o.plan.title}</span>
                  {planInfo(o) && <span className="block truncate text-xs text-sub">{planInfo(o)}</span>}
                </span>
              </button>
            );
          }
          const run = it.kind === "block" && it.block.end === null && !past;
          // 끝 예정이 있는 지금 하는 일은 그 시각까지 (v0.10)
          const time = `${hm(it.start)}–${run ? (it.block.until ? hm(it.block.until, ds) : "지금") : hm(it.end, ds)}`;
          if (it.kind === "gap") {
            return (
              <button
                data-now={i === nowRow || undefined}
                key={`g${it.start}`}
                onClick={() => onLog({ kind: "range", start: it.start, end: it.end })}
                className={`flex w-full items-center gap-3 py-2.5 text-left ${last ? "" : "border-b border-[#EFECE5]"}`}
              >
                <span className="w-[88px] shrink-0 text-[13px] text-sub">{time}</span>
                <span className="w-1 self-stretch rounded-full border border-dashed border-line" />
                <span className="flex-1 text-[15px] text-sub">빈 시간</span>
                <span className="text-[13px] font-medium text-accent">채우기</span>
              </button>
            );
          }
          const b = it.block;
          const later = it.start > now; // 지금 뒤에 미리 적은 기록은 연하게 (v0.10.65)
          return (
            <button
              data-now={i === nowRow || undefined}
              key={b.id + it.start}
              onClick={() => onLog({ kind: "edit", id: b.id, ...(past ? { day } : {}) })}
              className={`flex w-full items-center gap-3 py-2.5 text-left ${last ? "" : "border-b border-[#EFECE5]"}`}
            >
              <span className="w-[88px] shrink-0 text-[13px] text-sub">{bedAhead(b, now) ? `${hm(it.start)}부터` : time}</span>
              <span className={`w-1 self-stretch rounded-full ${later ? "opacity-50" : ""}`} style={{ background: cat(b.cat).color }} />
              <span className="min-w-0 flex-1">
                <span className={`block text-[15px] font-medium ${later ? "text-[#77736B]" : ""}`}>{label(b.cat, b.sub)}</span>
                {b.memo && <span className="block truncate text-xs text-sub">{b.memo}</span>}
              </span>
              <span className={`shrink-0 text-xs ${b.end === null && !past ? "font-bold text-accent" : "text-sub"}`}>{b.end === null ? [past ? "이어져요" : "지금", ratingLabel(b.rating)].filter(Boolean).join(" · ") : ratingLabel(b.rating)}</span>
            </button>
          );
        })}
      </Card>
      </div>
      )}
      </div>
      {pickSleep && <SleepPick onSave={(from) => change("수면 기록 되돌리기", (b) => sleptFrom(b, from, Date.now()))} onClose={() => setPickSleep(false)} />}
      {pickBed && (
        <BedPick
          onPick={(t) => {
            // 지금이면 바로 수면, 뒤면 적어두기 (그 시각이 되면 수면 중, 일어났어요까지. v1.20.115에 빠른 입력은 안 거치게)
            const n = Date.now();
            if (t <= n) change("수면 시작 되돌리기", (x) => switchTo(dropBed(x, n), SLEEP, n));
            else change("수면 기록 되돌리기", (x) => bedAt(x, t, n));
          }}
          onClose={() => setPickBed(false)}
        />
      )}
      {planId && <PlanSheet target={{ kind: "edit", id: planId }} onClose={() => setPlanId(null)} />}
      {goal !== null && <GoalSheet key={goal} goal={goals.find((g) => g.id === goal)} onClose={() => setGoal(null)} />}
    </div>
  );
}

/** 잘 거예요를 깜빡한 날 아침 "일어났어요": 몇 시에 잤는지 고르면 그때 ~ 일어난 시각을 수면으로 (v0.9.56) */
function SleepPick({ onSave, onClose }: { onSave: (from: number) => void; onClose: () => void }) {
  const { blocks } = useData();
  const now = useNow();
  const [lo, hi] = sleepRange(now);
  const times = useMemo(() => Array.from({ length: (hi - lo) / STEP + 1 }, (_, i) => lo + i * STEP), [lo, hi]);
  const [t, setT] = useState(() => sleepGuess(blocks, Date.now()));
  const idx = Math.max(0, Math.min(times.length - 1, times.indexOf(t) < 0 ? times.length - 1 : times.indexOf(t)));
  const from = times[idx];
  const end = wokeAt(blocks, from, now);
  const save = () => {
    onSave(from);
    onClose();
  };
  return (
    <div className="fixed inset-0 z-40 flex items-end bg-black/30" onClick={onClose} role="dialog" aria-modal="true" aria-label="몇 시에 주무셨어요?">
      <div className="safe-bottom mx-auto flex w-full max-w-md flex-col gap-3 rounded-t-3xl bg-ground px-5 pt-5" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-[17px] font-bold">몇 시에 주무셨어요?</h2>
        <div className="relative flex h-[132px] justify-center">
          <div className="pointer-events-none absolute inset-x-0 top-11 h-11 rounded-[10px] bg-lav" />
          <Wheel label="잔 시각" items={times.map((x) => hm(x))} index={idx} onChange={(i) => setT(times[i])} />
        </div>
        <div className="text-center text-sm text-sub">
          {hm(from)} ~ {hm(end)} · {durKo(end - from)}
        </div>
        <button onClick={save} disabled={end <= from} className="mb-3 h-[54px] rounded-[14px] bg-peach text-base font-bold text-peachInk disabled:opacity-40">저장</button>
      </div>
    </div>
  );
}

/** 잘 거예요: 몇 시에 잘지 골라요 (지금 ~ 새벽 4시 전, v0.14) */
function BedPick({ onPick, onClose }: { onPick: (t: number) => void; onClose: () => void }) {
  const { blocks } = useData();
  const now = useNow();
  const lo = floorStep(now);
  const today = startOfDay(now);
  const hi = (new Date(now).getHours() < WAKE_FROM ? today : addDays(today, 1)) + WAKE_FROM * 3_600_000 - STEP;
  const times = useMemo(() => Array.from({ length: (hi - lo) / STEP + 1 }, (_, i) => lo + i * STEP), [lo, hi]);
  // 먼저 정해둔 시각이 있으면 그것, 없으면 23:30
  const [t, setT] = useState(() => blocks.find((b) => isBed(b) && b.start > Date.now())?.start ?? today + 23.5 * 3_600_000);
  const idx = Math.max(0, times.indexOf(t));
  const at = times[idx];
  return (
    <div className="fixed inset-0 z-40 flex items-end bg-black/30" onClick={onClose} role="dialog" aria-modal="true" aria-label="언제 주무실 거예요?">
      <div className="safe-bottom mx-auto flex w-full max-w-md flex-col gap-3 rounded-t-3xl bg-ground px-5 pt-5" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-[17px] font-bold">언제 주무실 거예요?</h2>
        <div className="relative flex h-[132px] justify-center">
          <div className="pointer-events-none absolute inset-x-0 top-11 h-11 rounded-[10px] bg-lav" />
          <Wheel label="잘 시각" items={times.map((x, i) => (i === 0 ? "지금" : hm(x)))} index={idx} onChange={(i) => setT(times[i])} />
        </div>
        <button onClick={() => { onPick(idx === 0 ? Date.now() : at); onClose(); }} className="mb-3 h-[54px] rounded-[14px] bg-peach text-base font-bold text-peachInk">
          확인
        </button>
      </div>
    </div>
  );
}
