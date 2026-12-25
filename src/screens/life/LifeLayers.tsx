import { useEffect } from "react";
import { yearOf } from "../../lib/life";
import { useLife } from "../../lib/store";
import EntrySheet from "./EntrySheet";
import EraSheet from "./EraSheet";
import Month from "./Month";
import Year from "./Year";

/** 인생 탭에서 겹쳐 뜨는 창들: 해 → 달 → 기록 · 시기 (v0.16.99) */
export interface LifeNav {
  year?: number;
  month?: string;
  /** id가 있으면 고치기, 없으면 date로 새로 */
  entry?: { id?: string; date: string };
  /** id가 없으면 year부터 새로 */
  era?: { id?: string; year: number };
}
/** 아무것도 안 열림 (App이 이 객체와 같은지로 봐요) */
export const NO_LIFE: LifeNav = {};

export default function LifeLayers({ nav, onNav, onPick, flash }: { nav: LifeNav; onNav: (n: LifeNav) => void; onPick: (year: number) => void; flash: (msg: string) => void }) {
  const { entries, eras } = useLife();
  const { year, month, entry, era } = nav;
  const set = (p: Partial<LifeNav>) => {
    const next = { ...nav, ...p };
    onNav(Object.values(next).some((v) => v !== undefined) ? next : NO_LIFE);
  };
  const editing = entry?.id ? entries.find((e) => e.id === entry.id) : undefined;
  const editingEra = era?.id ? eras.find((e) => e.id === era.id) : undefined;
  // 고치는 사이 다른 기기에서 지웠으면 그 창만 닫아요
  const lost = (!!entry?.id && !editing) || (!!era?.id && !editingEra);
  useEffect(() => { if (lost) set({ entry: undefined, era: undefined }); });

  const go = {
    onMonth: (m: string) => set({ month: m }),
    onAdd: (date: string) => set({ entry: { date } }),
    onEdit: (id: string) => set({ entry: { id, date: "" } })
  };
  return (
    <>
      {year !== undefined && <Year year={year} onYear={(y) => { set({ year: y }); onPick(y); }} onClose={() => set({ year: undefined })} {...go} />}
      {month !== undefined && <Month month={month} onClose={() => set({ month: undefined })} {...go} />}
      {entry && (!entry.id || editing) && (
        <EntrySheet key={entry.id ?? "new"} entry={editing} date={entry.date} onClose={(msg, date) => {
          set({ entry: undefined });
          if (msg) flash(msg);
          if (date) onPick(yearOf(date)); // 방금 적은 해가 골라져 있게
        }} />
      )}
      {era && (!era.id || editingEra) && <EraSheet era={editingEra} year={era.year} onClose={(msg) => { set({ era: undefined }); if (msg) flash(msg); }} />}
    </>
  );
}
