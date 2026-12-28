import { useState, type FormEvent } from "react";
import { frequentCats, newId } from "../lib/blocks";
import { label, subsOf, visibleCats } from "../lib/categories";
import { rowsOf } from "../lib/diff";
import { addKey, isKey, keyOf, parseKey } from "../lib/plans";
import { getData, setTodos, todosOf, useData, useNow } from "../lib/store";
import { dateShort } from "../lib/time";
import { dayNo, isDoing, LEVELS, listsOf, placeOf, putTodo, toToday, type Place } from "../lib/todos";
import type { Level, Todo } from "../lib/types";
import { askEdit, askRemove } from "../ui/Confirm";
import { CatGrid, SubChips } from "../ui/entry";
import { MemoBox } from "../ui/MemoBox";
import { Card, Seg, Sheet } from "../ui/parts";
import { useReveal } from "../ui/useReveal";
import { DateRow } from "./PlanSheet";
import { DoneCircle, LevelDot, levelName } from "./TodoCard";

interface Acts { onStart: (id: string) => void; onDone: (id: string) => void; onUndo: (id: string) => void }

const PLACES: { id: Place; label: string }[] = [{ id: "today", label: "오늘 할 일" }, { id: "later", label: "나중에 할 일" }];

/** 할 일 화면 (v1.22.121, 12/28 탱이 "모든 할 일을 하나로"). 오늘 화면의 할 일 칸에서 열려요 */
export default function Todos({ onStart, onDone, onUndo, onClose }: Acts & { onClose: () => void }) {
  const d = useData();
  const now = useNow();
  const todayKey = keyOf(now);
  const { today, done, later } = listsOf(todosOf(d), now, todayKey);
  const [text, setText] = useState("");
  const [place, setPlace] = useState<Place>("today");
  const [edit, setEdit] = useState<string | null>(null);

  const add = (e: FormEvent) => {
    e.preventDefault();
    const title = text.trim();
    if (!title) return;
    setTodos((ts) => putTodo(ts, { id: newId(), title, memo: "", at: Date.now(), ...(place === "today" ? { today: true, from: keyOf(Date.now()) } : {}) }));
    setText("");
  };
  const row = (t: Todo) => (
    <Row key={t.id} t={t} todayKey={todayKey} doing={isDoing(t, d.blocks)} onOpen={() => setEdit(t.id)} onDone={() => onDone(t.id)} onUndo={() => onUndo(t.id)} />
  );
  const editing = edit ? todosOf(d).find((t) => t.id === edit) : undefined;

  return (
    <>
      <Sheet title="할 일" heading="할 일" onClose={onClose}>
        <form onSubmit={add} className="flex gap-2">
          <input
            aria-label="할 일 적기"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="할 일 적기"
            maxLength={100}
            enterKeyHint="done"
            autoComplete="off"
            className="h-12 min-w-0 flex-1 rounded-[12px] border border-line bg-white px-3.5 text-[15px] outline-none focus:border-lavStrong"
          />
          <button disabled={!text.trim()} className="h-12 shrink-0 rounded-[12px] bg-peach px-4 text-sm font-bold text-peachInk disabled:opacity-50">추가</button>
        </form>
        <Seg label="언제 할 일인지" value={place} options={PLACES} onChange={setPlace} />

        <Head title="오늘 할 일" count={today.length} />
        <Card className="px-3.5 py-1">{today.length ? today.map(row) : <Empty>오늘 할 일이 없어요</Empty>}</Card>

        {done.length > 0 && (
          <>
            <Head title="오늘 완료한 일" count={done.length} />
            <Card className="px-3.5 py-1">{done.map(row)}</Card>
          </>
        )}

        <Head title="나중에 할 일" count={later.length} />
        <Card className="mb-3 px-3.5 py-1">{later.length ? later.map(row) : <Empty>비어 있어요</Empty>}</Card>
      </Sheet>
      {editing && <TodoSheet key={editing.id} todo={editing} onStart={onStart} onClose={() => setEdit(null)} />}
    </>
  );
}

const Head = ({ title, count }: { title: string; count: number }) => (
  <div className="flex items-baseline justify-between pt-1.5">
    <h2 className="text-[17px] font-bold">{title}</h2>
    <span className="text-[13px] text-sub">{count || ""}</span>
  </div>
);
const Empty = ({ children }: { children: string }) => <div className="py-4 text-center text-sm text-sub">{children}</div>;

const againKo = (key: string) => { const d = new Date(parseKey(key)); return `${d.getMonth() + 1}월 ${d.getDate()}일 다시 보기`; };

