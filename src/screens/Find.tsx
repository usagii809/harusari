import { useMemo, useState } from "react";
import { cat, label, ratingLabel } from "../lib/categories";
import { findBlocks, foundTime } from "../lib/find";
import type { LogTarget } from "../lib/logOpen";
import { useData, useNow } from "../lib/store";
import { dateShort, durKo, endOfDay, hm, startOfDay } from "../lib/time";
import { Card, Sheet } from "../ui/parts";

const PAGE = 50;

/** 기록 찾기 (v0.13.92, 나 → 기록 찾기): 비고 · 분류 · 세부 이름으로. 누르면 그날 그 기록 고치기 */
export default function Find({ onOpen, onClose }: { onOpen: (t: LogTarget) => void; onClose: () => void }) {
  const { blocks, cats } = useData();
  const now = useNow(60_000);
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(PAGE);
  // 분류 이름이 바뀌면(cats) 다시 찾아요
  const found = useMemo(() => findBlocks(blocks, q, (b) => label(b.cat, b.sub)), [blocks, q, cats]);
  const shown = found.slice(0, limit);

  return (
    <Sheet title="기록 찾기" heading="기록 찾기" onClose={onClose}>
      <input
        type="search"
        aria-label="찾을 말"
        value={q}
        onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }}
        placeholder="비고 · 분류"
        autoFocus
        enterKeyHint="search"
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
        className="h-12 w-full shrink-0 rounded-[12px] border border-[#D9D4C9] bg-white px-3.5 text-base outline-none focus:border-lavStrong"
      />
      {q.trim() && (
        <div className="px-1 text-[13px] text-sub">{found.length ? `${found.length}개 · ${durKo(foundTime(found, now))}` : "찾은 기록이 없어요"}</div>
      )}
      {shown.length > 0 && (
        <Card className="px-3.5 py-1.5">
          {shown.map((b, i) => {
            const day = startOfDay(b.start);
            const newDay = i === 0 || startOfDay(shown[i - 1].start) !== day;
            const end = b.end === null ? "지금" : b.end > endOfDay(day) ? `다음 날 ${hm(b.end)}` : hm(b.end, day);
            return (
              <button key={b.id} onClick={() => onOpen({ kind: "edit", id: b.id, day })} className={`flex w-full flex-col gap-1 py-2.5 text-left ${i ? (newDay ? "border-t border-line" : "border-t border-[#EFECE5]") : ""}`}>
                {newDay && <span className="text-xs font-bold text-lavInk">{dateShort(day)}{new Date(day).getFullYear() !== new Date(now).getFullYear() ? ` ${new Date(day).getFullYear()}년` : ""}</span>}
                <span className="flex w-full items-stretch gap-3">
                  <span className="w-1 shrink-0 rounded-full" style={{ background: cat(b.cat).color }} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-[15px] font-medium">{label(b.cat, b.sub)}</span>
                      <span className="shrink-0 text-xs text-sub">{ratingLabel(b.rating)}</span>
                    </span>
                    {b.memo && <span className="block break-words text-[13px]">{b.memo}</span>}
                    <span className="block text-xs text-sub">{hm(b.start)}–{end}</span>
                  </span>
                </span>
              </button>
            );
          })}
        </Card>
      )}
      {found.length > limit && <button onClick={() => setLimit(limit + PAGE)} className="min-h-11 text-sm text-accent">더 보기</button>}
    </Sheet>
  );
}
