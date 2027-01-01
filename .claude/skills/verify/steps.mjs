// verify.mjs가 눌러보는 순서 · 넣어두는 가짜 기록
// - 단계마다 새 브라우저 + 새 가짜 기록으로 시작해요 (앞 단계가 깨져도 뒤 단계는 제대로 확인되게)
// - 화면 이름 · 버튼 이름이 바뀌면 여기도 같이 고쳐요. 새 화면을 만들면 단계를 하나 더해요
// - 실제 기록 · 실제 이메일은 여기에 적지 않아요 (레포가 공개예요)

/** 확인할 때의 시계: 늘 2027년 1월 5일 화요일 15:01 (한국). 그래야 전 · 후 화면이 같은 시각이에요 */
export const NOW = new Date("2027-01-05T15:01:00+09:00");

const MIN = 60_000;
const at = (hm, day = "2027-01-05") => new Date(`${day}T${hm}:00+09:00`).getTime();
const YESTERDAY = "2027-01-04";
const block = (id, start, end, cat, more = {}) => ({ id, start, end, cat, memo: "", ...more });

const DATA = {
  v: 1,
  name: "점검",
  goals: [],
  seenVersion: "v0.0.0",
  birth: 1996,
  blocks: [
    block("y1", at("09:00", YESTERDAY), at("12:00", YESTERDAY), "work", { sub: "roltek", memo: "어제 점검 일", rating: "meh" }),
    block("y2", at("19:00", YESTERDAY), at("20:30", YESTERDAY), "exercise", { sub: "gym", rating: "best" }),
    block("s1", at("23:30", YESTERDAY), at("07:30"), "sleep", { rating: "good" }),
    block("b1", at("08:00"), at("08:30"), "meal", { sub: "breakfast" }),
    block("b2", at("09:00"), at("12:00"), "work", { sub: "roltek", memo: "점검 문서 정리", rating: "good" }),
    block("b3", at("12:00"), at("12:40"), "meal", { sub: "lunch" }),
    block("b4", at("12:40"), at("14:00"), "work", { sub: "roltek", memo: "점검 메일" }),
    // 14:00 ~ 14:30은 일부러 빈 시간
    block("run", at("14:30"), null, "study", { sub: "book", memo: "점검 공부" })
  ],
  plans: [
    { id: "p1", title: "점검 약속", allDay: false, date: "2027-01-05", time: "19:00", minutes: 60, repeat: "none", memo: "", remind: true },
    { id: "p2", title: "점검 생일", allDay: true, date: "2027-01-05", repeat: "yearly", memo: "" },
    { id: "p3", title: "점검 회의", allDay: false, date: "2027-01-07", time: "10:00", minutes: 30, repeat: "weekly", memo: "", cat: "work" }
  ],
  todos: [
    { id: "t1", title: "점검 할 일 하나", memo: "", at: at("09:00"), today: true, from: "2027-01-05", level: "high", cat: "project" },
    { id: "t2", title: "점검 할 일 둘", memo: "", at: at("09:01"), today: true, from: "2027-01-03", level: "low" },
    { id: "t3", title: "점검 나중 일", memo: "", at: at("09:02") }
  ],
  care: [
    { id: "c1", kind: "pill", name: "아침", time: "08:40", what: "비타민 · 오메가3", pills: [{ id: "p0", name: "비타민" }, { id: "p1", name: "오메가3" }], done: [], order: 0 },
    { id: "c2", kind: "plant", name: "점검 식물", time: "13:00", every: 7, done: [at("13:00", "2026-12-29")], order: 0 }
  ],
  lifeEntries: [
    { id: "e1", date: "2020-03", title: "점검 입사", memo: "" },
    { id: "e2", date: "2030", title: "점검 여행", memo: "", wish: true }
  ],
  lifeEras: [{ id: "r1", name: "점검 회사", color: "#A5B8F0", from: 2020, to: null }]
};

const UID = "verify-fake-user";
/**
 * 새 브라우저의 localStorage. login: 가짜 계정으로 로그인된 채 (바깥은 막혀 있어서 앱은 "오프라인"으로 열려요)
 * state: 가짜 기록을 단계에 맞게 바꾸는 함수 (AppData를 받아 고친 AppData를 돌려줘요)
 */
