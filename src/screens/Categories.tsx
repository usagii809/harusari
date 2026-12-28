import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { SWATCHES, WIDGET_SLOTS, allCats, newCatId, setCats } from "../lib/categories";
import { rowsOf } from "../lib/diff";
import { useData } from "../lib/store";
import type { Category, Sub } from "../lib/types";
import { ask, askEdit, askRemove } from "../ui/Confirm";
import { Layer } from "../ui/parts";
import { useReveal } from "../ui/useReveal";

// 분류 · 세부 관리 (v0.7.0, 시안 "하루살이 화면 시안" → Categories.dc.html)
// - 목록: 손잡이를 끌어 순서 바꾸기 · 위에서 8개가 위젯 버튼 · + 분류 추가 · 숨긴 분류 다시 보이기
// - 고치기: 이름 · 색 · 세부(추가 · 이름 · 지우기=숨기기) · 이 분류 숨기기
// - 이미 있던 이름 · 색은 저장을 눌러야 바뀌어요 (v1.21.119, 확인 창 "전 → 후"). 방금 추가한 분류 · 세부는 적는 대로 바로
// 지우기는 늘 숨기기예요. 이미 적은 기록이 이름 없이 남지 않게, id는 한 번 정하면 안 바꿔요

const ROW = 54;

export default function Categories({ onClose }: { onClose: () => void }) {
  useData(); // 분류 목록이 바뀌면 다시 그려요
  const list = allCats();
  const [edit, setEdit] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null); // 방금 추가한 분류: 이름 칸을 바로 열어요
  const editing = edit ? list.find((c) => c.id === edit) : undefined;

  const back = () => { setEdit(null); setFresh(null); };

  const add = () => {
    const visible = list.filter((c) => !c.hidden);
    const used = new Set(visible.map((c) => c.color));
    const color = SWATCHES.find((s) => !used.has(s)) ?? SWATCHES[SWATCHES.length - 1];
    const id = newCatId(list.map((c) => c.id));
    // 새 분류는 숨긴 분류들 앞, 보이는 목록 맨 아래에
    setCats((cs) => [...cs.filter((c) => !c.hidden), { id, name: "새 분류", color, subs: [] }, ...cs.filter((c) => c.hidden)]);
    setFresh(id);
    setEdit(id);
  };

  return (
    <>
      <Layer label="분류 관리" onBack={onClose}>
        <List list={list} onClose={onClose} onOpen={setEdit} onAdd={add} />
      </Layer>
      {/* 고치기는 위에 한 장 더 겹쳐요: 왼쪽 끝에서 밀면 뒤에 분류 관리가 보여요 */}
      {editing && (
        <Layer label="분류 고치기" onBack={back}>
          <Edit key={editing.id} c={editing} autoFocus={fresh === editing.id} onBack={back} />
        </Layer>
      )}
    </>
  );
}

