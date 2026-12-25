import { useState, type ReactNode } from "react";
import { agoKo, commonRule, DOW_KO, doneOn, lastDone, markDone, moveDone, plantRule, plantWaitingOn, removeDone, setRule, snoozeToTomorrow, unsnooze, type PlantRule } from "../lib/care";
import { diffDays, isKey, isTime, keyKo, keyOf, monthGrid, parseKey, addKey } from "../lib/plans";
import { setCare, useNow } from "../lib/store";
import { dateShort, hm, HOUR, MIN } from "../lib/time";
import type { CareItem } from "../lib/types";
import { Colon, WheelBox } from "../ui/entry";
import { Card, Layer, Seg, Sheet } from "../ui/parts";
import { Wheel } from "../ui/Wheel";

// 챙기기의 식물 물 주기 (v1.17.104에 새로, 12/25 탱이 "엊그제 준 걸 오늘 체크하려는데" · "언제 줬는지 불편하게 되어있어")
// - 목록: 이름 · N일 N시간 전 · 날짜와 시각. "물 줬어요"는 늘 날짜 · 시각 고르기(WaterSheet)를 열어요
// - 식물을 누르면 달력 + 물 준 기록 (추가 · 고치기 · 지우기)
// - 제목 옆 규칙을 누르면 물 주는 날 정하기 (고른 식물에 한꺼번에)

const WATER = "#9DC3E6";
const WATER_INK = "#3E6E96";
const pad = (n: number) => String(n).padStart(2, "0");
const HOURS = Array.from({ length: 24 }, (_, i) => pad(i));
const MINS = Array.from({ length: 60 }, (_, i) => pad(i));
const EVERY = Array.from({ length: 60 }, (_, i) => `${i + 1}일`);
const chip = (on: boolean) => `min-h-10 rounded-full px-3.5 text-sm ${on ? "border-2 border-lavStrong bg-lav font-bold" : "border border-line bg-white"}`;

/** 물 준 때 고르기: 새로 적기(고른 식물들 · 처음 날짜) 또는 이미 적은 기록 고치기 */
export type WaterTarget = { ids: string[]; date?: string; edit?: number };

const when = (t: number) => `${dateShort(t)} ${hm(t)}`;
const change = (ids: string[], fn: (x: CareItem) => CareItem) => setCare((cs) => cs.map((x) => (ids.includes(x.id) ? fn(x) : x)));

// ── 목록 ──

export function Plants({ list, editMode, onEdit, onOpen, onWater, onRule }: {
  list: CareItem[];
  editMode: boolean;
  onEdit: (id: string) => void;
  onOpen: (id: string) => void;
  onWater: (t: WaterTarget) => void;
  onRule: () => void;
}) {
  const now = useNow(30_000);
  const today = keyOf(now);
  const waiting = list.filter((c) => plantWaitingOn(c, today));
  const rules = [...new Set(list.map(plantRule))];
  if (!list.length && !editMode) return null;

  return (
    <>
      <div className="flex items-center justify-between px-1 pt-2">
        <h2 className="text-lg font-bold">식물 물 주기</h2>
        {list.length > 0 && (
          <button onClick={onRule} aria-label="물 주는 날 정하기" className="min-h-11 pl-3 text-sm text-accent">{rules.length === 1 ? rules[0] : "식물마다 달라요"} ›</button>
        )}
      </div>

      {!editMode && waiting.length > 1 && (
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-lav py-2.5 pl-4 pr-2.5">
          <p className="text-[15px] font-bold">오늘 물 줄 식물 {waiting.length}개</p>
          <button onClick={() => onWater({ ids: waiting.map((c) => c.id) })} className="h-10 shrink-0 rounded-[10px] bg-white px-3.5 text-[13px] font-bold text-lavInk">모두 물 줬어요</button>
        </div>
      )}

      <Card className="overflow-hidden">
        {!list.length && <p className="p-4 text-[13px] text-sub">아직 없어요</p>}
        {list.map((c, i) =>
          editMode ? (
            <button key={c.id} onClick={() => onEdit(c.id)} className={`flex min-h-[56px] w-full items-center gap-3 px-4 text-left ${i ? "border-t border-[#EFECE5]" : ""}`}>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-[15px]">{c.name}</span>
                <span className="text-xs text-sub">{plantRule(c)}</span>
              </span>
              <span className="text-sub">›</span>
            </button>
          ) : (
            <PlantRow key={c.id} c={c} now={now} first={i === 0} onOpen={() => onOpen(c.id)} onWater={() => onWater({ ids: [c.id] })} />
          )
        )}
      </Card>
    </>
  );
}