/** 한 줄: 동그라미(완료) · 제목(수정) · 중요도 · 나중에 할 일이면 오늘로 이동, 완료한 일이면 완료 취소 */
function Row({ t, todayKey, doing, onOpen, onDone, onUndo }: { t: Todo; todayKey: string; doing: boolean; onOpen: () => void; onDone: () => void; onUndo: () => void }) {
  const done = t.done !== undefined;
  const place = placeOf(t, todayKey);
  const again = place === "later" ? t.later : undefined;
  const days = done ? 1 : dayNo(t, todayKey);
  const info = [t.cat ? label(t.cat, t.sub) : "", t.memo.split("\n")[0]].filter(Boolean).join(" · ");
  // 앞에 붙는 상태: 하는 중 · 며칠째 · 다시 볼 날
  const state = [doing ? "하는 중" : "", days > 1 ? `${days}일째` : "", again ? againKo(again) : ""].filter(Boolean).join(" · ");
  const textBtn = "min-h-11 whitespace-nowrap text-[13px] font-medium text-accent";
  return (
    <div className="flex min-h-[52px] items-center border-b border-[#EFECE5] last:border-0">
      <DoneCircle title={t.title} done={done} onClick={done ? onUndo : onDone} />
      <button onClick={done ? undefined : onOpen} disabled={done} className="min-h-11 min-w-0 flex-1 py-1.5 text-left">
        <span className={`block break-words text-[15px] ${done ? "text-sub line-through" : "font-medium"}`}>{t.title}</span>
        {!done && (state || info) && (
          <span className="block truncate text-xs text-sub">
            {state && <span className={doing ? "font-bold text-accent" : ""}>{state}</span>}
            {state && info && " · "}
            {info}
          </span>
        )}
      </button>
      <span className="flex shrink-0 items-center gap-2.5 pl-2.5">
        {done ? <button onClick={onUndo} aria-label={`${t.title} 완료 취소`} className={textBtn}>완료 취소</button> : t.level && <LevelDot level={t.level} />}
        {!done && place === "later" && !doing && <button onClick={() => setTodos((ts) => putTodo(ts, toToday(t, todayKey)))} aria-label={`${t.title} 오늘로 이동`} className={textBtn}>오늘로 이동</button>}
      </span>
    </div>
  );
}

/** 고를 수 있는 분류: 자주 쓰는 순서 (빠른 입력 · 일정과 같게). 수면은 빼요 */
const catList = (keep?: string) => {
  const ids = frequentCats(getData().blocks, Date.now(), visibleCats().map((c) => c.id).filter((id) => id !== "sleep"));
  return keep && !ids.includes(keep) ? [...ids, keep] : ids;
};

function CatPick({ cat, sub, onChange }: { cat: string; sub: string; onChange: (cat: string, sub: string) => void }) {
  const [ids] = useState(() => catList(cat));
  const [all, setAll] = useState(false);
  const subBox = useReveal<HTMLDivElement>();
  return (
    <>
      <CatGrid
        ids={ids}
        value={cat}
        onPick={(id) => { if (cat === id) subBox.hold(); else subBox.show(); onChange(cat === id ? "" : id, ""); }}
        open={all}
        onToggle={() => setAll(!all)}
      />
      {cat && <div ref={subBox.ref}><SubChips catId={cat} subs={subsOf(cat, sub)} value={sub} onPick={(s) => onChange(cat, s)} /></div>}
    </>
  );
}

/** 중요도 고르기: 다시 누르면 해제 */
const LevelPick = ({ value, onChange }: { value?: Level; onChange: (l?: Level) => void }) => (
  <Card className="flex min-h-[72px] items-center justify-between px-4 text-[15px]">
    <span>중요도</span>
    <span role="group" aria-label="중요도" className="flex gap-2.5">
      {LEVELS.map((l) => (
        <button key={l.id} aria-pressed={value === l.id} aria-label={l.label} onClick={() => onChange(value === l.id ? undefined : l.id)} className={`rounded-full border-[3px] p-[3px] ${value === l.id ? "border-lavStrong" : "border-transparent"}`}>
          <LevelDot level={l.id} big />
        </button>
      ))}
    </span>
  </Card>
);

const dayKo = (key?: string) => (key && isKey(key) ? dateShort(parseKey(key)) : "");
const placeKo = (p: Place) => PLACES.find((x) => x.id === p)!.label;

