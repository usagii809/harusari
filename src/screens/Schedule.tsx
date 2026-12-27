import { useMemo, useState } from "react";
import { cat } from "../lib/categories";
import { addKey, dayOfSpan, dowOf, keyKo, keyOf, keyShort, monthGrid, monthMarks, parseKey, planInfo, plansOn, spanDays, upcoming, type Occ } from "../lib/plans";
import { hm } from "../lib/time";
import { useData, useNow } from "../lib/store";
import { Card } from "../ui/parts";
import { useReveal } from "../ui/useReveal";
import PlanSheet, { type PlanTarget } from "./PlanSheet";

const DOWS = ["일", "월", "화", "수", "목", "금", "토"];

/** 종일 띠: 하루짜리는 크림, 여러 날짜리는 라벤더 */
export function AllDayBand({ o, dayKey, onClick, compact }: { o: Occ; dayKey: string; onClick?: () => void; compact?: boolean }) {
  const multi = spanDays(o.plan) > 1;
  const info = [dayOfSpan(o, dayKey), o.plan.repeat === "yearly" ? "매년" : o.plan.repeat === "weekly" ? "매주" : ""].filter(Boolean).join(" · ");
  return (
    <button
      onClick={onClick}
      className={`flex w-full min-w-0 items-center gap-2 rounded-lg px-2.5 text-left ${compact ? "min-h-8 text-[13px]" : "min-h-10 text-sm"} ${multi ? "bg-lav text-lavInk" : "bg-cream text-peachInk"}`}
    >
      <span className="shrink-0 text-xs opacity-80">종일</span>
      <span className="min-w-0 flex-1 truncate font-medium">{o.plan.title}</span>
      {info && <span className="shrink-0 text-xs opacity-80">{info}</span>}
    </button>
  );
}

const barColor = (o: Occ) =>
  o.plan.allDay ? (spanDays(o.plan) > 1 ? "#D8D0EE" : "#F4B39A") : o.plan.cat ? cat(o.plan.cat).color : "#8E7CC3";

function TimedRow({ o, onClick, label, last }: { o: Occ; onClick: () => void; label?: string; last?: boolean }) {
  return (
    <button onClick={onClick} className={`flex w-full items-center gap-3 py-2.5 text-left ${last ? "" : "border-b border-[#EFECE5]"}`}>
      <span className="w-[52px] shrink-0 text-[13px] text-sub">{label ?? hm(o.start)}</span>
      <span className="w-1 self-stretch rounded-full" style={{ background: barColor(o) }} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-medium">{o.plan.title}</span>
        <span className="block truncate text-xs text-sub">
          {[label ? (o.plan.allDay ? "종일" : hm(o.start)) : "", o.plan.started?.includes(o.startKey) ? "시작됨" : "", planInfo(o), o.plan.memo].filter(Boolean).join(" · ")}
        </span>
      </span>
    </button>
  );
}

