#!/usr/bin/env node
// 하루살이 스스로 확인하기: 테스트 → 빌드 → 아이폰 크기로 직접 눌러보기 → 고치기 전 · 후 화면 비교
// 쓰는 법은 옆의 SKILL.md, 눌러보는 순서와 가짜 기록은 steps.mjs
//
// 실제 기록을 안 건드리는 방법 (하나가 뚫려도 다음이 막아요)
// 1. 여는 건 내 컴퓨터(127.0.0.1)에 띄운 빌드뿐이고, 브라우저는 늘 빈 새 프로필에 가짜 계정 · 가짜 기록만 넣어요
// 2. 바깥 주소는 두 겹으로 막아요: 브라우저가 요청을 끊고 (route), 페이지도 바깥 연결을 거부해요 (CSP)
// 3. 시작할 때 두 겹을 하나씩 따로 시험하고 (내 컴퓨터에 띄운 가짜 바깥 서버로), 하나라도 안 막으면 화면을 열지 않고 멈춰요
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { NOW, seed, STEPS } from "./steps.mjs";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const TMP = join(tmpdir(), "harusari-verify");
const WIN = process.platform === "win32";
const SIZE = { width: 390, height: 844 };
/** 화면 사진은 단계마다 이 간격으로 시계를 맞춰놓고 찍어요 (초까지 보이는 화면도 전 · 후가 같게) */
const TICK = 30_000;

// ---- 옵션 ----

const stop = (msg) => { console.error(`\n멈췄어요: ${msg}`); process.exit(2); };
const opts = {};
// 오타나 빠진 값을 조용히 넘기면 확인을 덜 하고도 "통과"가 나와서, 모르는 건 멈춰요
for (let a = process.argv.slice(2), i = 0; i < a.length; i++) {
  if (["--help", "--quick"].includes(a[i])) opts[a[i]] = true;
  else if (["--before", "--extra", "--only"].includes(a[i])) {
    if (!a[i + 1] || a[i + 1].startsWith("--")) stop(`${a[i]} 뒤에 값이 없어요`);
    opts[a[i]] = a[++i];
  } else stop(`모르는 옵션이에요: ${a[i]} (--help로 보기)`);
}
if (opts["--help"]) {
  console.log(`node .claude/skills/verify/verify.mjs [옵션]
  --before <커밋>   견줄 "고치기 전" (안 적으면: 아직 안 올린 게 있으면 origin/main, 다 올렸으면 바로 앞 커밋)
  --extra <파일>    이번에 고친 곳을 눌러보는 단계를 더해요 (steps.mjs의 STEPS와 같은 모양을 default로 내보내기)
  --only <이름,…>   그 단계만 (고치는 중에 빨리 볼 때. --extra 단계는 늘 같이 돌아요)
  --quick           테스트 없이 빌드 · 화면만 (고치는 중에만. 올리기 전엔 꼭 옵션 없이)`);
  process.exit(0);
}

