import { useEffect, useRef, useState } from "react";
import {
  ateOn,
  eatAll,
  everyKo,
  newCareId,
  pillCount,
  pillsOf,
  setPills,
  ruleOf,
  setRule,
  sortCare,
  STARTER_CARE,
  togglePill,
  type PlantRule
} from "../lib/care";
import { eulReul } from "../lib/categories";
import { rowsOf } from "../lib/diff";
import { isTime, keyOf } from "../lib/plans";
import { setCare, useData, useNow } from "../lib/store";
import { hm } from "../lib/time";
import type { CareItem, Pill } from "../lib/types";
import { askEdit, askRemove } from "../ui/Confirm";
import { Card, Layer } from "../ui/parts";
import { useReveal } from "../ui/useReveal";
import { PlantDetail, Plants, RuleFields, RuleSheet, WaterSheet, type WaterTarget } from "./Plants";

// 챙기기: 영양제 · 식물 물 주기 (v0.9.0, 나 → 챙기기 · 알림을 누르면 ?care=항목 id / plant 로 열려요)
// - 영양제: 시간마다 하나하나 체크 (v0.10.69, 먹은 시각은 안 남겨요. 정한 시각 전에 먹어도 되고, 그 시간 걸 다 먹었으면 알림이 안 와요)
// - 식물: Plants.tsx (마지막으로 물 준 때 · 물 준 날짜와 시각 고르기 · 물 주는 날 정하기)
// - 편집: 추가 · 이름 · 시각 · 영양제 하나하나 · 물 주는 날 · 지우기

const field = "h-[46px] w-full rounded-[10px] border border-[#D9D4C9] bg-white px-3 text-[15px] outline-none focus:border-lavStrong";

type Edit = { kind: "new"; type: CareItem["kind"] } | { kind: "edit"; id: string };

export default function Care({ focus, onClose }: { focus?: string; onClose: () => void }) {
  const { care } = useData();
  const [editMode, setEditMode] = useState(false);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [water, setWater] = useState<WaterTarget | null>(null);
  const [rule, setRuleOpen] = useState(false);
  const list = sortCare(care);
  const pills = list.filter((c) => c.kind === "pill");
  const plants = list.filter((c) => c.kind === "plant");
  const plantBox = useRef<HTMLElement>(null);

  // 알림에서 왔으면 그 칸으로
  useEffect(() => {
    if (!focus) return;
    const t = setTimeout(() => {
      const el = focus === "plant" ? plantBox.current : document.getElementById(`care-${focus}`);
      el?.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 250);
    return () => clearTimeout(t);
  }, [focus]);

  const editing = edit?.kind === "edit" ? care.find((c) => c.id === edit.id) : undefined;

  const shown = detail ? plants.find((c) => c.id === detail) : undefined;

  return (
    <>
      <Layer label="챙기기" onBack={onClose}>
        <div className="flex min-h-11 items-center justify-between">
          <button onClick={onClose} className="min-h-11 pr-4 text-[15px] text-accent">‹ 나</button>
          {care.length > 0 && (
            <button onClick={() => setEditMode((v) => !v)} className="min-h-11 pl-4 text-[15px] text-accent">{editMode ? "완료" : "편집"}</button>
          )}
        </div>
        <h1 className="text-[26px] font-bold tracking-tight">챙기기</h1>

        {!care.length && <Empty onAdd={(type) => setEdit({ kind: "new", type })} />}

        {care.length > 0 && (
          <>
            <section aria-label="영양제" className="flex flex-col gap-2">
              <Pills list={pills} focus={focus} editMode={editMode} onOpen={(id) => setEdit({ kind: "edit", id })} />
              {editMode && <AddButton label="+ 영양제 시간 추가" onClick={() => setEdit({ kind: "new", type: "pill" })} />}
            </section>
            <section ref={plantBox} aria-label="식물 물 주기" className="flex scroll-mt-4 flex-col gap-2">
              <Plants list={plants} editMode={editMode} onEdit={(id) => setEdit({ kind: "edit", id })} onOpen={setDetail} onWater={setWater} onRule={() => setRuleOpen(true)} />
              {editMode && <AddButton label="+ 식물 추가" onClick={() => setEdit({ kind: "new", type: "plant" })} />}
            </section>
          </>
        )}
      </Layer>
      {shown && <PlantDetail c={shown} onClose={() => setDetail(null)} onEdit={() => setEdit({ kind: "edit", id: shown.id })} onWater={setWater} />}
      {rule && <RuleSheet plants={plants} onClose={() => setRuleOpen(false)} />}
      {/* 추가 · 고치기는 위에 한 장 더 겹쳐요: 왼쪽 끝에서 밀면 뒤에 챙기기가 보여요 */}
      {edit && (
        <Layer label={edit.kind === "new" ? "추가" : "고치기"} onBack={() => setEdit(null)}>
          <EditItem key={edit.kind === "edit" ? edit.id : `new-${edit.type}`} item={editing} type={edit.kind === "new" ? edit.type : editing?.kind ?? "pill"} back={shown ? shown.name : "챙기기"} onBack={() => setEdit(null)} />
        </Layer>
      )}
      {water && <WaterSheet target={water} plants={plants} onClose={() => setWater(null)} />}
    </>
  );
}

function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return <button onClick={onClick} className="h-12 rounded-2xl border border-dashed border-[#CFC9BD] text-[15px] text-sub">{label}</button>;
}

