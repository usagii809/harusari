import { useMemo, useState, type ReactNode } from "react";
import { cat as catOf, visibleCats } from "../lib/categories";
import { frequentCats, newId } from "../lib/blocks";
import { REPEATS, diffDays, hitsBlock, isKey, isTime, parseKey } from "../lib/plans";
import { setPlans, useData, useNow } from "../lib/store";
import { dateShort } from "../lib/time";
import type { Plan, Repeat } from "../lib/types";
import { Card, Dot, Sheet, Switch } from "../ui/parts";
import { Wheel } from "../ui/Wheel";

export type PlanTarget = { kind: "new"; date: string } | { kind: "edit"; id: string };

const LENGTHS = [30, 60, 90, 120, 180];
const lenKo = (m: number) => (m < 60 ? `${m}분` : m % 60 ? `${Math.floor(m / 60)}시간 ${m % 60}분` : `${m / 60}시간`);

const pad = (n: number) => String(n).padStart(2, "0");
const HOURS = Array.from({ length: 24 }, (_, i) => pad(i));
const MINS = Array.from({ length: 60 }, (_, i) => pad(i));
const DAY_MIN = 24 * 60;
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const dateKo = (key: string) => (isKey(key) ? dateShort(parseKey(key)) : "고르기");

const row = "relative flex min-h-[52px] items-center justify-between gap-3 px-4 text-[15px]";
/**
 * 줄 전체를 덮는 투명한 칸: 글자는 우리가 한국어로 쓰고, 누르면 아이폰 고르기 창이 떠요 (v0.12.75).
 * 아이폰 date 칸은 기기 언어를 따라 "Dec 28, 2026"으로 나오고 글자가 위로 붙어서 직접 보여주지 않아요
 */
const cover = "absolute inset-0 h-full w-full min-w-0 cursor-pointer appearance-none opacity-0";

/** 이름 · 값 한 줄. children에 cover 칸을 넣으면 줄을 눌러 골라요 */
function PickRow({ label, value, children }: { label: string; value: string; children: ReactNode }) {
  return (
    <label className={`${row} focus-within:bg-[#FAF8F4]`}>
      <span>{label}</span>
      <span className="flex items-center gap-1.5 text-sub">{value}<span aria-hidden className="text-lg leading-none text-[#B9B4A9]">›</span></span>
      {children}
    </label>
  );
}

function DateRow({ label, value, min, onChange }: { label: string; value: string; min?: string; onChange: (v: string) => void }) {
  return (
    <PickRow label={label} value={dateKo(value)}>
      <input
        type="date"
        aria-label={label}
        value={value}
        min={min}
        onChange={(e) => onChange(e.target.value)}
        // 노트북 브라우저는 달력 그림을 눌러야만 열려서 직접 열어요
        onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch { /* 아이폰은 저절로 열려요 */ } }}
        className={cover}
      />
    </PickRow>
  );
}