/** initialDate: 알림(밤 10시 브리핑)을 눌러 들어오면 그 날짜(내일)를 골라둬요 */
export default function Schedule({ initialDate }: { initialDate?: string }) {
  const { plans: all } = useData();
  // 일정 창에서 만든 일정만. 예전 예약(slot)은 기록으로 옮겨지기 전에도 안 보여줘요 (v0.10.65)
  const plans = useMemo(() => all.filter((p) => !p.slot), [all]);
  const now = useNow(60_000);
  const today = keyOf(now);
  const [sel, setSel] = useState(initialDate ?? today);
  const [month, setMonth] = useState(() => { const d = new Date(initialDate ? parseKey(initialDate) : now); return { y: d.getFullYear(), m: d.getMonth() }; });
  const [sheet, setSheet] = useState<PlanTarget | null>(null);
  // 날짜를 누르면 그날 목록이 아래 탭에 가리지 않게. 누른 날짜는 계속 보이는 데까지만 (v1.20.114)
  const dayBox = useReveal<HTMLDivElement>("[data-day-on]");

  const grid = useMemo(() => monthGrid(month.y, month.m), [month]);
  const marks = useMemo(() => monthMarks(plans, grid), [plans, grid]);
  const day = useMemo(() => plansOn(plans, sel), [plans, sel]);
  // 다가오는 일정: 고른 날과 상관없이 날짜순. 오늘을 볼 때만 위 목록과 겹치는 오늘 것을 빼고 내일부터
  const next = useMemo(
    () => upcoming(plans, sel === today ? addKey(today, 1) : today, now, 60, 6),
    [plans, today, now, sel],
  );

  const thisMonth = `${month.y}-${String(month.m + 1).padStart(2, "0")}`;
  const moveMonth = (d: number) => setMonth(({ y, m }) => { const t = new Date(y, m + d, 1); return { y: t.getFullYear(), m: t.getMonth() }; });
  const goToday = () => { const d = new Date(now); setMonth({ y: d.getFullYear(), m: d.getMonth() }); setSel(today); dayBox.show(); };
  const pick = (k: string) => {
    setSel(k);
    dayBox.show();
    if (!k.startsWith(thisMonth)) setMonth({ y: Number(k.slice(0, 4)), m: Number(k.slice(5, 7)) - 1 });
  };
  const edit = (o: Occ) => setSheet({ kind: "edit", id: o.plan.id });
  const empty = day.allDay.length === 0 && day.timed.length === 0;

  return (
    <div className="flex flex-col gap-3.5 pt-6">
      <div className="flex items-center justify-between">
        <h1 className="text-[26px] font-bold tracking-tight">일정</h1>
        <button onClick={() => setSheet({ kind: "new", date: sel })} className="min-h-10 rounded-[12px] bg-peach px-3.5 text-sm font-bold text-peachInk">+ 일정</button>
      </div>

      <Card className="p-3">
        <div className="mb-1 flex items-center justify-between">
          <span className="pl-1 text-[15px] font-bold">{month.y}년 {month.m + 1}월</span>
          <span className="flex items-center">
            {(!today.startsWith(thisMonth) || sel !== today) && (
              <button onClick={goToday} className="min-h-9 px-2 text-[13px] text-accent">오늘</button>
            )}
            <button aria-label="이전 달" onClick={() => moveMonth(-1)} className="h-9 w-9 text-lg text-accent">‹</button>
            <button aria-label="다음 달" onClick={() => moveMonth(1)} className="h-9 w-9 text-lg text-accent">›</button>
          </span>
        </div>
        <div className="grid grid-cols-7 text-center">
          {DOWS.map((d) => <span key={d} className="pb-1 text-[11px] text-sub">{d}</span>)}
          {grid.map((k) => {
            const mk = marks.get(k);
            const out = !k.startsWith(thisMonth);
            const multi = mk?.allDay.some((o) => spanDays(o.plan) > 1);
            const isSel = k === sel;
            return (
              <button
                key={k}
                onClick={() => pick(k)}
                aria-pressed={isSel}
                data-day-on={isSel || undefined}
                aria-label={`${keyKo(k)}${mk ? ` · 일정 ${mk.allDay.length + mk.timed}개` : ""}`}
                className={`flex h-11 flex-col items-center justify-center gap-0.5 ${multi && !isSel ? "bg-[#F1EDFA]" : ""} ${isSel ? "rounded-lg bg-lav" : ""}`}
              >
                <span className={`text-[14px] leading-none ${k === today ? "font-bold text-accent" : out ? "text-[#B8B3A9]" : ""} ${isSel ? "font-bold" : ""}`}>
                  {Number(k.slice(8))}
                </span>
                <span className="flex h-1.5 gap-0.5">
                  {mk && mk.allDay.length > 0 && <span className="h-1.5 w-1.5 rounded-full bg-peach" />}
                  {mk && mk.timed > 0 && <span className="h-1.5 w-1.5 rounded-full bg-lavStrong" />}
                </span>
              </button>
            );
          })}
        </div>
      </Card>

      <div ref={dayBox.ref} className="flex flex-col gap-3.5">
      <div className="flex items-baseline justify-between pt-1">
        <h2 className="text-[17px] font-bold">{sel === today ? "오늘 · " : sel === addKey(today, 1) ? "내일 · " : ""}{keyKo(sel)}요일</h2>
        <button onClick={() => setSheet({ kind: "new", date: sel })} className="min-h-11 text-sm font-medium text-accent">+ 일정 추가</button>
      </div>
      <Card className="flex flex-col gap-1.5 px-3.5 py-2">
        {empty && <div className="py-5 text-center text-sm text-sub">{sel === today ? "오늘은" : sel === addKey(today, 1) ? "내일은" : "이날은"} 일정이 없어요</div>}
        {day.allDay.map((o) => <AllDayBand key={o.plan.id} o={o} dayKey={sel} onClick={() => edit(o)} />)}
        {day.timed.length > 0 && (
          <div>
            {day.timed.map((o, i) => <TimedRow key={o.plan.id} o={o} onClick={() => edit(o)} last={i === day.timed.length - 1} />)}
          </div>
        )}
      </Card>
      </div>

      {next.length > 0 && (
        <>
          <h2 className="pt-1 text-[17px] font-bold">다가오는 일정</h2>
          <Card className="px-3.5 py-1.5">
            {next.map((o, i) => (
              <TimedRow
                key={`${o.plan.id}@${o.startKey}`}
                o={o}
                onClick={() => edit(o)}
                label={`${keyShort(o.startKey)} ${dowOf(o.startKey)}`}
                last={i === next.length - 1}
              />
            ))}
          </Card>
        </>
      )}

      {sheet && <PlanSheet target={sheet} onClose={() => setSheet(null)} />}
    </div>
  );
}
