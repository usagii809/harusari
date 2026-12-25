import { describe, expect, it } from "vitest";
import { fixRunning } from "./blocks";
import type { AppData, Block, CareItem, Plan } from "./types";
import { sameBlock, applyRemoteCare, careToDoc, changedCareIds, docToCare, applyRemotePlans, changedPlanIds, docToPlan, planToDoc, applyRemoteDocs, applyRemoteProfile, blockToDoc, changedIds, chunk, docToBlock, maxStamp, needsCatsUpload, profileOf, sameProfile } from "./syncCore";
import { cleanCats } from "./catsCore";

const H = 3_600_000;
const b = (id: string, start: number, end: number | null, cat = "read", memo = ""): Block => ({ id, start, end, cat, memo });

describe("changedIds", () => {
  it("생긴 것 · 바뀐 것 · 없어진 것을 찾아요", () => {
    const prev = [b("a", 0, H), b("b", H, 2 * H), b("c", 2 * H, 3 * H)];
    const next = [prev[0], { ...prev[1], memo: "책" }, b("d", 3 * H, null)];
    expect(changedIds(prev, next).sort()).toEqual(["b", "c", "d"]);
  });
  it("내용이 같으면 새 객체여도 안 바뀐 걸로 봐요", () => {
    const prev = [b("a", 0, H)];
    expect(changedIds(prev, [{ ...prev[0] }])).toEqual([]);
  });
  it("평가를 지우면 바뀐 걸로 봐요", () => {
    const prev = [{ ...b("a", 0, H), rating: "good" as const }];
    expect(changedIds(prev, [b("a", 0, H)])).toEqual(["a"]);
  });
});

describe("문서 ↔ 기록", () => {
  it("왕복해도 그대로예요", () => {
    const x: Block = { ...b("a", 0, H, "study", "지식인사이드"), rating: "best" };
    expect(docToBlock("a", { ...blockToDoc(x) })).toEqual(x);
  });
  it("세부도 왕복해요. 세부가 바뀌면 바뀐 걸로 봐요", () => {
    const x: Block = { ...b("a", 0, H, "meal"), sub: "lunch" };
    expect(docToBlock("a", { ...blockToDoc(x) })).toEqual(x);
    expect(changedIds([x], [{ ...x, sub: "dinner" }])).toEqual(["a"]);
  });
  it("옛 문서(sub 없음)와 sub: null은 세부 없이 읽어요", () => {
    expect(docToBlock("a", { start: 0, end: H, cat: "read", memo: "" })).toEqual(b("a", 0, H));
    expect(docToBlock("a", { ...blockToDoc(b("a", 0, H)), sub: null })).toEqual(b("a", 0, H));
  });
  it("평가가 없으면 rating을 안 붙여요", () => {
    expect(docToBlock("a", { ...blockToDoc(b("a", 0, H)) })).toEqual(b("a", 0, H));
  });
  it("지운 기록 · 이상한 문서는 null", () => {
    expect(docToBlock("a", { deleted: true })).toBeNull();
    expect(docToBlock("a", { start: "x", end: null, cat: "read" })).toBeNull();
  });
});

describe("applyRemoteDocs", () => {
  const local = [b("a", 0, H), b("b", H, 2 * H)];

  it("서버에서 온 걸 넣고 · 바꾸고 · 지워요", () => {
    const out = applyRemoteDocs(local, [
      { id: "a", data: { ...blockToDoc(b("a", 0, H, "exercise")) } },
      { id: "b", data: { deleted: true } },
      { id: "c", data: { ...blockToDoc(b("c", 2 * H, 3 * H)) } }
    ], new Set());
    expect(out).toEqual([b("a", 0, H, "exercise"), b("c", 2 * H, 3 * H)]);
  });

  it("아직 못 올린 건 이 기기 것이 이겨요", () => {
    const out = applyRemoteDocs(local, [
      { id: "a", data: { ...blockToDoc(b("a", 0, H, "exercise")) } },
      { id: "b", data: { deleted: true } }
    ], new Set(["a", "b"]));
    expect(out).toBe(local);
  });

  it("바뀐 게 없으면 같은 배열 (화면을 다시 안 그려요)", () => {
    const out = applyRemoteDocs(local, [{ id: "a", data: { ...blockToDoc(local[0]) } }, { id: "z", data: { deleted: true } }], new Set());
    expect(out).toBe(local);
  });

  it("시작 시각 순서로 정렬해요", () => {
    const out = applyRemoteDocs([b("b", H, 2 * H)], [{ id: "a", data: { ...blockToDoc(b("a", 0, H)) } }], new Set());
    expect(out.map((x) => x.id)).toEqual(["a", "b"]);
  });
});

