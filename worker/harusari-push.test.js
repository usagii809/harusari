// 알림 서버 테스트: Firestore · Firebase 로그인 · 푸시 서버를 흉내 내고, 1분 깨어남(scheduled)과 요청(fetch)을 돌려봐요
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "./harusari-push.js";

const OWNER = "ffVlumE0wdeaW7LaD2sD7mW6wTJ3";
const HOUR = 3_600_000;
/** 한국 시간 → ms */
const at = (key, hm = "00:00") => {
  const [y, m, d] = key.split("-").map(Number);
  const [h, mi] = hm.split(":").map(Number);
  return Date.UTC(y, m - 1, d, h, mi) - 9 * HOUR;
};

// ── 흉내 ──

function kv(init = {}) {
  const m = new Map(Object.entries(init).map(([k, v]) => [k, JSON.stringify(v)]));
  return {
    m,
    async get(k, type) { const v = m.get(k); return v === undefined ? null : type === "json" ? JSON.parse(v) : v; },
    async put(k, v) { m.set(k, v); }
  };
}

const enc = (v) => {
  if (v === null) return { nullValue: null };
  if (typeof v === "string") return { stringValue: v };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return { integerValue: String(v) };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(enc) } };
  throw new Error("enc");
};
const doc = (col, id, data) => ({ document: { name: `projects/p/databases/(default)/documents/users/${OWNER}/${col}/${id}`, fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, enc(v)])) } });

let db; // { plans: [{id, data}], blocks: [{id, data}], care: [{id, data}] }
let pushes; // 보낸 푸시 { endpoint, body, headers }
let queries;
let tokenUid;
let pushStatus;

beforeEach(() => {
  db = { plans: [], blocks: [], care: [] };
  pushes = [];
  queries = [];
  tokenUid = OWNER;
  pushStatus = 201;
  vi.stubGlobal("fetch", vi.fn(async (url, init = {}) => {
    const u = String(url);
    if (u.startsWith("https://securetoken.googleapis.com/")) {
      if (String(init.body).includes("bad")) return new Response(JSON.stringify({ error: { message: "INVALID_REFRESH_TOKEN" } }), { status: 400 });
      return new Response(JSON.stringify({ id_token: "ID", refresh_token: "RT", user_id: tokenUid, expires_in: "3600" }));
    }
    if (u.includes(":runQuery")) {
      const q = JSON.parse(init.body).structuredQuery;
      queries.push(q);
      const col = q.from[0].collectionId;
      let rows = db[col];
      const w = q.where;
      if (w?.unaryFilter) rows = rows.filter((r) => r.data.end === null);
      else if (w?.fieldFilter?.field.fieldPath === "end") rows = rows.filter((r) => typeof r.data.end === "number" && r.data.end > Number(w.fieldFilter.value.integerValue));
      else if (w?.fieldFilter?.field.fieldPath === "u") rows = rows.filter((r) => r.data.u >= new Date(w.fieldFilter.value.timestampValue));
      return new Response(JSON.stringify([{ readTime: "x" }, ...rows.map((r) => doc(col, r.id, r.data))]));
    }
    if (u.startsWith("https://push.example/")) {
      pushes.push({ endpoint: u, body: new Uint8Array(await new Response(init.body).arrayBuffer()), headers: init.headers });
      return new Response("", { status: pushStatus });
    }
    throw new Error(`예상 못 한 요청 ${u}`);
  }));
});
afterEach(() => vi.unstubAllGlobals());

// 받는 쪽(기기) 키
async function device(n = 1) {
  const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const pub = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  const b64u = (b) => Buffer.from(b).toString("base64url");
  return { pair, pub, authBytes: auth, sub: { endpoint: `https://push.example/d${n}`, p256dh: b64u(pub), auth: b64u(auth), device: "iPhone", at: 0 } };
}

