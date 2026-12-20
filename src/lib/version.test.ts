import { describe, expect, it } from "vitest";
import { isNewer } from "./version";

describe("새 버전인지", () => {
  const mine = { version: "v0.9.38", builtAt: 1000 };
  it("번호가 다르고 더 늦게 만든 것만 새 버전이에요", () => {
    expect(isNewer({ version: "v0.9.39", builtAt: 2000 }, mine)).toBe(true);
    expect(isNewer({ version: "v0.9.38", builtAt: 2000 }, mine)).toBe(false); // 같은 번호
    expect(isNewer({ version: "v0.9.37", builtAt: 500 }, mine)).toBe(false); // 더 옛날 것 (CDN 캐시)
    expect(isNewer(null, mine)).toBe(false);
  });
});