describe("fixRunning", () => {
  it("지금 하는 일이 둘이면 늦게 시작한 것만 남겨요", () => {
    const out = fixRunning([b("phone", 0, null), b("laptop", H, null, "company")]);
    expect(out).toEqual([b("phone", 0, H), b("laptop", H, null, "company")]);
  });
  it("같은 시각에 시작했으면 앞의 것은 빠져요", () => {
    const keep = b("y", H, null);
    const out = fixRunning([b("x", H, null), keep]);
    expect(out).toHaveLength(1);
  });
  it("하나뿐이면 그대로", () => {
    const blocks = [b("a", 0, H), b("b", H, null)];
    expect(fixRunning(blocks)).toBe(blocks);
  });
});

describe("목표 · 이름", () => {
  const d: AppData = { v: 1, blocks: [], goals: [{ id: "g", cat: "read", kind: "day", minutes: 30 }], plans: [], care: [], name: "탱이" };
  it("서버 것으로 바꿔요", () => {
    const out = applyRemoteProfile(d, { goals: [{ id: "g", cat: "read", kind: "day", minutes: 60 }], name: null });
    expect(out.goals[0].minutes).toBe(60);
    expect(out.name).toBeUndefined();
  });
  it("같으면 그대로", () => {
    expect(applyRemoteProfile(d, { goals: JSON.parse(JSON.stringify(d.goals)), name: "탱이" })).toBe(d);
    expect(sameProfile(d, { ...d, blocks: [b("a", 0, H)] })).toBe(true);
  });
});

describe("프로필 사진 (v0.9.46)", () => {
  const d: AppData = { v: 1, blocks: [], goals: [], plans: [], care: [] };
  const photo = "data:image/jpeg;base64,AAAA";
  it("올리고 받아요", () => {
    expect(profileOf({ ...d, photo }).photo).toBe(photo);
    expect(profileOf(d).photo).toBeNull();
    expect(applyRemoteProfile(d, { goals: [], name: null, photo }).photo).toBe(photo);
  });
  it("서버에서 지우면 지워지고, 이상한 값은 안 받아요", () => {
    expect(applyRemoteProfile({ ...d, photo }, { goals: [], name: null, photo: null }).photo).toBeUndefined();
    expect(applyRemoteProfile(d, { goals: [], name: null, photo: "javascript:x" }).photo).toBeUndefined();
  });
  it("사진이 바뀌면 다른 profile로 봐요 (올릴 게 생겨요)", () => {
    expect(sameProfile(d, { ...d, photo })).toBe(false);
    expect(applyRemoteProfile({ ...d, photo }, { goals: [], name: null, photo })).toEqual({ ...d, photo });
  });
});