/** 기기 입장에서 푸시 풀기 (RFC 8291) → 알림 내용 */
async function open(dev, body) {
  const salt = body.slice(0, 16);
  const idlen = body[20];
  const asPub = body.slice(21, 21 + idlen);
  const cipher = body.slice(21 + idlen);
  const hm = async (k, d) => new Uint8Array(await crypto.subtle.sign("HMAC", await crypto.subtle.importKey("raw", k, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]), d));
  const cat = (...l) => { const o = new Uint8Array(l.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of l) { o.set(p, i); i += p.length; } return o; };
  const t = (s) => new TextEncoder().encode(s);
  const asKey = await crypto.subtle.importKey("raw", asPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: asKey }, dev.pair.privateKey, 256));
  const ikm = await hm(await hm(dev.authBytes, shared), cat(t("WebPush: info\0"), dev.pub, asPub, new Uint8Array([1])));
  const prk = await hm(salt, ikm);
  const cek = (await hm(prk, cat(t("Content-Encoding: aes128gcm\0"), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hm(prk, cat(t("Content-Encoding: nonce\0"), new Uint8Array([1])))).slice(0, 12);
  const key = await crypto.subtle.importKey("raw", cek, { name: "AES-GCM" }, false, ["decrypt"]);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce }, key, cipher));
  expect(plain[plain.length - 1]).toBe(2);
  return JSON.parse(new TextDecoder().decode(plain.slice(0, -1)));
}

async function setup() {
  const dev = await device();
  const env = { STATE: kv({ subs: { a: dev.sub }, auth: { refreshToken: "RT" } }) };
  return { dev, env };
}

async function tick(env, ms) {
  let p;
  await worker.scheduled({ scheduledTime: ms }, env, { waitUntil: (x) => { p = x; } });
  await p;
}

const plan = (id, data) => ({ id, data: { allDay: false, repeat: "none", memo: "", remind: false, deleted: false, u: new Date(at("2026-12-01")), ...data } });
const block = (id, start, end, cat = "read") => ({ id, data: { start, end, cat, memo: "", rating: null, deleted: false, u: new Date(start) } });

// ── 테스트 ──

describe("일정 10분 전", () => {
  it("10분 전 알림을 켠 시간 일정만, 그 분에 한 번", async () => {
    const { dev, env } = await setup();
    db.plans = [
      plan("p1", { title: "식당 예약", date: "2026-12-21", time: "18:45", remind: true, memo: "강남" }),
      plan("p2", { title: "알림 끈 일정", date: "2026-12-21", time: "18:45", remind: false })
    ];
    await tick(env, at("2026-12-21", "18:34"));
    expect(pushes).toHaveLength(0);
    await tick(env, at("2026-12-21", "18:35"));
    expect(pushes).toHaveLength(1);
    const n = await open(dev, pushes[0].body);
    expect(n).toEqual({ title: "식당 예약", body: "10분 뒤 18:45에 시작해요 · 강남", tag: "plan-p1", url: "./" });
    expect(pushes[0].headers.TTL).toBe("600");
    expect(pushes[0].headers.Authorization).toMatch(/^vapid t=.+, k=B/);
  });

  it("제목이 \"끝\"으로 끝나면 \"끝나요\" (빠른 입력에서 지금을 걸쳐 고른 칸의 끝 알림)", async () => {
    const { dev, env } = await setup();
    db.plans = [plan("e1", { title: "독서 끝", date: "2026-12-21", time: "21:00", minutes: 10, remind: true, memo: "18:30부터 독서" })];
    await tick(env, at("2026-12-21", "20:50"));
    expect(pushes).toHaveLength(1);
    const n = await open(dev, pushes[0].body);
    expect(n.body).toBe("10분 뒤 21:00에 끝나요 · 18:30부터 독서");
  });

  it("자정 넘는 일정은 전날 밤에, 방해 금지 시간에도 울려요 · 매주 반복도", async () => {
    const { env } = await setup();
    db.plans = [
      plan("p1", { title: "새벽 일정", date: "2026-12-22", time: "00:05", remind: true }),
      plan("p2", { title: "주간 회의", date: "2026-12-01", time: "07:30", remind: true, repeat: "weekly" }) // 화요일
    ];
    await tick(env, at("2026-12-21", "23:55"));
    expect(pushes).toHaveLength(1);
    await tick(env, at("2026-12-22", "07:20")); // 12/22 화요일
    expect(pushes).toHaveLength(2);
    await tick(env, at("2026-12-23", "07:20")); // 수요일
    expect(pushes).toHaveLength(2);
  });
});

