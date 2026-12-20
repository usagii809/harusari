import { useEffect, useState, useSyncExternalStore } from "react";
import type { AppData, Block, Goal } from "./types";

// 지금은 이 기기(브라우저)에만 저장해요. Firebase 동기화는 다음 단계에서 붙여요.
const KEY = "harusari:v1";

export const DEFAULT_GOALS: Goal[] = [
  { id: "g-read", cat: "read", kind: "day", minutes: 30 },
  { id: "g-exercise", cat: "exercise", kind: "weekCount", count: 3 },
  { id: "g-study", cat: "study", kind: "weekMinutes", minutes: 300 }
];

function load(): AppData {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d = JSON.parse(raw) as AppData;
      if (d && Array.isArray(d.blocks)) return { ...d, goals: Array.isArray(d.goals) ? d.goals : DEFAULT_GOALS };
    }
  } catch { /* 못 읽으면 새로 시작 */ }
  return { v: 1, blocks: [], goals: DEFAULT_GOALS };
}

let data: AppData = load();
const listeners = new Set<() => void>();

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* 저장 공간이 없을 때 */ }
}

export function update(fn: (d: AppData) => AppData) {
  data = fn(data);
  save();
  listeners.forEach((l) => l());
}
export const setBlocks = (fn: (b: Block[]) => Block[]) => update((d) => ({ ...d, blocks: fn(d.blocks) }));

const subscribe = (l: () => void) => { listeners.add(l); return () => listeners.delete(l); };
export const useData = () => useSyncExternalStore(subscribe, () => data);

/** 다른 탭에서 바뀌면 따라가요 */
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === KEY) { data = load(); listeners.forEach((l) => l()); }
  });
}

/** 백업 · 복원 (기기에만 저장하니까 꼭 필요해요) */
export const exportJson = () => JSON.stringify(data, null, 1);
export function importJson(text: string): boolean {
  try {
    const d = JSON.parse(text) as AppData;
    if (!d || !Array.isArray(d.blocks)) return false;
    update(() => ({ ...d, v: 1, goals: Array.isArray(d.goals) ? d.goals : DEFAULT_GOALS }));
    return true;
  } catch { return false; }
}

/** 지금 시각 (step ms마다 다시 그려요) */
export function useNow(step = 15_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), step);
    const vis = () => setNow(Date.now());
    document.addEventListener("visibilitychange", vis);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", vis); };
  }, [step]);
  return now;
}