export function seed({ apiKey, login, state }) {
  const data = state ? state(structuredClone(DATA)) : DATA;
  if (!login) return {};
  const t = Number(NOW);
  return {
    "harusari:v1": JSON.stringify(data),
    "harusari:sync": JSON.stringify({ uid: UID, dirty: {}, cursor: t }),
    "harusari:autoFrom": String(t),
    [`firebase:authUser:${apiKey}:[DEFAULT]`]: JSON.stringify({
      uid: UID, email: "verify@example.com", emailVerified: true, isAnonymous: false, providerData: [],
      stsTokenManager: { refreshToken: "fake", accessToken: "fake", expirationTime: t + 365 * 24 * 60 * MIN },
      createdAt: String(t), lastLoginAt: String(t), apiKey, appName: "[DEFAULT]"
    })
  };
}

const has = (list, id) => list.some((x) => x.id === id);
const row = (t, name) => t.page.getByRole("button", { name });
/** 확인 창에서 "수정" · "삭제" 누르기 (두 번 누르기 막는 시간 0.35초가 지난 뒤, Confirm GUARD) */
const agree = async (t, title, yes) => {
  const ask = t.dialog(title);
  await ask.waitFor();
  await t.page.waitForTimeout(500);
  await ask.getByRole("button", { name: yes, exact: true }).tap();
  await ask.waitFor({ state: "detached" });
};

/**
 * 단계 하나 = { name, run(t) }. t에 있는 것은 verify.mjs runStep
 * login: false = 로그인 안 한 채 · closed: true = 앱을 직접 열기 (t.open("?log=1")) · state = 가짜 기록 바꾸기 (seed 위 설명) · now = 이 단계만 다른 시계 (Date)
 */
