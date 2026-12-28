import { useState, type FormEvent } from "react";
import { frequentCats, newId } from "../lib/blocks";
import { label, subsOf, visibleCats } from "../lib/categories";
import { rowsOf } from "../lib/diff";
import { addKey, isKey, keyOf, parseKey } from "../lib/plans";
import { getData, setTodos, todosOf, update, useData, useNow } from "../lib/store";
import { dateShort } from "../lib/time";
import { isDoing, listsOf, placeOf, putTodo, reopenTodo, toToday, type Place } from "../lib/todos";
import type { Todo } from "../lib/types";
import { askEdit, askRemove } from "../ui/Confirm";
import { CatGrid, SubChips } from "../ui/entry";
import { MemoBox } from "../ui/MemoBox";
import { Card, Seg, Sheet, Switch } from "../ui/parts";
import { useReveal } from "../ui/useReveal";
import { DateRow } from "./PlanSheet";
import { Tag } from "./TodoCard";

interface Acts { onStart: (id: string) => void; onDone: (id: string) => void }

/** 할 일 화면 (v1.22.121, 12/28 탱이 "모든 할 일을 하나로"). 오늘 화면의 할 일 칸에서 열려요 */
export default function Todos({ onStart, onDone, onClose }: Acts & { onClose: () => void }) {
  const d = useData();
  const now = useNow();
  const todayKey = keyOf(now);
  const { today, done, inbox, later } = listsOf(todosOf(d), now, todayKey);
  const [text, setText] = useState("");
  const [edit, setEdit] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const laterBox = useReveal<HTMLDivElement>();

  const add = (e: FormEvent) => {
    e.preventDefault();
    const title = text.trim();
    if (!title) return;
    setTodos((ts) => putTodo(ts, { id: newId(), title, memo: "", at: Date.now() }));
    setText("");
  };
  const row = (t: Todo) => (
    <Row key={t.id} t={t} todayKey={todayKey} doing={isDoing(t, d.blocks)} onOpen={() => setEdit(t.id)} onCheck={() => (t.done === undefined ? onDone(t.id) : update((x) => reopenTodo(x, t.id)))} />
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

        <Head title="오늘" count={today.length + done.length ? `${done.length} / ${today.length + done.length}` : ""} />
        <Card className="px-3.5 py-1">
          {today.length + done.length ? [...today, ...done].map(row) : <Empty>오늘 할 일이 없어요</Empty>}
        </Card>

        <Head title="수집함" count={inbox.length ? String(inbox.length) : ""} />
        <Card className="px-3.5 py-1">{inbox.length ? inbox.map(row) : <Empty>비어 있어요</Empty>}</Card>

        {later.length > 0 && (
          <Card className="mb-3 px-3.5 py-1">
            <button
              onClick={() => { if (open) laterBox.hold(); else laterBox.show(); setOpen(!open); }}
              aria-expanded={open}
              className="flex min-h-11 w-full items-center justify-between text-left text-[15px]"
            >
              <span>나중에 다시 보기</span>
              <span className="text-[13px] text-sub">{later.length} {open ? "접기" : "›"}</span>
            </button>
            {open && <div ref={laterBox.ref} className="border-t border-[#EFECE5]">{later.map(row)}</div>}
          </Card>
        )}
      </Sheet>
      {editing && <TodoSheet key={editing.id} todo={editing} onStart={onStart} onClose={() => setEdit(null)} />}
    </>
  );
}

const Head = ({ title, count }: { title: string; count: string }) => (
  <div className="flex items-baseline justify-between pt-1.5">
    <h2 className="text-[17px] font-bold">{title}</h2>
    <span className="text-[13px] text-sub">{count}</span>
  </div>
);
const Empty = ({ children }: { children: string }) => <div className="py-4 text-center text-sm text-sub">{children}</div>;

