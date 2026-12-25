/**
 * 하루살이 알림 서버 (Cloudflare Workers, 무료)
 *
 * 1분마다 한 번 깨어나서(Cron) 지금 보낼 알림이 있는지 보고, 있으면 탱이 기기들에 웹 푸시를 보내요.
 *   - 일정 10분 전 (시간 일정 중 "10분 전 알림"을 켠 것만, 방해 금지 시간에도 울려요: 직접 켠 알림이라서)
 *   - 지금 하는 일의 끝 예정(until) 10분 전 "10분 뒤 …에 끝나요" (앱 v0.10. 빠른 입력에서 지금을 걸쳐 고르거나 일정이 자동 시작되면 생겨요)
 *   - 매시 정각 09:00 ~ 23:00: 지난 한 시간에 빈 칸이 있을 때만 (지금 하는 일이 이어지고 있으면 안 울려요)
 *     12시만 제목이 "점심 식사하셨어요?"이고, 누르면 빠른 입력에 식사가 골라져 있어요 (?log=1&cat=meal)
 *   - 밤 10시: 위 시간 알림 + 내일 브리핑을 하나로 (내일 일정이 없으면 브리핑은 빼요)
 *   - 아침 8시: 00:00 ~ 08:00에 빈 칸이 있으면 "일어나셨어요?" → 누르면 앱이 누른 시각까지 수면을 채워요 (앱 v0.10)
 *   - 챙기기 (v0.9.0, 나 → 챙기기에서 정한 시각):
 *     영양제는 매일 그 시각에 "영양제 드셨어요?" (그날 이미 먹었으면 안 울려요) → 누르면 ?care=항목 id
 *     식물은 물 주는 날(요일 또는 며칠마다) 그 시각에 "식물 물 줄 시간이에요" (그날 물 준 식물은 빼고, 같은 시각 식물은 한 알림으로) → ?care=plant
 *     "내일 다시"를 누른 식물은 다음 날 같은 시각에 다시 (snooze)
 *   - 방해 금지 00:00 ~ 08:00 (위 일정 10분 전 · 챙기기 알림은 예외: 직접 정한 시각이라서)
 *
 * 데이터는 Firestore에서 탱이 계정으로 읽어요.
 *   - 앱에서 "알림 받기"를 켜면 앱이 /register 로 기기 구독 정보와 로그인 갱신 토큰을 보내줘요.
 *     Worker는 그 토큰이 진짜 탱이 계정(OWNER_UID)인지 Firebase에 확인한 뒤에만 저장해요.
 *   - 그래서 Firestore 보안 규칙을 그대로 지켜요 (관리자 키 없음, users/탱이 uid/ 밖은 못 읽어요).
 *   - 일정 · 챙기기는 바뀐 것만 받아서 KV에 모아둬요 (1분마다 전부 읽으면 무료 읽기 한도를 금방 써요).
 *
 * 설정 (Cloudflare 대시보드, 자세한 순서는 docs/push-setup.md)
 *   - KV 이름공간 하나를 만들어 이 Worker에 STATE 라는 이름으로 연결
 *   - Settings → Triggers → Cron Triggers: * * * * * (1분마다) 하나
 *   - 넣을 비밀값은 없어요. 알림용 키(VAPID)는 처음 쓸 때 Worker가 직접 만들어 KV에 둬요 (아무에게도 안 보여요).
 *
 * 외부 라이브러리 없이 이 파일 하나로 동작해요 (대시보드에 그대로 붙여넣기).
 * 웹 푸시 암호화 · 서명은 부자 가계부(usagii809/buja)의 worker/push-worker.js와 같은 코드예요.
 */

// 비밀 아닌 값들 (앱의 src/lib/firebaseConfig.ts · firestore.rules와 같아요)
const PROJECT_ID = "harusari-b9262";
const API_KEY = "AIzaSyCs-kiVrjh6kETzh2-jewYSXGkf-0cnVio";
const OWNER_UID = "ffVlumE0wdeaW7LaD2sD7mW6wTJ3";
const APP_URL = "https://usagii809.github.io/harusari/";
const ALLOWED_ORIGINS = ["https://usagii809.github.io"];

