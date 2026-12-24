// 하루살이 위젯 (Scriptable)
// 설정법: docs/widget.md
//
// - 홈 화면 4×2(중간): 지금 하는 일 + 분류 버튼 8개. 버튼을 누르면 Scriptable이 잠깐 열리면서 기록이 바로 바뀌어요
// - 분류 이름 · 색 · 버튼 8개는 앱의 나 → 분류 · 세부 관리를 따라가요 (계정 meta/profile의 cats, 위에서 8개)
// - 홈 화면 작은 칸 · 잠금 화면: 지금 하는 일 + 오늘 기록한 시간
// - 앱(PWA)과 같은 Firestore를 읽고 써요. 앱은 다음에 열 때 맞춰져요
// - 비밀번호는 저장하지 않아요. 처음 한 번 로그인하면 Firebase가 주는 갱신 토큰만 이 폰 키체인에 둬요

// ===== 여기만 바꿔도 돼요 =====
/**
 * 4×2 위젯 버튼 8개 (분류 id, 왼쪽 위부터).
 * 비워두면(추천) 앱의 분류 관리 순서대로 숨기지 않은 분류 위에서 8개예요. 앱에서 끌어 순서를 바꾸면 위젯도 따라와요
 */
const FAVORITES = [];
// ==============================

/** 위젯 스크립트 버전 (오류 알림에 같이 보여요. 폰에 붙여 넣은 게 최신인지 확인용) */
const WIDGET_VERSION = "2026-12-24b";

const API_KEY = "AIzaSyCs-kiVrjh6kETzh2-jewYSXGkf-0cnVio";
const PROJECT = "harusari-b9262";
const DOCS = `projects/${PROJECT}/databases/(default)/documents`;
const BASE = `https://firestore.googleapis.com/v1/${DOCS}`;

const KC_REFRESH = "harusari.refreshToken";
const KC_TOKEN = "harusari.idToken"; // { token, uid, exp }

const STEP = 5 * 60_000; // 기록 단위 5분 (앱 v0.10, 예전엔 10분)

// 앱의 src/lib/categories.ts DEFAULT_CATS와 같은 값 (계정에 분류 목록이 없을 때 · 못 읽었을 때 써요)
const DEFAULT_CATS = [
  { id: "work", name: "회사", color: "#A5B8F0" },
  { id: "project", name: "프로젝트", color: "#8EC3E6" },
  { id: "study", name: "공부", color: "#C3B1F0" },
  { id: "read", name: "독서", color: "#8FCFD4" },
  { id: "exercise", name: "운동", color: "#A8DCB0" },
  { id: "meal", name: "식사", color: "#F6BE9A" },
  { id: "rest", name: "휴식", color: "#F7D98B" },
  { id: "chore", name: "살림", color: "#DCC3A0" },
  { id: "wash", name: "씻기", color: "#D4E8A8" },
  { id: "move", name: "이동", color: "#C9CDD2" },
  { id: "hobby", name: "취미", color: "#E7B7E3" },
  { id: "social", name: "모임", color: "#F2B1C6" },
  { id: "sleep", name: "수면", color: "#B9BEC9" }
];
/** 지금 쓰는 분류 목록 (loadCats가 계정 것으로 바꿔요) */
let CATS = DEFAULT_CATS;
const catOf = (id) => CATS.find((c) => c.id === id) || DEFAULT_CATS.find((c) => c.id === id);
const catName = (id) => (catOf(id) ? catOf(id).name : id);
const catColor = (id) => (catOf(id) ? catOf(id).color : "#C9CDD2");
/** 위젯 버튼 8개: FAVORITES를 적었으면 그것, 아니면 숨기지 않은 분류 위에서 8개 (앱 분류 관리 순서) */
function favorites(cats) {
  if (FAVORITES.length) return FAVORITES.slice(0, 8);
  return cats.filter((c) => !c.hidden).slice(0, 8).map((c) => c.id);
}
/** 계정 profile 문서의 cats → 분류 목록 (모양이 이상하면 null, 앱의 cleanCats와 같은 규칙) */
function parseCats(fields) {
  const raw = fields && decode(fields.cats);
  if (!Array.isArray(raw)) return null;
  const out = [];
  const seen = {};
  for (const c of raw) {
    if (!c || typeof c.id !== "string" || !c.id || seen[c.id] || typeof c.name !== "string") continue;
    seen[c.id] = true;
    const color = typeof c.color === "string" && /^#[0-9a-fA-F]{6}$/.test(c.color) ? c.color : "#C9CDD2";
    out.push({ id: c.id, name: c.name, color, hidden: c.hidden === true });
  }
  return out.length ? out : null;
}