/** 한 줄: 동그라미(완료) · 제목(고치기) · 수집함이면 오늘로 */
function Row({ t, todayKey, doing, onOpen, onCheck }: { t: Todo; todayKey: string; doing: boolean; onOpen: () => void; onCheck: () => void }) {
  const done = t.done !== undefined;
  const at = placeOf(t, todayKey);
  const info = [t.cat ? label(t.cat, t.sub) : "", t.memo.split("\n")[0]].filter(Boolean).join(" · ");
  return (
    <div className="flex min-h-[52px] items-center border-b border-[#EFECE5] last:border-0">
      <button role="checkbox" aria-checked={done} aria-label={`${t.title} 완료`} onClick={onCheck} className="-ml-2.5 flex h-11 w-11 shrink-0 items-center justify-center">
        <span className={`flex h-[22px] w-[22px] items-center justify-center rounded-full ${done ? "bg-lavStrong" : "border-[1.5px] border-[#B9B3A6]"}`}>
          {done && <svg aria-hidden width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2.5 6.5l2.5 2.5 4.5-5.5" /></svg>}
        </span>
      </button>
      <button onClick={done ? undefined : onOpen} disabled={done} className="min-h-11 min-w-0 flex-1 py-1.5 text-left">
        <span className={`block break-words text-[15px] ${done ? "text-sub line-through" : "font-medium"}`}>{t.title}</span>
        {!done && info && <span className="block truncate text-xs text-sub">{info}</span>}
      </button>
      {!done && (
        <span className="flex shrink-0 items-center pl-2">
          {doing ? <Tag>하는 중</Tag> : at === "today" && t.top ? <Tag>제일 중요</Tag> : null}
          {at === "inbox" && !doing && <button onClick={() => setTodos((ts) => putTodo(ts, toToday(t)))} className="min-h-11 pl-2 text-[13px] font-medium text-accent">오늘로</button>}
          {at === "later" && <span className="text-[13px] text-sub">{dateShort(parseKey(t.later!))}</span>}
        </span>
      )}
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

const PLACES: { id: Place; label: string }[] = [{ id: "today", label: "오늘" }, { id: "inbox", label: "수집함" }, { id: "later", label: "나중에 다시 보기" }];
const whenOf = (p: Place, later: string) => (p === "later" ? `${dateShort(parseKey(later))}에 다시 보기` : p === "today" ? "오늘" : "수집함");

/** 할 일 고치기 */
function TodoSheet({ todo, onStart, onClose }: { todo: Todo; onStart: (id: string) => void; onClose: () => void }) {
  const todayKey = keyOf(useNow(60_000));
  const { blocks } = useData();
  const was = placeOf(todo, todayKey);
  const [title, setTitle] = useState(todo.title);
  const [place, setPlace] = useState<Place>(was);
  const [later, setLater] = useState(was === "later" ? todo.later! : addKey(todayKey, 14));
  const [top, setTop] = useState(!!todo.top);
  const [cat, setCat] = useState(todo.cat ?? "");
  const [sub, setSub] = useState(todo.sub ?? "");
  const [memo, setMemo] = useState(todo.memo);
  const placeBox = useReveal<HTMLDivElement>();
  const doing = isDoing(todo, blocks);

  const name = title.trim();
  const problem = !name ? "제목을 적어주세요" : place === "later" && (!isKey(later) || later <= todayKey) ? "내일부터 고를 수 있어요" : "";

  /** 바뀐 게 있으면 물어보고 저장. 취소하면 false */
  const save = async (): Promise<boolean> => {
    if (problem) return false;
    const isTop = place === "today" && top;
    const rows = rowsOf([
      ["제목", todo.title, name],
      ["언제", whenOf(was, todo.later ?? ""), whenOf(place, later)],
      ["제일 중요", todo.top ? "켜짐" : "꺼짐", isTop ? "켜짐" : "꺼짐"],
      ["분류", todo.cat ? label(todo.cat, todo.sub) : "", cat ? label(cat, sub) : ""],
      ["메모", todo.memo.trim(), memo.trim()]
    ]);
    if (!rows.length) return true;
    if (!(await askEdit(rows))) return false;
    setTodos((ts) => {
      const cur = ts.find((x) => x.id === todo.id);
      if (!cur) return ts; // 묻는 사이 다른 기기에서 지웠어요
      const { today: _t, top: _p, later: old, cat: _c, sub: _s, ...rest } = cur;
      return putTodo(ts, {
        ...rest,
        title: name,
        memo: memo.trim(),
        ...(place === "today" ? { today: true, ...(isTop ? { top: true } : {}) } : place === "later" ? { later } : was === "inbox" && old ? { later: old } : {}),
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
      <Seg label="언제" value={place} options={PLACES} onChange={(p) => { setPlace(p); if (p === "inbox") placeBox.hold(); else placeBox.show(); }} />
      {place !== "inbox" && (
        <div ref={placeBox.ref}>
          <Card className="overflow-hidden">
            {place === "today" ? (
              <div className="flex min-h-[52px] items-center justify-between px-4 text-[15px]">
                <span>제일 중요</span>
                <Switch on={top} onChange={() => setTop(!top)} label="제일 중요" />
              </div>
            ) : (
              <DateRow label="다시 볼 날" value={later} min={addKey(todayKey, 1)} onChange={setLater} />
            )}
          </Card>
        </div>
      )}
      <Card className="flex flex-col gap-2.5 p-3">
        <CatPick cat={cat} sub={sub} onChange={(c, s) => { setCat(c); setSub(s); }} />
        <MemoBox label="메모" placeholder="메모" value={memo} onChange={setMemo} />
        <div className="flex gap-2">
          <button onClick={saveClose} disabled={!!problem} className={`h-[52px] flex-1 rounded-[14px] text-base font-bold disabled:opacity-50 ${doing ? "bg-peach text-peachInk" : "bg-lav text-lavInk"}`}>{problem || "저장하기"}</button>
          {!doing && !problem && <button onClick={start} className="h-[52px] flex-1 rounded-[14px] bg-peach text-base font-bold text-peachInk">지금 시작</button>}
        </div>
        <button onClick={remove} className="min-h-11 text-sm text-sub">이 할 일 지우기</button>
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
