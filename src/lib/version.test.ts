import { afterEach, describe, expect, it, vi } from "vitest";
import { CHANGELOG } from "./changelog";
import { APP_VERSION, isNewer, UPDATE_TIMEOUT, updateToLatest } from "./version";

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

describe("새 버전 받기 (updateToLatest)", () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  /** 서비스 워커 · 새로고침 흉내 */
  function fake(getRegistration: () => Promise<unknown>) {
    const reload = vi.fn();
    const saved = new Map<string, string>();
    vi.stubGlobal("navigator", { serviceWorker: { getRegistration } });
    vi.stubGlobal("location", { reload });
    vi.stubGlobal("sessionStorage", { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v), removeItem: (k: string) => void saved.delete(k) });
    return { reload, saved };
  }
  const worker = (state: string) => ({ state, postMessage: vi.fn(), addEventListener: vi.fn() });
  const reg = (sw: unknown) => () => Promise.resolve({ update: () => Promise.resolve(), installing: sw, waiting: null });

  it("다 받으면 새로고침하고, 업데이트됐다고 적어둬요", async () => {
    const f = fake(reg(worker("activated")));
    await updateToLatest("v9.9.9", true);
    expect(f.reload).toHaveBeenCalledOnce();
    expect(f.saved.has("harusari:justUpdated")).toBe(true);
  });
  it("못 받으면 새로고침하지 않아요", async () => {
    for (const get of [reg(worker("redundant")), () => Promise.reject(new Error("offline"))]) {
      const f = fake(get);
      await updateToLatest("v9.9.9", true);
      expect(f.reload).not.toHaveBeenCalled();
      expect(f.saved.has("harusari:justUpdated")).toBe(false);
    }
  });
  it("10초가 지나면 그만두고 새로고침하지 않아요", async () => {
    vi.useFakeTimers();
    const f = fake(reg(worker("installing")));
    const done = updateToLatest("v9.9.9", true);
    await vi.advanceTimersByTimeAsync(UPDATE_TIMEOUT);
    await done;
    expect(f.reload).not.toHaveBeenCalled();
  });
  it("받는 사이에 쓰기 시작했으면 새로고침하지 않아요", async () => {
    const f = fake(reg(worker("activated")));
    await updateToLatest("v9.9.9", true, () => false);
    expect(f.reload).not.toHaveBeenCalled();
  });
});