describe("끝 예정 · 자동 시작 (앱 v0.10)", () => {
  it("지금 하는 일의 끝 예정 10분 전에 \"끝나요\"", async () => {
    const { dev, env } = await setup();
    db.blocks = [{ id: "r", data: { start: at("2026-12-21", "20:30"), end: null, until: at("2026-12-21", "23:00"), cat: "project", memo: "하루살이", deleted: false, u: new Date() } }];
    await tick(env, at("2026-12-21", "22:49"));
    expect(pushes).toHaveLength(0);
    await tick(env, at("2026-12-21", "22:50"));
    expect(pushes).toHaveLength(1);
    const n = await open(dev, pushes[0].body);
    expect(n).toEqual({ title: "하루살이", body: "10분 뒤 23:00에 끝나요", tag: "until-r", url: "./" });
  });

  it("정각: 끝 예정이 지난 지금 하는 일은 그때까지만 채운 걸로", async () => {
    const { dev, env } = await setup();
    db.blocks = [{ id: "r", data: { start: at("2026-12-21", "13:00"), end: null, until: at("2026-12-21", "14:30"), cat: "work", memo: "", deleted: false, u: new Date() } }];
    await tick(env, at("2026-12-21", "15:00"));
    const n = await open(dev, pushes[0].body);
    expect(n.body).toBe("14:00~15:00 중 30분이 비어 있어요. 눌러서 바로 기록해 주세요");
  });

  it("정각: 분류 있는 일정 시간은 채운 걸로 봐요 (앱을 열면 저절로 기록돼서)", async () => {
    const { env } = await setup();
    db.plans = [plan("m", { title: "회의", date: "2026-12-21", time: "14:00", minutes: 60, cat: "work" })];
    await tick(env, at("2026-12-21", "15:00"));
    expect(pushes).toHaveLength(0);
  });

  it("정각: 지금 뒤에 미리 적은 기록은 안 세고, 시작한 기록도 지금까지만 (앱 v0.10.65)", async () => {
    const { dev, env } = await setup();
    db.blocks = [block("a", at("2026-12-21", "14:40"), at("2026-12-21", "16:00")), block("b", at("2026-12-21", "20:00"), at("2026-12-21", "21:00"))];
    await tick(env, at("2026-12-21", "15:00"));
    const n = await open(dev, pushes[0].body);
    expect(n.body).toBe("14:00~15:00 중 40분이 비어 있어요. 눌러서 바로 기록해 주세요");
  });

  it("예약은 브리핑에 안 넣어요", async () => {
    const { env } = await setup();
    db.blocks = [block("b", at("2026-12-21", "20:00"), null)];
    db.plans = [plan("s", { title: "씻기", date: "2026-12-22", time: "07:00", cat: "wash", slot: true })];
    await tick(env, at("2026-12-21", "22:00"));
    expect(pushes).toHaveLength(0);
  });
});

describe("매시 정각", () => {
  it("빈 칸이 있으면 몇 분 비었는지 알려줘요", async () => {
    const { dev, env } = await setup();
    db.blocks = [block("b1", at("2026-12-21", "14:00"), at("2026-12-21", "14:30"))];
    await tick(env, at("2026-12-21", "15:00"));
    expect(pushes).toHaveLength(1);
    const n = await open(dev, pushes[0].body);
    expect(n.title).toBe("지난 한 시간은 어떻게 보냈나요?");
    expect(n.body).toBe("14:00~15:00 중 30분이 비어 있어요. 눌러서 바로 기록해 주세요");
    expect(n.url).toBe("./?log=1");
    expect(pushes[0].headers.TTL).toBe("3000"); // 초 단위: 50분 안에 못 받으면 버려요
  });

  it("12시는 점심 식사를 묻고, 누르면 식사가 골라져 있어요", async () => {
    const { dev, env } = await setup();
    db.blocks = [block("b1", at("2026-12-21", "11:00"), at("2026-12-21", "11:30"))];
    await tick(env, at("2026-12-21", "12:00"));
    expect(pushes).toHaveLength(1);
    const n = await open(dev, pushes[0].body);
    expect(n.title).toBe("점심 식사하셨어요?");
    expect(n.body).toBe("11:00~12:00 중 30분이 비어 있어요. 눌러서 바로 기록해 주세요");
    expect(n.url).toBe("./?log=1&cat=meal");
  });

  it("지금 하는 일이 이어지고 있거나 다 채웠으면 안 울려요", async () => {
    const { env } = await setup();
    db.blocks = [block("b1", at("2026-12-21", "13:00"), null)];
    await tick(env, at("2026-12-21", "15:00"));
    db.blocks = [block("b1", at("2026-12-21", "13:50"), at("2026-12-21", "14:20")), block("b2", at("2026-12-21", "14:20"), at("2026-12-21", "15:10"))];
    await tick(env, at("2026-12-21", "15:00"));
    expect(pushes).toHaveLength(0);
  });

  it("지운 기록은 빈 칸으로 봐요 · 정각이 아니면 지금 하는 일만 읽어요 (끝 예정 알림용, 앱 v0.10)", async () => {
    const { env } = await setup();
    db.blocks = [{ id: "b1", data: { deleted: true, u: new Date() } }];
    await tick(env, at("2026-12-21", "15:01"));
    expect(queries.filter((q) => q.from[0].collectionId === "blocks")).toHaveLength(1);
    await tick(env, at("2026-12-21", "15:00"));
    expect(pushes).toHaveLength(1);
  });

  it("방해 금지 00:00 ~ 07:59", async () => {
    const { env } = await setup();
    for (const h of ["00:00", "03:00", "07:00"]) await tick(env, at("2026-12-21", h));
    expect(pushes).toHaveLength(0);
  });
});