function Empty({ onAdd }: { onAdd: (type: CareItem["kind"]) => void }) {
  const fill = () => setCare((cs) => [...cs, ...STARTER_CARE.filter((s) => !cs.some((c) => c.id === s.id))]);
  return (
    <Card className="flex flex-col gap-3 p-5">
      <p className="text-[15px] font-bold">아직 챙길 게 없어요</p>
      <p className="text-[13px] leading-relaxed text-sub">
        영양제 08:40 · 13:00 · 20:30, 식물 7개(팔팔이 · 보람이 · 바질 · 막내 · 투투 · 박쥐 · 플로리다, 7일마다 13:00)를 한 번에 넣을 수 있어요.
      </p>
      <button onClick={fill} className="h-12 rounded-[14px] bg-peach text-[15px] font-bold text-peachInk">이대로 넣기</button>
      <div className="grid grid-cols-2 gap-2">
        <button onClick={() => onAdd("pill")} className="h-11 rounded-[12px] border border-line text-sm">+ 영양제 시간</button>
        <button onClick={() => onAdd("plant")} className="h-11 rounded-[12px] border border-line text-sm">+ 식물</button>
      </div>
    </Card>
  );
}

// ── 영양제 ──

function Pills({ list, focus, editMode, onOpen }: { list: CareItem[]; focus?: string; editMode: boolean; onOpen: (id: string) => void }) {
  const now = useNow(30_000);
  const today = keyOf(now);
  const nowHm = hm(now);
  const count = pillCount(list, today);
  if (!list.length && !editMode) return null;
  const change = (id: string, fn: (x: CareItem) => CareItem) => setCare((cs) => cs.map((x) => (x.id === id ? fn(x) : x)));

  return (
    <Card className="overflow-hidden">
      <div className="flex items-baseline justify-between px-4 pb-2 pt-3">
        <span className="text-[13px] text-sub">오늘 영양제</span>
        {list.length > 0 && <span className="text-[13px] font-bold text-lavInk">{count.done}/{count.total}</span>}
      </div>
      {!list.length && <p className="px-4 pb-3 text-[13px] text-sub">아직 없어요</p>}
      {list.map((c) => {
        const pills = pillsOf(c);
        if (editMode) {
          return (
            <button key={c.id} onClick={() => onOpen(c.id)} className="flex min-h-[60px] w-full items-center gap-3 border-t border-[#EFECE5] px-4 py-2 text-left">
              <span className="w-12 shrink-0 text-[15px] font-bold tabular-nums">{c.time}</span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-[15px]">{c.name}</span>
                <span className="text-xs leading-snug text-sub">{pills.map((p) => p.name).join(" · ")}</span>
              </span>
              <span className="text-sub">›</span>
            </button>
          );
        }
        const left = pills.filter((p) => !ateOn(c, p.id, today)).length;
        const late = left > 0 && c.time <= nowHm;
        const hot = focus === c.id && left > 0;
        return (
          <div key={c.id} id={`care-${c.id}`} role="group" aria-label={c.name} className={`border-t border-[#EFECE5] px-4 pb-1.5 pt-2 ${hot ? "bg-[#F7F4FD]" : ""}`}>
            <div className="flex min-h-9 items-center gap-2">
              <span className={`text-[13px] font-bold tabular-nums ${late ? "text-accent" : "text-sub"}`}>{c.time}</span>
              <span className="min-w-0 flex-1 truncate text-[13px] text-sub">{c.name}</span>
              {left > 1 && (
                <button onClick={() => change(c.id, (x) => eatAll(x, today))} className="h-9 shrink-0 rounded-[10px] border border-line bg-white px-3 text-xs font-bold">모두 먹었어요</button>
              )}
            </div>
            {pills.map((p) => {
              const on = ateOn(c, p.id, today);
              return (
                <button key={p.id} role="checkbox" aria-checked={on} onClick={() => change(c.id, (x) => togglePill(x, p.id, today))} className="flex min-h-11 w-full items-center gap-3 py-1.5 text-left">
                  <span aria-hidden className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${on ? "bg-[#C9EDD0] text-[#2F5A38]" : "border-[1.5px] border-[#CFC9BD] bg-white"}`}>
                    {on && <Check />}
                  </span>
                  <span className={`min-w-0 flex-1 break-words text-[15px] ${on ? "text-sub" : "font-medium"}`}>{p.name}</span>
                </button>
              );
            })}
          </div>
        );
      })}
    </Card>
  );
}

function Check() {
  return <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden><path d="M2 6.5 5 9.2 10 3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

// ── 추가 · 고치기 ──

function EditItem({ item, type, back, onBack }: { item?: CareItem; type: CareItem["kind"]; back: string; onBack: () => void }) {
  const { care } = useData();
  const isPill = type === "pill";
  const [name, setName] = useState(item?.name ?? "");
  const [pillTime, setPillTime] = useState(item?.time ?? "08:40");
  const [rule, setRuleValue] = useState<PlantRule>(() => (item ? ruleOf(item) : { every: 7, time: "13:00" }));
  const time = isPill ? pillTime : rule.time;
  const [pills, setPillRows] = useState<Pill[]>(() => (isPill ? (item ? pillsOf(item) : [{ id: newCareId([], "p"), name: "" }]) : []));
  const [focusPill, setFocusPill] = useState<string | null>(null);
  const addBox = useReveal<HTMLButtonElement>(); // 새 줄은 버튼 바로 위에 생겨요. 키보드에 가리지 않게 (v1.20.114)

  const named = pills.map((p) => ({ id: p.id, name: p.name.trim() })).filter((p) => p.name);

  const problem = !name.trim() ? (isPill ? "이름을 적어주세요" : "식물 이름을 적어주세요") : !isTime(time) ? "시각을 골라주세요" : isPill && !named.length ? "영양제를 추가해주세요" : "";

  const addPill = () => {
    const id = newCareId(pills.map((p) => p.id), "p");
    setPillRows((ps) => [...ps, { id, name: "" }]);
    setFocusPill(id);
    addBox.show();
  };

  const names = (ps: Pill[]) => ps.map((p) => p.name).join(" · ");
  const save = async () => {
    if (problem) return;
    if (item && !(await askEdit(rowsOf([
      ["이름", item.name, name.trim()],
      ...(isPill ? [["영양제", names(pillsOf(item)), names(named)] as [string, string, string]] : [["물 주는 주기", everyKo(ruleOf(item).every), everyKo(rule.every)] as [string, string, string]]),
      ["알림 시각", item.time, time]
    ])))) return;
    const base: CareItem = item ?? {
      id: newCareId(care.map((c) => c.id)),
      kind: type,
      name: "",
      time,
      done: [],
      order: Math.max(-1, ...care.filter((c) => c.kind === type).map((c) => c.order)) + 1
    };
    const apply = (x: CareItem): CareItem => {
      const next: CareItem = { ...x, name: name.trim(), time };
      if (isPill) return setPills(next, named, keyOf(Date.now()));
      return setRule(next, rule);
    };
    setCare((cs) => (item ? cs.map((x) => (x.id === item.id ? apply(x) : x)) : [...cs, apply(base)]));
    onBack();
  };

  const remove = async () => {
    if (!item) return;
    if (!(await askRemove(`${item.name}${eulReul(item.name)} 지울까요?`, `${isPill ? "먹은" : "물 준"} 기록도 모두 사라지고, 되돌릴 수 없어요`))) return;
    setCare((cs) => cs.filter((x) => x.id !== item.id));
    onBack();
  };

  return (
    <>
      <div className="flex min-h-11 items-center">
        <button onClick={onBack} className="min-h-11 pr-4 text-[15px] text-accent">‹ {back}</button>
      </div>
      <h1 className="text-[26px] font-bold tracking-tight">{isPill ? (item ? "영양제 시간 고치기" : "영양제 시간 추가") : item ? "식물 고치기" : "식물 추가"}</h1>

      <div className="flex flex-col gap-2">
        <label htmlFor="care-name" className="text-sm font-medium">{isPill ? "이름" : "식물 이름"}</label>
        <input id="care-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={isPill ? "예) 아침 영양제" : "예) 팔팔이"} className={field} autoFocus={!item} />
      </div>

      {isPill && (
        <div className="flex flex-col gap-2">
          <div className="text-sm font-medium">영양제</div>
          {pills.length > 0 && (
            <div className="rounded-2xl bg-white py-1 pl-3.5 pr-1.5">
              {pills.map((p, i) => (
                <PillRow
                  key={p.id}
                  p={p}
                  last={i === pills.length - 1}
                  autoFocus={focusPill === p.id}
                  onRename={(v) => setPillRows((ps) => ps.map((x) => (x.id === p.id ? { ...x, name: v } : x)))}
                  onRemove={async () => {
                    if (p.name.trim() && !(await askRemove(`${p.name.trim()} 영양제를 지울까요?`, "저장을 눌러야 정말 지워져요"))) return;
                    setPillRows((ps) => ps.filter((x) => x.id !== p.id));
                  }}
                />
              ))}
            </div>
          )}
          <button ref={addBox.ref} onClick={addPill} className="h-11 rounded-xl border-[1.5px] border-dashed border-lavLine bg-white text-sm font-bold text-lavInk">+ 영양제 추가</button>
        </div>
      )}

      {isPill ? (
        <div className="flex flex-col gap-2">
          <label htmlFor="care-time" className="text-sm font-medium">알림 시각</label>
          <input id="care-time" type="time" value={pillTime} onChange={(e) => setPillTime(e.target.value)} className={field} />
        </div>
      ) : (
        <RuleFields value={rule} onChange={setRuleValue} />
      )}

      <div className="mt-auto flex flex-col gap-2 pb-2 pt-2">
        <button onClick={save} disabled={!!problem} className="h-[54px] rounded-[14px] bg-peach text-base font-bold text-peachInk disabled:opacity-50">
          {problem || "저장"}
        </button>
        {item && <button onClick={remove} className="min-h-11 text-sm text-sub">{isPill ? "이 영양제 시간 지우기" : "이 식물 지우기"}</button>}
      </div>
    </>
  );
}

/** 영양제 하나: 이름 고치기 · 지우기 (저장을 눌러야 바뀌어요) */
function PillRow({ p, last, autoFocus, onRename, onRemove }: { p: Pill; last: boolean; autoFocus: boolean; onRename: (v: string) => void; onRemove: () => void }) {
  return (
    <div className={`flex h-[50px] items-center gap-1.5 ${last ? "" : "border-b border-[#EFECE5]"}`}>
      <input
        aria-label="영양제 이름"
        value={p.name}
        maxLength={30}
        autoFocus={autoFocus}
        placeholder="예) 오메가3"
        enterKeyHint="done"
        onChange={(e) => onRename(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
        className="h-10 min-w-0 flex-1 bg-transparent text-[15px] outline-none"
      />
      <button onClick={onRemove} aria-label={`${p.name || "빈 칸"} 지우기`} className="flex h-11 w-11 items-center justify-center">
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden><path d="M2 2l10 10M12 2L2 12" stroke="#6B675F" strokeWidth="1.8" strokeLinecap="round" /></svg>
      </button>
    </div>
  );
}