// ---------- 시간 계산 (앱의 time.ts · blocks.ts와 같은 규칙) ----------

const roundStep = (t) => Math.round(t / STEP) * STEP;
const floorStep = (t) => Math.floor(t / STEP) * STEP;
const ceilStep = (t) => Math.ceil(t / STEP) * STEP;
function startOfDay(t) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}
function durKo(ms) {
  const m = Math.max(0, Math.round(ms / 60_000));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h) return `${r}분`;
  return r ? `${h}시간 ${r}분` : `${h}시간`;
}
const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

/** 진행 중인 칸의 끝: 끝 예정(until)이 지났으면 그때, 아니면 지금 (앱 v0.10) */
const liveEnd = (b, now) => (b.end !== null ? b.end : b.until && b.until <= now ? b.until : now);

const endOfDay = (t) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime(); };

/**
 * 지금에 맞춰 정리 (앱 v0.10.65 blocks.ts startDue와 같은 규칙). 앱에서 지금 뒤 시간도 미리 적을 수 있어서,
 * 앱을 안 연 사이 그 시각이 되면 위젯도 그걸 지금 하는 일로 보여줘요
 * - 지금 하는 일은 끝 예정이 지났거나 그 뒤에 적어둔 기록이 시작됐으면 그때 끝나요
 * - 시작한 미리 적은 기록은 지금 하는 일 + 끝 예정으로 · 지금 하는 일 시작을 넘어가는 앞 기록은 그 시작까지만
 */
function startDue(blocks, now) {
  let bs = blocks;
  const cur = bs.find((b) => b.end === null);
  if (cur) {
    let t = cur.until && cur.until <= now ? cur.until : Infinity;
    for (const b of bs) if (b.end !== null && b.start > cur.start && b.start <= now && b.start < t) t = b.start;
    if (t !== Infinity) bs = bs.map((b) => (b === cur ? { ...b, end: Math.max(b.start + STEP, t), until: null } : b));
  }
  // 잘 거예요에서 고른 잠은 끝 예정 없이 수면 중으로 (앱 startBed와 같게)
  if (!bs.some((b) => b.end === null)) {
    const bed = bs.find((b) => b.cat === "sleep" && b.id.startsWith("bed-") && b.end === endOfDay(b.start) && b.start <= now && now - b.start < 14 * 3600000);
    if (bed) {
      const next = bs.reduce((m, b) => (b !== bed && b.start >= bed.end && b.start <= now && b.start < m ? b.start : m), Infinity);
      if (next !== bed.end) bs = bs.map((b) => (b === bed ? { ...b, end: next === Infinity ? null : next, until: null } : b));
    }
  }
  if (!bs.some((b) => b.end === null)) {
    let on = null;
    for (const b of bs) if (b.start <= now && b.end > ceilStep(now) && (!on || b.start > on.start)) on = b;
    if (on) bs = bs.map((b) => (b === on ? { ...b, end: null, until: b.end } : b));
  }
  const run = bs.find((b) => b.end === null);
  if (run) {
    bs = bs
      .map((b) => (b.end !== null && b.start <= run.start && b.end > run.start ? { ...b, end: run.start } : b))
      .filter((b) => b.end === null || b.end > b.start);
  }
  return bs;
}

