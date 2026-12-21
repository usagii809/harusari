import { useState } from "react";
import { RATINGS, cat, subName } from "../lib/categories";
import { ratingTotals, subTotals, totals } from "../lib/blocks";
import { addDays, durKo, endOfDay, startOfDay, startOfWeek } from "../lib/time";
import { useData, useNow } from "../lib/store";
import { Card, Dot } from "../ui/parts";

const DAYS = ["월", "화", "수", "목", "금", "토", "일"];
type Range = "day" | "week" | "month";
const RANGES: { id: Range; label: string }[] = [
  { id: "day", label: "오늘" },
  { id: "week", label: "이번 주" },
  { id: "month", label: "월별" }
];
const MONTHS_BACK = 24;
/** 고른 기간의 [시작, 끝) (월은 1일 0시부터 다음 달 1일 0시 전까지, back = 몇 달 전) */
function rangeOf(r: Range, now: number, back: number): [number, number] {
  if (r === "day") return [startOfDay(now), endOfDay(now)];
  if (r === "week") { const s = startOfWeek(now); return [s, addDays(s, 7)]; }
  const d = new Date(now);
  return [new Date(d.getFullYear(), d.getMonth() - back, 1).getTime(), new Date(d.getFullYear(), d.getMonth() - back + 1, 1).getTime()];
}
const hours = (ms: number) => `${Math.round((ms / 3_600_000) * 10) / 10}h`;

export default function Review() {
  const { blocks } = useData();
  const now = useNow(60_000);
  const [range, setRange] = useState<Range>("day");
  /** 월별: 0 = 이번 달, 1 = 지난 달 … */
  const [back, setBack] = useState(0);
  const [from, to] = rangeOf(range, now, back);
  const monthName = `${new Date(from).getMonth() + 1}월`;
  const asked = range === "day" ? "오늘은" : range === "week" ? "이번 주는" : back === 0 ? "이번 달은" : `${monthName}은`;
  const t = [...totals(blocks, from, to, now).entries()].sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...t.map(([, v]) => v));
  const r = ratingTotals(blocks, from, to, now);
  const st = subTotals(blocks, from, to, now);
  const fmt = (v: number) => (range === "day" ? durKo(v) : hours(v));

  return (
    <div className="flex flex-col gap-3 pt-6">
      <h1 className="text-[26px] font-bold tracking-tight">돌아보기</h1>
      <div className="grid grid-cols-3 rounded-[10px] bg-[#E9E5DD] p-[3px]" role="tablist">
        {RANGES.map((k) => (
          <button key={k.id} role="tab" aria-selected={range === k.id} onClick={() => { setRange(k.id); setBack(0); }} className={`h-[38px] rounded-lg text-sm ${range === k.id ? "bg-white font-bold" : "text-sub"}`}>
            {k.label}
          </button>
        ))}
      </div>

      {range === "month" && (
        <div className="flex items-center justify-center gap-3">
          <button aria-label="이전 달" disabled={back >= MONTHS_BACK} onClick={() => setBack(back + 1)} className="h-11 w-11 text-xl text-sub disabled:opacity-30">‹</button>
          <span className="min-w-24 text-center text-[17px] font-bold">{new Date(from).getFullYear() !== new Date(now).getFullYear() ? `${new Date(from).getFullYear()}년 ` : ""}{monthName}</span>
          <button aria-label="다음 달" disabled={back <= 0} onClick={() => setBack(back - 1)} className="h-11 w-11 text-xl text-sub disabled:opacity-30">›</button>
        </div>
      )}

      {range === "week" && (
        <Card className="flex flex-col gap-2 p-4">
          <div className="text-sm font-medium">요일별</div>
          {DAYS.map((d, i) => {
            const s = addDays(from, i);
            const dt = [...totals(blocks, s, addDays(s, 1), now).entries()].filter(([c]) => c !== "sleep");
            return (
              <div key={d} className="flex items-center gap-2.5">
                <span className="w-4 text-xs text-sub">{d}</span>
                <div className="flex h-4 flex-1 gap-px overflow-hidden rounded bg-[#F1EEE8]">
                  {dt.map(([c, v]) => <div key={c} style={{ width: `${(v / (16 * 3_600_000)) * 100}%`, background: cat(c).color }} />)}
                </div>
              </div>
            );
          })}
          <div className="pt-1 text-xs text-sub">수면은 빼고 16시간 기준</div>
        </Card>
      )}

      <Card className="flex flex-col gap-2 p-4">
        <div className="text-sm font-medium">분류별 시간</div>
        {t.length === 0 && <div className="py-4 text-center text-sm text-sub">아직 기록이 없어요</div>}
        {t.map(([c, v]) => {
          // 세부를 고른 기록이 있으면 아래에 세부별로 (세부 없이 적은 시간은 "그 밖")
          const subs = [...(st.get(c) ?? new Map<string, number>()).entries()].sort((a, b) => b[1] - a[1]);
          const rest = v - subs.reduce((n, [, x]) => n + x, 0);
          return (
            <div key={c} className="flex flex-col gap-0.5">
              <div className="flex items-center gap-2.5">
                <span className="flex w-16 items-center gap-1.5 text-[13px]"><Dot id={c} />{cat(c).name}</span>
                <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-[#F1EEE8]">
                  <div className="h-full rounded-full" style={{ width: `${(v / max) * 100}%`, background: cat(c).color }} />
                </div>
                <span className="w-20 text-right text-[13px]">{fmt(v)}</span>
              </div>
              {subs.length > 0 && (
                <div className="pl-[74px] text-xs text-sub">
                  {[...subs.map(([id, x]) => `${subName(c, id)} ${fmt(x)}`), ...(rest >= 60_000 ? [`그 밖 ${fmt(rest)}`] : [])].join(" · ")}
                </div>
              )}
            </div>
          );
        })}
      </Card>

      <Card className="flex flex-col gap-2 p-4">
        <div className="text-sm font-medium">{asked} 어땠나요?</div>
        <div className="grid grid-cols-4 gap-2 text-center">
          {RATINGS.map((x) => (
            <div key={x.id}>
              <div className="text-xl font-bold">{hours(r.get(x.id) ?? 0)}</div>
              <div className="text-xs text-sub">{x.label}</div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