const VERSION = "2026-12-25a";
const MIN = 60_000;
const HOUR = 60 * MIN;
const KST = 9 * HOUR; // 한국은 서머타임이 없어서 늘 +9시간
const DND_END = 8; // 방해 금지 00:00 ~ 08:00
const BRIEF_HOUR = 22;
const LUNCH_HOUR = 12; // 12시 정각은 "점심 식사하셨어요?" · 누르면 빠른 입력에 식사가 골라져 있어요 (12/20 탱이)
const SLEEP = "sleep";
const BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;

export default {
  async fetch(request, env) {
    const cors = corsHeaders(request);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/") return json({ ok: true, service: "harusari-push", version: VERSION }, 200, cors);
    if (!env.STATE) return json({ error: "KV(STATE)가 연결되지 않았어요. docs/push-setup.md 3번을 확인해 주세요" }, 500, cors);
    if (request.method === "GET" && url.pathname === "/vapid") return json({ publicKey: (await vapidKeys(env)).publicKey }, 200, cors);
    if (request.method !== "POST" || !["/register", "/unregister", "/test", "/status"].includes(url.pathname)) return json({ error: "not found" }, 404, cors);
    if (!cors["Access-Control-Allow-Origin"]) return json({ error: "origin not allowed" }, 403, cors);

    let msg;
    try { msg = await request.json(); } catch { return json({ error: "bad json" }, 400, cors); }

    // 누가 부르는지: 갱신 토큰을 Firebase에 내밀어 보고, 탱이 계정일 때만
    const who = await exchange(String(msg.refreshToken || ""));
    if (!who.ok) return json({ error: who.error }, 401, cors);
    if (who.uid !== OWNER_UID) return json({ error: "not allowed" }, 403, cors);

    const subs = (await env.STATE.get("subs", "json")) || {};

    if (url.pathname === "/register") {
      const s = msg.sub || {};
      const keys = s.keys || {};
      if (!/^https:\/\//.test(String(s.endpoint || "")) || !keys.p256dh || !keys.auth) return json({ error: "bad subscription" }, 400, cors);
      const id = await subId(s.endpoint);
      subs[id] = { endpoint: s.endpoint, p256dh: keys.p256dh, auth: keys.auth, device: String(msg.device || "기기").slice(0, 20), at: Date.now() };
      await env.STATE.put("subs", JSON.stringify(subs));
      await env.STATE.put("auth", JSON.stringify({ refreshToken: who.refreshToken, at: Date.now() }));
      await env.STATE.put("idtoken", JSON.stringify({ token: who.idToken, exp: who.exp }));
      return json({ ok: true, id, devices: Object.keys(subs).length }, 200, cors);
    }

    if (url.pathname === "/unregister") {
      const id = msg.endpoint ? await subId(String(msg.endpoint)) : "";
      if (id && subs[id]) {
        delete subs[id];
        await env.STATE.put("subs", JSON.stringify(subs));
      }
      return json({ ok: true, devices: Object.keys(subs).length }, 200, cors);
    }

    if (url.pathname === "/test") {
      const id = msg.endpoint ? await subId(String(msg.endpoint)) : "";
      const target = subs[id];
      if (!target) return json({ error: "이 기기가 등록돼 있지 않아요. 알림을 껐다가 다시 켜 주세요" }, 404, cors);
      const r = await sendAll(env, { [id]: target }, [{ title: "알림이 잘 와요", body: "이제 정해둔 시간마다 하루살이가 알려드릴게요", tag: "test", url: "./", ttl: 600 }]);
      return json({ ok: r.sent > 0, ...r }, 200, cors);
    }

    // /status: 앱의 나 → 알림에 보여줄 것
    const status = (await env.STATE.get("status", "json")) || {};
    const here = msg.endpoint ? !!subs[await subId(String(msg.endpoint))] : false;
    return json({ ok: true, version: VERSION, devices: Object.values(subs).map((s) => s.device), here, ...status }, 200, cors);
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(tick(env, event.scheduledTime || Date.now()));
  }
};

// ── 1분마다 ──

async function tick(env, at) {
  if (!env.STATE) return;
  const now = Math.floor(at / MIN) * MIN;
  const subs = (await env.STATE.get("subs", "json")) || {};
  if (!Object.keys(subs).length) return; // 알림 받을 기기가 없으면 아무것도 안 읽어요

  const [auth, cached, store, careStore, status] = await Promise.all([
    env.STATE.get("auth", "json"),
    env.STATE.get("idtoken", "json"),
    env.STATE.get("plans", "json"),
    env.STATE.get("care", "json"),
    env.STATE.get("status", "json")
  ]);
  const st = status || {};
  try {
    if (!auth || !auth.refreshToken) throw new Error("앱에서 알림을 다시 켜 주세요 (로그인 정보가 없어요)");
    const token = await idToken(env, auth, cached, now);
    const plans = await syncPlans(env, token, store, now);
    const care = await syncCare(env, token, careStore, now);
    // 지금 하는 일 (끝 예정 알림 · 정각 빈 칸 계산에 같이 써요). 1분에 읽기 한 번
    const running = await runQuery(token, "blocks", { unaryFilter: { op: "IS_NULL", field: { fieldPath: "end" } } });
    const msgs = await decide(now, plans, (from, to, opts) => coveredMs(token, from, to, now, { ...opts, running, plans }), care, running);
    let changed = !!st.error;
    if (msgs.length) {
      const r = await sendAll(env, subs, msgs);
      st.last = { at: now, title: msgs.map((m) => m.title).join(" / ").slice(0, 120), sent: r.sent };
      changed = true;
    }
    if (changed) {
      delete st.error;
      delete st.errorAt;
      await env.STATE.put("status", JSON.stringify(st));
    }
  } catch (err) {
    const e = String((err && err.message) || err).slice(0, 200);
    if (st.error !== e) {
      st.error = e;
      st.errorAt = now;
      await env.STATE.put("status", JSON.stringify(st));
    }
  }
}

/**
 * 지금(now) 보낼 알림들. covered(from, to)는 그 사이 기록된 시간(ms)을 돌려줘요 (정각에만 불러요)
 * 테스트하기 쉽게 Firestore · KV 없이 계산만 해요.
 */
async function decide(now, plans, covered, care = [], running = []) {
  const out = [];
  const t = kst(now);

  // 0) 지금 하는 일의 끝 예정 10분 전 (방해 금지 시간에도: 직접 정한 시각이라서)
  for (const { id, data } of running) {
    if (data.deleted === true || data.end !== null || typeof data.until !== "number") continue;
    if (Math.floor((data.until - 10 * MIN) / MIN) * MIN !== now) continue;
    out.push({
      title: data.memo || "지금 하는 일",
      body: `10분 뒤 ${kst(data.until).hm}에 끝나요`,
      tag: `until-${id}`,
      url: "./",
      ttl: 600
    });
  }

  // 1) 일정 10분 전 (자정 넘어가는 일정도: 00:05 일정은 전날 23:55에)
  const soon = kst(now + 10 * MIN);
  for (const p of plans) {
    if (p.allDay || !p.remind || p.time !== soon.hm) continue;
    if (occStartOn(p, soon.key) === null) continue;
    out.push({
      title: p.title,
      // "독서 끝"처럼 제목이 "끝"으로 끝나면 끝나는 시각이에요 (앱 v0.9.41 ~ v0.9.56에 생긴 옛 일정. v0.10 앱이 열리면 지워요)
      body: `10분 뒤 ${p.time}에 ${/\s끝$/.test(p.title) ? "끝나요" : "시작해요"}${p.memo ? ` · ${p.memo}` : ""}`,
      tag: `plan-${p.id}`,
      url: "./",
      ttl: 600
    });
  }

  // 1-1) 챙기기: 정한 시각에 (방해 금지 시간에도)
  out.push(...careMsgs(t, care));

  if (t.m !== 0) return out;

  // 2) 아침 8시: 밤사이 빈 칸
  if (t.h === DND_END) {
    const from = now - DND_END * HOUR;
    // 일어났어요로 수면을 끝낸 뒤는 깨어 있던 시간이라 빈 칸으로 안 셈해요 (앱 v0.9.56)
    const gap = DND_END * HOUR - (await covered(from, now, { wake: true }));
    if (gap >= 10 * MIN) {
      // 누르면 앱이 누른 시각까지 수면을 채워요 (8시까지만 채우면 8시 15분에 일어났을 때 안 맞아서, 탱이 #32)
      out.push({
        title: "좋은 아침이에요",
        body: "일어나셨어요? 눌러서 주무신 시간을 채워 주세요",
        tag: "sleep",
        url: `./?wake=${t.key}`,
        ttl: 4 * 3600
      });
    }
    return out;
  }
  if (t.h < DND_END) return out; // 방해 금지 (자정 포함)

  // 3) 매시 정각: 지난 한 시간에 빈 칸이 있을 때만
  const gap = HOUR - (await covered(now - HOUR, now));
  const blank = gap >= 10 * MIN;
  const range = `${pad(t.h - 1)}:00~${pad(t.h)}:00`;

  // 4) 밤 10시: 내일 브리핑과 합쳐서
  if (t.h === BRIEF_HOUR) {
    const tomorrow = addKey(t.key, 1);
    const lines = briefLines(plans, tomorrow);
    if (lines.length) {
      const body = [...lines, ...(blank ? [`그리고 ${range} 중 ${durKo(gap)}이 비어 있어요`] : [])].join("\n");
      out.push({
        title: `내일 일정 ${lines.count}개가 있어요`,
        body,
        tag: "brief",
        url: blank ? "./?log=1" : `./?plan=${tomorrow}`,
        ttl: 2 * 3600
      });
      return out;
    }
  }

  if (blank) {
    const lunch = t.h === LUNCH_HOUR;
    out.push({
      title: lunch ? "점심 식사하셨어요?" : "지난 한 시간은 어떻게 보냈나요?",
      body: `${range} 중 ${durKo(gap)}이 비어 있어요. 눌러서 바로 기록해 주세요`,
      tag: "hour",
      url: lunch ? "./?log=1&cat=meal" : "./?log=1",
      ttl: 50 * 60
    });
  }
  return out;
}

/** 챙기기 알림: 영양제는 한 번에 하나씩, 같은 시각 식물은 한 알림으로 */
function careMsgs(t, care) {
  const out = [];
  const plants = [];
  const list = [...care].sort((a, b) => a.order - b.order);
  for (const c of list) {
    if (c.time !== t.hm || careDoneOn(c, t.key)) continue;
    if (c.kind === "pill") {
      out.push({
        title: "영양제 드셨어요?",
        body: c.what ? `${c.name} · ${c.what}` : c.name,
        tag: `care-${c.id}`,
        url: `./?care=${c.id}`,
        ttl: 3 * 3600
      });
    } else if (plantDueOn(c, t.key)) plants.push(c.name);
  }
  if (plants.length) {
    const names = plants.length > 4 ? `${plants.slice(0, 3).join(" · ")} 외 ${plants.length - 3}개` : plants.join(" · ");
    out.push({
      title: "식물 물 줄 시간이에요",
      body: `${names}. 흙을 만져보고 물 줬어요 · 내일 다시를 눌러 주세요`,
      tag: "care-plant",
      url: "./?care=plant",
      ttl: 6 * 3600
    });
  }
  return out;
}

/** 내일 일정 줄들: 종일 먼저, 그다음 시각 순. 5줄까지, 나머지는 "외 n개" */
function briefLines(plans, key) {
  const allDay = [];
  const timed = [];
  for (const p of plans) {
    if (p.slot) continue; // 빠른 입력 예약은 브리핑에 안 넣어요 (앱 v0.10)
    const s = occStartOn(p, key);
    if (s === null) continue;
    if (p.allDay) {
      const n = spanDays(p);
      allDay.push(`종일 · ${p.title}${n > 1 ? ` (${diffDays(s, key) + 1}/${n}일째)` : ""}`);
    } else timed.push({ time: p.time, text: `${p.time} ${p.title}` });
  }
  timed.sort((a, b) => a.time.localeCompare(b.time) || a.text.localeCompare(b.text));
  const all = [...allDay.sort(), ...timed.map((x) => x.text)];
  const lines = all.length > 5 ? [...all.slice(0, 4), `외 ${all.length - 4}개`] : all;
  lines.count = all.length;
  return lines;
}

/**
 * 잠깐 끊긴 거면 다시 해봐요 (연결 오류 · 429 · 5xx, 두 번 더). 1분에 한 번뿐이라 한 번 놓치면 그 알림은 다시 안 와요
 */
const WAITS = [400, 1500];
async function fetchRetry(url, init) {
  for (let i = 0; ; i++) {
    let res;
    try { res = await fetch(url, init); } catch (err) { if (i >= WAITS.length) throw err; }
    if (res && (i >= WAITS.length || (res.status !== 429 && res.status < 500))) return res;
    await new Promise((r) => setTimeout(r, WAITS[i]));
  }
}

// ── Firebase ──

/** 갱신 토큰 → 로그인 토큰 (uid 확인용) */
async function exchange(refreshToken, now = Date.now()) {
  if (!refreshToken) return { ok: false, error: "login required" };
  const res = await fetchRetry(`https://securetoken.googleapis.com/v1/token?key=${API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(refreshToken)}`
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, error: `로그인 확인 실패 (${(j.error && j.error.message) || res.status})` };
  return { ok: true, uid: j.user_id, idToken: j.id_token, refreshToken: j.refresh_token || refreshToken, exp: now + Number(j.expires_in || 3600) * 1000 };
}

/** 로그인 토큰 (1시간짜리라 KV에 두고 5분 남으면 새로 받아요) */
async function idToken(env, auth, cached, now) {
  if (cached && cached.token && cached.exp - now > 5 * MIN) return cached.token;
  const r = await exchange(auth.refreshToken, now);
  if (!r.ok) throw new Error(`로그인이 풀렸어요. 앱에서 알림을 껐다가 다시 켜 주세요 (${r.error})`);
  await env.STATE.put("idtoken", JSON.stringify({ token: r.idToken, exp: r.exp }));
  if (r.refreshToken !== auth.refreshToken) await env.STATE.put("auth", JSON.stringify({ refreshToken: r.refreshToken, at: now }));
  return r.idToken;
}

async function runQuery(token, collectionId, where) {
  const res = await fetchRetry(`${BASE}/users/${OWNER_UID}:runQuery`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId }], ...(where ? { where } : {}) } })
  });
  if (!res.ok) throw new Error(`Firestore ${res.status} ${(await res.text()).slice(0, 120)}`);
  return ((await res.json()) || []).filter((r) => r.document).map((r) => ({ id: r.document.name.split("/").pop(), data: decodeFields(r.document.fields || {}) }));
}

