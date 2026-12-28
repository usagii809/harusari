import { useState } from "react";
import { rowsOf } from "../../lib/diff";
import { ageIn, byFrom, eraAt, eraEnd, LAST_AGE, monthOf, whenLabel, within, yearAt, yearOf } from "../../lib/life";
import { update, useLife } from "../../lib/store";
import { Mark } from "./EntryRow";
import { askEdit } from "../../ui/Confirm";
import { Card, tint } from "../../ui/parts";
import { useReveal } from "../../ui/useReveal";
import type { LifeNav } from "./LifeLayers";
import { AddButton, useToday } from "./lifeUi";

const LABEL_KEY = "harusari:lifeLabel";
const savedLabel = () => { try { return localStorage.getItem(LABEL_KEY) === "year"; } catch { return false; } };
/** 고른 해 칸에서 미리 보여주는 줄 수 */
const PREVIEW = 6;

/** 인생: 한 칸이 1년, 100칸 */
export default function Life({ picked: chosen, onPick, onNav }: { picked: number | null; onPick: (year: number) => void; onNav: (n: LifeNav) => void }) {
  const { birth, entries, eras } = useLife();
  const today = useToday();
  const thisYear = yearOf(today);
  const picked = chosen ?? thisYear;
  // 칸을 누르면 아래 그 해 카드가 탭에 가리지 않게. 누른 칸은 계속 보이는 데까지만 (v1.20.114)
  const yearBox = useReveal<HTMLButtonElement>("[data-year-on]");
  /** 칸 글자: 나이 / 연도 (이 기기에 기억해요) */
  const [byYear, setByYear] = useState(savedLabel);
  const flip = () => {
    setByYear(!byYear);
    try { localStorage.setItem(LABEL_KEY, byYear ? "age" : "year"); } catch { /* 기억 못 해도 괜찮아요 */ }
  };

  const changeBirth = async (v: number) => {
    if (await askEdit(rowsOf([["태어난 해", `${birth}년`, `${v}년`]]))) update((d) => ({ ...d, birth: v }));
  };

  const done = new Set<number>();
  const wish = new Set<number>();
  for (const e of entries) (e.wish ? wish : done).add(yearOf(e.date));

  const list = within(entries, String(picked));
  const era = eraAt(eras, picked, thisYear);
  const months = new Set(list.filter((e) => e.date.length > 4).map((e) => monthOf(e.date)));

  return (
    <div className="flex flex-col gap-3.5 pt-6">
      <div className="flex items-center justify-between">
        <div className="flex items-baseline gap-2.5">
          <h1 className="text-[26px] font-bold tracking-tight">인생</h1>
          <button onClick={flip} aria-label={byYear ? "칸을 나이로 보기" : "칸을 연도로 보기"} className="min-h-11 text-sm text-sub">{byYear ? "연도" : "나이"} ⇄</button>
        </div>
        <div className="flex items-center gap-2">
          {/* 태어난 해: 거의 안 바꿔서 인생 탭 구석에 작게 (v1.19.107) */}
          <label className="relative flex min-h-11 items-center text-[13px] text-sub">
            <span>{birth}년생 ›</span>
            <select aria-label="태어난 해" value={birth} onChange={(e) => void changeBirth(Number(e.target.value))} className="absolute inset-0 h-full w-full cursor-pointer opacity-0">
              {Array.from({ length: 100 }, (_, i) => thisYear - i).map((y) => <option key={y} value={y}>{y}년</option>)}
            </select>
          </label>
          <AddButton onClick={() => onNav({ entry: { date: String(picked) } })} />
        </div>
      </div>

      <div className="grid grid-cols-10 gap-1" role="group" aria-label="1살부터 100살까지">
        {Array.from({ length: LAST_AGE }, (_, i) => {
          const age = i + 1;
          const year = yearAt(age, birth);
          const c = eraAt(eras, year, thisYear)?.color;
          const future = year > thisYear;
          const dashed = future && wish.has(year);
          const bg = c ? (future ? tint(c) : c) : dashed ? "#FFFFFF" : future ? "#EFECE5" : "#E4E0D7";
          return (
            <button
              key={age}
              onClick={() => { onPick(year); yearBox.show(); }}
              aria-pressed={picked === year}
              data-year-on={picked === year || undefined}
              aria-label={`${year}년 ${age}살${year === thisYear ? ", 올해" : ""}${done.has(year) ? ", 기록 있음" : ""}${wish.has(year) ? ", 하고 싶은 일 있음" : ""}`}
              className={`relative flex h-9 items-center justify-center rounded-lg text-[12px] ${future ? "text-sub" : "text-ink"} ${year === thisYear ? "font-extrabold" : ""} ${dashed ? "border border-dashed border-lavStrong" : ""} ${picked === year ? "outline outline-2 outline-offset-1 outline-lavInk" : ""}`}
              style={{ background: bg }}
            >
              <span className={done.has(year) ? "-mt-1" : ""}>{byYear ? String(year).slice(2) : age}</span>
              {done.has(year) && <span aria-hidden className="absolute bottom-[4px] h-1 w-1 rounded-full bg-lavInk" />}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {[...eras].sort(byFrom).map((e) => (
          <button key={e.id} onClick={() => onNav({ era: { id: e.id, year: picked } })} aria-label={`${e.name} 시기, ${e.from}년부터 ${eraEnd(e, thisYear)}년까지`} className="flex min-h-9 items-center gap-1.5 rounded-full bg-white px-3 text-[13px]">
            <span aria-hidden className="h-2.5 w-2.5 rounded-[3px]" style={{ background: e.color }} />{e.name}
          </button>
        ))}
        <button onClick={() => onNav({ era: { year: picked } })} className="min-h-9 rounded-full border border-dashed border-[#B9B3A6] px-3 text-[13px] text-sub">+ 시기</button>
      </div>

      <button ref={yearBox.ref} onClick={() => onNav({ year: picked })} aria-label={`${picked}년 열기`} className="text-left">
        <Card className="flex flex-col gap-3 p-4">
          <div className="flex items-baseline justify-between">
            <span className="text-[18px] font-bold">{picked}년 <span className="text-[15px] font-medium text-sub">{ageIn(picked, birth)}살{era ? ` · ${era.name}` : ""}</span></span>
            <span aria-hidden className="text-lg text-sub">›</span>
          </div>
          {list.length === 0 ? (
            <div className="text-sm text-sub">{picked > thisYear ? "아직 비어 있어요" : "아직 기록이 없어요"}</div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {list.slice(0, PREVIEW).map((e) => (
                <div key={e.id} className="flex items-center gap-2.5 text-[15px]">
                  <Mark wish={e.wish} />
                  <span className={`min-w-0 flex-1 truncate ${e.date.length === 4 ? "font-bold" : ""}`}>{e.title}</span>
                  <span className="shrink-0 text-[13px] text-sub">{whenLabel(e.date)}</span>
                </div>
              ))}
              {list.length > PREVIEW && <div className="text-[13px] text-sub">외 {list.length - PREVIEW}개</div>}
            </div>
          )}
          <div className="grid grid-cols-12 gap-1" aria-hidden>
            {Array.from({ length: 12 }, (_, i) => (
              <span key={i} className={`flex h-6 items-center justify-center rounded text-[11px] ${months.has(i + 1) ? "font-bold text-ink" : "bg-[#F1EEE8] text-sub"}`} style={months.has(i + 1) ? { background: era?.color ?? "#D8D0EE" } : undefined}>{i + 1}</span>
            ))}
          </div>
        </Card>
      </button>
    </div>
  );
}