describe("아침 8시 · 밤 10시", () => {
  it("8시: 밤사이 빈 칸이 있으면 일어나셨는지 물어봐요 (누르면 누른 시각까지 수면, 앱 v0.10)", async () => {
    const { dev, env } = await setup();
    db.blocks = [block("s", at("2026-12-21", "02:00"), at("2026-12-21", "08:00"), "sleep")];
    await tick(env, at("2026-12-21", "08:00"));
    const n = await open(dev, pushes[0].body);
    expect(n.body).toBe("일어나셨어요? 눌러서 주무신 시간을 채워 주세요");
    expect(n.url).toBe("./?wake=2026-12-21");
  });

  it("8시: 일어났어요로 수면을 끝냈으면 그 뒤는 안 물어봐요", async () => {
    const { env } = await setup();
    db.blocks = [block("s", at("2026-12-20", "23:30"), at("2026-12-21", "06:50"), "sleep")];
    await tick(env, at("2026-12-21", "08:00"));
    expect(pushes).toHaveLength(0);
  });

  it("8시: 수면이 아직 이어지고 있으면 안 물어봐요", async () => {
    const { env } = await setup();
    db.blocks = [block("s", at("2026-12-20", "23:30"), null, "sleep")];
    await tick(env, at("2026-12-21", "08:00"));
    expect(pushes).toHaveLength(0);
  });

  it("10시: 내일 일정 브리핑 (종일 먼저, 매년 · 여러 날 포함)", async () => {
    const { dev, env } = await setup();
    db.blocks = [block("b", at("2026-12-21", "20:00"), null)];
    db.plans = [
      plan("t", { title: "회의", date: "2026-12-22", time: "09:30" }),
      plan("b", { title: "엄마 생신", allDay: true, date: "1990-12-22", repeat: "yearly", time: null }),
      plan("trip", { title: "여행", allDay: true, date: "2026-12-21", endDate: "2026-12-23", time: null }),
      plan("x", { title: "지운 일정", date: "2026-12-22", time: "10:00", deleted: true })
    ];
    await tick(env, at("2026-12-21", "22:00"));
    expect(pushes).toHaveLength(1);
    const n = await open(dev, pushes[0].body);
    expect(n.title).toBe("내일 일정 3개가 있어요");
    expect(n.body).toBe("종일 · 엄마 생신\n종일 · 여행 (2/3일째)\n09:30 회의");
    expect(n.url).toBe("./?plan=2026-12-22");
  });

  it("10시: 빈 칸도 있으면 한 알림에 같이, 눌러서 기록", async () => {
    const { dev, env } = await setup();
    db.plans = [plan("t", { title: "회의", date: "2026-12-22", time: "09:30" })];
    await tick(env, at("2026-12-21", "22:00"));
    const n = await open(dev, pushes[0].body);
    expect(n.body).toBe("09:30 회의\n그리고 21:00~22:00 중 1시간이 비어 있어요");
    expect(n.url).toBe("./?log=1");
  });

  it("10시: 내일 일정이 없으면 보통 시간 알림만", async () => {
    const { dev, env } = await setup();
    await tick(env, at("2026-12-21", "22:00"));
    expect((await open(dev, pushes[0].body)).title).toBe("지난 한 시간은 어떻게 보냈나요?");
  });
});