/**
 * 일정: 지난번 이후 바뀐 것만 받아서 KV 사본에 반영 (앱의 planCursor와 같은 방식)
 * 사본 = { cursor: ms, plans: { id: plan } }. 처음엔 전부 받아요.
 */
async function syncPlans(env, token, store, now) {
  const s = store && store.plans ? store : { cursor: 0, plans: {} };
  const where = s.cursor
    ? { fieldFilter: { field: { fieldPath: "u" }, op: "GREATER_THAN_OR_EQUAL", value: { timestampValue: new Date(s.cursor - MIN).toISOString() } } }
    : null;
  const docs = await runQuery(token, "plans", where);
  if (!docs.length && s.cursor) return Object.values(s.plans);
  const plans = { ...s.plans };
  let cursor = s.cursor;
  for (const { id, data } of docs) {
    const p = docToPlan(id, data);
    if (p) plans[id] = p;
    else delete plans[id];
    const u = data.u ? Date.parse(data.u) : 0;
    if (u > cursor) cursor = u;
  }
  const next = { cursor: cursor || now, plans };
  if (JSON.stringify(next) !== JSON.stringify(s)) await env.STATE.put("plans", JSON.stringify(next));
  return Object.values(plans);
}

/** 챙기기: 일정과 똑같이 바뀐 것만 받아서 KV 사본(care)에. 사본 = { v, cursor, items: { id: item } }
 * 읽는 칸이 늘면 CARE_V를 올려요: 옛 사본엔 새 칸이 없어서 한 번 처음부터 다시 받아요 (v2 = every) */
