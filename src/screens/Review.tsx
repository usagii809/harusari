import { useState } from "react";
import { RATINGS, cat, subName } from "../lib/categories";
import { ratingTotals, subTotals, totals } from "../lib/blocks";
import { addDays, durKo, endOfDay, startOfDay, startOfWeek } from "../lib/time";
import { useData, useNow } from "../lib/store";
import { Card, Dot } from "../ui/parts";

const DAYS = ["월", "화", "수", "목", "금", "토", "일"];
const hours = (ms: number) => `${Math.round((ms / 3_600_000) * 10) / 10}h`;

export default function Review() {
  const { blocks } = useData();
  const now = useNow(60_000);
  const [range, setRange] = useState<"day" | "week">("day");
  const from = range === "day" ? startOfDay(now) : startOfWeek(now);
  const to = range === "day" ? endOfDay(now) : addDays(from, 7);
  const t = [...totals(blocks, from, to, now).entries()].sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...t.map(([, v]) => v));
  const r = ratingTotals(blocks, from, to, now);
  const st = subTotals(blocks, from, to, now);
  const fmt = (v: number) => (range === "day" ? durKo(v) : hours(v));

  return (
    <div className="flex flex-col gap-3 pt-6">
      <h1 className="text-[26px] font-bold tracking-tight">돌아보기</h1>
      <div className="grid grid-cols-2 rounded-[10px] bg-[#E9E5DD] p-[3px]" role="tablist">
        {(["day", "week"] as const).map((k) => (
          <button key={k} role="tab" aria-selected={range === k} onClick={() => setRange(k)} className={`h-[38px] rounded-lg text-sm ${range === k ? "bg-white font-bold" : "text-sub"}`}>
            {k === "day" ? "오늘" : "이번 주"}
          </button>
        ))}
      </div>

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
        <div className="text-sm font-medium">이 시간은 어땠나요?</div>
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