/** 일정 추가 · 고치기 */
export default function PlanSheet({ target, onClose }: { target: PlanTarget; onClose: () => void }) {
  const { plans, blocks } = useData();
  const now = useNow(30_000);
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
  const [wheel, setWheel] = useState<"start" | "end" | null>(null);

  const startMin = toMin(time);
  const endMin = (startMin + minutes) % DAY_MIN;
  const nextDay = startMin + minutes > DAY_MIN;
  const wheelMin = wheel === "end" ? endMin : startMin;
  /** 시작을 옮기면 길이는 그대로, 끝을 옮기면 길이가 바뀌어요 (끝이 시작보다 앞이면 다음 날) */
  const setWheelMin = (v: number) => {
    if (wheel === "end") setMinutes((v - startMin + DAY_MIN) % DAY_MIN || DAY_MIN);
    else setTime(`${pad(Math.floor(v / 60))}:${pad(v % 60)}`);
  };

  // 자주 쓰는 분류부터. 처음에 골라져 있던 분류는 맨 앞 (열자마자 보이게, 누를 때는 자리가 안 바뀌어요)
  const [catIds] = useState(() => {
    const ids = frequentCats(blocks, Date.now(), visibleCats().map((c) => c.id).filter((id) => id !== "sleep"));
    return editing?.cat ? [editing.cat, ...ids.filter((id) => id !== editing.cat)] : ids;
  });

  const end = endDate && endDate > date ? endDate : date;
  const span = isKey(date) && isKey(end) ? diffDays(date, end) + 1 : 1;
  // 이미 적은 기록과 겹치면 못 넣어요 (v0.10.65). 고칠 때 시간을 그대로 두면 안 막아요 (지난 일정의 제목 · 메모는 고칠 수 있게)
  const moved = !editing || editing.allDay !== allDay || editing.date !== date || editing.time !== time || (editing.minutes ?? 60) !== minutes || editing.repeat !== repeat;
  const taken = useMemo(
    () => moved && !allDay && isKey(date) && isTime(time) && hitsBlock({ id: editing?.id ?? "", title: "", allDay, date, time, minutes, repeat, memo: "" }, blocks, now),
    [moved, allDay, date, time, minutes, repeat, editing, blocks, now]
  );
  const problem = !title.trim()
    ? "제목을 적어주세요"
    : !isKey(date)
      ? "날짜를 골라주세요"
      : !allDay && !isTime(time)
        ? "시각을 골라주세요"
        : allDay && repeat === "weekly" && span > 7
          ? "매주 반복은 7일까지만 돼요"
          : !allDay && minutes < 10
            ? "10분보다 길게 골라주세요"
          : taken
            ? "이미 기록이 있는 시간이에요"
            : "";

  const save = () => {
    if (problem) return;
    const p: Plan = {
      id: editing?.id ?? newId(),
      // 자동 시작한 회차는 그대로 (고쳐도 다시 채워지지 않게)
      ...(editing?.started ? { started: editing.started } : {}),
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
    <Sheet
      title="일정"
      heading={editing ? "일정 고치기" : "일정 추가"}
      onClose={onClose}
      right={<button onClick={save} disabled={!!problem} className="min-h-11 pl-4 text-[15px] font-bold text-accent disabled:opacity-40">저장</button>}
    >
      {/* 아이폰에서는 입력 칸이 16px로 고정돼서(index.css) 제목만 !로 키워요 */}
      <input
        aria-label="제목"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="제목"
        className="mb-1 h-14 w-full rounded-none border-b border-line bg-transparent px-1 !text-[22px] font-bold outline-none placeholder:text-[#B9B4A9] focus:border-lavStrong"
      />

      <Card className="divide-y divide-[#EFECE5] overflow-hidden">
        <div className={row}>
          <span>종일</span>
          <Switch on={allDay} onChange={() => setAllDay(!allDay)} label="종일" />
        </div>
        <DateRow
          label={allDay ? "시작 날짜" : "날짜"}
          value={date}
          onChange={(v) => { setDate(v); if (!endDate || endDate < v) setEndDate(v); }}
        />
        {allDay ? (
          <DateRow label="끝 날짜" value={end} min={date} onChange={setEndDate} />
        ) : (
          <div>
            <div className={row}>
              <span>시간</span>
              <span className="flex items-center gap-1.5">
                {(["start", "end"] as const).map((k) => (
                  <span key={k} className="flex items-center gap-1.5">
                    {k === "end" && <span aria-hidden className="text-sub">–</span>}
                    <button
                      onClick={() => setWheel(wheel === k ? null : k)}
                      aria-expanded={wheel === k}
                      aria-label={`${k === "start" ? "시작" : "끝"} ${k === "start" ? time : `${pad(Math.floor(endMin / 60))}:${pad(endMin % 60)}`}`}
                      className={`h-11 rounded-[10px] px-3 font-medium ${wheel === k ? "bg-lavStrong text-white" : "bg-lav text-ink"}`}
                    >
                      {k === "start" ? time : `${nextDay ? "다음 날 " : ""}${pad(Math.floor(endMin / 60))}:${pad(endMin % 60)}`}
                    </button>
                  </span>
                ))}
              </span>
            </div>
            {wheel && (
              <div className="flex flex-col gap-3 px-4 pb-3.5">
                <div key={wheel} className="relative flex h-[132px] justify-center gap-2">
                  <div className="pointer-events-none absolute inset-x-0 top-11 h-11 rounded-[10px] bg-lav" />
                  <Wheel label={wheel === "end" ? "끝 시" : "시작 시"} items={HOURS} index={Math.floor(wheelMin / 60)} onChange={(h) => setWheelMin(h * 60 + (wheelMin % 60))} />
                  <div className="relative flex items-center text-[22px] font-bold">:</div>
                  <Wheel label={wheel === "end" ? "끝 분" : "시작 분"} items={MINS} index={wheelMin % 60} onChange={(m) => setWheelMin(wheelMin - (wheelMin % 60) + m)} />
                </div>
                <div className="chips flex justify-between gap-1 overflow-x-auto">
                  {LENGTHS.map((m) => (
                    <button key={m} onClick={() => setMinutes(m)} aria-pressed={minutes === m} className={`min-h-9 shrink-0 whitespace-nowrap rounded-full px-2.5 text-[13px] ${minutes === m ? "bg-lavStrong font-bold text-white" : "bg-lav text-lavInk"}`}>{lenKo(m)}</button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
        <PickRow label="반복" value={REPEATS.find((r) => r.id === repeat)?.label ?? ""}>
          <select aria-label="반복" value={repeat} onChange={(e) => setRepeat(e.target.value as Repeat)} className={cover}>
            {REPEATS.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
        </PickRow>
        {!allDay && (
          <div className={row}>
            <span>10분 전 알림</span>
            <Switch on={remind} onChange={() => setRemind(!remind)} label="10분 전 알림" />
          </div>
        )}
      </Card>

      <Card className="divide-y divide-[#EFECE5] overflow-hidden">
        {!allDay && (
          <div className="flex flex-col gap-2.5 pb-3.5 pt-3.5">
            <div className="px-4 text-[15px]">분류</div>
            <div className="chips flex gap-1.5 overflow-x-auto px-4">
              {catIds.map((id) => (
                <button
                  key={id}
                  onClick={() => setCat(cat === id ? "" : id)}
                  aria-pressed={cat === id}
                  className={`flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-sm ${cat === id ? "bg-lavStrong font-bold text-white" : "bg-lav text-ink"}`}
                >
                  <Dot id={id} />{catOf(id).name}
                </button>
              ))}
            </div>
          </div>
        )}
        <label className={`${row} gap-4`}>
          <span className="shrink-0">메모</span>
          <input value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="장소 · 준비물" className="h-[52px] min-w-0 flex-1 bg-transparent text-right text-[15px] outline-none placeholder:text-[#B9B4A9]" />
        </label>
      </Card>

      <div className="mt-auto flex flex-col gap-2 pt-2 pb-2">
        <button onClick={save} disabled={!!problem} className="h-[54px] rounded-[14px] bg-peach text-base font-bold text-peachInk disabled:opacity-50">
          {problem || "저장"}
        </button>
        {editing && <button onClick={remove} className="min-h-11 text-sm text-sub">이 일정 지우기</button>}
      </div>
    </Sheet>
  );
}
