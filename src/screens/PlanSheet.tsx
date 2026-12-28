import { useMemo, useState, type ReactNode } from "react";
import { label, subsOf, visibleCats } from "../lib/categories";
import { rowsOf } from "../lib/diff";
import { frequentCats, newId } from "../lib/blocks";
import { REPEATS, diffDays, hitsBlock, isKey, isTime, parseKey, startedAfterEdit } from "../lib/plans";
import { setPlans, useData, useNow } from "../lib/store";
import { dateShort } from "../lib/time";
import type { Plan, Repeat } from "../lib/types";
import { CatGrid, Colon, NudgeRow, SubChips, TimeButton, WheelBox } from "../ui/entry";
import { askEdit, askRemove } from "../ui/Confirm";
import { Card, Sheet, Switch } from "../ui/parts";
import { MemoBox } from "../ui/MemoBox";
import { useReveal } from "../ui/useReveal";
import { Wheel } from "../ui/Wheel";

export type PlanTarget = { kind: "new"; date: string } | { kind: "edit"; id: string; at?: Pick<Plan, "time" | "minutes"> }; // at: 빠른 입력에서 옮기던 시각 (아직 저장 안 됨)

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

export function DateRow({ label, value, min, onChange }: { label: string; value: string; min?: string; onChange: (v: string) => void }) {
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

/** 확인 창의 "전 → 후"에 쓰는 글자 */
const daysOf = (p: Plan) => (p.allDay && p.endDate && p.endDate > p.date ? `${dateKo(p.date)} ~ ${dateKo(p.endDate)}` : dateKo(p.date));
const timeOf = (p: Plan) => {
  if (p.allDay) return "종일";
  const m = toMin(p.time ?? "00:00") + (p.minutes ?? 60);
  const e = m % DAY_MIN;
  return `${p.time} – ${m > DAY_MIN ? "다음 날 " : ""}${m === DAY_MIN ? "24:00" : `${pad(Math.floor(e / 60))}:${pad(e % 60)}`}`;
};
const onOff = (v?: boolean) => (v ? "켜짐" : "꺼짐");
const repeatOf = (p: Plan) => REPEATS.find((r) => r.id === p.repeat)?.label ?? "";
const changes = (a: Plan, b: Plan) =>
  rowsOf([
    ["제목", a.title, b.title],
    ["날짜", daysOf(a), daysOf(b)],
    ["시간", timeOf(a), timeOf(b)],
    ["반복", repeatOf(a), repeatOf(b)],
    ["10분 전 알림", onOff(a.remind), onOff(b.remind)],
    ["분류", a.cat ? label(a.cat, a.sub) : "", b.cat ? label(b.cat, b.sub) : ""],
    ["메모", (a.memo ?? "").trim(), b.memo]
  ]);

/** 일정 추가 · 고치기 */
export default function PlanSheet({ target, onClose }: { target: PlanTarget; onClose: () => void }) {
  const { plans, blocks } = useData();
  const now = useNow(30_000);
  const [editing] = useState(() => (target.kind === "edit" ? plans.find((p) => p.id === target.id) : undefined));
  const startDate = target.kind === "new" ? target.date : editing?.date ?? "";
  const at = target.kind === "edit" ? target.at : undefined;
  const [title, setTitle] = useState(editing?.title ?? "");
  const [allDay, setAllDay] = useState(editing?.allDay ?? false);
  const [date, setDate] = useState(startDate);
  const [endDate, setEndDate] = useState(editing?.endDate ?? startDate);
  const [time, setTime] = useState(at?.time ?? editing?.time ?? "19:00");
  const [minutes, setMinutes] = useState(at?.minutes ?? editing?.minutes ?? 60);
  const [repeat, setRepeat] = useState<Repeat>(editing?.repeat ?? "none");
  const [remind, setRemind] = useState(editing ? !!editing.remind : true);
  const [cat, setCat] = useState(editing?.cat ?? "");
  const [sub, setSub] = useState(editing?.sub ?? "");
  const [allCats, setAllCats] = useState(false);
  const [memo, setMemo] = useState(editing?.memo ?? "");
  const [wheel, setWheel] = useState<"start" | "end" | null>(null);
  // 새로 나온 칸이 가리면 그만큼만 내려가요 (v1.20.114)
  const wheelBox = useReveal<HTMLDivElement>();
  const subBox = useReveal<HTMLDivElement>();
  const endBox = useReveal<HTMLDivElement>();
  const toggleWheel = (k: "start" | "end") => {
    const next = wheel === k ? null : k;
    setWheel(next);
    if (next) wheelBox.show();
    else wheelBox.hold();
  };

  const startMin = toMin(time);
  const endMin = (startMin + minutes) % DAY_MIN;
  const nextDay = startMin + minutes > DAY_MIN;
  const wheelMin = wheel === "end" ? endMin : startMin;
  /** 시작을 옮기면 길이는 그대로, 끝을 옮기면 길이가 바뀌어요 (끝이 시작보다 앞이면 다음 날) */
  const setWheelMin = (v: number) => {
    if (wheel === "end") setMinutes((v - startMin + DAY_MIN) % DAY_MIN || DAY_MIN);
    else setTime(`${pad(Math.floor(v / 60))}:${pad(v % 60)}`);
  };

  /** 버튼으로 옮길 수 있는지: 시작은 그날 안, 끝은 5분 ~ 24시간 (v1.19.106) */
  const canNudge = (min: number) => {
    const v = (wheel === "end" ? minutes : startMin) + min;
    return wheel === "end" ? v >= 5 && v <= DAY_MIN : v >= 0 && v < DAY_MIN;
  };
  const nudge = (min: number) => {
    if (!canNudge(min)) return;
    if (wheel === "end") setMinutes(minutes + min);
    else setWheelMin(startMin + min);
  };

  // 분류: 자주 쓰는 순서로 7개 + 더 보기 (빠른 입력과 같게). 숨긴 분류도 골라져 있으면 보여요
  const [catIds] = useState(() => {
    const ids = frequentCats(blocks, Date.now(), visibleCats().map((c) => c.id).filter((id) => id !== "sleep"));
    return editing?.cat && !ids.includes(editing.cat) ? [...ids, editing.cat] : ids;
  });
  const subs = cat ? subsOf(cat, sub) : [];
  const pickCat = (id: string) => {
    setCat(cat === id ? "" : id);
    setSub("");
    if (cat === id) subBox.hold();
    else subBox.show();
  };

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

  const save = async () => {
    if (problem) return;
    const base: Plan = {
      id: editing?.id ?? newId(),
      title: title.trim(),
      allDay,
      date,
      repeat,
      memo: memo.trim(),
      ...(allDay
        ? span > 1 ? { endDate: end } : {}
        : { time, minutes, ...(remind ? { remind: true } : {}), ...(cat ? { cat, ...(sub ? { sub } : {}) } : {}) })
    };
    if (editing) {
      const rows = changes(editing, base);
      if (!(await askEdit(rows, rows.length && editing.repeat !== "none" ? "반복되는 일정이 모두 바뀌어요" : undefined))) return;
    }
    // 자동 시작한 회차는 그대로 (고쳐도 다시 채워지지 않게). 지금 뒤로 미뤘을 때만 풀어요
    const started = startedAfterEdit(base, editing?.started, Date.now());
    const p: Plan = started ? { ...base, started } : base;
    setPlans((ps) => (editing ? ps.map((x) => (x.id === p.id ? p : x)) : [...ps, p]));
    onClose();
  };

  const remove = async () => {
    if (!editing) return;
    const all = editing.repeat !== "none";
    if (!(await askRemove(`${editing.title} 일정을 지울까요?`, all ? `${repeatOf(editing)} 반복되는 일정이 모두 사라지고, 되돌릴 수 없어요` : undefined))) return;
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
          <Switch on={allDay} onChange={() => { setAllDay(!allDay); if (allDay) endBox.hold(); else endBox.show(); }} label="종일" />
        </div>
        <DateRow
          label={allDay ? "시작 날짜" : "날짜"}
          value={date}
          onChange={(v) => { setDate(v); if (!endDate || endDate < v) setEndDate(v); }}
        />
        {allDay && <div ref={endBox.ref}><DateRow label="끝 날짜" value={end} min={date} onChange={setEndDate} /></div>}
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

      {/* 빠른 입력(LogSheet) 아래 카드와 같은 모양 · 순서 (v0.12.76, 탱이) */}
      <Card className="flex flex-col gap-2.5 p-3">
        {!allDay && (
          <>
            <div className="grid grid-cols-2 gap-2">
              <TimeButton label="시작" value={time} on={wheel === "start"} onClick={() => toggleWheel("start")} />
              <TimeButton label={`${nextDay ? "다음 날 " : ""}끝 · ${lenKo(minutes)}`} value={`${pad(Math.floor(endMin / 60))}:${pad(endMin % 60)}`} on={wheel === "end"} onClick={() => toggleWheel("end")} />
            </div>
            {wheel && (
              <div ref={wheelBox.ref} className="flex flex-col gap-2.5">
                <NudgeRow label={wheel === "end" ? "끝" : "시작"} can={canNudge} onNudge={nudge} />
                <WheelBox key={wheel}>
                  <Wheel label={wheel === "end" ? "끝 시" : "시작 시"} items={HOURS} index={Math.floor(wheelMin / 60)} onChange={(h) => setWheelMin(h * 60 + (wheelMin % 60))} />
                  <Colon />
                  <Wheel label={wheel === "end" ? "끝 분" : "시작 분"} items={MINS} index={wheelMin % 60} onChange={(m) => setWheelMin(wheelMin - (wheelMin % 60) + m)} />
                </WheelBox>
                <div className="chips flex justify-between gap-1 overflow-x-auto">
                  {LENGTHS.map((m) => (
                    <button key={m} onClick={() => setMinutes(m)} aria-pressed={minutes === m} className={`min-h-9 shrink-0 whitespace-nowrap rounded-full px-2.5 text-[13px] text-lavInk ${minutes === m ? "bg-[#D8D0EE] font-bold" : "bg-lav"}`}>{lenKo(m)}</button>
                  ))}
                </div>
              </div>
            )}
            <CatGrid ids={catIds} value={cat} onPick={pickCat} open={allCats} onToggle={() => setAllCats(!allCats)} />
            {cat && <div ref={subBox.ref}><SubChips catId={cat} subs={subs} value={sub} onPick={setSub} /></div>}
          </>
        )}
        <MemoBox label="메모" placeholder="메모" value={memo} onChange={setMemo} />
        <button onClick={save} disabled={!!problem} className="h-[52px] rounded-[14px] bg-peach text-base font-bold text-peachInk disabled:opacity-50">
          {problem || "저장하기"}
        </button>
        {editing && <button onClick={remove} className="min-h-11 text-sm text-sub">이 일정 지우기</button>}
      </Card>
    </Sheet>
  );
}