/** 버튼을 눌렀을 때 쓸 문서들: 지금에 맞춰 정리하면서 바뀐 것 + 바꾸기 (앱을 안 연 사이 시작한 기록이 있어도 겹치지 않게) */
function pressPlan(blocks, cat, now) {
  const fixed = startDue(blocks, now);
  const changes = switchPlan(fixed, cat, now);
  const ids = new Set(changes.map((b) => b.id));
  return [...fixed.filter((b) => !blocks.includes(b) && !ids.has(b.id)), ...changes];
}

/** 오늘 0시부터 지금까지 기록한 시간 (ms) */
function todayTotal(blocks, now) {
  const ds = startOfDay(now);
  let sum = 0;
  for (const b of blocks) {
    const s = Math.max(b.start, ds);
    const e = Math.min(liveEnd(b, now), now);
    if (e > s) sum += e - s;
  }
  return sum;
}

/**
 * "지금 하는 일"을 cat으로 바꿀 때 쓸 문서들 (앱의 switchTo와 같은 규칙)
 * - 진행 중인 칸은 지금(5분 반올림)에 끝나고 새 칸이 시작해요
 * - 시작한 지 5분이 안 됐으면 그 칸의 분류만 바꿔요 (잘못 눌렀을 때)
 * - 진행 중인 칸이 없으면 지금(5분 내림)부터 시작
 * - 끝 예정(until)이 이미 지난 칸은 그 시각에 끝난 걸로 (앱 v0.10)
 */
function switchPlan(blocks, cat, now) {
  const cur = blocks.find((b) => b.end === null);
  if (cur && cur.until && cur.until <= now) {
    return [{ ...cur, end: cur.until, until: null }, { id: newId(), start: floorStep(now), end: null, cat, memo: "" }];
  }
  if (cur) {
    if (cur.cat === cat) return [];
    const t = roundStep(now);
    // 세부(sub)는 분류에 딸려서, 분류를 바꾸면 같이 지워요 (앱 v0.6.0과 같게)
    // 앞 분류에 준 평가도 떼요 (앱 v0.12의 unrated와 같게)
    if (t <= cur.start) return [{ ...cur, cat, sub: null, memo: "", rating: null }];
    return [{ ...cur, end: t, until: null }, { id: newId(), start: t, end: null, cat, memo: "" }];
  }
  return [{ id: newId(), start: floorStep(now), end: null, cat, memo: "" }];
}

// ---------- Firestore 값 ↔ JS ----------

function decode(v) {
  if (!v || "nullValue" in v) return null;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return Number(v.doubleValue);
  if ("stringValue" in v) return v.stringValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(decode);
  if ("mapValue" in v) {
    const o = {};
    const f = v.mapValue.fields || {};
    for (const k of Object.keys(f)) o[k] = decode(f[k]);
    return o;
  }
  return null;
}
function encode(x) {
  if (x === null || x === undefined) return { nullValue: null };
  if (typeof x === "number") return Number.isInteger(x) ? { integerValue: String(x) } : { doubleValue: x };
  if (typeof x === "boolean") return { booleanValue: x };
  return { stringValue: String(x) };
}
/** Firestore 문서 → 기록 (지운 것 · 이상한 것은 null) */
function docToBlock(doc) {
  const f = doc.fields || {};
  if (decode(f.deleted) === true) return null;
  const start = decode(f.start);
  const end = decode(f.end);
  const cat = decode(f.cat);
  if (typeof start !== "number" || typeof cat !== "string") return null;
  return {
    id: doc.name.split("/").pop(),
    start,
    end: typeof end === "number" ? end : null,
    until: typeof end === "number" ? null : decode(f.until),
    cat,
    sub: decode(f.sub) || null,
    memo: decode(f.memo) || "",
    rating: decode(f.rating) || null
  };
}
function blockFields(b) {
  return {
    start: encode(b.start),
    end: encode(b.end),
    // 끝 예정도 같이 (문서를 통째로 다시 써서, 안 넣으면 앱에서 정한 끝 예정이 지워져요, 앱 v0.10)
    until: encode(b.end === null ? b.until || null : null),
    cat: encode(b.cat),
    // 문서를 통째로 다시 써서, 세부도 같이 넣어야 앱에서 고른 세부가 안 지워져요 (v0.6.0)
    sub: encode(b.sub || null),
    memo: encode(b.memo || ""),
    rating: encode(b.rating || null),
    deleted: encode(false)
  };
}