const CARE_V = 2;
async function syncCare(env, token, store, now) {
  const s = store && store.items && store.v === CARE_V ? store : { v: CARE_V, cursor: 0, items: {} };
  const where = s.cursor
    ? { fieldFilter: { field: { fieldPath: "u" }, op: "GREATER_THAN_OR_EQUAL", value: { timestampValue: new Date(s.cursor - MIN).toISOString() } } }
    : null;
  const docs = await runQuery(token, "care", where);
  if (!docs.length && s.cursor) return Object.values(s.items);
  const items = { ...s.items };
  let cursor = s.cursor;
  for (const { id, data } of docs) {
    const c = docToCare(id, data);
    if (c) items[id] = c;
    else delete items[id];
    const u = data.u ? Date.parse(data.u) : 0;
    if (u > cursor) cursor = u;
  }
  const next = { v: CARE_V, cursor: cursor || now, items };
  if (JSON.stringify(next) !== JSON.stringify(s)) await env.STATE.put("care", JSON.stringify(next));
  return Object.values(items);
}

/**
 * from ~ to 사이에 기록된 시간 (ms). 지금 하는 일(end가 null)은 지금까지로, 끝 예정(until)이 지났으면 그때까지 (앱 v0.10)
 * 분류 있는 시간 일정 · 예약은 앱을 열면 저절로 기록이 되니까 채운 걸로 봐요 (opts.plans)
 */
