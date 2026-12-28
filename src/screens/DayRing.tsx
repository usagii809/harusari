import { cat, label } from "../lib/categories";
import type { Block } from "../lib/types";
import { HOUR, durKo, hm } from "../lib/time";
import { Dot, tint } from "../ui/parts";

// 오늘 타임라인 원형 보기 (v0.9.53, 12/20 탱이: "몇 시간 동안 뭘 했는지 길이를 모르겠어")
// - 하루 24시간 한 바퀴, 0시가 맨 위, 시계 방향. 기록은 분류 색 조각, 빈 시간은 점선 조각, 지금은 빨간 선
// - 조각을 누르면 목록과 똑같이 기록 고치기 · 빈 시간 채우기
// - 아래에 분류별 합계 (긴 순)

type Item = { kind: "block"; block: Block; start: number; end: number } | { kind: "gap"; start: number; end: number };

const R = 92; // 반지름 (조각 가운데)
const W = 34; // 조각 두께
const C = 130; // 가운데 좌표 (viewBox 260)

const angle = (t: number, ds: number) => ((t - ds) / (24 * HOUR)) * 2 * Math.PI;
const pt = (a: number, r: number) => [C + r * Math.sin(a), C - r * Math.cos(a)] as const;

/** 두께 있는 고리 조각 하나 */
function arc(a0: number, a1: number) {
  const big = a1 - a0 > Math.PI ? 1 : 0;
  const [x0, y0] = pt(a0, R + W / 2);
  const [x1, y1] = pt(a1, R + W / 2);
  const [x2, y2] = pt(a1, R - W / 2);
  const [x3, y3] = pt(a0, R - W / 2);
  return `M${x0} ${y0}A${R + W / 2} ${R + W / 2} 0 ${big} 1 ${x1} ${y1}L${x2} ${y2}A${R - W / 2} ${R - W / 2} 0 ${big} 0 ${x3} ${y3}Z`;
}

export default function DayRing({ items, ds, now, onPick }: { items: Item[]; ds: number; now: number; onPick: (it: Item) => void }) {
  // 합계는 지금까지만. 지금 뒤에 미리 적은 기록은 연한 조각으로만 보여요 (v0.10.65)
  const len = (i: Item) => Math.max(0, Math.min(i.end, now) - i.start);
  const recorded = items.filter((i) => i.kind === "block").reduce((s, i) => s + len(i), 0);
  const gaps = items.filter((i) => i.kind === "gap").reduce((s, i) => s + (i.end - i.start), 0);
  // 분류별 합계 (세부는 합쳐서)
  const sums = new Map<string, number>();
  for (const i of items) if (i.kind === "block" && i.start < now) sums.set(i.block.cat, (sums.get(i.block.cat) ?? 0) + len(i));
  const rows = [...sums.entries()].sort((a, b) => b[1] - a[1]);
  const nowA = angle(now, ds);
  const [nx0, ny0] = pt(nowA, R - W / 2 - 4);
  const [nx1, ny1] = pt(nowA, R + W / 2 + 4);

  return (
    <div className="flex flex-col items-center gap-3 py-3">
      <svg viewBox="0 0 260 260" className="w-full max-w-[300px]" role="img" aria-label={`기록 ${durKo(recorded)}`}>
        {/* 바탕 고리 (아직 안 온 시간) */}
        <circle cx={C} cy={C} r={R} fill="none" stroke="#F1EEE8" strokeWidth={W} />
        {items.map((it) => {
          if (it.end - it.start < 60_000) return null;
          const d = arc(angle(it.start, ds), angle(it.end, ds) - 0.004);
          return it.kind === "block" ? (
            <path key={`b${it.block.id}${it.start}`} d={d} fill={it.start > now ? tint(cat(it.block.cat).color) : cat(it.block.cat).color} onClick={() => onPick(it)} className="cursor-pointer">
              <title>{`${hm(it.start)} – ${hm(it.end, ds)} ${label(it.block.cat, it.block.sub)}`}</title>
            </path>
          ) : (
            <path key={`g${it.start}`} d={d} fill="#FFFFFF" stroke="#D9D4C9" strokeDasharray="3 3" onClick={() => onPick(it)} className="cursor-pointer">
              <title>{`${hm(it.start)} – ${hm(it.end, ds)} 빈 시간`}</title>
            </path>
          );
        })}
        {/* 0 · 6 · 12 · 18시 */}
        {[0, 6, 12, 18].map((h) => {
          const [x, y] = pt((h / 24) * 2 * Math.PI, R + W / 2 + 11);
          return <text key={h} x={x} y={y} textAnchor="middle" dominantBaseline="central" fontSize="11" fill="#9A958C">{h}</text>;
        })}
        {now >= ds && now < ds + 24 * HOUR && <line x1={nx0} y1={ny0} x2={nx1} y2={ny1} stroke="#C2572F" strokeWidth={2.5} strokeLinecap="round" />}
        <text x={C} y={C - 8} textAnchor="middle" fontSize="13" fill="#9A958C">기록</text>
        <text x={C} y={C + 14} textAnchor="middle" fontSize="19" fontWeight="700" fill="#2F2D29">{durKo(recorded)}</text>
      </svg>

      {rows.length > 0 && (
        <div className="flex w-full flex-col">
          {rows.map(([id, ms]) => (
            <div key={id} className="flex min-h-10 items-center gap-2.5 border-b border-[#EFECE5] text-[15px] last:border-b-0">
              <Dot id={id} />
              <span className="flex-1">{cat(id).name}</span>
              <span className="text-sub tabular-nums">{durKo(ms)}</span>
            </div>
          ))}
          {gaps >= 10 * 60_000 && (
            <div className="flex min-h-10 items-center gap-2.5 text-[15px] text-sub">
              <span className="h-2.5 w-2.5 rounded-full border border-dashed border-line" />
              <span className="flex-1">빈 시간</span>
              <span className="tabular-nums">{durKo(gaps)}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