function PlantRow({ c, now, first, onOpen, onWater }: { c: CareItem; now: number; first: boolean; onOpen: () => void; onWater: () => void }) {
  const today = keyOf(now);
  const last = lastDone(c);
  const due = plantWaitingOn(c, today);
  const snoozed = !!c.snooze && c.snooze > today;

  return (
    <div id={`care-${c.id}`} className={`flex items-center gap-1.5 pr-3 ${first ? "" : "border-t border-[#EFECE5]"}`}>
      <button onClick={onOpen} aria-label={`${c.name} 물 준 기록`} className="flex min-h-[66px] min-w-0 flex-1 flex-col justify-center gap-0.5 py-2 pl-4 text-left">
        <span className="flex w-full flex-wrap items-baseline gap-x-2">
          <span className="min-w-0 truncate text-[15px] font-bold">{c.name}</span>
          {last !== null && <span className="text-sm font-bold" style={{ color: WATER_INK }}>{agoKo(now - last)}</span>}
        </span>
        <span className="text-[13px] text-sub">{last === null ? "아직 기록이 없어요" : when(last)}</span>
        {snoozed && <span className="text-[13px] text-lavInk">{keyKo(c.snooze!)}요일 {c.time}에 다시 알림</span>}
      </button>
      {snoozed && <button onClick={() => change([c.id], unsnooze)} className="min-h-11 shrink-0 px-1.5 text-xs text-sub underline underline-offset-2">취소</button>}
      {due && <button onClick={() => change([c.id], (x) => snoozeToTomorrow(x, today))} className="h-10 shrink-0 rounded-[10px] border border-line px-2.5 text-[13px]">내일 다시</button>}
      <button onClick={onWater} className={`h-10 shrink-0 rounded-[10px] px-2.5 text-[13px] font-bold ${due ? "text-[#24425C]" : "border border-line"}`} style={due ? { background: WATER } : undefined}>물 줬어요</button>
    </div>
  );
}

// ── 언제 물 줬는지 고르기 ──

export function WaterSheet({ target, plants, onClose }: { target: WaterTarget; plants: CareItem[]; onClose: () => void }) {
  const now = useNow(15_000);
  const today = keyOf(now);
  const editing = target.edit;
  const [start] = useState(() => editing ?? Math.floor(Date.now() / MIN) * MIN);
  const [date, setDate] = useState(target.date ?? keyOf(start));
  const [mins, setMins] = useState(() => new Date(start).getHours() * 60 + new Date(start).getMinutes());
  const [ids, setIds] = useState(target.ids);

  const at = parseKey(date) + Math.floor(mins / 60) * HOUR + (mins % 60) * MIN;
  const quick = [["오늘", today], ["어제", addKey(today, -1)], ["그저께", addKey(today, -2)]];
  const other = !quick.some(([, k]) => k === date);
  const problem = at > now ? "아직 오지 않은 시간이에요" : !ids.length ? "식물을 골라주세요" : "";
  const all = ids.length === plants.length;
  const name = plants.find((c) => c.id === target.ids[0])?.name;

  const save = () => {
    if (problem) return;
    change(ids, (x) => (editing === undefined ? markDone(x, at) : moveDone(x, editing, at)));
    onClose();
  };
  const remove = () => {
    if (editing === undefined || !confirm(`${when(editing)}에 물 준 기록을 지울까요?`)) return;
    change(ids, (x) => removeDone(x, editing));
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/30" onClick={onClose} role="dialog" aria-modal="true" aria-label="언제 물 주셨어요?">
      <div className="safe-bottom mx-auto flex max-h-[92%] w-full max-w-md flex-col gap-3.5 overflow-y-auto overscroll-contain rounded-t-3xl bg-ground px-5 pt-3" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="text-[17px] font-bold">{editing === undefined ? "언제 물 주셨어요?" : `${name} 기록 고치기`}</h2>
          <button onClick={onClose} className="min-h-11 pl-4 text-[15px] text-accent">닫기</button>
        </div>

        <div className="flex flex-wrap gap-1.5" role="group" aria-label="날짜">
          {quick.map(([label, k]) => <button key={k} aria-pressed={date === k} onClick={() => setDate(k)} className={chip(date === k)}>{label}</button>)}
          {/* 아이폰 date 칸은 기기 언어로 보여서 투명하게 덮고 글자는 직접 써요 (PlanSheet의 cover와 같게) */}
          <span className={`relative flex items-center ${chip(other)}`}>
            {other ? dateShort(parseKey(date)) : "날짜 선택"}
            <input
              type="date"
              aria-label="날짜 선택"
              value={date}
              max={today}
              onChange={(e) => { if (isKey(e.target.value)) setDate(e.target.value); }}
              onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch { /* 아이폰은 저절로 열려요 */ } }}
              className="absolute inset-0 h-full w-full min-w-0 cursor-pointer appearance-none opacity-0"
            />
          </span>
        </div>

        <WheelBox>
          <Wheel label="시" items={HOURS} index={Math.floor(mins / 60)} onChange={(h) => setMins((m) => h * 60 + (m % 60))} />
          <Colon />
          <Wheel label="분" items={MINS} index={mins % 60} onChange={(v) => setMins((m) => m - (m % 60) + v)} />
        </WheelBox>

        <p className="text-center text-[15px]">
          {when(at)}{at <= now && <> · <b style={{ color: WATER_INK }}>{agoKo(now - at)}</b></>}
        </p>

        {editing === undefined && plants.length > 1 && (
          <PlantChips plants={plants} ids={ids} all={all} onChange={setIds} />
        )}

        <div className="flex flex-col pb-2">
          <button onClick={save} disabled={!!problem} className="h-[54px] rounded-[14px] bg-peach text-base font-bold text-peachInk disabled:opacity-50">
            {problem || (ids.length > 1 ? `${ids.length}개 저장` : "저장")}
          </button>
          {editing !== undefined && <button onClick={remove} className="mt-1 min-h-11 text-sm text-sub">이 기록 지우기</button>}
        </div>
      </div>
    </div>
  );
}

