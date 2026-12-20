import { useState } from "react";
import { CATEGORIES } from "../lib/categories";
import { newId } from "../lib/blocks";
import { REPEATS, diffDays, isKey, isTime, keyKo } from "../lib/plans";
import { setPlans, useData } from "../lib/store";
import type { Plan, Repeat } from "../lib/types";
import { Card, Dot, Sheet } from "../ui/parts";

export type PlanTarget = { kind: "new"; date: string } | { kind: "edit"; id: string };

const LENGTHS = [30, 60, 90, 120, 180];
const lenKo = (m: number) => (m < 60 ? `${m}분` : m % 60 ? `${Math.floor(m / 60)}시간 ${m % 60}분` : `${m / 60}시간`);

const field = "h-[46px] w-full rounded-[10px] border border-[#D9D4C9] bg-white px-3 text-[15px] outline-none focus:border-lavStrong";

function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-1 rounded-[12px] bg-[#ECE8E0] p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => (
        <button
          key={o.id}
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={`h-10 rounded-[9px] text-sm ${value === o.id ? "bg-white font-bold" : "text-sub"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** 일정 추가 · 고치기 */
export default function PlanSheet({ target, onClose }: { target: PlanTarget; onClose: () => void }) {
  const { plans } = useData();
  const [editing] = useState(() => (target.kind === "edit" ? plans.find((p) => p.id === target.id) : undefined));
  const startDate = target.kind === "new" ? target.date : editing?.date ?? "";
  const [title, setTitle] = useState(editing?.title ?? "");
  const [allDay, setAllDay] = useState(editing?.allDay ?? false);
  const [date, setDate] = useState(startDate);
  const [endDate, setEndDate] = useState(editing?.endDate ?? startDate);
  const [time, setTime] = useState(editing?.time ?? "19:00");
  const [minutes, setMinutes] = useState(editing?.minutes ?? 60);
  const [repeat, setRepeat] = useState<Repeat>(editing?.repeat ?? "none");
  const [remind, setRemind] = useState(editing ? !!editing.remind : true);
  const [cat, setCat] = useState(editing?.cat ?? "");
  const [memo, setMemo] = useState(editing?.memo ?? "");

  const end = endDate && endDate > date ? endDate : date;
  const span = isKey(date) && isKey(end) ? diffDays(date, end) + 1 : 1;
  const problem = !title.trim()
    ? "제목을 적어주세요"
    : !isKey(date)
      ? "날짜를 골라주세요"
      : !allDay && !isTime(time)
        ? "시각을 골라주세요"
        : allDay && repeat === "weekly" && span > 7
          ? "매주 반복은 7일까지만 돼요"
          : "";

  const save = () => {
    if (problem) return;
    const p: Plan = {
      id: editing?.id ?? newId(),
      title: title.trim(),
      allDay,
      date,
      repeat,
      memo: memo.trim(),
      ...(allDay
        ? span > 1 ? { endDate: end } : {}
        : { time, minutes, ...(remind ? { remind: true } : {}), ...(cat ? { cat } : {}) })
    };
    setPlans((ps) => (editing ? ps.map((x) => (x.id === p.id ? p : x)) : [...ps, p]));
    onClose();
  };

  const remove = () => {
    if (!editing) return;
    const ask = editing.repeat === "none" ? "이 일정을 지울까요?" : "반복되는 일정이 모두 지워져요. 지울까요?";
    if (!confirm(ask)) return;
    setPlans((ps) => ps.filter((x) => x.id !== editing.id));
    onClose();
  };

  return (
    <Sheet title="일정" onClose={onClose} right={isKey(date) ? <span className="text-[15px] text-sub">{keyKo(date)}</span> : undefined}>
      <h1 className="text-[26px] font-bold tracking-tight">{editing ? "일정 고치기" : "일정 추가"}</h1>

      <div className="flex flex-col gap-2">
        <label htmlFor="plan-title" className="text-sm font-medium">제목</label>
        <input id="plan-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="예) 와이프 생일, 저녁 예약" className={field} />
      </div>

      <Seg
        label="일정 종류"
        value={allDay ? "allDay" : "timed"}
        options={[{ id: "timed", label: "시간 일정" }, { id: "allDay", label: "종일" }]}
        onChange={(v) => setAllDay(v === "allDay")}
      />

      <Card className="flex flex-col gap-3 p-3.5">
        {allDay ? (
          <>
            <div className="grid grid-cols-2 gap-2">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="plan-date" className="text-[13px] text-sub">시작 날짜</label>
                <input id="plan-date" type="date" value={date} onChange={(e) => { setDate(e.target.value); if (!endDate || endDate < e.target.value) setEndDate(e.target.value); }} className={field} />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="plan-end" className="text-[13px] text-sub">끝 날짜</label>
                <input id="plan-end" type="date" min={date} value={end} onChange={(e) => setEndDate(e.target.value)} className={field} />
              </div>
            </div>
            <p className="text-xs leading-relaxed text-sub">{span > 1 ? `${span}일 동안 ` : ""}날짜 위에 띠로만 보이고, 타임라인 칸은 차지하지 않아요.</p>
          </>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="plan-date" className="text-[13px] text-sub">날짜</label>
                <input id="plan-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className={field} />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="plan-time" className="text-[13px] text-sub">시작</label>
                <input id="plan-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} className={field} />
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[13px] text-sub">얼마나</span>
                <span className="flex items-center gap-2">
                  <button aria-label="10분 줄이기" disabled={minutes <= 10} onClick={() => setMinutes(minutes - 10)} className="h-9 w-9 rounded-lg border border-line disabled:opacity-30">−</button>
                  <span className="w-[76px] text-center text-sm font-medium">{lenKo(minutes)}</span>
                  <button aria-label="10분 늘리기" disabled={minutes >= 24 * 60} onClick={() => setMinutes(minutes + 10)} className="h-9 w-9 rounded-lg border border-line disabled:opacity-30">+</button>
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {LENGTHS.map((m) => (
                  <button key={m} onClick={() => setMinutes(m)} aria-pressed={minutes === m} className={`min-h-8 rounded-full px-3 text-[13px] ${minutes === m ? "bg-lavStrong font-bold text-white" : "bg-lav text-lavInk"}`}>{lenKo(m)}</button>
                ))}
              </div>
            </div>
            <label className="flex min-h-11 items-center justify-between border-t border-[#EFECE5] pt-2 text-[15px]">
              <span>10분 전 알림</span>
              <input type="checkbox" checked={remind} onChange={(e) => setRemind(e.target.checked)} className="h-5 w-5 accent-[#8E7CC3]" />
            </label>
          </>
        )}
      </Card>

      <div className="flex flex-col gap-2">
        <div className="text-sm font-medium">반복</div>
        <Seg label="반복" value={repeat} options={REPEATS} onChange={setRepeat} />
        {repeat === "yearly" && <p className="text-xs text-sub">생일처럼 해마다 같은 날짜에 보여요.</p>}
      </div>

      {!allDay && (
        <div className="flex flex-col gap-2">
          <div className="text-sm font-medium">분류 <span className="font-normal text-sub">· 안 골라도 돼요</span></div>
          <p className="-mt-1 text-xs leading-relaxed text-sub">고르면 일정 시간에 오늘 화면에서 바로 "지금 하는 일"로 시작할 수 있어요.</p>
          <div className="grid grid-cols-4 gap-2">
            {CATEGORIES.filter((c) => c.id !== "sleep").map((c) => (
              <button
                key={c.id}
                onClick={() => setCat(cat === c.id ? "" : c.id)}
                aria-pressed={cat === c.id}
                className={`flex h-11 items-center justify-center gap-1.5 rounded-[10px] bg-white text-sm ${cat === c.id ? "border-2 border-lavStrong font-bold" : "border border-line"}`}
              >
                <Dot id={c.id} />{c.name}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <label htmlFor="plan-memo" className="text-sm font-medium">메모</label>
        <input id="plan-memo" value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="예) 장소 · 준비물" className={field} />
      </div>

      <div className="mt-auto flex flex-col gap-2 pt-2 pb-2">
        <button onClick={save} disabled={!!problem} className="h-[54px] rounded-[14px] bg-peach text-base font-bold text-peachInk disabled:opacity-50">
          {problem || "저장"}
        </button>
        {editing && <button onClick={remove} className="min-h-11 text-sm text-sub">이 일정 지우기</button>}
      </div>
    </Sheet>
  );
}