const git = (...a) => execFileSync("git", a, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const tryGit = (...a) => { try { return git(...a); } catch { return null; } };

/** 견줄 커밋 */
function beforeRef() {
  const asked = opts["--before"];
  if (asked) return tryGit("rev-parse", "--verify", `${asked}^{commit}`) ?? stop(`${asked} 커밋을 찾을 수 없어요. 얕은 클론이면 git fetch --unshallow 먼저`);
  const head = git("rev-parse", "HEAD");
  // 내 작업이 갈라져 나온 곳 (그 사이 origin/main에 다른 게 올라가도 전 · 후가 뒤바뀌지 않게)
  const base = tryGit("merge-base", "HEAD", "origin/main") ?? tryGit("rev-parse", "--verify", "origin/main^{commit}");
  if (base && base !== head) return base;
  if (git("status", "--porcelain")) return head;
  return tryGit("rev-parse", "--verify", "HEAD~1^{commit}") ?? stop("앞 커밋이 없어요. 얕은 클론이면 git fetch --unshallow 먼저");
}

function run(title, cmd, a, cwd, env = {}) {
  process.stdout.write(`${title} … `);
  const from = Date.now();
  const r = spawnSync(cmd, a, { cwd, encoding: "utf8", shell: WIN, env: { ...process.env, ...env }, maxBuffer: 64e6 });
  const ok = r.status === 0;
  console.log(`${ok ? "통과" : "실패"} (${Math.round((Date.now() - from) / 1000)}초)`);
  if (!ok) console.log(`${r.stdout ?? ""}${r.stderr ?? ""}${r.error ?? ""}`.trim().split("\n").slice(-40).join("\n"));
  return ok;
}

// ---- 빌드 (레포의 dist는 안 건드려요) ----

const buildAt = (cwd, out, title) => {
  rmSync(out, { recursive: true, force: true });
  return run(title, "npm", ["run", "build", "--", "--outDir", out, "--emptyOutDir"], cwd, { GITHUB_SHA: "verify0" });
};

/** 고치기 전: 그 커밋을 임시 폴더에 풀어서 빌드해요 (지금 작업 폴더는 그대로). 한 번 만든 건 다시 써요 */
function buildBefore(ref) {
  const dir = join(TMP, `before-${ref.slice(0, 12)}`);
  const out = join(dir, "out");
  if (existsSync(join(dir, "ok"))) { console.log("고치기 전 빌드 … 만들어 둔 것 사용"); return out; }
  rmSync(dir, { recursive: true, force: true });
  const src = join(dir, "src");
  mkdirSync(src, { recursive: true });
  const tar = join(dir, "src.tar");
  git("archive", "--format=tar", "-o", tar, ref);
  execFileSync("tar", ["-xf", "src.tar", "-C", "src"], { cwd: dir });
  const same = readFileSync(join(src, "package-lock.json"), "utf8").replace(/"version": "[^"]+"/, "").replace(/"version": "[^"]+"/, "")
    === readFileSync(join(ROOT, "package-lock.json"), "utf8").replace(/"version": "[^"]+"/, "").replace(/"version": "[^"]+"/, "");
  if (same) symlinkSync(join(ROOT, "node_modules"), join(src, "node_modules"), "junction");
  else if (!run("고치기 전 패키지 설치", "npm", ["ci"], src)) stop("고치기 전 패키지를 설치하지 못했어요");
  if (!buildAt(src, out, "고치기 전 빌드")) stop("고치기 전 커밋이 빌드되지 않아요. --before로 다른 커밋을 골라주세요");
  writeFileSync(join(dir, "ok"), "");
  return out;
}

const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json" };
/** 바깥 잠금 하나: 이 페이지는 자기 주소에만 연결할 수 있어요 */
const CSP = "default-src 'self' 'unsafe-inline' data: blob:";
/** 다른 잠금(route)만 따로 시험하는 빈 페이지. 여기만 CSP가 없어요 */
const PROBE = "__probe";
/** 진짜 주소처럼 /harusari/ 아래에. 내 컴퓨터에서만 열려요 */
function serve(dir) {
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (path === `/harusari/${PROBE}`) { res.writeHead(200, { "content-type": "text/html" }).end("probe"); return; }
    const file = resolve(dir, `.${path.replace(/^\/harusari/, "") || "/"}`);
    const real = file === resolve(dir) ? join(file, "index.html") : file;
    if (!real.startsWith(resolve(dir) + sep) || !existsSync(real) || !statSync(real).isFile()) { res.writeHead(404).end(); return; }
    res.writeHead(200, { "content-type": MIME[extname(real)] ?? "application/octet-stream", "cache-control": "no-store", "content-security-policy": CSP }).end(readFileSync(real));
  });
  return new Promise((done) => server.listen(0, "127.0.0.1", () => done({ url: `http://127.0.0.1:${server.address().port}/harusari/`, close: () => server.close() })));
}

// ---- 브라우저 ----

