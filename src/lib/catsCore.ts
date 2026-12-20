// 분류 목록 다듬기 (Firebase · 기기 저장 없이 테스트할 수 있는 부분, v0.7.0)
import type { Category, Sub } from "./types";

/**
 * 서버 · 백업에서 온 분류 목록 다듬기. 모양이 이상하면 null (그럼 기본 목록을 써요)
 * 저장 모양을 늘 같게 (hidden은 true일 때만) 해서 같은지 비교하기 쉽게 해요
 */
export function cleanCats(x: unknown): Category[] | null {
  if (!Array.isArray(x)) return null;
  const out: Category[] = [];
  const seen = new Set<string>();
  for (const c of x as Record<string, unknown>[]) {
    if (!c || typeof c.id !== "string" || !c.id || seen.has(c.id) || typeof c.name !== "string") continue;
    seen.add(c.id);
    const subs: Sub[] = [];
    const sseen = new Set<string>();
    for (const s of (Array.isArray(c.subs) ? c.subs : []) as Record<string, unknown>[]) {
      if (!s || typeof s.id !== "string" || !s.id || sseen.has(s.id) || typeof s.name !== "string") continue;
      sseen.add(s.id);
      subs.push(s.hidden === true ? { id: s.id, name: s.name, hidden: true } : { id: s.id, name: s.name });
    }
    const color = typeof c.color === "string" && /^#[0-9a-fA-F]{6}$/.test(c.color) ? c.color : "#C9CDD2";
    out.push(c.hidden === true ? { id: c.id, name: c.name, color, hidden: true, subs } : { id: c.id, name: c.name, color, subs });
  }
  return out.length ? out : null;
}
