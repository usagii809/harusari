import { rowsOf } from "../../lib/diff";
import { whenIs } from "../../lib/life";
import { markDone } from "../../lib/store";
import type { LifeEntry } from "../../lib/types";
import { askEdit } from "../../ui/Confirm";

/** 한 일은 채운 점, 하고 싶은 일은 빈 점 */
export const Mark = ({ wish }: { wish?: boolean }) => (
  <span role="img" aria-label={wish ? "하고 싶은 일" : "한 일"} className={`inline-block h-2 w-2 shrink-0 rounded-full ${wish ? "border-[1.5px] border-lavStrong bg-white" : "bg-lavStrong"}`} />
);

const done = async (e: LifeEntry) => {
  if (await askEdit(rowsOf([[e.title, "하고 싶어요", "했어요"]]))) markDone(e.id);
};

/** 기록 한 줄. 누르면 고치기. 때가 된 하고 싶은 일에는 "했어요" */
export function EntryRow({ e, today, when, onEdit }: { e: LifeEntry; today: string; when?: string; onEdit: (id: string) => void }) {
  return (
    <div className="flex items-center gap-2 border-t border-[#EFECE5] first:border-t-0">
      <button onClick={() => onEdit(e.id)} className="flex min-h-12 min-w-0 flex-1 items-start gap-2.5 py-3 text-left">
        <span className="flex h-[22px] items-center"><Mark wish={e.wish} /></span>
        <span className="min-w-0 flex-1">
          <span className="block break-words text-[15px] font-medium leading-[22px]">{e.title}</span>
          {e.memo && <span className="mt-0.5 block whitespace-pre-wrap break-words text-[13px] leading-normal text-sub">{e.memo}</span>}
        </span>
        {when && <span className="shrink-0 text-[13px] leading-[22px] text-sub">{when}</span>}
      </button>
      {e.wish && whenIs(e.date, today) !== "future" && (
        <button onClick={() => void done(e)} aria-label={`${e.title} 했어요`} className="min-h-9 shrink-0 rounded-[10px] bg-lav px-3 text-[13px] font-medium">했어요</button>
      )}
    </div>
  );
}