export const STEPS = [
  {
    name: "로그인 화면",
    login: false,
    run: async (t) => {
      await t.page.getByLabel("비밀번호").waitFor();
      await t.shot("로그인");
      await t.tap("로그인");
      await t.see("이메일과 비밀번호를 입력해 주세요");
    }
  },
  {
    name: "오늘",
    run: async (t) => {
      for (const s of ["오늘 남은 시간", "점검 문서 정리", "빈 시간", "점검 약속", "점검 할 일 하나"]) await t.see(s);
      await t.shot("목록");
      await t.tap(t.page.getByRole("tab", { name: "원형" }));
      await t.page.locator('[data-view="cur"] svg').first().waitFor();
      await t.shot("원형");
      await t.tap("전날");
      await t.see("어제 기록");
      await t.tap(t.page.getByRole("tab", { name: "목록" }));
      await t.see("어제 점검 일");
      await t.shot("어제");
    }
  },
  {
    name: "기록 추가",
    run: async (t) => {
      await t.tap("+ 기록 추가");
      await t.dialog("기록 추가").waitFor();
      await t.shot("빠른 입력");
      await t.tap("닫기");
      // 빈 시간을 눌러 적기
      await t.tap(row(t, /빈 시간/).filter({ hasText: "14:00" }));
      const box = t.dialog("기록 추가");
      await box.getByRole("button", { name: "더 보기", exact: true }).tap();
      await box.getByRole("button", { name: "휴식", exact: true }).tap();
      await box.getByRole("button", { name: "유튜브", exact: true }).tap();
      await box.getByRole("textbox").fill("점검 비고");
      await box.getByRole("button", { name: "좋아요", exact: true }).tap();
      await t.shot("다 고른 모습");
      await box.getByRole("button", { name: "저장", exact: true }).last().tap();
      await t.see("14:00 – 14:30 휴식 · 유튜브 저장했어요");
      await box.waitFor({ state: "detached" });
      await t.saved("14:00 ~ 14:30 휴식 · 유튜브 · 점검 비고 · 좋아요", (d) => {
        const b = d.blocks.find((x) => x.memo === "점검 비고");
        return b && b.start === at("14:00") && b.end === at("14:30") && b.cat === "rest" && b.sub === "youtube" && b.rating === "good" && d.blocks.length === DATA.blocks.length + 1 ? true : b ?? "기록이 없어요";
      });
      await t.shot("저장한 뒤 오늘");
      // 껐다 켜도 남아 있어야 해요
      await t.open();
      await t.see("점검 비고");
    }
  },
  {
    name: "알림으로 열기",
    closed: true,
    run: async (t) => {
      await t.open("?log=1&cat=meal"); // 12시 점심 알림
      const box = t.dialog("기록 추가");
      await box.getByRole("button", { name: "식사", exact: true, pressed: true }).waitFor();
      await t.see("14:30");
      await t.shot("식사가 골라진 채");
    }
  },
  {
    name: "기록 끌기",
    run: async (t) => {
      await t.tap(row(t, /빈 시간/).filter({ hasText: "14:00" }));
      const box = t.dialog("기록 추가");
      await box.getByRole("button", { name: "독서", exact: true }).tap();
      // 끝 손잡이를 10분(12px) 위로
      const h = box.locator('[data-h="end"]:not([data-edge])');
      await h.scrollIntoViewIfNeeded();
      const r = await h.boundingBox();
      const [x, y] = [r.x + r.width / 2, r.y + r.height / 2];
      await t.page.mouse.move(x, y);
      await t.page.mouse.down();
      for (let i = 1; i <= 12; i++) await t.page.mouse.move(x, y - i);
      await t.page.mouse.up();
      await t.shot("줄인 칸");
      await box.getByRole("button", { name: "저장", exact: true }).last().tap();
      await t.saved("끌어서 14:00 ~ 14:20", (d) => { const b = d.blocks.find((x) => x.cat === "read"); return b && b.start === at("14:00") && b.end === at("14:20") ? true : b ?? "기록이 없어요"; });
    }
  },
  {
    name: "전날부터 이어 적기",
    // 어제 23:35에 끝난 살림 → 비어 있다가 → 오늘 03:50부터 수면
    state: (d) => ({
      ...d,
      blocks: [...d.blocks.filter((b) => b.id !== "s1"), block("c1", at("22:30", YESTERDAY), at("23:35", YESTERDAY), "chore", { memo: "점검 청소" }), block("s1", at("03:50"), at("07:30"), "sleep")].sort((a, b) => a.start - b.start)
    }),
    run: async (t) => {
      await t.tap(row(t, /빈 시간/).filter({ hasText: "00:00" }));
      const box = t.dialog("기록 추가");
      await box.getByText("점검 청소").waitFor();
      await box.getByText("전날", { exact: true }).waitFor();
      // 시작 손잡이를 위로 끝까지: 어제 기록이 끝난 23:35에서 멈춰요
      const h = box.locator('[data-h="start"]:not([data-edge])');
      const r = await h.boundingBox();
      const [x, y] = [r.x + r.width / 2, r.y + r.height / 2];
      await t.page.mouse.move(x, y);
      await t.page.mouse.down();
      for (let i = 1; i <= 15; i++) await t.page.mouse.move(x, y - i * 4);
      await t.page.mouse.up();
      await box.getByRole("button", { name: /전날 시작\s*23:35/ }).waitFor();
      await t.shot("전날로 늘린 칸");
      await box.getByRole("button", { name: "회사", exact: true }).tap();
      await box.getByRole("button", { name: "저장", exact: true }).last().tap();
      await t.see("전날 23:35 – 03:50 회사 저장했어요");
      await t.saved("어제 23:35 ~ 오늘 03:50 한 기록", (d) => d.blocks.some((b) => b.cat === "work" && b.start === at("23:35", YESTERDAY) && b.end === at("03:50")) && d.blocks.find((b) => b.id === "c1").end === at("23:35", YESTERDAY));
    }
  },
  {
    name: "자정 뒤 전날 화면의 지금 선",
    now: new Date("2027-01-05T00:20:00+09:00"),
    state: (d) => ({ ...d, blocks: [block("n1", at("20:35", YESTERDAY), at("23:50", YESTERDAY), "project", { memo: "점검 밤 작업" })] }),
    run: async (t) => {
      await t.tap("전날");
      await t.tap(row(t, /점검 밤 작업/));
      const box = t.dialog("기록 수정");
      await box.getByText("지금 00:20").waitFor();
      await t.shot("전날 화면의 지금 선");
      await box.getByRole("button", { name: /끝을 지금 00:20/ }).tap();
      await box.getByRole("button", { name: /다음 날 끝.*00:20/ }).waitFor();
      await t.shot("Now를 누른 뒤");
      await box.getByRole("button", { name: "저장", exact: true }).last().tap();
      await agree(t, "이렇게 수정할까요?", "수정");
      await t.saved("어제 20:35 ~ 오늘 00:20 한 기록", (d) => { const b = d.blocks.find((x) => x.id === "n1"); return d.blocks.length === 1 && b.start === at("20:35", YESTERDAY) && b.end === at("00:20") ? true : d.blocks; });
    }
  },
  {
    name: "기록 수정 · 삭제",
    run: async (t) => {
      const open = async () => { await t.tap(row(t, /점검 메일/)); await t.dialog("기록 수정").waitFor(); };
      const box = t.dialog("기록 수정");
      const save = () => box.getByRole("button", { name: "저장", exact: true }).last().tap();
      await open();
      await box.getByRole("button", { name: "프로젝트", exact: true }).tap();
      await save();
      const ask = t.dialog("이렇게 수정할까요?");
      await ask.waitFor();
      await t.shot("수정 확인 창");
      await ask.getByRole("button", { name: "취소", exact: true }).tap();
      await ask.waitFor({ state: "detached" });
      await t.saved("취소하면 그대로", (d) => d.blocks.find((b) => b.id === "b4").cat === "work");
      await save();
      await agree(t, "이렇게 수정할까요?", "수정");
      await t.saved("분류가 프로젝트로, 비고는 그대로", (d) => { const b = d.blocks.find((x) => x.id === "b4"); return b.cat === "project" && b.memo === "점검 메일" ? true : b; });
      await open();
      await box.getByRole("button", { name: "삭제", exact: true }).tap();
      const del = t.dialog(/기록을 지울까요/);
      await del.waitFor();
      await t.shot("삭제 확인 창");
      await del.getByRole("button", { name: "삭제", exact: true }).tap();
      await t.see("기록을 지웠어요");
      await t.saved("그 기록만 없어짐", (d) => !has(d.blocks, "b4") && d.blocks.length === DATA.blocks.length - 1);
    }
  },
  {
    name: "할 일",
    run: async (t) => {
      await t.tap(row(t, /전체 ›/));
      const box = t.dialog("할 일");
      await box.getByLabel("할 일 적기").fill("점검 새 할 일");
      await box.getByRole("button", { name: "추가", exact: true }).tap();
      await t.see("점검 새 할 일");
      await t.saved("오늘 할 일로 추가", (d) => d.todos.find((x) => x.title === "점검 새 할 일")?.today === true);
      await t.shot("목록");
      await box.getByRole("checkbox", { name: "점검 새 할 일 완료" }).tap();
      await t.see("오늘 완료한 일");
      await t.saved("완료", (d) => d.todos.find((x) => x.title === "점검 새 할 일")?.done > 0);
      await t.shot("완료한 뒤");
      await box.getByRole("button", { name: "점검 새 할 일 완료 취소" }).tap();
      await t.saved("완료 취소", (d) => d.todos.find((x) => x.title === "점검 새 할 일")?.done === undefined);
      await box.getByRole("button", { name: /^점검 할 일 둘/ }).tap();
      const edit = t.dialog("할 일 수정");
      await edit.waitFor();
      await t.shot("수정");
      await edit.getByRole("button", { name: "상", exact: true }).tap();
      await edit.getByRole("button", { name: "저장", exact: true }).last().tap();
      await agree(t, "이렇게 수정할까요?", "수정");
      await t.saved("중요도 상", (d) => d.todos.find((x) => x.id === "t2").level === "high");
      await box.getByRole("button", { name: /^점검 할 일 둘/ }).tap();
      await edit.getByRole("button", { name: "삭제", exact: true }).tap();
      await agree(t, /할 일을 지울까요/, "삭제");
      await t.saved("그 할 일만 없어짐", (d) => !has(d.todos, "t2") && d.todos.length === DATA.todos.length);
    }
  },
  {
    name: "할 일 시작",
    run: async (t) => {
      await t.tap("시작");
      await t.see("하는 중");
      await t.saved("하던 공부는 끝나고 프로젝트가 지금 하는 일", (d) => {
        const on = d.blocks.filter((b) => b.end === null);
        return on.length === 1 && on[0].cat === "project" && on[0].memo === "점검 할 일 하나" && d.blocks.find((b) => b.id === "run").end !== null ? true : on;
      });
      await t.shot("하는 중");
      await t.tap("완료");
      await t.saved("완료하면 기록도 끝", (d) => d.blocks.every((b) => b.end !== null) && d.todos.find((x) => x.id === "t1").done > 0);
    }
  },
  {
    name: "일정",
    run: async (t) => {
      await t.tab("일정");
      for (const s of ["2027년 1월", "점검 생일", "점검 약속", "다가오는 일정"]) await t.see(s);
      await t.shot("달력");
      await t.tap("+ 일정");
      const box = t.dialog("일정");
      await box.getByLabel("제목", { exact: true }).fill("점검 새 일정");
      await box.getByRole("button", { name: "회사", exact: true }).tap();
      await t.shot("일정 추가");
      await box.getByRole("button", { name: "저장", exact: true }).last().tap();
      await box.waitFor({ state: "detached" });
      await t.see("점검 새 일정");
      await t.saved("오늘 19:00 회사 일정", (d) => { const p = d.plans.find((x) => x.title === "점검 새 일정"); return p && p.date === "2027-01-05" && p.time === "19:00" && p.cat === "work" && d.plans.length === DATA.plans.length + 1 ? true : p ?? "일정이 없어요"; });
      await t.tap(row(t, /점검 새 일정/).first());
      await box.getByLabel("제목", { exact: true }).fill("점검 바뀐 일정");
      await box.getByRole("button", { name: "저장", exact: true }).last().tap();
      await agree(t, "이렇게 수정할까요?", "수정");
      await t.saved("제목이 바뀜", (d) => d.plans.some((p) => p.title === "점검 바뀐 일정") && !d.plans.some((p) => p.title === "점검 새 일정"));
      await t.tap(row(t, /점검 바뀐 일정/).first());
      await box.getByRole("button", { name: "삭제", exact: true }).tap();
      await agree(t, /일정을 지울까요/, "삭제");
      await t.saved("그 일정만 없어짐", (d) => !d.plans.some((p) => p.title === "점검 바뀐 일정") && d.plans.length === DATA.plans.length);
    }
  },
  {
    name: "돌아보기",
    run: async (t) => {
      await t.tab("돌아보기");
      // 회사 = 9~12시 + 12:40~14:00
      await t.see("4시간 20분");
      await t.shot("일별");
      for (const k of ["주별", "월별"]) {
        await t.tap(t.page.getByRole("tab", { name: k }));
        await t.see(k === "주별" ? "이번 주" : "이번 달은 어땠나요?");
        await t.shot(k);
      }
    }
  },
  {
    name: "인생",
    run: async (t) => {
      await t.tab("인생");
      await t.see("점검 회사");
      await t.shot("백 칸");
      await t.tap(row(t, /^2020년 25살/));
      await t.see("점검 입사");
      await t.tap("2020년 열기");
      await t.shot("한 해");
      await t.tap("3월, 기록 1개");
      await t.tap(row(t, /^한 일 점검 입사/));
      const box = t.dialog("기록 수정");
      await box.getByLabel("메모", { exact: true }).fill("점검 메모");
      await box.getByRole("button", { name: "저장", exact: true }).last().tap();
      await agree(t, "이렇게 수정할까요?", "수정");
      await t.saved("인생 기록 메모", (d) => d.lifeEntries.find((e) => e.id === "e1").memo === "점검 메모");
    }
  },
  {
    name: "나",
    run: async (t) => {
      await t.tab("나");
      await t.see("영양제 0/2");
      await t.shot("나");
      await t.tap(row(t, /^분류 · 세부 관리/));
      await t.see("프로젝트");
      await t.shot("분류 관리");
    }
  },
  {
    name: "챙기기",
    run: async (t) => {
      await t.tab("나");
      await t.tap(row(t, /^챙기기/));
      const box = t.dialog("챙기기");
      await box.getByRole("checkbox", { name: "비타민" }).tap();
      await t.saved("비타민만 체크", (d) => JSON.stringify(d.care.find((c) => c.id === "c1").ate?.["2027-01-05"]) === '["p0"]');
      await t.see("1/2");
      await t.see("점검 식물");
      await t.shot("챙기기");
      await box.getByRole("button", { name: "물 주기", exact: true }).tap();
      const water = t.dialog("언제 물 주셨어요?");
      await water.getByRole("button", { name: "어제", exact: true }).tap();
      await t.shot("물 준 때");
      await water.getByRole("button", { name: "저장", exact: true }).tap();
      await t.saved("어제 물 준 기록이 하나 더", (d) => { const { done } = d.care.find((c) => c.id === "c2"); return done.length === 2 && new Date(done[1] + 9 * 60 * MIN).toISOString().startsWith("2027-01-04") ? true : done; });
    }
  },
  {
    name: "기록 찾기",
    run: async (t) => {
      await t.tab("나");
      await t.tap(row(t, /^기록 찾기/));
      const box = t.dialog("기록 찾기");
      await box.getByLabel("찾을 말").fill("문서");
      await box.getByText("점검 문서 정리").first().waitFor();
      await t.ok(!(await box.getByText("점검 메일").count()), "찾는 말이 없는 기록도 나와요");
      await t.shot("찾은 결과");
    }
  },
  {
    name: "설정",
    run: async (t) => {
      await t.tab("나");
      await t.tap(row(t, /^설정/));
      await t.see("백업 파일 내보내기");
      await t.shot("설정");
      await t.tap(row(t, /^업데이트 내역/));
      await t.dialog("업데이트 내역").waitFor();
    }
  }
];