function List({ list, onClose, onOpen, onAdd }: { list: Category[]; onClose: () => void; onOpen: (id: string) => void; onAdd: () => void }) {
  const visible = list.filter((c) => !c.hidden);
  const hidden = list.filter((c) => c.hidden);
  // 끄는 동안은 화면에서만 순서를 바꾸고, 놓을 때 한 번 저장해요
  const [order, setOrder] = useState<string[] | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const byId = new Map(list.map((c) => [c.id, c]));
  const shown = order ? order.map((id) => byId.get(id)).filter((c): c is Category => !!c) : visible;

  const grab = (e: RPointerEvent<HTMLButtonElement>, id: string) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDragId(id);
    setOrder(visible.map((c) => c.id));
  };
  const move = (e: RPointerEvent<HTMLButtonElement>) => {
    if (!dragId || !order || !box.current) return;
    const r = box.current.getBoundingClientRect();
    const to = Math.max(0, Math.min(order.length - 1, Math.floor((e.clientY - r.top) / ROW)));
    const from = order.indexOf(dragId);
    if (to === from || from < 0) return;
    const next = order.slice();
    next.splice(from, 1);
    next.splice(to, 0, dragId);
    setOrder(next);
  };
  const drop = () => {
    if (order && order.join() !== visible.map((c) => c.id).join()) {
      const ids = order;
      setCats((cs) => {
        const m = new Map(cs.map((c) => [c.id, c]));
        const moved = ids.map((id) => m.get(id)).filter((c): c is Category => !!c);
        return [...moved, ...cs.filter((c) => !ids.includes(c.id))];
      });
    }
    setDragId(null);
    setOrder(null);
  };
  // 손잡이를 쓰지 않는 방법 (키보드 · 보조 기능): 한 칸 위로 / 아래로
  const nudge = (id: string, dir: -1 | 1) => {
    const ids = visible.map((c) => c.id);
    const i = ids.indexOf(id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    setCats((cs) => {
      const m = new Map(cs.map((c) => [c.id, c]));
      return [...ids.map((x) => m.get(x)!), ...cs.filter((c) => c.hidden)];
    });
  };

  return (
    <>
      <div className="flex min-h-11 items-center">
        <button onClick={onClose} className="min-h-11 pr-4 text-[15px] text-accent">‹ 나</button>
      </div>
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight">분류 관리</h1>
      </div>

      <div ref={box} className="rounded-2xl bg-white pl-3.5 pr-1.5">
        {shown.map((c, i) => (
          <div
            key={c.id}
            className={`flex items-center gap-2.5 ${i === shown.length - 1 ? "" : "border-b border-[#EFECE5]"} ${dragId === c.id ? "bg-[#F7F4FD]" : ""}`}
            style={{ height: ROW }}
          >
            <button onClick={() => onOpen(c.id)} className="flex h-full min-w-0 flex-1 items-center gap-2.5 text-left">
              <span aria-hidden className="h-3 w-3 shrink-0 rounded-full" style={{ background: c.color }} />
              <span className="flex min-w-0 flex-col">
                <span className="flex items-center gap-1.5 text-[15px] font-medium">
                  {c.name}
                  {i < WIDGET_SLOTS && <span className="rounded bg-lav px-1 text-[10px] font-normal leading-4 text-lavInk">위젯</span>}
                </span>
                <span className="truncate text-xs text-sub">{subsText(c)}</span>
              </span>
            </button>
            <button
              aria-label={`${c.name} 순서 바꾸기`}
              title="끌어서 순서 바꾸기"
              onPointerDown={(e) => grab(e, c.id)}
              onPointerMove={move}
              onPointerUp={drop}
              onPointerCancel={drop}
              onKeyDown={(e) => {
                if (e.key === "ArrowUp") { e.preventDefault(); nudge(c.id, -1); }
                if (e.key === "ArrowDown") { e.preventDefault(); nudge(c.id, 1); }
              }}
              className="flex h-11 w-11 shrink-0 cursor-grab items-center justify-center"
              style={{ touchAction: "none" }}
            >
              <svg width="18" height="12" viewBox="0 0 18 12" aria-hidden><path d="M1 1h16M1 6h16M1 11h16" stroke="#A39F96" strokeWidth="1.8" strokeLinecap="round" /></svg>
            </button>
          </div>
        ))}
      </div>

      <button onClick={onAdd} className="h-[50px] shrink-0 rounded-[14px] border-[1.5px] border-dashed border-lavLine bg-white text-[15px] font-bold text-lavInk">+ 분류 추가</button>

      {hidden.length > 0 && (
        <div className="flex flex-col gap-1.5 pt-1">
          <div className="text-sm font-bold">숨긴 분류</div>
          <div className="rounded-2xl bg-white px-3.5">
            {hidden.map((c, i) => (
              <div key={c.id} className={`flex h-[52px] items-center gap-2.5 ${i === hidden.length - 1 ? "" : "border-b border-[#EFECE5]"}`}>
                <span aria-hidden className="h-3 w-3 rounded-full opacity-50" style={{ background: c.color }} />
                <span className="flex-1 text-[15px] text-sub">{c.name}</span>
                <button
                  onClick={() => setCats((cs) => {
                    // 다시 보이면 보이는 목록 맨 아래로
                    const it = { ...c, hidden: undefined };
                    delete it.hidden;
                    const rest = cs.filter((x) => x.id !== c.id);
                    return [...rest.filter((x) => !x.hidden), it, ...rest.filter((x) => x.hidden)];
                  })}
                  className="min-h-9 rounded-lg border border-line bg-white px-3 text-[13px]"
                >
                  다시 보이기
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

function subsText(c: Category): string {
  const subs = c.subs.filter((s) => !s.hidden);
  return subs.length ? subs.map((s) => s.name).join(" · ") : "세부 없음";
}

/** 분류 하나 고치기 */
function Edit({ c, autoFocus, onBack }: { c: Category; autoFocus: boolean; onBack: () => void }) {
  const patch = (p: Partial<Category>) => setCats((cs) => cs.map((x) => (x.id === c.id ? { ...x, ...p } : x)));
  const setSubs = (fn: (s: Sub[]) => Sub[]) => setCats((cs) => cs.map((x) => (x.id === c.id ? { ...x, subs: fn(x.subs) } : x)));
  const [name, setName] = useState(c.name);
  const [color, setColor] = useState(c.color);
  /** 이름을 고친 세부 (id → 새 이름, 저장 전) · 방금 추가한 세부 */
  const [subNames, setSubNames] = useState<Record<string, string>>({});
  const [made, setMade] = useState<string[]>([]);
  const newName = name.trim() || c.name;
  /** 다른 분류가 이미 쓰는 색 (고르는 칸에 작은 점으로 표시) */
  const usedBy = new Set(allCats().filter((x) => x.id !== c.id && !x.hidden).map((x) => x.color));
  const [focusSub, setFocusSub] = useState<string | null>(null);
  // 새 세부 줄은 버튼 바로 위에 생겨서, 버튼까지 보이면 줄도 보여요. 지운 세부 줄도 가리지 않게 (v1.20.114)
  const addBox = useReveal<HTMLButtonElement>();
  const goneBox = useReveal<HTMLDivElement>();
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (autoFocus) { nameRef.current?.focus(); nameRef.current?.select(); }
  }, [autoFocus]);

  const subs = c.subs.filter((s) => !s.hidden);
  const hiddenSubs = c.subs.filter((s) => s.hidden);
  const visibleCount = allCats().filter((x) => !x.hidden).length;

  const addSub = () => {
    const id = newCatId(c.subs.map((s) => s.id), "s");
    setSubs((s) => [...s, { id, name: "새 세부" }]);
    setMade((m) => [...m, id]);
    setFocusSub(id);
    addBox.show();
  };
  const save = async () => {
    const renamed = subs.flatMap((s) => (subNames[s.id] ? [{ id: s.id, from: s.name, to: subNames[s.id] }] : []));
    if (!(await askEdit(rowsOf([["이름", c.name, newName], ["색", c.color, color, true], ...renamed.map((s): [string, string, string] => ["세부", s.from, s.to])])))) return;
    if (newName !== c.name || color !== c.color) patch({ name: newName, color });
    if (renamed.length) setSubs((list) => list.map((x) => (subNames[x.id] && !x.hidden ? { ...x, name: subNames[x.id] } : x)));
    onBack();
  };
  const hideSub = async (id: string) => {
    if (!(await askRemove(`${c.subs.find((s) => s.id === id)?.name ?? "이"} 세부를 지울까요?`, "이미 적은 기록은 그대로 남고, 아래에서 되살릴 수 있어요"))) return;
    setSubNames(({ [id]: _drop, ...rest }) => rest);
    setSubs((s) => s.map((x) => (x.id === id ? { ...x, hidden: true } : x)));
    goneBox.show();
  };
  const showSub = (id: string) => setSubs((s) => {
    const it = s.find((x) => x.id === id);
    if (!it) return s;
    const back: Sub = { id: it.id, name: it.name };
    const rest = s.filter((x) => x.id !== id);
    return [...rest.filter((x) => !x.hidden), back, ...rest.filter((x) => x.hidden)];
  });
  const hide = async () => {
    if (visibleCount <= 1) return;
    if (!(await ask({ title: `${c.name} 분류를 숨길까요?`, note: "이미 적은 기록은 그대로 남고, 숨긴 분류에서 다시 보이게 할 수 있어요", yes: "숨기기" }))) return;
    patch({ hidden: true });
    onBack();
  };

  return (
    <>
      <div className="flex min-h-11 items-center justify-between">
        <button onClick={onBack} className="min-h-11 pr-4 text-[15px] text-accent">‹ 분류 관리</button>
        <button onClick={autoFocus ? onBack : () => void save()} className="min-h-11 pl-4 text-[15px] font-bold text-accent">{autoFocus ? "완료" : "저장"}</button>
      </div>
      <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight">
        <span aria-hidden className="h-3.5 w-3.5 shrink-0 rounded-full" style={{ background: color }} />
        <span className="truncate">{newName}</span>
      </h1>

      <div className="flex flex-col gap-3.5 rounded-2xl bg-white p-3.5">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="cat-name" className="text-[13px] text-sub">이름</label>
          <input
            id="cat-name"
            ref={nameRef}
            value={name}
            maxLength={12}
            enterKeyHint="done"
            onChange={(e) => {
              setName(e.target.value);
              const v = e.target.value.trim();
              if (v && autoFocus) patch({ name: v });
            }}
            onBlur={() => setName(newName)}
            onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
            className="h-11 rounded-[10px] border border-[#D9D4C9] bg-white px-3 text-[15px]"
          />
        </div>
        <div className="flex flex-col gap-2">
          <div className="text-[13px] text-sub">색</div>
          <div className="grid grid-cols-7 gap-2">
            {SWATCHES.map((col, i) => (
              <button
                key={col}
                onClick={() => { setColor(col); if (autoFocus) patch({ color: col }); }}
                aria-label={`색 ${i + 1}${usedBy.has(col) ? " (다른 분류가 쓰는 중)" : ""}`}
                aria-pressed={color === col}
                className="flex aspect-square min-h-9 items-center justify-center rounded-full"
                style={{ background: col, boxShadow: color === col ? "0 0 0 2px #FFFFFF, 0 0 0 4px #8E7CC3" : "none" }}
              >
                {usedBy.has(col) && color !== col && <span className="h-2 w-2 rounded-full bg-white/90" />}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="text-sm font-bold">세부</div>
        <div className="rounded-2xl bg-white py-1 pl-3.5 pr-1.5">
          {subs.length === 0 && (
            <p className="py-3.5 text-[13px] leading-5 text-sub">아직 세부가 없어요</p>
          )}
          {subs.map((s, i) => (
            <SubRow
              key={s.id}
              s={s}
              last={i === subs.length - 1}
              autoFocus={focusSub === s.id}
              name={subNames[s.id] ?? s.name}
              onRename={(v) => {
                if (autoFocus || made.includes(s.id)) setSubs((list) => list.map((x) => (x.id === s.id ? { ...x, name: v } : x)));
                else setSubNames((m) => ({ ...m, [s.id]: v }));
              }}
              onRemove={() => void hideSub(s.id)}
            />
          ))}
        </div>
        <button ref={addBox.ref} onClick={addSub} className="h-11 rounded-xl border-[1.5px] border-dashed border-lavLine bg-white text-sm font-bold text-lavInk">+ 세부 추가</button>
        {hiddenSubs.length > 0 && (
          <div ref={goneBox.ref} className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-xs text-sub">지운 세부 · 눌러서 되살리기</span>
            {hiddenSubs.map((s) => (
              <button key={s.id} onClick={() => showSub(s.id)} className="min-h-[30px] rounded-full border border-line bg-white px-2.5 text-[13px] text-sub">
                {s.name} +
              </button>
            ))}
          </div>
        )}
      </div>

      <button
        onClick={hide}
        disabled={visibleCount <= 1}
        className="mt-auto min-h-12 text-[15px] text-accent disabled:text-sub"
      >
        {visibleCount <= 1 ? "분류가 하나뿐이라 숨길 수 없어요" : "이 분류 숨기기"}
      </button>
    </>
  );
}

function SubRow({ s, name, last, autoFocus, onRename, onRemove }: { s: Sub; name: string; last: boolean; autoFocus: boolean; onRename: (v: string) => void; onRemove: () => void }) {
  const [v, setV] = useState(s.name);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (autoFocus) { ref.current?.focus(); ref.current?.select(); }
  }, [autoFocus]);
  return (
    <div className={`flex h-[50px] items-center gap-1.5 ${last ? "" : "border-b border-[#EFECE5]"}`}>
      <input
        ref={ref}
        aria-label="세부 이름"
        value={v}
        maxLength={12}
        enterKeyHint="done"
        onChange={(e) => {
          setV(e.target.value);
          const t = e.target.value.trim();
          if (t) onRename(t);
        }}
        onBlur={() => setV(name)}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
        className="h-10 min-w-0 flex-1 bg-transparent text-[15px]"
      />
      <button onClick={onRemove} aria-label={`${s.name} 지우기`} className="flex h-11 w-11 items-center justify-center">
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden><path d="M2 2l10 10M12 2L2 12" stroke="#6B675F" strokeWidth="1.8" strokeLinecap="round" /></svg>
      </button>
    </div>
  );
}