// ---------- 여기부터 Scriptable에서만 ----------

async function http(url, { method = "GET", body, form, token } = {}) {
  const req = new Request(url);
  req.method = method;
  // 헤더는 객체를 다 만든 다음 한 번에 넣어야 해요.
  // Scriptable의 req.headers는 넣은 뒤에 고쳐도(req.headers.X = …) 실제 요청에 반영되지 않아요
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (form) {
    headers["Content-Type"] = "application/x-www-form-urlencoded";
    req.body = form;
  } else if (body) {
    headers["Content-Type"] = "application/json";
    req.body = JSON.stringify(body);
  }
  req.headers = headers;
  // 헤더가 실제로 실렸는지 오류 알림에서 보여주려고 기록해둬요
  let sentType = "";
  try { sentType = (req.headers && req.headers["Content-Type"]) || "없음"; } catch (e) { sentType = "확인 못 함"; }
  // loadJSON 대신 글자로 받아서 풀어요 (서버가 JSON이 아닌 걸 돌려줘도 원인을 보여줄 수 있게)
  let raw;
  try {
    raw = await req.loadString();
  } catch (e) {
    throw new Error("인터넷 연결을 확인해 주세요");
  }
  const code = req.response.statusCode;
  let json = null;
  try { json = JSON.parse(raw); } catch (e) { if (code < 400) throw new Error(`서버 응답을 읽지 못했어요 (${code})`); }
  if (code >= 400) {
    const msg = (json && json.error && (json.error.message || json.error.status)) || String(code);
    const err = new Error(msg);
    err.code = code;
    err.detail = `HTTP ${code} · 보낸 형식: ${sentType} · 위젯 ${WIDGET_VERSION}`;
    throw err;
  }
  return json;
}

