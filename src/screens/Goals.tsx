import { cat } from "../lib/categories";
import { goalProgress } from "../lib/blocks";
import { useData, useNow } from "../lib/store";
import type { Goal } from "../lib/types";
import { Card, Dot } from "../ui/parts";

export const goalRule = (g: Goal) =>
  g.kind === "day" ? `하루 ${g.minutes}분` : g.kind === "weekMinutes" ? `주 ${Math.round((g.minutes ?? 0) / 60)}시간` : `주 ${g.count}회`;
export const goalTitle = (g: Goal) => `${cat(g.cat).name} · ${goalRule(g)}`;

const DAYS = ["월", "화", "수", "목", "금", "토", "일"];

export default function Goals() {
  const { blocks, goals } = useData();
  const now = useNow(60_000);
  const todayIdx = (new Date(now).getDay() + 6) % 7;

  return (
    <div className="flex flex-col gap-3.5 pt-6">
      <h1 className="text-[26px] font-bold tracking-tight">목표</h1>
      <p className="text-sm leading-relaxed text-sub">기록한 분류로 자동으로 채워져요. 따로 체크하지 않아도 돼요.</p>
      {goals.map((g) => {
        const p = goalProgress(g, blocks, now);
        const shown = p.unit === "count" ? `${p.done}/${p.target}` : g.kind === "weekMinutes" ? `${Math.floor(p.done / 60)}:${String(p.done % 60).padStart(2, "0")}` : `${p.done}분`;
        return (
          <Card key={g.id} className="flex flex-col gap-3 p-4">
            <div className="flex items-start justify-between">
              <div className="flex flex-col gap-1">
                <span className="flex items-center gap-2 text-[17px] font-bold"><Dot id={g.cat} size={10} />{cat(g.cat).name}</span>
                <span className="text-[13px] text-sub">{goalRule(g)}</span>
              </div>
              <span className="text-xl font-bold">{shown}</span>
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {p.days.map((d, i) => (
                <div key={i} className="flex flex-col items-center gap-1">
                  <div
                    className={`h-7 w-full rounded-md ${i === todayIdx ? "border-2 border-lavStrong" : ""}`}
                    style={{ background: d ? cat(g.cat).color : "#F1EEE8" }}
                    aria-label={`${DAYS[i]}요일 ${d ? "했어요" : "안 했어요"}`}
                  />
                  <span className="text-[11px] text-sub">{DAYS[i]}</span>
                </div>
              ))}
            </div>
          </Card>
        );
      })}
      <p className="text-center text-xs text-sub">목표 추가 · 고치기는 다음 버전에서 열려요.</p>
    </div>
  );
}