async function coveredMs(token, from, to, now, opts = {}) {
  const [running, ended] = await Promise.all([
    opts.running ? opts.running : runQuery(token, "blocks", { unaryFilter: { op: "IS_NULL", field: { fieldPath: "end" } } }),
    runQuery(token, "blocks", { fieldFilter: { field: { fieldPath: "end" }, op: "GREATER_THAN", value: { integerValue: String(from) } } })
  ]);
  const seen = new Set();
  const spans = [];
  for (const { id, data } of [...running, ...ended]) {
    if (seen.has(id) || data.deleted === true || typeof data.start !== "number") continue;
    seen.add(id);
    const s = Math.max(data.start, from);
    const end = typeof data.end === "number" ? data.end : typeof data.until === "number" ? Math.min(data.until, now) : now;
    const e = Math.min(end, to);
    if (e > s) spans.push([s, e]);
    if (opts.wake && data.cat === "sleep" && typeof data.end === "number" && data.end > from && data.end < to) spans.push([data.end, to]);
  }
  for (const p of opts.plans || []) {
    if (p.allDay || !p.cat) continue;
    for (const key of new Set([kst(from).key, kst(to - 1).key])) {
      if (occStartOn(p, key) !== key) continue;
      const [y, m, d] = parts(key);
      const [h, mi] = p.time.split(":").map(Number);
      const ps = Date.UTC(y, m - 1, d, h, mi) - KST;
      const pe = ps + Math.max(5, p.minutes || 60) * MIN;
      const s = Math.max(ps, from);
      const e = Math.min(pe, to, now);
      if (e > s) spans.push([s, e]);
    }
  }
  return unionMs(spans);
}