describe("분류 목록 (v0.7.0)", () => {
  const cats = [
    { id: "meal", name: "밥", color: "#F6BE9A", subs: [{ id: "lunch", name: "점심" }, { id: "snack", name: "간식", hidden: true }] },
    { id: "sleep", name: "수면", color: "#B9BEC9", hidden: true, subs: [] }
  ];
  const d: AppData = { v: 1, blocks: [], goals: [], plans: [], care: [] };
  it("서버 목록을 받아요", () => {
    const out = applyRemoteProfile(d, { goals: [], name: null, cats });
    expect(out.cats?.[0].name).toBe("밥");
    expect(out.cats?.[1].hidden).toBe(true);
    expect(out.cats?.[0].subs[1].hidden).toBe(true);
  });
  it("서버에 목록이 없으면 이 기기 것을 두고 다시 올려요", () => {
    const mine = { ...d, cats };
    expect(applyRemoteProfile(mine, { goals: [], name: null })).toBe(mine);
    expect(needsCatsUpload(mine, { goals: [] })).toBe(true);
    expect(needsCatsUpload(mine, { cats })).toBe(false);
    expect(needsCatsUpload(d, { goals: [] })).toBe(false);
  });
  it("profile 문서에 cats가 들어가요 (기본이면 null)", () => {
    expect(profileOf(d).cats).toBeNull();
    expect(profileOf({ ...d, cats }).cats).toBe(cats);
    expect(sameProfile(d, { ...d, cats })).toBe(false);
  });
  it("이상한 모양은 걸러요", () => {
    expect(cleanCats(null)).toBeNull();
    expect(cleanCats([])).toBeNull();
    const out = cleanCats([
      { id: "a", name: "가", color: "red", subs: [{ id: "x", name: "엑스" }, { id: "x", name: "중복" }, { name: "id 없음" }] },
      { id: "a", name: "중복" },
      { name: "id 없음" },
      { id: "b", name: "나", color: "#123456", hidden: false }
    ]);
    expect(out).toEqual([
      { id: "a", name: "가", color: "#C9CDD2", subs: [{ id: "x", name: "엑스" }] },
      { id: "b", name: "나", color: "#123456", subs: [] }
    ]);
  });
});

describe("기타", () => {
  it("maxStamp는 숫자만 봐요", () => {
    expect(maxStamp(5, [3, null, 9, undefined])).toBe(9);
    expect(maxStamp(5, [])).toBe(5);
  });
  it("chunk는 450개씩 나눠요", () => {
    expect(chunk(Array.from({ length: 1000 }, (_, i) => i)).map((c) => c.length)).toEqual([450, 450, 100]);
  });
});

describe("일정 문서", () => {
  const timed: Plan = { id: "p1", title: "저녁 예약", allDay: false, date: "2026-12-23", time: "19:00", minutes: 90, repeat: "none", memo: "", remind: true, cat: "meal" };
  const allDay: Plan = { id: "p2", title: "강릉 여행", allDay: true, date: "2026-12-24", endDate: "2026-12-26", repeat: "none", memo: "" };
  const bday: Plan = { id: "p3", title: "와이프 생일", allDay: true, date: "2026-12-23", repeat: "yearly", memo: "케이크" };

  it("왕복해도 그대로예요", () => {
    for (const p of [timed, allDay, bday]) expect(docToPlan(p.id, { ...planToDoc(p) })).toEqual(p);
  });
  it("종일 일정에 남은 시각 · 알림은 문서에 안 실어요", () => {
    const d = planToDoc({ ...allDay, time: "10:00", remind: true });
    expect(d.time).toBeNull();
    expect(d.remind).toBe(false);
  });
  it("이상한 문서 · 지운 문서는 null", () => {
    expect(docToPlan("x", { deleted: true })).toBeNull();
    expect(docToPlan("x", { ...planToDoc(timed), time: "25:00" })).toBeNull();
    expect(docToPlan("x", { ...planToDoc(allDay), date: "2026-02-30" })).toBeNull();
  });
  it("바뀐 일정 id · 서버 반영 (못 올린 건 이 기기 것)", () => {
    expect(changedPlanIds([timed, allDay], [{ ...timed, title: "저녁" }, bday]).sort()).toEqual(["p1", "p2", "p3"]);
    const local = [timed];
    const docs = [{ id: "p1", data: { deleted: true } }, { id: "p2", data: { ...planToDoc(allDay) } }];
    expect(applyRemotePlans(local, docs, new Set()).map((p) => p.id)).toEqual(["p2"]);
    expect(applyRemotePlans(local, docs, new Set(["p1"])).map((p) => p.id)).toEqual(["p1", "p2"]);
    expect(applyRemotePlans(local, [{ id: "p1", data: { ...planToDoc(timed) } }], new Set())).toBe(local);
  });
});