/** 식물 여러 개 고르기 */
function PlantChips({ plants, ids, all, onChange }: { plants: CareItem[]; ids: string[]; all: boolean; onChange: (ids: string[]) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="식물">
      <button aria-pressed={all} onClick={() => onChange(all ? [] : plants.map((c) => c.id))} className={chip(all)}>모두</button>
      {plants.map((c) => {
        const on = ids.includes(c.id);
        return <button key={c.id} aria-pressed={on} onClick={() => onChange(on ? ids.filter((x) => x !== c.id) : [...ids, c.id])} className={chip(on)}>{c.name}</button>;
      })}
    </div>
  );
}

// ── 식물 하나: 달력 + 물 준 기록 ──

export function PlantDetail({ c, onClose, onEdit, onWater }: { c: CareItem; onClose: () => void; onEdit: () => void; onWater: (t: WaterTarget) => void }) {
  const now = useNow(30_000);
  const today = keyOf(now);
  const [month, setMonth] = useState(() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() }; });
  const prefix = `${month.y}-${pad(month.m + 1)}`;
  const grid = monthGrid(month.y, month.m);
  const log = [...c.done].sort((a, b) => b - a);
  const move = (d: number) => setMonth(({ y, m }) => { const t = new Date(y, m + d, 1); return { y: t.getFullYear(), m: t.getMonth() }; });
  /** 물 준 날이면 그 기록 고치기, 아니면 그날로 새로 적기 */
  const pick = (k: string) => {
    const t = log.find((x) => keyOf(x) === k);
    onWater(t === undefined ? { ids: [c.id], date: k } : { ids: [c.id], edit: t });
  };

  return (
    <Layer label={c.name} onBack={onClose}>
      <div className="flex min-h-11 items-center justify-between">
        <button onClick={onClose} className="min-h-11 pr-4 text-[15px] text-accent">‹ 챙기기</button>
        <button onClick={onEdit} className="min-h-11 pl-4 text-[15px] text-accent">고치기</button>
      </div>
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="break-words text-[26px] font-bold tracking-tight">{c.name}</h1>
          <p className="text-sm text-sub">{plantRule(c)}</p>
        </div>
        <button onClick={() => onWater({ ids: [c.id] })} className="h-11 shrink-0 rounded-[12px] px-4 text-sm font-bold text-[#24425C]" style={{ background: WATER }}>물 줬어요</button>
      </div>

      <Card className="p-3">
        <div className="mb-1 flex items-center justify-between">
          <span className="pl-1 text-[15px] font-bold">{month.y}년 {month.m + 1}월</span>
          <span className="flex">
            <button aria-label="이전 달" onClick={() => move(-1)} className="h-11 w-11 text-lg text-accent">‹</button>
            <button aria-label="다음 달" disabled={today.startsWith(prefix)} onClick={() => move(1)} className="h-11 w-11 text-lg text-accent disabled:opacity-30">›</button>
          </span>
        </div>
        <div className="grid grid-cols-7 text-center">
          {DOW_KO.map((d) => <span key={d} className="pb-1 text-[11px] text-sub">{d}</span>)}
          {grid.map((k) => {
            if (!k.startsWith(prefix)) return <span key={k} />;
            const on = doneOn(c, k);
            return (
              <button key={k} disabled={k > today} onClick={() => pick(k)} aria-label={`${keyKo(k)}${on ? " · 물 줬어요" : ""}`} className="flex h-11 items-center justify-center disabled:text-[#B8B3A9]">
                <span className={`flex h-8 w-8 items-center justify-center rounded-full text-sm ${on ? "font-bold text-[#24425C]" : k === today ? "font-bold text-accent" : ""}`} style={on ? { background: WATER } : undefined}>{Number(k.slice(8))}</span>
              </button>
            );
          })}
        </div>
      </Card>

      <Card className="mb-4 overflow-hidden">
        {!log.length && <p className="p-4 text-sm text-sub">아직 기록이 없어요</p>}
        {log.map((t, i) => {
          const gap = i + 1 < log.length ? diffDays(keyOf(log[i + 1]), keyOf(t)) : 0;
          return (
            <button key={t} onClick={() => onWater({ ids: [c.id], edit: t })} className={`flex min-h-[52px] w-full items-center justify-between gap-3 px-4 text-left ${i ? "border-t border-[#EFECE5]" : ""}`}>
              <span className="text-[15px]">{when(t)}</span>
              <span className={`text-[13px] ${i ? "text-sub" : "font-bold"}`} style={i ? undefined : { color: WATER_INK }}>{i ? (gap ? `${gap}일 만에` : "") : agoKo(now - t)}</span>
            </button>
          );
        })}
      </Card>
    </Layer>
  );
}

