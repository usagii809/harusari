import { useMemo, useState } from "react";
import { RATINGS, allCats, cat, label, ratingLabel, subName } from "../lib/categories";
import { EMPTY, PERIODS, findBlocks, foundTime, memoList, subKey, type Filter } from "../lib/find";
import type { LogTarget } from "../lib/logOpen";
import { useData, useNow } from "../lib/store";
import type { Block } from "../lib/types";
import { dateShort, durKo, endOfDay, hm, startOfDay } from "../lib/time";
import { Card, Sheet } from "../ui/parts";
import { useReveal } from "../ui/useReveal";

const PAGE = 50;

type Key = "period" | "cats" | "subs" | "ratings" | "memos";
const RATING_OPTS = [...RATINGS, { id: "none" as const, label: "평가 없음" }];
const flip = <T,>(list: T[], x: T) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);

/** 기록 찾기 (나 → 기록 찾기): 처음엔 전체, 알약 필터 · 검색어로 좁혀요. 누르면 그날 그 기록 고치기 */
export default function Find({ onOpen, onClose }: { onOpen: (t: LogTarget) => void; onClose: () => void }) {
  const { blocks, cats } = useData();
  const now = useNow(60_000);
  const [f, setF] = useState<Filter>(EMPTY);
  const [open, setOpen] = useState<Key | null>(null);
  const [limit, setLimit] = useState(PAGE);
  // 검색 키보드가 떠 있을 때 펼친 선택지가 가리지 않게 (v1.20.114)
  const optBox = useReveal<HTMLDivElement>();
  const labelOf = (b: Block) => label(b.cat, b.sub);
  const change = (patch: Partial<Filter>) => { setF((x) => ({ ...x, ...patch })); setLimit(PAGE); };
  // 분류 이름이 바뀌면(cats) 다시 찾아요
  const found = useMemo(() => findBlocks(blocks, f, labelOf, now), [blocks, f, now, cats]);
  const shown = found.slice(0, limit);
  const active = f.period !== "all" || f.cats.length + f.subs.length + f.ratings.length + f.memos.length > 0;

  // 펼친 필터의 선택지는 다른 조건에 맞는 기록에서만 (고른 건 늘 보여요)
  const pool = open ? findBlocks(blocks, { ...f, [open]: EMPTY[open], ...(open === "cats" ? { subs: [] } : {}) }, labelOf, now) : [];
  const catOpts = allCats().filter((c) => f.cats.includes(c.id) || pool.some((b) => b.cat === c.id));
  const subOpts = allCats().flatMap((c) =>
    c.subs.map((s) => ({ id: `${c.id}/${s.id}`, label: f.cats.length === 1 ? s.name : `${c.name} · ${s.name}` }))
      .filter((o) => f.subs.includes(o.id) || pool.some((b) => subKey(b) === o.id)));
  const memos = open === "memos" ? memoList(pool) : [];
  for (const memo of f.memos) if (open === "memos" && !memos.some((m) => m.memo === memo)) memos.unshift({ memo, count: 0 });

  const chip = (key: Key, name: string, picked: string[]) => {
    const on = picked.length > 0;
    return (
      <button
        key={key}
        onClick={() => { setOpen(open === key ? null : key); if (open === key) optBox.hold(); else optBox.show(); }}
        aria-expanded={open === key}
        className={`flex h-9 max-w-full items-center gap-1 rounded-full border px-2.5 text-[13px] ${on ? "border-lavStrong bg-lavStrong font-bold text-white" : open === key ? "border-lavStrong bg-white" : "border-[#D9D4C9] bg-white"}`}
      >
        <span className="max-w-[9rem] truncate">{on ? `${picked[0]}${picked.length > 1 ? ` 외 ${picked.length - 1}` : ""}` : name}</span>
        <svg aria-hidden width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className={open === key ? "rotate-180" : ""}><path d="M2 3.5 5 6.5 8 3.5" /></svg>
      </button>
    );
  };
  const option = (id: string, text: string, on: boolean, onClick: () => void) => (
    <button key={id} onClick={onClick} aria-pressed={on} className={`min-h-9 rounded-full px-3 text-[13px] ${on ? "bg-lavStrong font-bold text-white" : "bg-[#F1EEE7]"}`}>{text}</button>
  );
  // 분류를 빼면 그 분류의 세부 고른 것도 같이 빼요
  const pickCat = (id: string) => {
    const next = flip(f.cats, id);
    change({ cats: next, subs: next.length ? f.subs.filter((s) => next.includes(s.split("/")[0])) : [] });
  };
  const subLabel = (key: string) => { const [c, s] = key.split("/"); return subName(c, s); };

  return (
    <Sheet title="기록 찾기" heading="기록 찾기" onClose={onClose}>
      <input
        type="search"
        aria-label="찾을 말"
        value={f.q}
        onChange={(e) => change({ q: e.target.value })}
        placeholder="비고 · 분류"
        enterKeyHint="search"
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
        className="h-12 w-full shrink-0 rounded-[12px] border border-[#D9D4C9] bg-white px-3.5 text-base outline-none focus:border-lavStrong"
      />
      <div className="flex flex-wrap gap-1.5">
        {chip("period", "기간", f.period === "all" ? [] : [PERIODS.find((p) => p.id === f.period)!.label])}
        {chip("cats", "분류", f.cats.map((id) => cat(id).name))}
        {chip("subs", "세부", f.subs.map(subLabel))}
        {chip("ratings", "평가", f.ratings.map((id) => RATING_OPTS.find((r) => r.id === id)!.label))}
        {chip("memos", "비고", f.memos)}
      </div>
      {open === "memos" ? (
        <Card ref={optBox.ref} className="max-h-[45vh] shrink-0 overflow-y-auto px-3.5">
          {memos.map((m, i) => {
            const on = f.memos.includes(m.memo);
            return (
              <button key={m.memo} onClick={() => change({ memos: flip(f.memos, m.memo) })} aria-pressed={on} className={`flex min-h-11 w-full items-center justify-between gap-3 py-2 text-left text-[14px] ${i ? "border-t border-[#EFECE5]" : ""}`}>
                <span className={`min-w-0 break-words ${on ? "font-bold text-lavInk" : ""}`}>{m.memo}</span>
                <span className="shrink-0 text-xs text-sub">{on ? "✓ " : ""}{m.count}</span>
              </button>
            );
          })}
          {!memos.length && <div className="py-3 text-[13px] text-sub">적은 비고가 없어요</div>}
        </Card>
      ) : open && (
        <Card ref={optBox.ref} className="flex shrink-0 flex-wrap gap-1.5 p-3">
          {open === "period" && PERIODS.map((p) => option(p.id, p.label, f.period === p.id, () => { change({ period: p.id }); setOpen(null); }))}
          {open === "cats" && catOpts.map((c) => option(c.id, c.name, f.cats.includes(c.id), () => pickCat(c.id)))}
          {open === "subs" && subOpts.map((o) => option(o.id, o.label, f.subs.includes(o.id), () => change({ subs: flip(f.subs, o.id) })))}
          {open === "subs" && !subOpts.length && <span className="text-[13px] text-sub">적은 세부가 없어요</span>}
          {open === "cats" && !catOpts.length && <span className="text-[13px] text-sub">기록이 없어요</span>}
          {open === "ratings" && RATING_OPTS.map((r) => option(r.id, r.label, f.ratings.includes(r.id), () => change({ ratings: flip(f.ratings, r.id) })))}
        </Card>
      )}
      <div className="flex min-h-6 items-center justify-between px-1 text-[13px] text-sub">
        <span>{found.length ? `${found.length}개 · ${durKo(foundTime(found, now))}` : blocks.length ? "찾은 기록이 없어요" : "아직 기록이 없어요"}</span>
        {active && <button onClick={() => { change({ ...EMPTY, q: f.q }); setOpen(null); }} className="min-h-9 pl-3 text-accent">초기화</button>}
      </div>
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
                    <span className="block text-xs text-sub">{hm(b.start)} – {end}</span>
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
