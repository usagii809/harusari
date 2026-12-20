import { useState } from "react";
import { cat, visibleCats } from "../lib/categories";
import { goalProgress } from "../lib/blocks";
import { update, useData, useNow } from "../lib/store";
import type { Goal } from "../lib/types";
import { Card, Dot, Seg, Sheet } from "../ui/parts";

export const goalRule = (g: Goal) =>
  g.kind === "day" ? `하루 ${g.minutes}분` : g.kind === "weekMinutes" ? `주 ${Math.round((g.minutes ?? 0) / 60)}시간` : `주 ${g.count}일`;
export const goalTitle = (g: Goal) => `${cat(g.cat).name} · ${goalRule(g)}`;

const DAYS = ["월", "화", "수", "목", "금", "토", "일"];

export default function Goals() {
  const { blocks, goals } = useData();
  const now = useNow(60_000);
  const todayIdx = (new Date(now).getDay() + 6) % 7;
  // null = 닫힘, "new" = 새 목표, 그 밖 = 고칠 목표 id
  const [edit, setEdit] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-3.5 pt-6">
      <div className="flex items-center justify-between">
        <h1 className="text-[26px] font-bold tracking-tight">목표</h1>
        <button onClick={() => setEdit("new")} className="min-h-11 rounded-[10px] bg-lav px-3.5 text-sm font-medium">+ 새 목표</button>
      </div>
      <p className="text-sm leading-relaxed text-sub">기록한 분류로 자동으로 채워져요. 카드를 누르면 고칠 수 있어요.</p>
      {goals.length === 0 && (
        <Card className="p-4 text-sm leading-relaxed text-sub">아직 목표가 없어요. 독서 하루 30분처럼 하나 만들어 보세요.</Card>
      )}
      {goals.map((g) => {
        const p = goalProgress(g, blocks, now);
        const shown = p.unit === "count" ? `${p.done}/${p.target}` : g.kind === "weekMinutes" ? `${Math.floor(p.done / 60)}:${String(p.done % 60).padStart(2, "0")}` : `${p.done}분`;
        return (
          <button key={g.id} onClick={() => setEdit(g.id)} className="text-left" aria-label={`${goalTitle(g)} 고치기`}>
            <Card className="flex flex-col gap-3 p-4">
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
          </button>
        );
      })}
      {edit && <GoalSheet goal={goals.find((g) => g.id === edit)} onClose={() => setEdit(null)} />}
    </div>
  );
}

type Kind = Goal["kind"];
const KINDS: { id: Kind; label: string }[] = [
  { id: "day", label: "하루 몇 분" },
  { id: "weekMinutes", label: "주 몇 시간" },
  { id: "weekCount", label: "주 며칠" }
];
/** 종류마다 고르는 값: 하루 분(10분씩) · 주 시간(1시간씩) · 주 며칠 */
const RANGE: Record<Kind, { min: number; max: number; step: number; unit: string; def: number }> = {
  day: { min: 10, max: 600, step: 10, unit: "분", def: 30 },
  weekMinutes: { min: 1, max: 60, step: 1, unit: "시간", def: 5 },
  weekCount: { min: 1, max: 7, step: 1, unit: "일", def: 3 }
};
const valueOf = (g: Goal): number =>
  g.kind === "day" ? g.minutes ?? 30 : g.kind === "weekMinutes" ? Math.max(1, Math.round((g.minutes ?? 300) / 60)) : g.count ?? 3;