describe("챙기기 문서", () => {
  const pill: CareItem = { id: "a", kind: "pill", name: "아침 영양제", time: "08:40", what: "종합비타민", done: [1, 2], order: 0 };
  const plant: CareItem = { id: "p", kind: "plant", name: "팔팔이", time: "13:00", days: [0], snooze: "2026-12-21", done: [], order: 3 };

  it("왕복해도 그대로예요", () => {
    expect(docToCare("a", { ...careToDoc(pill) })).toEqual(pill);
    expect(docToCare("p", { ...careToDoc(plant) })).toEqual(plant);
    expect(docToCare("p", { ...careToDoc({ ...plant, every: 10 }) })).toEqual({ ...plant, every: 10 });
    expect(docToCare("p", { ...careToDoc(plant), every: 0 })).toEqual(plant);
    expect(changedCareIds([plant], [{ ...plant, every: 10 }])).toEqual(["p"]);
  });

  it("식물에 영양제 칸이 섞이지 않아요 · 이상한 요일은 빼요", () => {
    expect(careToDoc(plant).what).toBeNull();
    expect(careToDoc(pill).days).toBeNull();
    expect(docToCare("p", { ...careToDoc(plant), days: [0, 9, 0, "x", 3], snooze: null })).toEqual({ ...plant, days: [0, 3], snooze: undefined });
  });

  it("영양제 하나하나 · 날짜별 체크도 오가고, 날짜 순서가 달라도 같은 걸로 봐요 (v0.10.69)", () => {
    const p: CareItem = { ...pill, pills: [{ id: "p0", name: "종합비타민" }, { id: "px", name: "오메가3" }], ate: { "2026-12-21": ["px"], "2026-12-20": ["p0", "px"] } };
    expect(docToCare("a", { ...careToDoc(p) })).toEqual(p);
    const flipped = { ...p, ate: { "2026-12-20": ["p0", "px"], "2026-12-21": ["px"] } };
    expect(changedCareIds([p], [flipped])).toEqual([]);
    expect(changedCareIds([p], [{ ...p, ate: { "2026-12-20": ["p0", "px"] } }])).toEqual(["a"]);
    expect(docToCare("a", { ...careToDoc(pill), pills: [{ id: 1, name: "x" }, null], ate: { bad: ["p0"], "2026-12-21": "p0" } })).toEqual(pill);
  });

  it("지운 것 · 이상한 것은 null", () => {
    expect(docToCare("a", { deleted: true })).toBeNull();
    expect(docToCare("a", { ...careToDoc(pill), time: "8:40" })).toBeNull();
    expect(docToCare("a", { ...careToDoc(pill), kind: "water" })).toBeNull();
  });

  it("먹었어요를 누르면 바뀐 걸로 보고, 아직 못 올린 건 이 기기 것이 이겨요", () => {
    const next = { ...pill, done: [1, 2, 3] };
    expect(changedCareIds([pill, plant], [next, plant])).toEqual(["a"]);
    expect(changedCareIds([pill], [])).toEqual(["a"]);
    const remote = [{ id: "a", data: { ...careToDoc(next) } }, { id: "p", data: { deleted: true } }];
    expect(applyRemoteCare([pill, plant], remote, new Set(["a"]))).toEqual([pill]);
    expect(applyRemoteCare([pill, plant], remote, new Set())).toEqual([next]);
    const same = [pill];
    expect(applyRemoteCare(same, [{ id: "a", data: { ...careToDoc(pill) } }], new Set())).toBe(same);
  });
});

describe("v0.10: 끝 예정 · 예약 · 자동 시작한 회차도 서버에 같이", () => {
  it("기록 until은 진행 중일 때만 오가요", () => {
    const b: Block = { id: "r", start: 1000, end: null, until: 5000, cat: "read", memo: "" };
    expect(docToBlock("r", blockToDoc(b) as unknown as Record<string, unknown>)).toEqual(b);
    expect(blockToDoc({ ...b, end: 3000 }).until).toBeNull();
    expect(sameBlock(b, { ...b, until: 6000 })).toBe(false);
  });
  it("일정 slot · sub · started", () => {
    const p: Plan = { id: "s", title: "씻기 · 양치", allDay: false, date: "2026-12-21", time: "23:00", minutes: 10, repeat: "none", memo: "", remind: true, cat: "wash", sub: "teeth", slot: true, started: ["2026-12-20"] };
    expect(docToPlan("s", planToDoc(p) as unknown as Record<string, unknown>)).toEqual(p);
  });
});