/** Playwright는 앱 패키지에 안 넣어요 (배포와 상관없게). 있는 걸 쓰고, 없으면 임시 폴더에 받아요 */
function loadPlaywright() {
  const own = join(TMP, "pw");
  const look = () => {
    const globals = spawnSync("npm", ["root", "-g"], { encoding: "utf8", shell: WIN }).stdout?.trim();
    for (const base of [ROOT, own, ...(globals ? [join(globals, "..")] : [])]) {
      for (const name of ["playwright", "playwright-core"]) {
        try { return createRequire(join(base, "x.js"))(name); } catch { /* 다음 */ }
      }
    }
    return globals && existsSync(join(globals, "playwright")) ? createRequire(import.meta.url)(join(globals, "playwright")) : null;
  };
  const found = look();
  if (found) return found;
  mkdirSync(own, { recursive: true });
  writeFileSync(join(own, "package.json"), "{}");
  run("Playwright 받기 (임시 폴더)", "npm", ["install", "--no-audit", "--no-fund", "playwright-core"], own);
  return look() ?? stop("Playwright를 준비하지 못했어요");
}

async function launch(pw) {
  const tries = [{}, ...["/opt/pw-browsers/chromium", "/usr/bin/google-chrome", "/usr/bin/chromium"].filter(existsSync).map((executablePath) => ({ executablePath })), { channel: "chrome" }, { channel: "msedge" }];
  for (const t of tries) {
    try { return await pw.chromium.launch(t); } catch { /* 다음 */ }
  }
  return stop("크롬을 찾지 못했어요. npx playwright install chromium 뒤에 다시");
}

const isLocal = (url) => /^(http:\/\/127\.0\.0\.1:\d+\/|data:|blob:|about:)/.test(url);
/** 막은 바깥 주소 → 횟수 · 막지 못한 것 */
const blocked = new Map();
const leaked = new Set();

async function newPage(browser, { login = true, state, now: clock = NOW } = {}) {
  const ctx = await browser.newContext({
    viewport: SIZE, screen: SIZE, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "ko-KR", timezoneId: "Asia/Seoul",
    serviceWorkers: "block", // 서비스 워커의 요청은 가로챌 수 없어서 아예 꺼요
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
  });
  await ctx.route("**/*", (route) => {
    const url = route.request().url();
    if (isLocal(url)) return route.continue();
    const host = new URL(url).host;
    blocked.set(host, (blocked.get(host) ?? 0) + 1);
    return route.abort("internetdisconnected");
  });
  ctx.on("response", (r) => { if (!isLocal(r.url())) leaked.add(new URL(r.url()).host); });
  const key = /apiKey:\s*"([^"]+)"/.exec(readFileSync(join(ROOT, "src/lib/firebaseConfig.ts"), "utf8"))?.[1];
  const disk = seed({ apiKey: key, login, state });
  // 처음 한 번만 넣어요 (새로고침해도 앱이 저장한 게 남게)
  await ctx.addInitScript((d) => {
    if (location.hostname !== "127.0.0.1" || localStorage.getItem("verify:seeded")) return;
    for (const [k, v] of Object.entries(d)) localStorage.setItem(k, v);
    localStorage.setItem("verify:seeded", "1");
  }, disk);
  const page = await ctx.newPage();
  page.setDefaultTimeout(6000);
  await page.clock.install({ time: clock });
  return page;
}

/**
 * 두 잠금이 정말 막는지 먼저 확인. 진짜 서버 대신 내 컴퓨터에 "바깥" 서버를 하나 띄워서 (주소가 달라 앱에는 바깥이에요)
 * 잠금이 없으면 닿고 → 하나씩만 걸어도 안 닿는지 봐요. 인터넷이 없는 곳에서도 제대로 된 시험이 돼요
 */
async function proveSafe(browser, url) {
  let hits = 0;
  const outside = createServer((_req, res) => { hits++; res.writeHead(200, { "access-control-allow-origin": "*" }).end("hi"); });
  await new Promise((done) => outside.listen(0, "localhost", done));
  const target = `http://localhost:${outside.address().port}/`;
  /** 닿았으면 true */
  const reach = async (path, route) => {
    const page = await newPage(browser, { login: false });
    if (!route) await page.context().unroute("**/*");
    await page.goto(url + path);
    const from = hits;
    const got = await page.evaluate((u) => fetch(u).then(() => true, () => false), target);
    await page.context().close();
    return got || hits > from;
  };
  if (!(await reach(PROBE, false))) stop("안전 시험을 할 수 없어요 (잠금 없이도 시험 서버에 안 닿아요)");
  for (const [name, path, route] of [["요청 끊기(route)", PROBE, true], ["페이지 잠금(CSP)", "version.json", false]]) {
    if (await reach(path, route)) stop(`${name}가 바깥 연결을 막지 못해요. 실제 데이터를 건드릴 수 있어서 화면을 열지 않았어요`);
  }
  outside.close();
  blocked.clear();
  leaked.clear();
}

