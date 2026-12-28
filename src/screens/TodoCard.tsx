import { label } from "../lib/categories";
import { keyOf } from "../lib/plans";
import { todosOf, useData, useNow } from "../lib/store";
import { durKo } from "../lib/time";
import { dayNo, doingMs, doingOf, LEVELS, listsOf } from "../lib/todos";
import type { Level } from "../lib/types";
import { Card } from "../ui/parts";

/** 중요도 색 (파스텔 바탕 · 같은 계열 진한 글자, v1.23.122 12/28 탱이): 상 빨강 · 중 노랑 · 하 파랑 */
const LEVEL_COLOR: Record<Level, { background: string; color: string }> = {
  high: { background: "#F9CFCB", color: "#8E2F29" },
  mid: { background: "#FBE6A2", color: "#6A5210" },
  low: { background: "#CDE0F8", color: "#294D7D" }
};
export const levelName = (l?: Level) => LEVELS.find((x) => x.id === l)?.label ?? "";

/** 중요도 동그라미 (상 · 중 · 하). 목록은 작게, 할 일 수정의 선택 버튼은 크게 */
export const LevelDot = ({ level, big }: { level: Level; big?: boolean }) => (
  <span
    role="img"
    aria-label={`중요도 ${levelName(level)}`}
    className={`flex shrink-0 items-center justify-center rounded-full font-bold leading-none ${big ? "h-12 w-12 text-lg" : "h-[26px] w-[26px] text-[13px]"}`}
    style={LEVEL_COLOR[level]}
  >
    {levelName(level)}
  </span>
);

/** 완료 동그라미: 중요도와 상관없이 늘 회색 테두리 */
export const DoneCircle = ({ title, done, onClick }: { title: string; done?: boolean; onClick: () => void }) => (
  <button role="checkbox" aria-checked={!!done} aria-label={`${title} 완료`} onClick={onClick} className="-ml-2.5 flex h-11 w-11 shrink-0 items-center justify-center">
    <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full border-[1.5px] border-[#B9B3A6]">
      {done && <svg aria-hidden width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="#8A857A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2.5 6.5l2.5 2.5 4.5-5.5" /></svg>}
    </span>
  </button>
);

/**
 * 오늘 화면의 할 일 칸 (v1.22.121, 예전 목표 자리). 기록 목록 자리를 덜 뺏게 두 줄만:
 * 제목 "오늘 할 일" + 오늘 몇 개 끝냈는지 (v1.23.124), 그 아래 지금 하는 할 일, 없으면 오늘 할 일의 맨 위(중요도 순). 줄 모양은 할 일 화면과 같아요
 */
export function TodoCard({ onOpen, onStart, onDone }: { onOpen: () => void; onStart: (id: string) => void; onDone: (id: string) => void }) {
  const d = useData();
  const now = useNow();
  const todos = todosOf(d);
  const { today, done, later } = listsOf(todos, now, keyOf(now));
  const doing = doingOf(todos, d.blocks);
  const t = doing ?? today[0];
  const total = today.length + done.length;
  const days = t ? dayNo(t, keyOf(now)) : 1;
  const info = t ? [days > 1 ? `${days}일째` : "", t.cat ? label(t.cat, t.sub) : ""].filter(Boolean).join(" · ") : "";
  return (
    <section className="flex shrink-0 flex-col">
      <button onClick={onOpen} className="flex min-h-11 w-full items-center gap-2 text-left">
        <h2 className="text-[17px] font-bold">오늘 할 일</h2>
        {total > 0 && <span className="text-[13px] text-sub">{done.length} / {total}</span>}
        <span className="ml-auto text-sm font-medium text-accent">전체 ›</span>
      </button>
      <Card className="px-3.5">
      {t ? (
        <div className="flex min-h-[56px] items-center py-1.5">
          <DoneCircle title={t.title} onClick={() => onDone(t.id)} />
          <button onClick={onOpen} className="min-h-11 min-w-0 flex-1 text-left">
            <span className="block truncate text-[15px] font-medium">{t.title}</span>
            {doing
              ? <span className="block truncate text-xs text-sub"><b className="text-accent">하는 중</b> · {durKo(doingMs(doing, d.blocks, now))}째</span>
              : info && <span className="block truncate text-xs text-sub">{info}</span>}
          </button>
          <span className="flex shrink-0 items-center gap-2.5 pl-2.5">
            {t.level && <LevelDot level={t.level} />}
            <button onClick={() => (doing ? onDone(t.id) : onStart(t.id))} className="h-11 rounded-[12px] bg-peach px-4 text-sm font-bold text-peachInk">
              {doing ? "완료" : "시작"}
            </button>
          </span>
        </div>
      ) : (
        <button onClick={onOpen} className="min-h-11 w-full text-left text-[13px] text-sub">
          {total ? "오늘 할 일을 다 했어요" : later.length ? `나중에 할 일 ${later.length}` : "오늘 할 일이 없어요"}
        </button>
      )}
      </Card>
    </section>
  );
}
