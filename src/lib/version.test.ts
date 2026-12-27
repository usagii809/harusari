import { afterEach, describe, expect, it, vi } from "vitest";
import { CHANGELOG } from "./changelog";
import { APP_BUILT_AT, APP_VERSION, cancelUpdate, CHECK_TIMEOUT, checkVersion, isNewer, UPDATE_TIMEOUT, updateToLatest } from "./version";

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

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

/** 서비스 워커 · 새로고침 흉내. html = 새로고침하면 열릴 버전, server = version.json 답 */
function fake(getRegistration: () => Promise<unknown>, { html = "v9.9.9", onLine = true, server = () => Promise.resolve({ version: "v9.9.9", builtAt: APP_BUILT_AT + 1 }) as Promise<unknown> } = {}) {
  cancelUpdate(); // 앞 테스트가 새로고침까지 가면 받는 중으로 남아 있어요
  const reload = vi.fn();
  const saved = new Map<string, string>();
  vi.stubGlobal("navigator", { onLine, serviceWorker: { getRegistration } });
  vi.stubGlobal("fetch", vi.fn(async (url: string) => url.includes("version.json")
    ? { ok: true, json: server }
    : { ok: true, text: async () => `<div class="splash-ver">${html}</div>` }));
  vi.stubGlobal("location", { reload });
  vi.stubGlobal("sessionStorage", { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v), removeItem: (k: string) => void saved.delete(k) });
  return { reload, saved };
}
const worker = (state: string) => ({ state, postMessage: vi.fn(), addEventListener: vi.fn() });
const reg = (sw: unknown) => () => Promise.resolve({ update: () => Promise.resolve(), installing: sw, waiting: null });


describe("새 버전 받기 (updateToLatest)", () => {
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
  it("받았다는데 새로고침해도 지금 버전이면 새로고침하지 않아요", async () => {
    const f = fake(reg(null), { html: APP_VERSION });
    await updateToLatest("v9.9.9", true);
    expect(f.reload).not.toHaveBeenCalled();
  });
  it("받는 사이에 창이 열려 그만두면, 다 받아도 새로고침하지 않아요", async () => {
    const f = fake(reg(worker("activated")));
    const done = updateToLatest("v9.9.9", true);
    cancelUpdate();
    await done;
    expect(f.reload).not.toHaveBeenCalled();
  });
  it("해본 버전을 적어둘 수 없으면 저절로는 안 바꿔요", async () => {
    const f = fake(reg(worker("activated")));
    vi.stubGlobal("sessionStorage", { getItem: () => null, setItem: () => { throw new Error("막힘"); } });
    await updateToLatest("v9.9.9", true);
    expect(f.reload).not.toHaveBeenCalled();
  });
});

describe("새 버전 확인 (checkVersion)", () => {
  const yes = () => true;
  const ready = reg(worker("activated"));
  const flush = () => new Promise((r) => setTimeout(r, 20));

  it("새 버전이면 점을 띄우고 바로 받아요", async () => {
    const f = fake(ready);
    const dot = vi.fn();
    await checkVersion(true, yes, dot);
    await flush();
    expect(dot).toHaveBeenCalledWith("v9.9.9");
    expect(f.reload).toHaveBeenCalledOnce();
  });
  it("3초까지만 기다리고, 늦게 온 새 버전은 점만", async () => {
    vi.useFakeTimers();
    const f = fake(ready, { server: () => new Promise((r) => setTimeout(() => r({ version: "v9.9.9", builtAt: APP_BUILT_AT + 1 }), 5000)) });
    const dot = vi.fn();
    let waited = false;
    void checkVersion(true, yes, dot).then(() => { waited = true; });
    await vi.advanceTimersByTimeAsync(CHECK_TIMEOUT - 1);
    expect(waited).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(waited).toBe(true);
    expect(dot).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(3000);
    expect(dot).toHaveBeenCalledWith("v9.9.9");
    expect(f.reload).not.toHaveBeenCalled();
  });
  it("오프라인이면 묻지도 기다리지도 않아요", async () => {
    fake(ready, { onLine: false });
    await checkVersion(true, yes, vi.fn());
    expect(fetch).not.toHaveBeenCalled();
  });
  it("창이 열려 있거나 글자를 쓰는 중이면 점만", async () => {
    const f = fake(ready);
    const dot = vi.fn();
    await checkVersion(true, () => false, dot);
    await flush();
    expect(dot).toHaveBeenCalledWith("v9.9.9");
    expect(f.reload).not.toHaveBeenCalled();
  });
  it("못 받은 버전은 다시 봐도 저절로 받지 않아요", async () => {
    const f = fake(reg(worker("redundant")));
    await checkVersion(true, yes, vi.fn());
    await flush();
    vi.stubGlobal("navigator", { onLine: true, serviceWorker: { getRegistration: ready } });
    await checkVersion(true, yes, vi.fn());
    await flush();
    expect(f.reload).not.toHaveBeenCalled();
  });
  it("확인을 못 했으면 떠 있던 점은 그대로 둬요", async () => {
    fake(ready, { server: () => Promise.reject(new Error("끊김")) });
    const dot = vi.fn();
    await checkVersion(true, yes, dot);
    expect(dot).not.toHaveBeenCalled();
  });
});