/** 할 일 수정 */
function TodoSheet({ todo, onStart, onClose }: { todo: Todo; onStart: (id: string) => void; onClose: () => void }) {
  const todayKey = keyOf(useNow(60_000));
  const { blocks } = useData();
  const was = placeOf(todo, todayKey);
  /** 지금 나중에 할 일일 때만 남은 날짜가 있어요 (된 날짜는 오늘 할 일이라 없는 것으로) */
  const wasLater = was === "later" ? (todo.later ?? "") : "";
  const [title, setTitle] = useState(todo.title);
  const [place, setPlace] = useState<Place>(was);
  /** 다시 볼 날. "" = 없음 */
  const [later, setLater] = useState(wasLater);
  const [level, setLevel] = useState(todo.level);
  const [cat, setCat] = useState(todo.cat ?? "");
  const [sub, setSub] = useState(todo.sub ?? "");
  const [memo, setMemo] = useState(todo.memo);
  const placeBox = useReveal<HTMLDivElement>();
  const doing = isDoing(todo, blocks);

  const name = title.trim();
  const again = place === "later" ? later : "";
  const problem = !name ? "제목을 적어주세요" : again && (!isKey(again) || again <= todayKey) ? "내일부터 고를 수 있어요" : "";

  /** 바뀐 게 있으면 물어보고 저장. 취소하면 false */
  const save = async (): Promise<boolean> => {
    if (problem) return false;
    const rows = rowsOf([
      ["제목", todo.title, name],
      ["언제", placeKo(was), placeKo(place)],
      ["다시 볼 날", dayKo(wasLater), dayKo(again)],
      ["중요도", levelName(todo.level), levelName(level)],
      ["분류", todo.cat ? label(todo.cat, todo.sub) : "", cat ? label(cat, sub) : ""],
      ["메모", todo.memo.trim(), memo.trim()]
    ]);
    if (!rows.length) return true;
    if (!(await askEdit(rows))) return false;
    setTodos((ts) => {
      const cur = ts.find((x) => x.id === todo.id);
      if (!cur) return ts; // 묻는 사이 다른 기기에서 지웠어요
      const { today: _t, from: _f, level: _l, later: _d, cat: _c, sub: _s, ...rest } = cur;
      const moved = place === "today" ? toToday(cur, todayKey) : null;
      return putTodo(ts, {
        ...rest,
        title: name,
        memo: memo.trim(),
        ...(moved ? { today: true, from: moved.from } : again ? { later: again } : {}),
        ...(level ? { level } : {}),
        ...(cat ? { cat, ...(sub ? { sub } : {}) } : {})
      });
    });
    return true;
  };
  const saveClose = async () => { if (await save()) onClose(); };
  const start = async () => { if (await save()) { onClose(); onStart(todo.id); } };
  const remove = async () => {
    if (!(await askRemove(`"${todo.title}" 할 일을 지울까요?`))) return;
    setTodos((ts) => ts.filter((x) => x.id !== todo.id));
    onClose();
  };

  return (
    <Sheet
      title="할 일 수정"
      heading="할 일 수정"
      onClose={onClose}
      right={<button onClick={saveClose} disabled={!!problem} className="min-h-11 pl-4 text-[15px] font-bold text-accent disabled:opacity-40">저장</button>}
    >
      <input
        aria-label="제목"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="제목"
        maxLength={100}
        className="mb-1 h-14 w-full rounded-none border-b border-line bg-transparent px-1 !text-[22px] font-bold outline-none placeholder:text-[#B9B4A9] focus:border-lavStrong"
      />
      <Seg label="언제" value={place} options={PLACES} onChange={(p) => { setPlace(p); if (p === "today") placeBox.hold(); else placeBox.show(); }} />
      {place === "later" && (
        <div ref={placeBox.ref}>
          <Card className="flex items-center overflow-hidden">
            <div className="min-w-0 flex-1"><DateRow label="다시 볼 날" value={later} min={addKey(todayKey, 1)} onChange={setLater} /></div>
            {later && <button onClick={() => setLater("")} aria-label="다시 볼 날 해제" className="min-h-11 pl-1 pr-4 text-sm font-medium text-accent">해제</button>}
          </Card>
        </div>
      )}
      <LevelPick value={level} onChange={setLevel} />
      <Card className="flex flex-col gap-2.5 p-3">
        <CatPick cat={cat} sub={sub} onChange={(c, s) => { setCat(c); setSub(s); }} />
        <MemoBox label="메모" placeholder="메모" value={memo} onChange={setMemo} />
        <div className="flex gap-2">
          <button onClick={saveClose} disabled={!!problem} className={`h-[52px] flex-1 rounded-[14px] text-base font-bold disabled:opacity-50 ${doing ? "bg-peach text-peachInk" : "bg-lav text-lavInk"}`}>{problem || "저장"}</button>
          {!doing && !problem && <button onClick={start} className="h-[52px] flex-1 rounded-[14px] bg-peach text-base font-bold text-peachInk">시작</button>}
        </div>
        <button onClick={remove} className="min-h-11 text-sm text-sub">삭제</button>
      </Card>
    </Sheet>
  );
}

/** 분류 없는 할 일을 시작할 때: 분류를 고르면 할 일에도 남아요 */
export function StartPick({ id, onStart, onClose }: { id: string; onStart: (id: string) => void; onClose: () => void }) {
  const [cat, setCat] = useState("");
  const [sub, setSub] = useState("");
  const start = () => {
    setTodos((ts) => ts.map((t) => { if (t.id !== id) return t; const { sub: _s, ...rest } = t; return { ...rest, cat, ...(sub ? { sub } : {}) }; }));
    onStart(id);
  };
  return (
    <div className="fixed inset-0 z-40 flex items-end bg-black/30" onClick={onClose} role="dialog" aria-modal="true" aria-label="어떤 분류인가요?">
      <div className="safe-bottom mx-auto flex max-h-[90dvh] w-full max-w-md flex-col gap-3 overflow-y-auto rounded-t-3xl bg-ground px-5 pt-5" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-[17px] font-bold">어떤 분류인가요?</h2>
        <CatPick cat={cat} sub={sub} onChange={(c, s) => { setCat(c); setSub(s); }} />
        <button onClick={start} disabled={!cat} className="mb-3 h-[54px] shrink-0 rounded-[14px] bg-peach text-base font-bold text-peachInk disabled:opacity-40">시작</button>
      </div>
    </div>
  );
}
