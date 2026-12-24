import { describe, expect, it } from "vitest";
import { CHANGELOG } from "./changelog";
import { APP_VERSION, isNewer } from "./version";

describe("새 버전인지", () => {
  const mine = { version: "v0.9.38", builtAt: 1000 };
  it("번호가 다르고 더 늦게 만든 것만 새 버전이에요", () => {
    expect(isNewer({ version: "v0.9.39", builtAt: 2000 }, mine)).toBe(true);
    expect(isNewer({ version: "v0.9.38", builtAt: 2000 }, mine)).toBe(false); // 같은 번호
    expect(isNewer({ version: "v0.9.37", builtAt: 500 }, mine)).toBe(false); // 더 옛날 것 (CDN 캐시)
    expect(isNewer(null, mine)).toBe(false);
  });
});

describe("업데이트 내역 (changelog.ts)", () => {
  it("번호 · 날짜 모양이 같고, 최신이 맨 위이고, package.json보다 앞서지 않아요", () => {
    for (const r of CHANGELOG) {
      expect(r.version).toMatch(/^v\d+\.\d+\.\d+$/);
      expect(r.date).toMatch(/^\d{1,2}\/\d{1,2}$/);
    }
    const num = (v: string) => v.replace("v", "").split(".").reduce((n, x) => n * 1000 + Number(x), 0);
    const all = CHANGELOG.map((r) => num(r.version));
    expect(all).toEqual([...all].sort((a, b) => b - a));
    expect(num(APP_VERSION)).toBeGreaterThanOrEqual(all[0]);
  });
});