/** 로그인 (처음 한 번, 앱에서 실행할 때만) */
async function signIn() {
  const a = new Alert();
  a.title = "하루살이 로그인";
  a.message = "앱과 같은 이메일 · 비밀번호로 로그인해 주세요. 비밀번호는 저장하지 않아요.";
  a.addTextField("이메일", "");
  a.addSecureTextField("비밀번호", "");
  a.addAction("로그인");
  a.addCancelAction("취소");
  if ((await a.presentAlert()) === -1) return false;
  // 아이폰 키보드가 첫 글자를 대문자로 바꾸거나 공백을 붙여도 괜찮게
  const email = a.textFieldValue(0).trim().toLowerCase();
  const password = a.textFieldValue(1);
  try {
    const r = await http(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${API_KEY}`, {
      method: "POST",
      body: { email, password, returnSecureToken: true }
    });
    Keychain.set(KC_REFRESH, r.refreshToken);
    Keychain.set(KC_TOKEN, JSON.stringify({ token: r.idToken, uid: r.localId, exp: Date.now() + (Number(r.expiresIn) - 120) * 1000 }));
    return true;
  } catch (e) {
    const m = String(e.message);
    const b = new Alert();
    b.title = "로그인하지 못했어요";
    // 원인 코드도 같이 보여줘요 (안 될 때 캡처해서 보내면 바로 알 수 있게)
    const why = /^MISSING_/.test(m)
      ? "요청이 서버에 제대로 전달되지 않았어요 (위젯 쪽 문제예요)"
      : /INVALID_LOGIN|INVALID_PASSWORD|EMAIL_NOT_FOUND|INVALID_EMAIL/.test(m)
        ? "이메일이나 비밀번호가 맞지 않아요"
        : /TOO_MANY/.test(m) ? "너무 여러 번 시도했어요. 잠시 뒤에 다시 해 주세요" : "";
    // 캡처 한 장으로 원인을 알 수 있게: 원인 코드 · HTTP 상태 · 실제로 보낸 형식 · 위젯 버전
    b.message = `${why ? why + "\n" : ""}(${m})${e.detail ? "\n" + e.detail : `\n위젯 ${WIDGET_VERSION}`}`;
    b.addAction("확인");
    await b.presentAlert();
    return false;
  }
}

/** 쓸 수 있는 토큰 (만료됐으면 갱신 토큰으로 새로 받아요) */
async function auth() {
  if (Keychain.contains(KC_TOKEN)) {
    try {
      const c = JSON.parse(Keychain.get(KC_TOKEN));
      if (c.exp > Date.now()) return c;
    } catch (e) { /* 새로 받기 */ }
  }
  if (!Keychain.contains(KC_REFRESH)) throw new Error("NEED_LOGIN");
  try {
    const r = await http(`https://securetoken.googleapis.com/v1/token?key=${API_KEY}`, {
      method: "POST",
      form: `grant_type=refresh_token&refresh_token=${encodeURIComponent(Keychain.get(KC_REFRESH))}`
    });
    Keychain.set(KC_REFRESH, r.refresh_token);
    const c = { token: r.id_token, uid: r.user_id, exp: Date.now() + (Number(r.expires_in) - 120) * 1000 };
    Keychain.set(KC_TOKEN, JSON.stringify(c));
    return c;
  } catch (e) {
    if (e.code === 400) throw new Error("NEED_LOGIN"); // 갱신 토큰이 막혔어요 (비밀번호를 바꿨을 때 등)
    throw e;
  }
}

function signOutLocal() {
  if (Keychain.contains(KC_REFRESH)) Keychain.remove(KC_REFRESH);
  if (Keychain.contains(KC_TOKEN)) Keychain.remove(KC_TOKEN);
}

/** 최근 36시간 기록 + 진행 중인 칸 */
async function loadBlocks(a, now) {
  const url = `${BASE}/users/${a.uid}:runQuery`;
  const q = (where) => http(url, { method: "POST", token: a.token, body: { structuredQuery: { from: [{ collectionId: "blocks" }], where } } });
  const [recent, running] = await Promise.all([
    q({ fieldFilter: { field: { fieldPath: "start" }, op: "GREATER_THAN_OR_EQUAL", value: encode(now - 36 * 3_600_000) } }),
    q({ unaryFilter: { field: { fieldPath: "end" }, op: "IS_NULL" } })
  ]);
  const map = new Map();
  for (const r of [...recent, ...running]) {
    if (!r.document) continue;
    const b = docToBlock(r.document);
    if (b) map.set(b.id, b);
  }
  return [...map.values()].sort((x, y) => x.start - y.start);
}

/** 계정의 분류 목록 (앱 v0.7.0부터). 없거나 못 읽으면 기본 목록 그대로 */
async function loadCats(a) {
  try {
    const doc = await http(`${BASE}/users/${a.uid}/meta/profile?mask.fieldPaths=cats`, { token: a.token });
    CATS = parseCats(doc && doc.fields) || DEFAULT_CATS;
  } catch (e) {
    // 404(아직 profile 없음)나 인터넷 문제면 기본 목록으로 그려요. 기록 버튼은 그대로 돼요
    CATS = DEFAULT_CATS;
  }
  return CATS;
}