function unionMs(spans) {
  spans.sort((a, b) => a[0] - b[0]);
  let total = 0, cs = -Infinity, ce = -Infinity;
  for (const [s, e] of spans) {
    if (s > ce) { if (ce > cs) total += ce - cs; cs = s; ce = e; }
    else if (e > ce) ce = e;
  }
  if (ce > cs) total += ce - cs;
  return total;
}

function decodeValue(v) {
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("nullValue" in v) return null;
  if ("timestampValue" in v) return v.timestampValue;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(decodeValue);
  if ("mapValue" in v) return decodeFields(v.mapValue.fields || {});
  return undefined;
}
function decodeFields(f) {
  const o = {};
  for (const k of Object.keys(f)) o[k] = decodeValue(f[k]);
  return o;
}

// ── 일정 계산 (앱의 src/lib/syncCore.ts docToPlan · src/lib/plans.ts occStartOn과 똑같이) ──
// 날짜 문자열만 쓰고, 날짜 계산은 UTC로 해서 Worker 시간대와 상관없어요

const pad = (n) => String(n).padStart(2, "0");
const keyUTC = (ms) => { const d = new Date(ms); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
const parts = (key) => key.split("-").map(Number);
const addKey = (key, n) => { const [y, m, d] = parts(key); return keyUTC(Date.UTC(y, m - 1, d + n)); };
const diffDays = (a, b) => { const [ay, am, ad] = parts(a); const [by, bm, bd] = parts(b); return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000); };
const isKey = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && (() => { const [y, m, d] = parts(s); return keyUTC(Date.UTC(y, m - 1, d)) === s; })();
const isTime = (s) => typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

/** ms → 한국 시간 { key: "YYYY-MM-DD", hm: "HH:MM", h, m } */
function kst(ms) {
  const d = new Date(ms + KST);
  const h = d.getUTCHours(), m = d.getUTCMinutes();
  return { key: keyUTC(ms + KST), hm: `${pad(h)}:${pad(m)}`, h, m };
}

