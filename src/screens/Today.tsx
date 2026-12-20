import { useMemo, useState } from "react";
import { CATEGORIES, cat, ratingLabel } from "../lib/categories";
import { dayTimeline, frequentCats, goalProgress, running, stopRunning, switchTo } from "../lib/blocks";
import { dateKo, dur, endOfDay, hm, startOfDay } from "../lib/time";
import { setBlocks, useData, useNow } from "../lib/store";
import { keyOf, planInfo, plansOn } from "../lib/plans";
import PlanSheet from "./PlanSheet";
import { AllDayBand } from "./Schedule";
import { Bar, Card, Dot } from "../ui/parts";
import { goalTitle } from "./Goals";
import type { LogTarget } from "./LogSheet";

export default function Today({ onLog }: { onLog: (t: LogTarget) => void }) {
  const { blocks, goals, plans } = useData();
  const [planId, setPlanId] = useState<string | null>(null);
  const now = useNow();
  const ds = startOfDay(now);
  const left = endOfDay(now) - now;
  const passed = ((now - ds) / (endOfDay(now) - ds)) * 100;
  const cur = running(blocks);
  const quick = useMemo(() => frequentCats(blocks, now, CATEGORIES.map((c) => c.id).filter((c) => c !== "sleep")).slice(0, 8), [blocks, now]);
  const timeline = dayTimeline(blocks, now, now);
  const todayKey = keyOf(now);
  const todayPlans = useMemo(() => plansOn(plans, todayKey), [plans, todayKey]);
  // 아직 안 끝난 오늘 시간 일정은 타임라인 끝에 "예정"으로 미리 자리를 잡아둬요
  const ahead = todayPlans.timed.filter((o) => o.end > now);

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
              <span className="flex items-center gap-2 text-2xl font-bold"><Dot id={cur.cat} size={12} />{cat(cur.cat).name}</span>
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
              onClick={() => setBlocks((b) => switchTo(b, id, Date.now()))}
              aria-pressed={cur?.cat === id}
              className={`flex h-11 items-center justify-center gap-1.5 rounded-[10px] border bg-white text-sm ${cur?.cat === id ? "border-lavStrong font-bold" : "border-lavLine"}`}
            >
              <Dot id={id} />{cat(id).name}
            </button>
          ))}
        </div>
      </section>

      {goals.length > 0 && (
        <div className="grid grid-cols-2 gap-2.5">
          {goals.slice(0, 2).map((g) => {
            const p = goalProgress(g, blocks, now);
            return (
              <Card key={g.id} className="flex flex-col gap-2 p-3.5">
                <div className="text-[13px] text-sub">{goalTitle(g)}</div>
                <div className="text-xl font-bold">
                  {p.done}<span className="text-sm font-normal text-sub"> / {p.target}{p.unit === "min" ? "분" : "회"}</span>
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
                <span className="block text-[15px] font-medium">{cat(b.cat).name}</span>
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
                  onClick={() => setBlocks((b) => switchTo(b, c, Date.now(), o.plan.title))}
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