/** 기록 + 분류 목록 같이 받기 (그릴 때 쓰는 거라 지금에 맞춰 정리해서) */
async function loadAll(a, now) {
  const [blocks] = await Promise.all([loadBlocks(a, now), loadCats(a)]);
  return startDue(blocks, now);
}

async function saveBlocks(a, blocks) {
  if (!blocks.length) return;
  await http(`${BASE}:commit`, {
    method: "POST",
    token: a.token,
    body: {
      writes: blocks.map((b) => ({
        update: { name: `${DOCS}/users/${a.uid}/blocks/${b.id}`, fields: blockFields(b) },
        updateTransforms: [{ fieldPath: "u", setToServerValue: "REQUEST_TIME" }]
      }))
    }
  });
}

// ---------- 위젯 그리기 ----------

const C = typeof Color === "undefined" ? {} : {
  ground: Color.dynamic(new Color("#F6F4EF"), new Color("#1F1E24")),
  card: Color.dynamic(Color.white(), new Color("#2B2A33")),
  ink: Color.dynamic(new Color("#2B2A33"), new Color("#F6F4EF")),
  sub: Color.dynamic(new Color("#6B675F"), new Color("#B5B0A6")),
  lav: Color.dynamic(new Color("#E9E3F7"), new Color("#3A3550")),
  strong: new Color("#8E7CC3")
};
const runUrl = (cat) => `scriptable:///run/${encodeURIComponent(Script.name())}?cat=${cat}`;

function text(stack, s, size, { bold = false, color = C.ink } = {}) {
  const t = stack.addText(s);
  t.font = bold ? Font.boldSystemFont(size) : Font.systemFont(size);
  t.textColor = color;
  t.lineLimit = 1;
  t.minimumScaleFactor = 0.7;
  return t;
}

function dot(stack, color, size) {
  const d = stack.addStack();
  d.size = new Size(size, size);
  d.cornerRadius = size / 2;
  d.backgroundColor = new Color(color);
}

function nowLine(cur, now) {
  return cur ? `${catName(cur.cat)} · ${durKo(now - cur.start)}째` : "지금 하는 일 없음";
}

/**
 * 4×2(중간) 위젯 크기 (pt). Scriptable은 위젯 크기를 알려주지 않아서 화면 폭으로 짐작해요
 * (애플 위젯 크기표 기준. 처음 보는 기기면 화면 폭의 85%쯤으로)
 */
function mediumSize() {
  let sw = 390;
  try { const s = Device.screenSize(); sw = Math.round(Math.min(s.width, s.height)); } catch (e) { /* 기본값 */ }
  if (sw >= 440) return { w: 378, h: 177 }; // 16 · 17 Pro Max
  if (sw >= 428) return { w: 364, h: 170 }; // Pro Max · Plus
  if (sw >= 414) return { w: 360, h: 169 };
  if (sw >= 390) return { w: 338, h: 158 }; // 기본 · Pro
  if (sw >= 375) return { w: 329, h: 155 }; // mini · SE 큰 것
  if (sw >= 360) return { w: 321, h: 148 };
  return { w: Math.round(sw * 0.85), h: Math.round(sw * 0.4) };
}

