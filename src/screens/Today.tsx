import { useEffect, useMemo, useRef, useState } from "react";
import { visibleCats, cat, eunNeun, label, ratingLabel, subsOf } from "../lib/categories";
import { dayTimeline, frequentCats, goalProgress, running, startAt, startBase, stopRunning, switchTo } from "../lib/blocks";
import { HOUR, STEP, dateKo, dur, endOfDay, hm, startOfDay } from "../lib/time";
import { getData, setBlocks, useData, useNow } from "../lib/store";
import type { Block } from "../lib/types";
import { keyOf, planInfo, plansOn } from "../lib/plans";
import PlanSheet from "./PlanSheet";
import { AllDayBand } from "./Schedule";
import { Bar, Card, Dot } from "../ui/parts";
import { goalTitle } from "./Goals";
import type { LogTarget } from "./LogSheet";

export default function Today({ onLog }: { onLog: (t: LogTarget) => void }) {
  const { blocks, goals, plans, cats } = useData();
  const [planId, setPlanId] = useState<string | null>(null);
  const now = useNow();
  const ds = startOfDay(now);
  const left = endOfDay(now) - now;
  const passed = ((now - ds) / (endOfDay(now) - ds)) * 100;
  const cur = running(blocks);
  const quick = useMemo(() => frequentCats(blocks, now, visibleCats().map((c) => c.id).filter((c) => c !== "sleep")).slice(0, 8), [blocks, now, cats]);
  const timeline = dayTimeline(blocks, now, now);
  const todayKey = keyOf(now);
  const todayPlans = useMemo(() => plansOn(plans, todayKey), [plans, todayKey]);
  // 아직 안 끝난 오늘 시간 일정은 타임라인 끝에 "예정"으로 미리 자리를 잡아둬요
  const ahead = todayPlans.timed.filter((o) => o.end > now);

  // 시작 칩 (v0.6.0): 분류를 누르면 "언제부터 했어요?" → 지금 / 10분 전 / 30분 전 / 직접
  const [pick, setPick] = useState<string | null>(null);
  const [pickSub, setPickSub] = useState("");
  const [custom, setCustom] = useState(false);
  const [toast, setToast] = useState<{ msg: string; prev: Block[] } | null>(null);
  const toastTimer = useRef(0);
  useEffect(() => () => clearTimeout(toastTimer.current), []);
  const base = startBase(blocks, now);
  const openPick = (id: string) => {
    setPick(pick === id ? null : id);
    setPickSub("");
    setCustom(false);
    setToast(null);
  };
  const start = (t: number) => {
    if (!pick) return;
    const prev = getData().blocks;
    const before = running(prev);
    const next = startAt(prev, pick, t, pickSub);
    setPick(null);
    setCustom(false);
    if (next === prev) return;
    setBlocks(() => next);
    const name = label(pick, pickSub);
    const msg = before && t > before.start && !(before.cat === pick && (before.sub ?? "") === pickSub)
      ? `${label(before.cat, before.sub)}${eunNeun(label(before.cat, before.sub))} ${hm(t)}에 끝났어요 · ${name} ${hm(t)}부터`
      : `${name} ${hm(t)}부터 기록해요`;
    setToast({ msg, prev });
    clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 6000);
  };
  const undo = () => {
    if (!toast) return;
    setBlocks(() => toast.prev);
    setToast(null);
  };
  // "직접": 10분 단위로 3시간 전까지 (그보다 앞은 + 기록 추가에서)
  const customTimes: number[] = [];
  for (let t = base - 2 * STEP; t >= Math.max(ds, base - 3 * HOUR); t -= STEP) customTimes.push(t);

  return (
    <div className="flex flex-col gap-3.5 pt-6">
      <header className="flex flex-col gap-1.5">
        <div className="text-sm text-sub">{dateKo(now)}</div>
        <h1 className="text-[26px] font-bold tracking-tight">
          오늘 남은 시간 <span className="text-accent">{dur(left)}</span>
        </h1>
        <Bar pct={passed} color="#F4B39A" />
        {todayPlans.allDay.length > 0 && (
          <div className="flex flex-col gap-1.5 pt-1" aria-label="오늘 종일 일정">
            {todayPlans.allDay.map((o) => <AllDayBand key={o.plan.id} o={o} dayKey={todayKey} compact onClick={() => setPlanId(o.plan.id)} />)}
          </div>
        )}
      </header>

      <section className="flex flex-col gap-3.5 rounded-[18px] bg-lav p-[18px]" aria-label="지금 하는 일">
        {cur ? (
          <div className="flex items-start justify-between gap-3">
            <button className="flex min-w-0 flex-col items-start gap-1 text-left" onClick={() => onLog({ kind: "edit", id: cur.id })}>
              <span className="text-[13px] text-lavInk">지금 하는 일</span>
              <span className="flex items-center gap-2 text-2xl font-bold"><Dot id={cur.cat} size={12} />{label(cur.cat, cur.sub)}</span>
              <span className="max-w-full truncate text-[13px] text-lavInk">{cur.memo || "비고 적기"}</span>
            </button>
            <div className="shrink-0 text-right">
              <div className="text-[28px] font-bold leading-tight">{dur(now - cur.start)}</div>
              <div className="text-xs text-lavInk">{hm(cur.start)}부터</div>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-1">
            <span className="text-[13px] text-lavInk">지금 하는 일</span>
            <span className="text-xl font-bold">아래에서 골라 시작해 보세요</span>
          </div>
        )}
        <div className="flex items-center justify-between">
          <span className="text-[13px] text-lavInk">{cur ? "바꾸기" : "시작하기"}</span>
          {cur && (
            <button onClick={() => setBlocks((b) => stopRunning(b, now))} className="min-h-9 rounded-lg px-2 text-[13px] text-lavInk underline underline-offset-2">
              끝내기
            </button>
          )}
        </div>
        <div className="grid grid-cols-4 gap-2">
          {quick.map((id) => (
            <button
              key={id}
              onClick={() => openPick(id)}
              aria-pressed={pick === id}
              aria-expanded={pick === id}
              className={`flex h-11 items-center justify-center gap-1.5 rounded-[10px] bg-white text-sm ${pick === id ? "border-2 border-lavStrong font-bold" : cur?.cat === id ? "border border-lavStrong font-bold" : "border border-lavLine"}`}
            >
              <Dot id={id} />{cat(id).name}
            </button>
          ))}
        </div>

        {pick && (
          <div className="flex flex-col gap-2.5 rounded-[14px] bg-white p-3">
            <div className="flex items-center justify-between">
              <span className="text-[15px] font-bold">{cat(pick).name} · 언제부터 했어요?</span>
              <button onClick={() => setPick(null)} className="min-h-8 px-1 text-[13px] text-sub">취소</button>
            </div>
            {subsOf(pick).length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-sub">세부 · 안 골라도 돼요</span>
                {subsOf(pick).map((x) => (
                  <button
                    key={x.id}
                    onClick={() => setPickSub(pickSub === x.id ? "" : x.id)}
                    aria-pressed={pickSub === x.id}
                    className={`min-h-[30px] rounded-full px-2.5 text-[13px] ${pickSub === x.id ? "border-2 border-lavStrong bg-lav" : "border border-line bg-white"}`}
                  >
                    {x.name}
                  </button>
                ))}
              </div>
            )}
            <div className="grid grid-cols-4 gap-1.5">
              {[
                { label: "지금", t: base },
                { label: "10분 전", t: base - STEP },
                { label: "30분 전", t: base - 3 * STEP }
              ].map((w, i) => (
                <button
                  key={w.label}
                  onClick={() => start(w.t)}
                  className={`flex h-[52px] flex-col items-center justify-center gap-px rounded-[10px] border border-line ${i === 0 ? "bg-cream" : "bg-white"}`}
                >
                  <span className="text-sm font-bold">{w.label}</span>
                  <span className="text-xs text-sub">{hm(w.t)}</span>
                </button>
              ))}
              <button
                onClick={() => setCustom(!custom)}
                aria-pressed={custom}
                className={`flex h-[52px] flex-col items-center justify-center gap-px rounded-[10px] ${custom ? "border-2 border-lavStrong bg-white" : "border border-line bg-white"}`}
              >
                <span className="text-sm font-bold">직접</span>
                <span className="text-xs text-sub">고르기</span>
              </button>
            </div>
            {custom && (
              <div className="chips -mx-3 flex gap-1.5 overflow-x-auto px-3">
                {customTimes.map((t) => (
                  <button key={t} onClick={() => start(t)} className="min-h-9 shrink-0 rounded-full border border-line bg-white px-3 text-sm">{hm(t)}</button>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {toast && (
        <div role="status" className="flex items-center justify-between gap-2.5 rounded-xl bg-ink px-3.5 py-3 text-sm text-white">
          <span>{toast.msg}</span>
          <button onClick={undo} className="min-h-8 shrink-0 text-sm font-bold text-peach">되돌리기</button>
        </div>
      )}

      {goals.length > 0 && (
        <div className="grid grid-cols-2 gap-2.5">
          {goals.slice(0, 2).map((g) => {
            const p = goalProgress(g, blocks, now);
            return (
              <Card key={g.id} className="flex flex-col gap-2 p-3.5">
                <div className="text-[13px] text-sub">{goalTitle(g)}</div>
                <div className="text-xl font-bold">
                  {p.done}<span className="text-sm font-normal text-sub"> / {p.target}{p.unit === "min" ? "분" : "일"}</span>
                </div>
                <Bar pct={(p.done / Math.max(1, p.target)) * 100} color={cat(g.cat).color} />
              </Card>
            );
          })}
        </div>
      )}

      <div className="flex items-baseline justify-between pt-1">
        <h2 className="text-[17px] font-bold">오늘 타임라인</h2>
        <button onClick={() => onLog({ kind: "new" })} className="min-h-11 text-sm font-medium text-accent">+ 기록 추가</button>
      </div>
      <Card className="px-3.5 py-1.5">
        {timeline.length === 0 && <div className={`py-6 text-center text-sm text-sub ${ahead.length ? "border-b border-[#EFECE5]" : ""}`}>아직 기록이 없어요</div>}
        {timeline.map((it, i) => {
          const last = i === timeline.length - 1 && ahead.length === 0;
          const time = `${hm(it.start)}–${it.kind === "block" && it.block.end === null ? "지금" : hm(it.end, ds)}`;
          if (it.kind === "gap") {
            return (
              <button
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
          return (
            <button
              key={b.id + it.start}
              onClick={() => onLog({ kind: "edit", id: b.id })}
              className={`flex w-full items-center gap-3 py-2.5 text-left ${last ? "" : "border-b border-[#EFECE5]"}`}
            >
              <span className="w-[88px] shrink-0 text-[13px] text-sub">{time}</span>
              <span className="w-1 self-stretch rounded-full" style={{ background: cat(b.cat).color }} />
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-medium">{label(b.cat, b.sub)}</span>
                {b.memo && <span className="block truncate text-xs text-sub">{b.memo}</span>}
              </span>
              <span className="shrink-0 text-xs text-sub">{ratingLabel(b.rating)}</span>
            </button>
          );
        })}
        {ahead.map((o, i) => {
          const c = o.plan.cat;
          // 10분 전부터 끝날 때까지, 분류가 있으면 바로 "지금 하는 일"로 시작할 수 있어요
          const canStart = !!c && now >= o.start - 10 * 60_000 && cur?.cat !== c;
          return (
            <div key={o.plan.id} className={`flex items-center gap-3 py-2.5 ${i === ahead.length - 1 ? "" : "border-b border-[#EFECE5]"}`}>
              <button onClick={() => setPlanId(o.plan.id)} className="flex min-w-0 flex-1 items-center gap-3 self-stretch text-left">
                <span className="w-[88px] shrink-0 text-[13px] text-sub">{hm(o.start)}–{hm(o.end, ds)}</span>
                <span className="w-1 self-stretch rounded-full border border-dashed border-lavStrong" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-medium">{o.plan.title}</span>
                  <span className="block truncate text-xs text-sub">{planInfo(o) || "일정"}</span>
                </span>
              </button>
              {canStart ? (
                <button
                  onClick={() => setBlocks((b) => switchTo(b, c, Date.now(), o.plan.title === cat(c).name ? "" : o.plan.title))}
                  className="min-h-9 shrink-0 rounded-lg bg-lav px-3 text-[13px] font-bold text-lavInk"
                >
                  시작
                </button>
              ) : (
                <span className="shrink-0 text-xs text-lavStrong">예정</span>
              )}
            </div>
          );
        })}
      </Card>
      {planId && <PlanSheet target={{ kind: "edit", id: planId }} onClose={() => setPlanId(null)} />}
    </div>
  );
}
