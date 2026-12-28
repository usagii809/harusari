import { label } from "../lib/categories";
import { keyOf } from "../lib/plans";
import { todosOf, useData, useNow } from "../lib/store";
import { durKo } from "../lib/time";
import { running } from "../lib/blocks";
import { doingOf, listsOf } from "../lib/todos";
import { Card } from "../ui/parts";

/** 할 일 작은 표시 (제일 중요 · 하는 중) */
export const Tag = ({ children }: { children: string }) => <span className="shrink-0 whitespace-nowrap rounded-lg bg-lav px-2 py-1 text-xs font-bold text-lavInk">{children}</span>;

/**
 * 오늘 화면의 할 일 칸 (v1.22.121, 예전 목표 자리). 기록 목록 자리를 덜 뺏게 두 줄만:
 * 지금 하는 할 일, 없으면 제일 중요한 것(없으면 먼저 적은 것) + 오늘 몇 개 끝냈는지
 */
export function TodoCard({ onOpen, onStart, onDone }: { onOpen: () => void; onStart: (id: string) => void; onDone: (id: string) => void }) {
  const d = useData();
  const now = useNow();
  const todos = todosOf(d);
  const { today, done, inbox } = listsOf(todos, now, keyOf(now));
  const doing = doingOf(todos, d.blocks);
  const t = doing ?? today[0];
  const total = today.length + done.length;
  const run = doing && running(d.blocks);
  const info = run ? `${durKo(Math.max(0, now - run.start))}째` : t?.cat ? label(t.cat, t.sub) : "";
  return (
    <Card className="shrink-0 divide-y divide-[#EFECE5] px-3.5">
      {t && (
        <div className="flex min-h-[56px] items-center gap-2.5 py-1.5">
          {doing ? <Tag>하는 중</Tag> : t.top && <Tag>제일 중요</Tag>}
          <button onClick={onOpen} className="min-h-11 min-w-0 flex-1 text-left">
            <span className="block truncate text-[15px] font-medium">{t.title}</span>
            {info && <span className="block truncate text-xs text-sub">{info}</span>}
          </button>
          <button onClick={() => (doing ? onDone(t.id) : onStart(t.id))} className="h-11 shrink-0 rounded-[12px] bg-peach px-4 text-sm font-bold text-peachInk">
            {doing ? "완료" : "시작"}
          </button>
        </div>
      )}
      <button onClick={onOpen} className="flex min-h-11 w-full items-center justify-between gap-3 text-left text-[13px] text-sub">
        <span>{total ? `오늘 할 일 ${done.length} / ${total}` : inbox.length ? `수집함 ${inbox.length}` : "오늘 할 일이 없어요"}</span>
        <span className="font-medium text-accent">할 일 ›</span>
      </button>
    </Card>
  );
}
