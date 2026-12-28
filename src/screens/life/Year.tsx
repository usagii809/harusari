import { ageIn, dayOf, eraAt, lastYear, monthKey, within, yearOf } from "../../lib/life";
import { useLife } from "../../lib/store";
import { EntryRow, Mark } from "./EntryRow";
import { Card, Sheet } from "../../ui/parts";
import { AddButton, Stepper, useToday } from "./lifeUi";

interface Go { onMonth: (key: string) => void; onAdd: (date: string) => void; onEdit: (id: string) => void }

/** 그 해: 1년짜리 기록 + 열두 달 */
function YearBody({ year, onMonth, onAdd, onEdit }: Go & { year: number }) {
  const { entries } = useLife();
  const today = useToday();
  const all = within(entries, String(year));
  const big = all.filter((e) => e.date.length === 4);
  return (
    <>
      {big.length > 0 ? (
        <Card className="px-4 py-1">{big.map((e) => <EntryRow key={e.id} e={e} today={today} onEdit={onEdit} />)}</Card>
      ) : (
        <button onClick={() => onAdd(String(year))} className="min-h-12 rounded-2xl border border-dashed border-[#B9B3A6] text-sm text-sub">+ {year}년 한 줄 기록</button>
      )}
      <Card className="overflow-hidden px-4">
        {Array.from({ length: 12 }, (_, i) => {
          const key = monthKey(year, i + 1);
          const list = all.filter((e) => e.date.startsWith(key));
          const shown = list.slice(0, 3);
          return (
            <button key={key} onClick={() => onMonth(key)} aria-label={`${i + 1}월, 기록 ${list.length}개`} className="flex min-h-[46px] w-full items-start gap-3 border-t border-[#EFECE5] py-3 text-left first:border-t-0">
              <span className={`w-9 shrink-0 text-[15px] leading-[22px] ${key === today.slice(0, 7) ? "font-bold text-accent" : list.length ? "font-bold" : "text-sub"}`}>{i + 1}월</span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                {shown.map((e) => (
                  <span key={e.id} className="flex items-center gap-2 text-[15px] leading-[22px]">
                    <Mark wish={e.wish} />
                    <span className={`min-w-0 truncate ${e.date.length === 7 ? "font-medium" : ""}`}>{e.title}</span>
                    {e.date.length === 10 && <span className="ml-auto shrink-0 text-[13px] text-sub">{dayOf(e.date)}일</span>}
                  </span>
                ))}
                {list.length > 3 && <span className="text-[13px] text-sub">외 {list.length - 3}개</span>}
              </span>
              <span aria-hidden className="leading-[22px] text-[#B9B3A6]">›</span>
            </button>
          );
        })}
      </Card>
    </>
  );
}

const useSub = (year: number) => {
  const { birth, eras } = useLife();
  const era = eraAt(eras, year, yearOf(useToday()));
  return `${ageIn(year, birth)}살${era ? ` · ${era.name}` : ""}`;
};

/** 해 화면 */
export default function Year({ year, onYear, onClose, ...go }: Go & { year: number; onYear: (y: number) => void; onClose: () => void }) {
  const { birth } = useLife();
  const sub = useSub(year);
  return (
    <Sheet title={`${year}년`} back="‹ 인생" onClose={onClose} right={<AddButton onClick={() => go.onAdd(String(year))} />}>
      <Stepper title={`${year}년`} sub={sub} unit="해" prev={year > birth ? () => onYear(year - 1) : undefined} next={year < lastYear(birth) ? () => onYear(year + 1) : undefined} />
      <YearBody year={year} {...go} />
    </Sheet>
  );
}