function mediumWidget(blocks, now) {
  // 버튼 4개가 위젯 폭을 꽉 채우고, 남는 높이만큼 버튼을 키워요 (폰마다 위젯 크기가 달라서)
  const size = mediumSize();
  const GAP = 6;
  const btnH = Math.max(30, Math.min(38, Math.floor((size.h - 24 - 54 - 8 - GAP) / 2))); // 위 카드 약 50pt + 넉넉히 4pt
  const cur = blocks.find((b) => b.end === null && !(b.until && b.until <= now));
  const favs = favorites(CATS);
  const w = new ListWidget();
  w.backgroundColor = C.ground;
  w.setPadding(12, 12, 12, 12);

  const top = w.addStack();
  top.layoutHorizontally();
  top.centerAlignContent();
  top.backgroundColor = C.lav;
  top.cornerRadius = 12;
  top.setPadding(8, 10, 8, 10);
  if (cur) { dot(top, catColor(cur.cat), 10); top.addSpacer(6); }
  const left = top.addStack();
  left.layoutVertically();
  text(left, "지금 하는 일", 10, { color: C.sub });
  text(left, cur ? catName(cur.cat) : "없음", 16, { bold: true });
  top.addSpacer();
  const right = top.addStack();
  right.layoutVertically();
  const r1 = text(right, cur ? `${durKo(now - cur.start)}째` : "눌러서 시작", 12, { bold: true });
  r1.rightAlignText();
  const r2 = text(right, `오늘 ${durKo(todayTotal(blocks, now))}`, 10, { color: C.sub });
  r2.rightAlignText();

  w.addSpacer(8);
  for (let row = 0; row < 2; row++) {
    const line = w.addStack();
    line.layoutHorizontally();
    for (let i = 0; i < 4; i++) {
      const id = favs[row * 4 + i];
      if (!id) continue;
      if (i) line.addSpacer(GAP);
      const btn = line.addStack();
      btn.layoutHorizontally();
      btn.centerAlignContent();
      // 폭은 0(자동): 버튼 안 양쪽 빈칸이 늘어나서 네 버튼이 줄 폭을 똑같이 나눠 가져요 (위 카드와 끝이 맞게)
      btn.size = new Size(0, btnH);
      btn.cornerRadius = 10;
      btn.backgroundColor = C.card;
      if (cur && cur.cat === id) { btn.borderWidth = 2; btn.borderColor = C.strong; }
      btn.url = runUrl(id);
      btn.addSpacer();
      dot(btn, catColor(id), 7);
      btn.addSpacer(4);
      text(btn, catName(id), 12, { bold: !!(cur && cur.cat === id) });
      btn.addSpacer();
    }
    if (row === 0) w.addSpacer(GAP);
  }
  return w;
}

function smallWidget(blocks, now) {
  const cur = blocks.find((b) => b.end === null && !(b.until && b.until <= now));
  const w = new ListWidget();
  w.backgroundColor = C.ground;
  w.setPadding(14, 14, 14, 14);
  text(w, "지금 하는 일", 11, { color: C.sub });
  w.addSpacer(4);
  const row = w.addStack();
  row.centerAlignContent();
  if (cur) { dot(row, catColor(cur.cat), 10); row.addSpacer(6); }
  text(row, cur ? catName(cur.cat) : "없음", 22, { bold: true });
  w.addSpacer(2);
  if (cur) text(w, `${durKo(now - cur.start)}째`, 13);
  w.addSpacer();
  text(w, `오늘 ${durKo(todayTotal(blocks, now))} 기록`, 11, { color: C.sub });
  return w;
}

/** 잠금 화면 (색은 iOS가 한 가지 톤으로 바꿔요) */
function lockWidget(family, blocks, now) {
  const cur = blocks.find((b) => b.end === null && !(b.until && b.until <= now));
  const w = new ListWidget();
  if (family === "accessoryInline") {
    text(w, cur ? `${catName(cur.cat)} ${durKo(now - cur.start)}째` : "하루살이 · 지금 하는 일 없음", 12, { color: Color.white() });
    return w;
  }
  if (family === "accessoryCircular") {
    w.addAccessoryWidgetBackground = true;
    const a = text(w, cur ? catName(cur.cat).slice(0, 2) : "-", 14, { bold: true, color: Color.white() });
    a.centerAlignText();
    if (cur) { const b = text(w, `${Math.round((now - cur.start) / 60_000)}분`, 10, { color: Color.white() }); b.centerAlignText(); }
    return w;
  }
  // accessoryRectangular
  text(w, "지금 하는 일", 11, { color: Color.white() });
  text(w, cur ? catName(cur.cat) : "없음", 16, { bold: true, color: Color.white() });
  text(w, cur ? `${durKo(now - cur.start)}째 · 오늘 ${durKo(todayTotal(blocks, now))}` : `오늘 ${durKo(todayTotal(blocks, now))} 기록`, 11, { color: Color.white() });
  return w;
}