const care = (id, data) => ({ id, data: { done: [], order: 0, deleted: false, u: new Date(at("2026-12-01")), ...data } });
const pill = (id, time, what, data = {}) => care(id, { kind: "pill", name: `${id} 영양제`, time, what, days: null, snooze: null, ...data });
const plant = (id, name, data = {}) => care(id, { kind: "plant", name, time: "13:00", what: null, days: [0], snooze: null, ...data });

describe("챙기기", () => {
  it("영양제: 정한 시각에 \"영양제 드셨어요?\", 누르면 그 회차가 열려요", async () => {
    const { dev, env } = await setup();
    db.care = [pill("am", "08:40", "종합비타민"), pill("noon", "13:00", "종합비타민 · 오메가3 · 코큐텐")];
    await tick(env, at("2026-12-21", "08:39"));
    expect(pushes).toHaveLength(0);
    await tick(env, at("2026-12-21", "08:40"));
    expect(pushes).toHaveLength(1);
    expect(await open(dev, pushes[0].body)).toEqual({ title: "영양제 드셨어요?", body: "am 영양제 · 종합비타민", tag: "care-am", url: "./?care=am" });
    expect(pushes[0].headers.TTL).toBe("10800");
  });

  it("영양제: 그날(한국 날짜) 이미 먹었으면 안 울려요. 어제 먹은 건 상관없어요", async () => {
    const { env } = await setup();
    db.care = [pill("am", "08:40", "종합비타민", { done: [at("2026-12-20", "23:50"), at("2026-12-21", "08:10")] }), pill("pm", "20:30", "종합비타민", { done: [at("2026-12-20", "20:31")] })];
    await tick(env, at("2026-12-21", "08:40"));
    expect(pushes).toHaveLength(0);
    await tick(env, at("2026-12-21", "20:30"));
    expect(pushes).toHaveLength(1);
  });

  it("영양제: 방해 금지 시간에도 정한 시각이면 울려요", async () => {
    const { env } = await setup();
    db.care = [pill("night", "06:30", "")];
    await tick(env, at("2026-12-21", "06:30"));
    expect(pushes).toHaveLength(1);
  });

  it("식물: 주기가 찬 식물만 한 알림으로", async () => {
    const { dev, env } = await setup();
    db.care = [
      plant("p1", "팔팔이"),
      plant("p2", "보람이", { order: 1, done: [at("2026-12-20", "09:00")] }),
      plant("p3", "바질", { order: 2 }),
      plant("p4", "막내", { order: 3, every: 10, done: [at("2026-12-13", "13:00")] }),
      plant("p5", "투투", { order: 4, days: [0], done: [at("2026-12-14", "13:00")] }) // 옛 요일 항목 = 7일마다
    ];
    await tick(env, at("2026-12-20", "13:00")); // 일요일
    const msgs = await Promise.all(pushes.map((p) => open(dev, p.body)));
    const n = msgs.find((m) => m.tag === "care-plant");
    expect(n).toEqual({ title: "식물 물 줄 시간이에요", body: "팔팔이 · 바질. 흙을 만져보고 물 줬어요 · 내일 다시를 눌러 주세요", tag: "care-plant", url: "./?care=plant" });
  });

  it("식물: 5개 넘으면 \"외 n개\" · 주기가 안 찼으면 안 울려요", async () => {
    const { dev, env } = await setup();
    db.care = ["팔팔이", "보람이", "바질", "막내", "투투", "박쥐", "플로리다"].map((name, i) => plant(`p${i}`, name, { order: i, done: [at("2026-12-20", "13:00")] }));
    await tick(env, at("2026-12-21", "13:00")); // 월요일 (정각 알림만)
    expect((await Promise.all(pushes.map((p) => open(dev, p.body)))).some((m) => m.tag === "care-plant")).toBe(false);
    pushes = [];
    await tick(env, at("2026-12-27", "13:00"));
    const n = (await Promise.all(pushes.map((p) => open(dev, p.body)))).find((m) => m.tag === "care-plant");
    expect(n.body).toBe("팔팔이 · 보람이 · 바질 외 4개. 흙을 만져보고 물 줬어요 · 내일 다시를 눌러 주세요");
  });

  it("식물: 내일 다시를 누르면 다음 날 같은 시각에, 미리 미뤘으면 일요일엔 쉬어요", async () => {
    const { dev, env } = await setup();
    db.care = [plant("p1", "팔팔이", { snooze: "2026-12-21" })];
    await tick(env, at("2026-12-20", "13:00"));
    expect((await Promise.all(pushes.map((p) => open(dev, p.body)))).some((m) => m.tag === "care-plant")).toBe(false);
    pushes = [];
    await tick(env, at("2026-12-21", "13:00"));
    expect((await Promise.all(pushes.map((p) => open(dev, p.body)))).find((m) => m.tag === "care-plant").body).toMatch(/^팔팔이\./);
  });

  it("식물: 며칠마다면 마지막으로 물 준 날부터 세서, 줄 때까지 매일 울려요", async () => {
    const { dev, env } = await setup();
    db.care = [plant("p1", "바질", { every: 3, done: [at("2026-12-19", "23:50")] })];
    const rang = async (key) => {
      pushes = [];
      await tick(env, at(key, "13:00"));
      return (await Promise.all(pushes.map((p) => open(dev, p.body)))).some((m) => m.tag === "care-plant");
    };
    expect(await rang("2026-12-20")).toBe(false); // 하루 지남
    expect(await rang("2026-12-22")).toBe(true);
    expect(await rang("2026-12-23")).toBe(true);
  });

  it("옛 사본(v 없음)은 버리고 처음부터 다시 받아요", async () => {
    const { env } = await setup();
    await env.STATE.put("care", JSON.stringify({ cursor: at("2026-12-20"), items: { p1: { id: "p1", kind: "plant", name: "바질", time: "13:00", days: [1], order: 0, done: [] } } }));
    await tick(env, at("2026-12-21", "15:01"));
    expect(queries.filter((q) => q.from[0].collectionId === "care")[0].where).toBeUndefined();
  });

  it("바뀐 것만 받아요 · 지우면 사본에서 빠져요", async () => {
    const { env } = await setup();
    db.care = [pill("am", "08:40", "종합비타민", { u: new Date(at("2026-12-20", "10:00")) })];
    await tick(env, at("2026-12-21", "15:01"));
    const cq = () => queries.filter((q) => q.from[0].collectionId === "care");
    expect(cq()[0].where).toBeUndefined();
    await tick(env, at("2026-12-21", "15:02"));
    expect(cq()[1].where.fieldFilter.value.timestampValue).toBe(new Date(at("2026-12-20", "10:00") - 60_000).toISOString());
    db.care = [{ id: "am", data: { deleted: true, u: new Date(at("2026-12-21", "15:02")) } }];
    await tick(env, at("2026-12-21", "15:03"));
    expect(JSON.parse(env.STATE.m.get("care")).items).toEqual({});
  });
});