function durKo(ms) {
  const m = Math.round(ms / MIN);
  const h = Math.floor(m / 60);
  if (!h) return `${m}분`;
  return m % 60 ? `${h}시간 ${m % 60}분` : `${h}시간`;
}

function docToPlan(id, d) {
  if (d.deleted === true) return null;
  if (typeof d.title !== "string" || typeof d.allDay !== "boolean" || !isKey(d.date)) return null;
  if (!d.allDay && !isTime(d.time)) return null;
  const p = { id, title: d.title, allDay: d.allDay, date: d.date, repeat: ["none", "weekly", "yearly"].includes(d.repeat) ? d.repeat : "none", memo: typeof d.memo === "string" ? d.memo : "" };
  if (d.allDay) {
    if (isKey(d.endDate) && diffDays(d.date, d.endDate) > 0) p.endDate = d.endDate;
  } else {
    p.time = d.time;
    p.remind = d.remind === true;
    p.minutes = typeof d.minutes === "number" && d.minutes > 0 ? d.minutes : 60;
    if (typeof d.cat === "string" && d.cat) p.cat = d.cat;
    if (d.slot === true) p.slot = true;
  }
  return p;
}

function spanDays(p) {
  if (!p.allDay || !p.endDate) return 1;
  return Math.max(1, diffDays(p.date, p.endDate) + 1);
}

/** 그 날짜에 걸친 회차의 첫날 (없으면 null) */
function occStartOn(p, key) {
  const len = spanDays(p);
  const since = diffDays(p.date, key);
  if (since < 0) return null;
  if (p.repeat === "none") return since < len ? p.date : null;
  if (p.repeat === "weekly") {
    const off = since % 7;
    return off < Math.min(len, 7) ? addKey(key, -off) : null;
  }
  const md = p.date.slice(4);
  const y = Number(key.slice(0, 4));
  for (const yy of [y, y - 1]) {
    const s = `${yy}${md}`;
    if (!isKey(s) || diffDays(p.date, s) < 0) continue;
    const off = diffDays(s, key);
    if (off >= 0 && off < len) return s;
  }
  return null;
}

// ── 챙기기 계산 (앱의 src/lib/care.ts doneOn · plantDueOn, src/lib/syncCore.ts docToCare와 똑같이) ──

function docToCare(id, d) {
  if (d.deleted === true) return null;
  if ((d.kind !== "pill" && d.kind !== "plant") || typeof d.name !== "string" || !isTime(d.time)) return null;
  const c = { id, kind: d.kind, name: d.name, time: d.time, order: typeof d.order === "number" ? d.order : 0, done: Array.isArray(d.done) ? d.done.filter((x) => typeof x === "number") : [] };
  if (d.kind === "pill") c.what = typeof d.what === "string" ? d.what : "";
  else {
    c.days = Array.isArray(d.days) ? d.days.filter((n) => Number.isInteger(n) && n >= 0 && n <= 6) : [];
    if (Number.isInteger(d.every) && d.every > 0) c.every = d.every;
    if (isKey(d.snooze)) c.snooze = d.snooze;
  }
  return c;
}

/** 그날(한국 날짜) 먹었는지 · 물 줬는지 */
const careDoneOn = (c, key) => c.done.some((x) => kst(x).key === key);
const weekdayOf = (key) => { const [y, m, d] = parts(key); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); };

/** 식물: 그날 물 줄 차례인지. "내일 다시"가 오늘이나 그 뒤면 그날만, 지나버렸으면 원래대로: 며칠마다(every)면 마지막으로 물 준 날부터 세고, 아니면 요일대로 */
function plantDueOn(c, key) {
  if (c.snooze && c.snooze >= key) return c.snooze === key;
  if (c.every) return !c.done.length || diffDays(kst(Math.max(...c.done)).key, key) >= c.every;
  return (c.days || []).includes(weekdayOf(key));
}

// ── 보내기 ──

