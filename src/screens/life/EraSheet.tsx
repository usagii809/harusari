import { useState } from "react";
import { rowsOf } from "../../lib/diff";
import { ageIn, ERA_COLORS, LAST_AGE, newId, yearAt } from "../../lib/life";
import { removeEra, saveEra, useLife } from "../../lib/store";
import type { LifeEra } from "../../lib/types";
import { askEdit, askRemove } from "../../ui/Confirm";
import { Sheet } from "../../ui/parts";
import { field, Pick } from "./lifeUi";

/** 시기 추가 · 고치기. year = 새로 만들 때 시작 해 */
export default function EraSheet({ era, year, onClose }: { era?: LifeEra; year: number; onClose: (msg?: string) => void }) {
  const { birth, eras } = useLife();
  const [name, setName] = useState(era?.name ?? "");
  // 아직 안 쓴 색부터
  const [color, setColor] = useState(era?.color ?? ERA_COLORS.find((c) => !eras.some((e) => e.color === c)) ?? ERA_COLORS[0]);
  const [from, setFrom] = useState(era?.from ?? year);
  const [to, setTo] = useState<number | null>(era ? era.to : year);
  const years = [...new Set([from, ...(to === null ? [] : [to]), ...Array.from({ length: LAST_AGE }, (_, i) => yearAt(i + 1, birth))])].sort((a, b) => a - b);
  const opt = (v: number) => <option key={v} value={v}>{v}년 · {ageIn(v, birth)}살</option>;
  const ok = !!name.trim();
  const span = (a: number, b: number | null) => `${a}년 ~ ${b === null ? "지금도" : `${b}년`}`;
  const save = async () => {
    if (!ok) return;
    if (era && !(await askEdit(rowsOf([["이름", era.name, name.trim()], ["기간", span(era.from, era.to), span(from, to)], ["색", era.color, color, true]])))) return;
    saveEra({ id: era?.id ?? newId("s"), name: name.trim(), color, from, to });
    onClose("저장했어요");
  };
  const remove = async () => {
    if (!era || !(await askRemove(`"${era.name}" 시기를 지울까요?`, "인생 기록은 남고, 시기는 되돌릴 수 없어요"))) return;
    removeEra(era.id);
    onClose("지웠어요");
  };
  return (
    <Sheet title={era ? "시기 수정" : "시기 추가"} onClose={() => onClose()} right={<button onClick={save} disabled={!ok} className="min-h-11 pl-4 text-[15px] font-bold text-accent disabled:opacity-40">저장</button>}>
      <h1 className="text-2xl font-bold tracking-tight">{era ? "시기 수정" : "시기 추가"}</h1>
      <input className={field} aria-label="이름" placeholder="예: 초등학교, 회사" value={name} maxLength={20} enterKeyHint="done" onChange={(e) => setName(e.target.value)} />
      <div className="flex items-center gap-2">
        <Pick aria-label="시작한 해" value={from} onChange={(e) => { const v = Number(e.target.value); setFrom(v); if (to !== null && to < v) setTo(v); }}>{years.map(opt)}</Pick>
        <span className="text-sub">~</span>
        <Pick aria-label="끝난 해" value={to ?? "now"} onChange={(e) => setTo(e.target.value === "now" ? null : Number(e.target.value))}>
          <option value="now">지금도</option>
          {years.filter((v) => v >= from).map(opt)}
        </Pick>
      </div>
      <div role="radiogroup" aria-label="색" className="grid grid-cols-8 gap-2 py-1">
        {ERA_COLORS.map((c, i) => (
          <button key={c} role="radio" aria-checked={color === c} aria-label={`색 ${i + 1}`} onClick={() => setColor(c)} className={`aspect-square rounded-[10px] ${color === c ? "outline outline-2 outline-offset-2 outline-lavInk" : ""}`} style={{ background: c }} />
        ))}
      </div>
      <div className="flex flex-col gap-2 pb-2 pt-1">
        <button onClick={save} disabled={!ok} className="h-[54px] rounded-[14px] bg-peach text-base font-bold text-peachInk disabled:opacity-40">저장하기</button>
        {era && <button onClick={remove} className="min-h-11 text-sm text-sub">이 시기 지우기</button>}
      </div>
    </Sheet>
  );
}