describe("읽기 아끼기 · 상태", () => {
  it("기기가 없으면 아무것도 안 읽어요", async () => {
    const env = { STATE: kv({ auth: { refreshToken: "RT" } }) };
    await tick(env, at("2026-12-21", "15:00"));
    expect(fetch).not.toHaveBeenCalled();
  });

  it("일정은 처음만 전부, 다음부터는 바뀐 것만 받아요 · 로그인 토큰은 1시간 재사용", async () => {
    const { env } = await setup();
    db.plans = [plan("p1", { title: "A", date: "2026-12-25", time: "10:00", u: new Date(at("2026-12-20", "10:00")) })];
    await tick(env, at("2026-12-21", "15:01"));
    const pq = () => queries.filter((q) => q.from[0].collectionId === "plans");
    expect(pq()[0].where).toBeUndefined();
    await tick(env, at("2026-12-21", "15:02"));
    expect(pq()[1].where.fieldFilter.value.timestampValue).toBe(new Date(at("2026-12-20", "10:00") - 60_000).toISOString());
    expect(fetch.mock.calls.filter(([u]) => String(u).includes("securetoken"))).toHaveLength(1);
    // 지우면 사본에서도 빠져요
    db.plans = [{ id: "p1", data: { deleted: true, u: new Date(at("2026-12-21", "15:02")) } }];
    await tick(env, at("2026-12-21", "15:03"));
    expect(JSON.parse(env.STATE.m.get("plans")).plans).toEqual({});
  });

  it("없어진 기기(410)는 목록에서 지워요 · 보낸 기록이 status에 남아요", async () => {
    const { env } = await setup();
    pushStatus = 410;
    await tick(env, at("2026-12-21", "15:00"));
    expect(JSON.parse(env.STATE.m.get("subs"))).toEqual({});
    expect(JSON.parse(env.STATE.m.get("status")).last.title).toBe("지난 한 시간은 어떻게 보냈나요?");
  });

  it("로그인이 풀리면 status에 이유를 남겨요", async () => {
    const dev = await device();
    const env = { STATE: kv({ subs: { a: dev.sub }, auth: { refreshToken: "bad" } }) };
    await tick(env, at("2026-12-21", "15:00"));
    expect(JSON.parse(env.STATE.m.get("status")).error).toMatch(/로그인이 풀렸어요/);
  });
});

