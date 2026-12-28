import { useState } from "react";
import { rowsOf } from "../../lib/diff";
import { ageIn, dateText, dayOf, daysIn, LAST_AGE, makeDate, monthOf, newId, scaleOf, whenIs, yearAt, yearOf, type Scale } from "../../lib/life";
import { removeEntry, saveEntry, useLife } from "../../lib/store";
import type { LifeEntry } from "../../lib/types";
import { askEdit, askRemove } from "../../ui/Confirm";
import { Seg, Sheet } from "../../ui/parts";
import { field, Pick, useToday } from "./lifeUi";

const SCALES: { id: Scale; label: string }[] = [{ id: "year", label: "1년" }, { id: "month", label: "한 달" }, { id: "day", label: "하루" }];
const range = (a: number, b: number) => Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i);

/** 기록 추가 · 고치기. date = 새로 적을 때 골라져 있을 때 */
export default function EntrySheet({ entry, date, onClose }: { entry?: LifeEntry; date: string; onClose: (msg?: string, date?: string) => void }) {
  const { birth } = useLife();
  const today = useToday();
  const from = entry?.date ?? date;
  const [title, setTitle] = useState(entry?.title ?? "");
  const [memo, setMemo] = useState(entry?.memo ?? "");
  const [scale, setScale] = useState<Scale>(scaleOf(from));
  const [y, setY] = useState(yearOf(from));
  // 1년 → 한 달 · 하루로 바꿀 때: 올해면 지금 달 · 오늘부터
  const near = from.slice(0, 4) === today.slice(0, 4);
  const [m, setM] = useState(from.length > 4 ? monthOf(from) : near ? monthOf(today) : 1);
  const [d, setD] = useState(from.length > 7 ? dayOf(from) : today.startsWith(from) ? dayOf(today) : 1);
  const [wish, setWish] = useState(!!entry?.wish);

  const at = makeDate(scale, y, m, d);
  const when = whenIs(at, today);
  // 앞으로의 일은 늘 하고 싶은 일. 지난 일은 했던 일이고, 못 한 하고 싶은 일만 그대로 둘 수 있어요
  const canPick = when === "now" || (when === "past" && !!entry?.wish);
  const isWish = when === "future" || (canPick && wish);

  // 태어난 해를 바꿔서 100칸 밖이 된 기록도 고칠 수 있게
  const years = [...new Set([yearOf(from), ...range(birth, yearAt(LAST_AGE, birth))])].sort((a, b) => a - b);
  const name = title.trim();
  const save = async () => {
    if (!name) return;
    const e: LifeEntry = { id: entry?.id ?? newId("e"), date: at, title: name, memo: memo.trim() };
    if (isWish) e.wish = true;
    const kind = (w?: boolean) => (w ? "하고 싶어요" : "했어요");
    if (entry && !(await askEdit(rowsOf([["언제", dateText(entry.date), dateText(at)], ["한 일인지", kind(entry.wish), kind(isWish)], ["제목", entry.title, name], ["메모", entry.memo.trim(), e.memo]])))) return;
    saveEntry(e);
    onClose("저장했어요", at);
  };
  const remove = async () => {
    if (!entry || !(await askRemove(`"${entry.title}" 기록을 지울까요?`, entry.memo ? "메모도 같이 사라지고, 되돌릴 수 없어요" : undefined))) return;
    removeEntry(entry.id);
    onClose("지웠어요");
  };
  const saveBtn = "font-bold disabled:opacity-40";

  return (
    <Sheet title={entry ? "기록 수정" : "기록 추가"} onClose={() => onClose()} right={<button onClick={save} disabled={!name} className={`min-h-11 pl-4 text-[15px] text-accent ${saveBtn}`}>저장</button>}>
      <h1 className="text-2xl font-bold tracking-tight">{entry ? "기록 수정" : "기록 추가"}</h1>
      <Seg label="기록 크기" value={scale} options={SCALES} onChange={setScale} />
      <div className="flex gap-2">
        <div className="flex-[1.7]"><Pick aria-label="해" value={y} onChange={(e) => setY(Number(e.target.value))}>{years.map((v) => <option key={v} value={v}>{v}년 · {ageIn(v, birth)}살</option>)}</Pick></div>
        {scale !== "year" && <div className="flex-1"><Pick aria-label="달" value={m} onChange={(e) => setM(Number(e.target.value))}>{range(1, 12).map((v) => <option key={v} value={v}>{v}월</option>)}</Pick></div>}
        {scale === "day" && <div className="flex-1"><Pick aria-label="날" value={Math.min(d, daysIn(y, m))} onChange={(e) => setD(Number(e.target.value))}>{range(1, daysIn(y, m)).map((v) => <option key={v} value={v}>{v}일</option>)}</Pick></div>}
      </div>
      {canPick && (
        <Seg label="한 일인지" value={wish ? "wish" : "done"} options={[{ id: "done", label: "했어요" }, { id: "wish", label: "하고 싶어요" }]} onChange={(v) => setWish(v === "wish")} />
      )}
      <input className={field} aria-label="제목" placeholder={isWish ? "무엇을 하고 싶나요?" : "무엇을 했나요?"} value={title} maxLength={100} enterKeyHint="done" onChange={(e) => setTitle(e.target.value)} />
      <textarea className={`${field} h-32 resize-none py-3 leading-normal`} aria-label="메모" placeholder="메모" value={memo} onChange={(e) => setMemo(e.target.value)} />
      <div className="flex flex-col gap-2 pb-2 pt-1">
        <button onClick={save} disabled={!name} className={`h-[54px] rounded-[14px] bg-peach text-base text-peachInk ${saveBtn}`}>저장하기</button>
        {entry && <button onClick={remove} className="min-h-11 text-sm text-sub">이 기록 지우기</button>}
      </div>
    </Sheet>
  );
}