// ── 물 주는 날 ──

/** 요일 또는 며칠마다 + 알림 시각 (식물 추가 · 고치기와 물 주는 날 정하기가 같이 써요) */
export function RuleFields({ value, onChange }: { value: PlantRule; onChange: (r: PlantRule) => void }) {
  const days = value.days ?? [];
  const h = Number(value.time.slice(0, 2));
  const m = Number(value.time.slice(3));
  return (
    <>
      <Field label="물 주는 날">
        <Seg label="물 주는 날" value={value.every ? "every" : "days"} options={[{ id: "days", label: "요일" }, { id: "every", label: "며칠마다" }]} onChange={(v) => onChange({ ...value, every: v === "every" ? value.every ?? 7 : undefined })} />
        {value.every ? (
          <WheelBox>
            <Wheel label="며칠마다" items={EVERY} index={value.every - 1} onChange={(i) => onChange({ ...value, every: i + 1 })} />
            <span className="relative flex items-center text-lg font-bold">마다</span>
          </WheelBox>
        ) : (
          <div className="grid grid-cols-7 gap-1.5" role="group" aria-label="물 주는 요일">
            {DOW_KO.map((d, i) => {
              const on = days.includes(i);
              return (
                <button key={d} aria-pressed={on} onClick={() => onChange({ ...value, days: on ? days.filter((x) => x !== i) : [...days, i] })} className={`h-11 rounded-[10px] bg-white text-sm ${on ? "border-2 border-lavStrong font-bold" : "border border-line text-sub"}`}>{d}</button>
              );
            })}
          </div>
        )}
      </Field>
      <Field label="알림 시각">
        <WheelBox>
          <Wheel label="알림 시" items={HOURS} index={h} onChange={(i) => onChange({ ...value, time: `${pad(i)}:${pad(m)}` })} />
          <Colon />
          <Wheel label="알림 분" items={MINS} index={m} onChange={(i) => onChange({ ...value, time: `${pad(h)}:${pad(i)}` })} />
        </WheelBox>
      </Field>
    </>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div className="flex flex-col gap-2"><div className="text-sm font-medium">{label}</div>{children}</div>;
}

/** 물 주는 날 정하기: 고른 식물에 한꺼번에. 처음엔 가장 많이 쓰는 규칙의 식물만 골라둬요 (따로 정한 식물을 모르고 덮지 않게) */
export function RuleSheet({ plants, onClose }: { plants: CareItem[]; onClose: () => void }) {
  const [rule, setValue] = useState<PlantRule>(() => commonRule(plants));
  const [ids, setIds] = useState(() => { const r = plantRule(commonRule(plants)); return plants.filter((c) => plantRule(c) === r).map((c) => c.id); });
  const problem = !ids.length ? "식물을 골라주세요" : !rule.every && !rule.days?.length ? "물 주는 요일을 골라주세요" : !isTime(rule.time) ? "시각을 골라주세요" : "";
  const save = () => {
    if (problem) return;
    change(ids, (x) => setRule(x, rule));
    onClose();
  };
  return (
    <Sheet title="물 주는 날 정하기" heading="물 주는 날" onClose={onClose}>
      <Field label="식물"><PlantChips plants={plants} ids={ids} all={ids.length === plants.length} onChange={setIds} /></Field>
      <RuleFields value={rule} onChange={setValue} />
      <button onClick={save} disabled={!!problem} className="mb-2 mt-auto min-h-[54px] rounded-[14px] bg-peach text-base font-bold text-peachInk disabled:opacity-50">{problem || `${plantRule(rule)} 저장`}</button>
    </Sheet>
  );
}