/** 알림들을 기기들에 보내요. 없어진 기기(앱 삭제 · 알림 끔)는 목록에서 지워요. m.ttl은 초 단위 (그 안에 못 받으면 버려요) */
async function sendAll(env, subs, msgs) {
  const vapid = await vapidKeys(env);
  let sent = 0;
  const dead = new Set();
  const errors = [];
  for (const m of msgs) {
    const payload = JSON.stringify({ title: m.title, body: m.body, tag: m.tag, url: m.url });
    await Promise.all(Object.entries(subs).map(async ([id, s]) => {
      if (dead.has(id)) return;
      try {
        const res = await sendPush(s, payload, vapid, m.ttl || 3600);
        if (res.status === 404 || res.status === 410) dead.add(id);
        else if (res.ok) sent++;
        else errors.push(`${res.status} ${(await res.text()).slice(0, 120)}`);
      } catch (err) {
        errors.push(String((err && err.message) || err));
      }
    }));
  }
  if (dead.size) {
    const cur = (await env.STATE.get("subs", "json")) || {};
    for (const id of dead) delete cur[id];
    await env.STATE.put("subs", JSON.stringify(cur));
  }
  return { sent, removed: dead.size, errors };
}

/** 알림용 키 (VAPID). 처음 부를 때 만들어서 KV에 둬요. 비밀키는 Worker 밖으로 나가지 않아요 */
async function vapidKeys(env) {
  const have = await env.STATE.get("vapid", "json");
  if (have && have.publicKey && have.privateKey) return have;
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  const pub = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const keys = { publicKey: b64uEncode(pub), privateKey: jwk.d, subject: APP_URL };
  await env.STATE.put("vapid", JSON.stringify(keys));
  return keys;
}

async function subId(endpoint) {
  const hash = await crypto.subtle.digest("SHA-256", utf8(endpoint));
  return Array.from(new Uint8Array(hash).slice(0, 12), (b) => b.toString(16).padStart(2, "0")).join("");
}

function corsHeaders(request) {
  const origin = request.headers.get("Origin") || "";
  const ok = ALLOWED_ORIGINS.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  return ok ? {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin"
  } : { Vary: "Origin" };
}

const json = (data, status, headers) => new Response(JSON.stringify(data), { status, headers: { ...headers, "Content-Type": "application/json" } });

function b64uDecode(s) {
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function b64uEncode(bytes) {
  let bin = "";
  for (const b of new Uint8Array(bytes)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const concat = (...list) => {
  const out = new Uint8Array(list.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of list) { out.set(p, o); o += p.length; }
  return out;
};
const utf8 = (s) => new TextEncoder().encode(s);

async function hmac(key, data) {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, data));
}

/** 웹 푸시 한 건 보내기 (RFC 8291 aes128gcm 암호화 + RFC 8292 VAPID 서명) */
async function sendPush(sub, payload, vapid, ttl) {
  const uaPublic = b64uDecode(sub.p256dh);
  const authSecret = b64uDecode(sub.auth);

  // 이번 한 번만 쓰는 키로 상대 기기와 비밀값을 나눠 가져요
  const local = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey("raw", local.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, local.privateKey, 256));

  const prkKey = await hmac(authSecret, shared);
  const ikm = await hmac(prkKey, concat(utf8("WebPush: info\0"), uaPublic, asPublic, new Uint8Array([1])));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, concat(utf8("Content-Encoding: aes128gcm\0"), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, concat(utf8("Content-Encoding: nonce\0"), new Uint8Array([1])))).slice(0, 12);

  const aes = await crypto.subtle.importKey("raw", cek, { name: "AES-GCM" }, false, ["encrypt"]);
  const plain = concat(utf8(payload), new Uint8Array([2])); // 2 = 마지막 조각
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aes, plain));

  const rs = new Uint8Array([0, 0, 0x10, 0]); // 4096
  const body = concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, cipher);

  const jwt = await vapidJwt(new URL(sub.endpoint).origin, vapid);
  return fetchRetry(sub.endpoint, {
    method: "POST",
    headers: {
      Authorization: `vapid t=${jwt}, k=${vapid.publicKey}`,
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: String(ttl),
      Urgency: "high"
    },
    body
  });
}

async function vapidJwt(audience, vapid) {
  const pub = b64uDecode(vapid.publicKey); // 0x04 || x(32) || y(32)
  const jwk = { kty: "EC", crv: "P-256", x: b64uEncode(pub.slice(1, 33)), y: b64uEncode(pub.slice(33, 65)), d: vapid.privateKey, ext: true };
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const head = b64uEncode(utf8(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64uEncode(utf8(JSON.stringify({ aud: audience, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: vapid.subject || APP_URL })));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, utf8(`${head}.${claims}`));
  return `${head}.${claims}.${b64uEncode(sig)}`;
}