/** 목표 추가 · 고치기 (v0.7.0). 분류는 분류 관리에서 보이는 것 중에 골라요 */
function GoalSheet({ goal, onClose }: { goal?: Goal; onClose: () => void }) {
  const choices = visibleCats();
  const first = choices.find((c) => c.id === "read")?.id ?? choices[0]?.id ?? "read";
  const [catId, setCatId] = useState(goal?.cat ?? first);
  const [kind, setKind] = useState<Kind>(goal?.kind ?? "day");
  const [val, setVal] = useState(goal ? valueOf(goal) : RANGE.day.def);
  const r = RANGE[kind];
  // 숨긴 분류에 걸린 목표를 고칠 때도 그 분류가 보이게
  const list = goal && !choices.some((c) => c.id === goal.cat) ? [...choices, cat(goal.cat)] : choices;

  const changeKind = (k: Kind) => {
    setKind(k);
    if (k === kind) return;
    // 같은 뜻으로 옮겨요: 하루 30분 → 주 4시간(30×7≈3.5) 같은 계산은 헷갈려서 기본값으로
    setVal(goal && goal.kind === k ? valueOf(goal) : RANGE[k].def);
  };
  const clamp = (v: number) => Math.max(r.min, Math.min(r.max, v));
  const built = (): Goal => {
    const id = goal?.id ?? `g-${Date.now().toString(36)}`;
    if (kind === "day") return { id, cat: catId, kind, minutes: val };
    if (kind === "weekMinutes") return { id, cat: catId, kind, minutes: val * 60 };
    return { id, cat: catId, kind, count: val };
  };
  const save = () => {
    const g = built();
    update((d) => ({ ...d, goals: goal ? d.goals.map((x) => (x.id === g.id ? g : x)) : [...d.goals, g] }));
    onClose();
  };
  const remove = () => {
    if (!goal || !confirm(`${goalTitle(goal)} 목표를 지울까요?`)) return;
    update((d) => ({ ...d, goals: d.goals.filter((x) => x.id !== goal.id) }));
    onClose();
  };
  const preview = goalTitle(built());

  return (
    <Sheet title={goal ? "목표 고치기" : "새 목표"} onClose={onClose}>
      <h1 className="text-2xl font-bold tracking-tight">{goal ? "목표 고치기" : "새 목표"}</h1>

      <div className="flex flex-col gap-2">
        <div className="text-sm font-medium">어떤 분류로 채울까요?</div>
        <div className="grid grid-cols-4 gap-2">
          {list.map((c) => (
            <button
              key={c.id}
              onClick={() => setCatId(c.id)}
              aria-pressed={catId === c.id}
              className={`flex h-11 items-center justify-center gap-1.5 rounded-[10px] bg-white text-sm ${catId === c.id ? "border-2 border-lavStrong font-bold" : "border border-line"}`}
            >
              <Dot id={c.id} /><span className="truncate">{c.name}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <div className="text-sm font-medium">어떻게 셀까요?</div>
        <Seg label="목표 종류" value={kind} options={KINDS} onChange={changeKind} />
        <p className="text-xs leading-relaxed text-sub">
          {kind === "day" ? "그날 기록한 시간이 목표를 넘으면 채워져요." : kind === "weekMinutes" ? "월요일부터 일요일까지 기록한 시간을 더해요." : "이번 주에 그 분류를 조금이라도 기록한 날 수를 세요."}
        </p>
      </div>

      <div className="flex items-center justify-between rounded-2xl bg-white p-3">
        <button onClick={() => setVal(clamp(val - r.step))} disabled={val <= r.min} aria-label="줄이기" className="h-11 w-11 rounded-[10px] bg-[#F1EEE8] text-xl disabled:opacity-40">−</button>
        <span className="text-[22px] font-bold" aria-live="polite">
          {kind === "day" ? "하루 " : "주 "}{val}{r.unit}
        </span>
        <button onClick={() => setVal(clamp(val + r.step))} disabled={val >= r.max} aria-label="늘리기" className="h-11 w-11 rounded-[10px] bg-[#F1EEE8] text-xl disabled:opacity-40">+</button>
      </div>

      <div className="mt-auto flex flex-col gap-2 pb-2 pt-2">
        <button onClick={save} className="h-[54px] rounded-[14px] bg-peach text-base font-bold text-peachInk">{preview} 저장</button>
        {goal && <button onClick={remove} className="min-h-11 text-sm text-sub">이 목표 지우기</button>}
      </div>
    </Sheet>
  );
}