function messageWidget(msg, family) {
  const w = new ListWidget();
  const lock = String(family || "").startsWith("accessory");
  if (!lock) { w.backgroundColor = C.ground; w.setPadding(14, 14, 14, 14); }
  text(w, "하루살이", 12, { bold: true, color: lock ? Color.white() : C.ink });
  const t = w.addText(msg);
  t.font = Font.systemFont(11);
  t.textColor = lock ? Color.white() : C.sub;
  return w;
}

function render(family, blocks, now) {
  if (family === "medium" || family === "large" || family === "extraLarge") return mediumWidget(blocks, now);
  if (String(family).startsWith("accessory")) return lockWidget(family, blocks, now);
  return smallWidget(blocks, now);
}

function errText(e) {
  const m = String(e && e.message);
  if (m === "NEED_LOGIN") return "Scriptable에서 하루살이를 한 번 실행해서 로그인해 주세요";
  if (/PERMISSION|403/.test(m)) return "서버가 거절했어요. 계정이나 보안 규칙을 확인해 주세요";
  return m;
}

async function main() {
  const now = Date.now();
  const family = config.widgetFamily;

  // 1) 위젯으로 그릴 때
  if (config.runsInWidget) {
    let w;
    try {
      const a = await auth();
      w = render(family, await loadAll(a, now), now);
    } catch (e) {
      w = messageWidget(errText(e), family);
    }
    w.refreshAfterDate = new Date(Date.now() + 10 * 60_000); // 10분마다 다시 그려 달라고 해요 (언제 그릴지는 iOS가 정해요)
    Script.setWidget(w);
    Script.complete();
    return;
  }

  // 2) 위젯 버튼으로 열렸을 때 (?cat=read): 지금 하는 일 바꾸기
  const cat = args.queryParameters && args.queryParameters.cat;
  if (cat) {
    try {
      const a = await auth();
      const blocks = await loadBlocks(a, now);
      const changes = pressPlan(blocks, cat, now);
      await saveBlocks(a, changes);
      const after = await loadAll(a, Date.now());
      await mediumWidget(after, Date.now()).presentMedium();
    } catch (e) {
      const al = new Alert();
      al.title = "바꾸지 못했어요";
      al.message = errText(e);
      al.addAction("확인");
      await al.presentAlert();
    }
    Script.complete();
    return;
  }

  // 3) Scriptable 앱에서 직접 실행했을 때: 로그인 · 미리보기 · 로그아웃
  if (!Keychain.contains(KC_REFRESH)) {
    if (!(await signIn())) { Script.complete(); return; }
  }
  const menu = new Alert();
  menu.title = "하루살이 위젯";
  menu.addAction("4×2 미리보기");
  menu.addAction("작은 위젯 미리보기");
  menu.addDestructiveAction("로그아웃");
  menu.addCancelAction("닫기");
  const pick = await menu.presentSheet();
  try {
    if (pick === 0 || pick === 1) {
      const blocks = await loadAll(await auth(), now);
      if (pick === 0) await mediumWidget(blocks, now).presentMedium();
      else await smallWidget(blocks, now).presentSmall();
    } else if (pick === 2) {
      signOutLocal();
    }
  } catch (e) {
    const al = new Alert();
    al.title = "문제가 생겼어요";
    al.message = errText(e);
    al.addAction("확인");
    await al.presentAlert();
  }
  Script.complete();
}

if (typeof Script !== "undefined") {
  main();
} else if (typeof module !== "undefined") {
  // 테스트용 (Node에서 계산 부분만)
  module.exports = { startDue, pressPlan, switchPlan, todayTotal, durKo, decode, encode, docToBlock, blockFields, parseCats, favorites };
}
