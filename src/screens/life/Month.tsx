import { ageIn, dayOf, lastYear, monthKey, monthOf, within, yearOf } from "../../lib/life";
import { useLife } from "../../lib/store";
import { EntryRow } from "./EntryRow";
import { Card, Sheet } from "../../ui/parts";
import { AddButton, Stepper, useToday } from "./lifeUi";

/** 달 화면: 한 달짜리 기록 + 남길 만한 하루들 */
export default function Month({ month, onMonth, onClose, onAdd, onEdit }: {
  month: string; onMonth: (key: string) => void; onClose: () => void; onAdd: (date: string) => void; onEdit: (id: string) => void;
}) {
  const { birth, entries } = useLife();
  const today = useToday();
  const y = yearOf(month);
  const m = monthOf(month);
  const list = within(entries, month);
  const big = list.filter((e) => e.date.length === 7);
  const days = list.filter((e) => e.date.length === 10);
  const prev = m > 1 ? monthKey(y, m - 1) : y > birth ? monthKey(y - 1, 12) : null;
  const next = m < 12 ? monthKey(y, m + 1) : y < lastYear(birth) ? monthKey(y + 1, 1) : null;
  return (
    <Sheet title={`${y}년 ${m}월`} back="‹ 뒤로" onClose={onClose} right={<AddButton onClick={() => onAdd(month)} />}>
      <Stepper title={`${y}년 ${m}월`} sub={`${ageIn(y, birth)}살`} unit="달" prev={prev ? () => onMonth(prev) : undefined} next={next ? () => onMonth(next) : undefined} />
      {big.length > 0 ? (
        <Card className="px-4 py-1">{big.map((e) => <EntryRow key={e.id} e={e} today={today} onEdit={onEdit} />)}</Card>
      ) : (
        <button onClick={() => onAdd(month)} className="min-h-12 rounded-2xl border border-dashed border-[#B9B3A6] text-sm text-sub">+ {m}월 한 줄 기록</button>
      )}
      {days.length > 0 && <Card className="px-4 py-1">{days.map((e) => <EntryRow key={e.id} e={e} today={today} when={`${dayOf(e.date)}일`} onEdit={onEdit} />)}</Card>}
      <button onClick={() => onAdd(`${month}-${today.startsWith(month) ? today.slice(8) : "01"}`)} className="min-h-12 rounded-2xl border border-dashed border-[#B9B3A6] text-sm text-sub">+ 하루 기록</button>
    </Sheet>
  );
}