// ---- 한 단계 ----

const CSP_BLOCK = /Content Security Policy/;
const IGNORE = /Content Security Policy|Failed to load resource|net::ERR_|ERR_INTERNET_DISCONNECTED|@firebase\/|Firestore \(|network-request-failed/;

/** 어느 화면에서나 지켜야 하는 것 */
const pageProblems = () => {
  const out = [];
  if (document.querySelector('[role="alert"] h1')?.textContent === "화면을 열지 못했어요") out.push("오류 화면이 떴어요");
  const w = document.documentElement.clientWidth;
  if (document.scrollingElement.scrollWidth > w) out.push(`화면이 옆으로 넘쳐요 (${document.scrollingElement.scrollWidth}px)`);
  for (const el of document.querySelectorAll("button, input, textarea, h1, h2")) {
    if (el.closest('[aria-hidden="true"], .chips, .hidden') || !el.checkVisibility()) continue;
    const r = el.getBoundingClientRect();
    if (r.width && (r.right > w + 1 || r.left < -13)) out.push(`화면 밖으로 나갔어요: "${(el.getAttribute("aria-label") || el.textContent || el.tagName).trim().slice(0, 30)}" (${Math.round(r.left)} ~ ${Math.round(r.right)})`);
  }
  for (const el of document.querySelectorAll("nav button")) if (el.checkVisibility() && el.getBoundingClientRect().bottom > innerHeight + 1) { out.push("아래 탭이 화면 아래로 나갔어요"); break; }
  return out;
};

async function runStep(browser, step, url, dir) {
  const page = await newPage(browser, step);
  const problems = [];
  const shots = [];
  page.on("pageerror", (e) => problems.push(`앱 오류: ${e.message.split("\n")[0]}`));
  page.on("console", (m) => {
    const out = CSP_BLOCK.test(m.text()) && /'(https?:\/\/[^/']+)/.exec(m.text())?.[1];
    if (out) blocked.set(new URL(out).host, (blocked.get(new URL(out).host) ?? 0) + 1);
    if (m.type() === "error" && !IGNORE.test(m.text()) && isLocal(m.location().url || "about:")) problems.push(`콘솔 오류: ${m.text().split("\n")[0]}`);
  });
  page.on("response", (r) => { if (isLocal(r.url()) && r.status() >= 400) problems.push(`앱 파일이 없어요 (${r.status()}): ${new URL(r.url()).pathname}`); });
  const look = async (where) => { for (const p of await page.evaluate(pageProblems)) if (!problems.includes(`${where}: ${p}`)) problems.push(`${where}: ${p}`); };
  const loc = (x) => (typeof x === "string" ? page.getByRole("button", { name: x, exact: true }).filter({ visible: true }).last() : x);
  const t = {
    page,
    /** 앱 열기 (로딩 화면이 걷힐 때까지) */
    open: async (search = "") => {
      await page.goto(url + search);
      await page.locator(".splash").waitFor({ state: "detached", timeout: 15_000 });
    },
    /** 손가락으로 누르기: 버튼 이름(똑같이) 또는 locator */
    tap: (x) => loc(x).tap(),
    /** 아래 탭 */
    tab: (name) => page.locator("nav").getByRole("button", { name, exact: true }).tap(),
    /** 떠 있는 창 (이름은 aria-label) */
    dialog: (name) => page.getByRole("dialog", { name, exact: true }),
    /** 글자가 보여야 해요 (창 뒤에 가린 글자도 찾으니 다른 데 없는 글자로. 입력 칸에 적은 글은 못 찾아요) / 안 보여야 해요 */
    see: async (text) => { await page.getByText(text).filter({ visible: true }).first().waitFor().catch(() => { throw new Error(`"${text}"가 안 보여요`); }); },
    gone: async (text) => { await page.waitForFunction((s) => ![...document.querySelectorAll("body *")].some((e) => e.childElementCount === 0 && e.textContent.includes(s) && e.checkVisibility()), text, { polling: 100 }).catch(() => { throw new Error(`"${text}"가 아직 보여요`); }); },
    /** 기기에 저장된 앱 데이터 (AppData) */
    data: () => page.evaluate(() => JSON.parse(localStorage.getItem("harusari:v1"))),
    /** 저장된 게 맞는지 (저장은 바로 되지만 혹시 몰라 잠깐 기다려요) */
    saved: async (what, fn) => {
      let last;
      for (let i = 0; i < 20; i++) {
        last = fn(await t.data());
        if (last === true) return;
        await new Promise((r) => setTimeout(r, 50));
      }
      throw new Error(`저장이 달라요: ${what}${last === false || last === undefined ? "" : ` (${JSON.stringify(last)})`}`);
    },
    ok: (cond, what) => { if (!cond) throw new Error(what); },
    /** 화면 사진 + 어느 화면에서나 지켜야 하는 것 확인 */
    shot: async (name) => {
      const at = Number(step.now ?? NOW) + (shots.length + 1) * TICK;
      const now = await page.evaluate(() => Date.now());
      await page.clock.pauseAt(at > now ? at : now + 1000);
      await page.evaluate(() => document.fonts.ready.then(() => true));
      await look(name);
      const file = join(dir, `${step.name}__${name}.png`.replace(/[\\/:*?"<>| ]/g, "_"));
      // 버전 번호는 늘 달라서 가려요
      await page.screenshot({ path: file, animations: "disabled", caret: "hide", mask: [page.getByText(/v\d+\.\d+\.\d+/)], maskColor: "#D8D0EE" });
      shots.push({ name, file });
      await page.clock.resume();
    }
  };
  try {
    if (!step.closed) await t.open();
    await step.run(t);
    await look("끝난 화면");
  } catch (e) {
    problems.push(e.message.split("\n").slice(0, 3).join(" ").replace(/\u001b\[\d+m/g, "").slice(0, 300));
    const file = join(dir, `${step.name}__실패.png`.replace(/[\\/:*?"<>| ]/g, "_"));
    await page.screenshot({ path: file, animations: "disabled" }).then(() => shots.push({ name: "실패한 순간", file, fail: true })).catch(() => { /* 화면이 닫혔어요 */ });
  }
  await page.context().close();
  return { name: step.name, problems, shots };
}

/** 넷씩 같이 */
async function runAll(browser, steps, url, dir) {
  mkdirSync(dir, { recursive: true });
  const out = [];
  let i = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (i < steps.length) { const n = i++; out[n] = await runStep(browser, steps[n], url, dir); }
  }));
  return out;
}

// ---- 사진 비교 ----

const dataUrl = (file) => `data:image/png;base64,${readFileSync(file).toString("base64")}`;

/** 두 사진의 다른 점: 달라진 비율(%) · 달라진 곳을 표시한 "전 | 후 | 달라진 곳" 사진 */
async function compare(page, before, after, title, file) {
  const pct = await page.evaluate(async ([a, b, title]) => {
    const load = async (src) => { const i = new Image(); i.src = src; await i.decode(); return i; };
    const [A, B] = [await load(a), await load(b)];
    const w = A.width, h = A.height;
    const px = (img) => { const c = new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true }); c.drawImage(img, 0, 0); return c.getImageData(0, 0, w, h); };
    const p = px(A), q = px(B);
    const d = new ImageData(w, h);
    let n = 0;
    for (let i = 0; i < p.data.length; i += 4) {
      const diff = Math.max(Math.abs(p.data[i] - q.data[i]), Math.abs(p.data[i + 1] - q.data[i + 1]), Math.abs(p.data[i + 2] - q.data[i + 2]));
      const on = diff > 12;
      if (on) n++;
      for (let k = 0; k < 3; k++) d.data[i + k] = on ? [230, 40, 60][k] : 255 - (255 - q.data[i + k]) * 0.25;
      d.data[i + 3] = 255;
    }
    const c = document.createElement("canvas");
    c.width = w * 3 + 80; c.height = h + 70;
    const x = c.getContext("2d");
    x.fillStyle = "#444"; x.fillRect(0, 0, c.width, c.height);
    x.fillStyle = "#fff"; x.font = "bold 32px sans-serif";
    ["고치기 전", "고친 뒤", "달라진 곳 (빨강)"].forEach((s, i) => x.fillText(i ? s : `${title} · ${s}`, i * (w + 40) + 10, 46));
    x.drawImage(A, 0, 70); x.drawImage(B, w + 40, 70); x.putImageData(d, (w + 40) * 2, 70);
    c.id = "out"; document.body.replaceChildren(c);
    return (n / (w * h)) * 100;
  }, [dataUrl(before), dataUrl(after), title]);
  if (pct > 0) await page.locator("#out").screenshot({ path: file });
  return pct;
}

/** 화면 여덟 장을 한 장에 (한눈에 보기) */
async function sheet(page, list, file) {
  await page.setContent(`<body style="margin:0;background:#444;width:1600px"><div style="display:grid;grid-template-columns:repeat(4,390px);gap:10px;font:bold 15px sans-serif;color:#fff">${list.map((s) => `<div><div style="height:26px;line-height:26px;padding-left:6px;overflow:hidden;white-space:nowrap">${s.title}</div><img width="390" src="${dataUrl(s.file)}"></div>`).join("")}</div>`);
  await page.locator("body").screenshot({ path: file });
}

// ---- 시작 ----

const extraFile = opts["--extra"];
if (extraFile && !existsSync(extraFile)) stop(`--extra 파일이 없어요: ${extraFile}`);
const extra = extraFile ? ((await import(pathToFileURL(resolve(extraFile)))).default ?? []).map((s) => ({ ...s, extra: true })) : [];
if (extraFile && !extra.length) stop("--extra 파일에 단계가 없어요 (export default [ … ])");
const only = opts["--only"]?.split(",").map((s) => s.trim());
const unknown = only?.filter((n) => !STEPS.some((s) => s.name === n)) ?? [];
if (unknown.length) stop(`그런 단계가 없어요: ${unknown.join(", ")}. 있는 것: ${STEPS.map((s) => s.name).join(", ")}`);
const steps = [...STEPS.filter((s) => !only || only.includes(s.name)), ...extra];
if (new Set(steps.map((s) => s.name)).size < steps.length) stop("이름이 같은 단계가 있어요. --extra 단계의 이름을 바꿔주세요");

mkdirSync(TMP, { recursive: true });
const ref = beforeRef();
const OUT = join(TMP, "result");
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

console.log(`고치기 전: ${git("log", "-1", "--format=%h %s", ref)}`);
console.log(`고친 뒤:   지금 작업 폴더 (${git("status", "--porcelain") ? "아직 커밋 안 한 것 포함" : git("log", "-1", "--format=%h %s")})\n`);

if (!existsSync(join(ROOT, "node_modules")) && !run("패키지 설치", "npm", ["ci"], ROOT)) stop("패키지를 설치하지 못했어요");
const quick = !!opts["--quick"];
const testOk = quick || run("테스트", "npm", ["test"], ROOT);
const afterDir = join(TMP, "after");
const buildOk = buildAt(ROOT, afterDir, "고친 뒤 타입 확인 · 빌드");
if (!buildOk) { console.log("\n결과: 실패 (빌드가 안 돼서 화면은 못 열어봤어요)"); process.exit(1); }
const beforeDir = buildBefore(ref);

const browser = await launch(loadPlaywright());
const [siteA, siteB] = [await serve(beforeDir), await serve(afterDir)];
await proveSafe(browser, siteB.url);
console.log("안전 확인 … 통과 (바깥 연결을 막는 두 잠금이 모두 돼요)");

console.log(`화면 눌러보기 … ${steps.length}단계 × 전 · 후`);
const before = await runAll(browser, steps, siteA.url, join(OUT, "before"));
const after = await runAll(browser, steps, siteB.url, join(OUT, "after"));

const paint = await (await browser.newContext({ viewport: { width: 1600, height: 1000 } })).newPage();
const lines = [];
const changed = [];
let failed = 0;
for (const [i, a] of after.entries()) {
  const b = before[i];
  const bad = a.problems.length > 0;
  if (bad) failed++;
  const note = bad
    ? b.problems.length ? "고치기 전에도 실패" : "이번에 고치면서 깨졌어요"
    : b.problems.length ? "고치기 전엔 실패 → 지금은 통과" : steps[i].extra ? "주의: 고치기 전에도 통과해서, 고친 걸 증명하지 못해요" : "";
  lines.push(`${bad ? "실패" : "통과"}  ${a.name}${note ? `  (${note})` : ""}`);
  for (const p of a.problems) lines.push(`        ${p}`);
  if (!bad && steps[i].extra) for (const p of b.problems) lines.push(`        고치기 전: ${p}`);
  for (const s of a.shots) {
    if (s.fail) { lines.push(`        사진: ${s.file}`); continue; }
    const old = b.shots.find((x) => x.name === s.name && !x.fail);
    const title = `${a.name} · ${s.name}`;
    if (!old) { changed.push({ title, text: "고치기 전 사진 없음", file: s.file }); continue; }
    const file = join(OUT, "diff", `${a.name}__${s.name}.png`.replace(/[\\/:*?"<>| ]/g, "_"));
    mkdirSync(join(OUT, "diff"), { recursive: true });
    const pct = await compare(paint, old.file, s.file, title, file);
    if (pct > 0) changed.push({ title, text: `${pct < 0.1 ? "0.1% 미만" : `${pct.toFixed(1)}%`} 달라짐`, file });
  }
  for (const s of b.shots) if (!s.fail && !a.shots.some((x) => x.name === s.name)) changed.push({ title: `${a.name} · ${s.name}`, text: "고친 뒤 사진 없음", file: s.file });
}
const all = after.flatMap((a) => a.shots.map((s) => ({ title: `${a.name} · ${s.name}`, file: s.file })));
const sheets = [];
for (let i = 0; i < all.length; i += 8) {
  const file = join(OUT, `한눈에_${i / 8 + 1}.png`);
  await sheet(paint, all.slice(i, i + 8), file);
  sheets.push(file);
}
await browser.close();
siteA.close();
siteB.close();

if (leaked.size) { failed++; lines.push(`실패  바깥 주소에서 답이 왔어요: ${[...leaked].join(", ")}`); }
const good = testOk && !failed;
const report = [
  "", ...lines, "",
  `화면 사진 ${all.length}장 · 달라진 화면 ${changed.length}장`,
  ...changed.map((c) => `  ${c.title} — ${c.text}\n    ${c.file}`),
  "", "고친 뒤 한눈에 보기:", ...sheets.map((s) => `  ${s}`),
  "", `막은 바깥 요청: ${[...blocked].map(([h, n]) => `${h} ${n}번`).join(", ") || "없음"} · 나간 요청 ${leaked.size}개`,
  "", `결과: ${good ? "통과" : `실패 (${[testOk ? "" : "테스트", failed ? `화면 ${failed}개` : ""].filter(Boolean).join(" · ")})`}${quick || only ? " — 일부만 확인했어요. 올리기 전에 옵션 없이 한 번 더" : ""}${good && changed.length ? ` — 달라진 화면 ${changed.length}장의 사진을 열어 봐야 끝나요` : ""}`
].join("\n");
console.log(report);
writeFileSync(join(OUT, "결과.txt"), report);
// 오래된 "고치기 전" 빌드는 이번 것만 남기고 치워요 (임시 폴더 안)
for (const d of readdirSync(TMP)) if (d.startsWith("before-") && d !== `before-${ref.slice(0, 12)}`) rmSync(join(TMP, d), { recursive: true, force: true });
process.exit(good ? 0 : 1);