describe("요청 (앱에서 부르는 것)", () => {
  const req = (path, body, origin = "https://usagii809.github.io") =>
    new Request(`https://harusari-push.example${path}`, { method: body ? "POST" : "GET", headers: { Origin: origin, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });

  it("공개키는 처음 부를 때 만들고 그다음엔 같아요", async () => {
    const env = { STATE: kv() };
    const a = await (await worker.fetch(req("/vapid"), env)).json();
    const b = await (await worker.fetch(req("/vapid"), env)).json();
    expect(a.publicKey).toMatch(/^B[A-Za-z0-9_-]{86}$/);
    expect(b.publicKey).toBe(a.publicKey);
  });

  it("등록 → 테스트 알림 → 상태 → 해제", async () => {
    const dev = await device();
    const env = { STATE: kv() };
    const sub = { endpoint: dev.sub.endpoint, keys: { p256dh: dev.sub.p256dh, auth: dev.sub.auth } };
    const r = await (await worker.fetch(req("/register", { refreshToken: "RT", sub, device: "iPhone" }), env)).json();
    expect(r).toMatchObject({ ok: true, devices: 1 });
    expect(JSON.parse(env.STATE.m.get("auth")).refreshToken).toBe("RT");

    const t = await (await worker.fetch(req("/test", { refreshToken: "RT", endpoint: sub.endpoint }), env)).json();
    expect(t.sent).toBe(1);
    expect((await open(dev, pushes[0].body)).title).toBe("알림이 잘 와요");

    const s = await (await worker.fetch(req("/status", { refreshToken: "RT", endpoint: sub.endpoint }), env)).json();
    expect(s).toMatchObject({ devices: ["iPhone"], here: true });

    await worker.fetch(req("/unregister", { refreshToken: "RT", endpoint: sub.endpoint }), env);
    expect(JSON.parse(env.STATE.m.get("subs"))).toEqual({});
  });

  it("다른 계정 · 틀린 토큰 · 다른 사이트는 막아요", async () => {
    const env = { STATE: kv() };
    tokenUid = "someone-else";
    expect((await worker.fetch(req("/status", { refreshToken: "RT" }), env)).status).toBe(403);
    tokenUid = OWNER;
    expect((await worker.fetch(req("/status", { refreshToken: "bad" }), env)).status).toBe(401);
    expect((await worker.fetch(req("/status", { refreshToken: "RT" }, "https://evil.example"), env)).status).toBe(403);
  });
});

describe("잠깐 끊겨도 알림을 놓치지 않게 (2026-12-24a)", () => {
  const flaky = (match, n, fail) => {
    const real = globalThis.fetch;
    let left = n;
    vi.stubGlobal("fetch", vi.fn(async (url, init) => (String(url).includes(match) && left-- > 0 ? fail() : real(url, init))));
  };
  it("Firestore가 503이거나 연결이 끊겨도 다시 해서 보내요", async () => {
    const { env } = await setup();
    db.plans = [plan("p1", { title: "회의", date: "2026-12-21", time: "18:45", remind: true })];
    flaky(":runQuery", 1, () => new Response("", { status: 503 }));
    await tick(env, at("2026-12-21", "18:35"));
    expect(pushes).toHaveLength(1);
    flaky("push.example", 1, () => { throw new Error("끊김"); });
    await tick(env, at("2026-12-21", "18:35"));
    expect(pushes).toHaveLength(2);
  });
  it("거절(403)은 다시 안 해요", async () => {
    const { env } = await setup();
    flaky(":runQuery", 99, () => new Response("no", { status: 403 }));
    await tick(env, at("2026-12-21", "18:35"));
    expect(globalThis.fetch.mock.calls.filter(([u]) => String(u).includes(":runQuery"))).toHaveLength(1);
    expect((await env.STATE.get("status", "json")).error).toContain("403");
  });
});
