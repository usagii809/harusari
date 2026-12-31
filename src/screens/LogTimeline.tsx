import { cat, label } from "../lib/categories";
import { endOf } from "../lib/blocks";
import type { Occ } from "../lib/plans";
import { durKo, hm, HOUR, STEP } from "../lib/time";
import type { Block } from "../lib/types";
import { tint } from "../ui/parts";

export const RH = 6; // 5분 한 줄 높이 (px). 10분에 12px로 예전과 같은 길이예요 (v0.10)

/** 시각 → 타임라인 안 높이 (px). 보이는 범위 밖이면 끝에 붙여요 */
export const yIn = (win: [number, number], t: number) => ((Math.max(win[0], Math.min(win[1], t)) - win[0]) / STEP) * RH;

/** 빠른 입력 타임라인의 그림: 눈금 · 지금 뒤 바탕 · 일정 · 빈 시간 · 기록 · 지금 선. 누르기 · 끌기는 LogSheet가 해요 */
export default function LogTimeline({ win, ds, de, now, isToday, planFrom, plans, gaps, blocks, hideNow }: {
  win: [number, number];
  ds: number;
  de: number;
  now: number;
  isToday: boolean;
  planFrom: number;
  plans: Occ[];
  gaps: [number, number][];
  blocks: Block[];
  /** 고른 칸의 손잡이가 "지금" 글자 자리에 있으면 글자는 빼요 (선은 그대로) */
  hideNow: boolean;
}) {
  const yOf = (t: number) => yIn(win, t);
  const rows = Math.round((win[1] - win[0]) / STEP);
  return (
    <>
      {Array.from({ length: rows + 1 }, (_, i) => {
        const off = (win[0] + i * STEP - ds) % HOUR;
        // 줄은 10분마다 (5분마다 그리면 너무 빽빽해요)
        if (off % (2 * STEP) !== 0) return null;
        return <div key={i} className={`absolute inset-x-0 border-t ${off === 0 ? "border-line" : "border-[#F3F0EA]"}`} style={{ top: i * RH }} />;
      })}
      {/* 여기까지 전날 (v1.24) · 여기부터 다음 날 (v1.20) */}
      {win[0] < ds && <div className="absolute inset-x-0 border-t-2 border-lavLine" style={{ top: yOf(ds) - 1 }} />}
      {win[1] > de && <div className="absolute inset-x-0 border-t-2 border-lavLine" style={{ top: yOf(de) - 1 }} />}
      {/* 지금 뒤 (연한 보라 바탕) */}
      {isToday && planFrom < win[1] && planFrom < de && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-[#F9F7FD]" style={{ top: yOf(now) }} />
      )}
      {plans.map((o) => {
        const top = yOf(Math.max(o.start, planFrom));
        const h = Math.max(6, yOf(o.end) - top - 2);
        if (o.end <= win[0] || o.start >= win[1]) return null;
        const c = o.plan.cat;
        // 분류가 있으면(자동 시작 일정) 기록처럼 연한 분류 색, 없으면 점선 (그냥 일정)
        return (
          <div
            key={o.plan.id + o.start}
            className={`pointer-events-none absolute inset-x-0 flex items-baseline gap-1.5 overflow-hidden rounded-lg px-2 text-[13px] ${c ? "" : "border-[1.5px] border-dashed border-lavStrong bg-white/80"}`}
            style={{ top: top + 1, height: h, paddingTop: h >= 20 ? 3 : 0, ...(c ? { background: tint(cat(c).color) } : {}) }}
          >
            {h >= 14 && (
              <>
                <span className="min-w-0 truncate font-bold">{o.plan.title}</span>
                <span className="truncate text-xs text-[#4A4740]">{c ? cat(c).name : ""}</span>
                {/* 보이는 범위에서 잘리면 끝 시각을 적어요 (v0.12.80, 15시까지인데 13시에 끝나 보이던 것) */}
                {o.end > win[1] && <span className="ml-auto mr-[52px] shrink-0 text-xs text-[#4A4740]">~{hm(o.end, ds)}</span>}
              </>
            )}
          </div>
        );
      })}
      {gaps.filter(([a, b]) => b > win[0] && a < win[1] && b - a >= 2 * STEP).map(([a, b]) => {
        const h = yOf(b) - yOf(a) - 2;
        return (
          <div key={a} className="absolute inset-x-0 flex items-center justify-center rounded-lg border-[1.5px] border-dashed border-[#D9D4C9] text-xs text-sub" style={{ top: yOf(a) + 1, height: h }}>
            {h >= 18 ? `빈 시간 · ${durKo(b - a)}` : ""}
          </div>
        );
      })}
      {blocks.filter((b) => Math.max(endOf(b, now), b.until ?? 0) > win[0] && b.start < win[1]).map((b) => {
        // 끝 예정이 있는 지금 하는 일은 그 시각까지 한 칸으로: 지금까지는 진하게, 그 뒤는 연하게 (v0.10)
        const until = b.end === null && b.until ? b.until : 0;
        const end = Math.max(endOf(b, now), until);
        const h = Math.max(4, yOf(end) - yOf(b.start) - 2);
        const color = cat(b.cat).color;
        // 지금 뒤에 미리 적은 기록은 통째로 연하게 (v0.10.65)
        const cut = b.end !== null && b.start > now ? 0 : until > now ? Math.max(0, Math.min(100, ((yOf(now) - yOf(b.start) - 1) / h) * 100)) : 100;
        return (
          <div
            key={b.id + b.start}
            className="absolute inset-x-0 flex items-baseline gap-1.5 overflow-hidden rounded-lg px-2 text-[13px]"
            style={{
              top: yOf(b.start) + 1,
              height: h,
              background: cut < 100 ? `linear-gradient(to bottom, ${color} ${cut}%, ${tint(color)} ${cut}%)` : color,
              paddingTop: h >= 20 ? 3 : 0
            }}
          >
            {h >= 14 && (
              <>
                <span className="shrink-0 font-bold">{label(b.cat, b.sub)}</span>
                <span className="truncate text-xs text-[#4A4740]">{b.end === null ? "지금 하는 일" : b.memo}</span>
              </>
            )}
          </div>
        );
      })}
      {isToday && now >= win[0] && now <= win[1] && (
        <>
          <div className="pointer-events-none absolute -left-1.5 right-0 border-t-2 border-accent" style={{ top: yOf(now) }} />
          {!hideNow && <div className="pointer-events-none absolute right-0 bg-white px-1 text-[11px] font-bold text-accent" style={{ top: yOf(now) - 15 }}>지금 {hm(now)}</div>}
        </>
      )}
    </>
  );
}

/** 기록과 겹친 분류 없는 일정: 기록 위 오른쪽에 작은 점선 칸 (v1.20.117). 오른쪽 끝은 Now 버튼 자리라 비워요 */
export function PlanChips({ win, planFrom, plans }: { win: [number, number]; planFrom: number; plans: Occ[] }) {
  return (
    <>
      {plans.filter((o) => o.end > win[0] && o.start < win[1]).map((o) => {
        const top = yIn(win, Math.max(o.start, planFrom));
        return (
          <div
            key={o.plan.id + o.start}
            data-plan={o.plan.id}
            className="absolute left-[22%] right-[60px] flex items-center overflow-hidden rounded-lg border-[1.5px] border-dashed border-lavStrong bg-white/90 px-2 text-xs font-bold"
            style={{ top: top + 1, height: Math.max(18, yIn(win, o.end) - top - 2) }}
          >
            <span className="min-w-0 truncate">{o.plan.title}</span>
          </div>
        );
      })}
    </>
  );
}
