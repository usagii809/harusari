import { useCallback, useEffect, useRef, useState } from "react";
import { settle } from "./lib/auto";
import { cat } from "./lib/categories";
import { LATEST } from "./lib/changelog";
import { isKey, keyOf } from "./lib/plans";
import { keepPushAlive } from "./lib/push";
import { SAVE_FAILED, update, useData } from "./lib/store";
import type { LogTarget } from "./lib/logOpen";
import { type Tab, type TodayView } from "./lib/swipe";
import { useSync } from "./lib/syncState";
import { APP_VERSION, takeJustUpdated, updateToLatest, useUpdateAvailable, useUpdating } from "./lib/version";
import Login, { Splash } from "./screens/Login";
import Today from "./screens/Today";
import Schedule from "./screens/Schedule";
import Life from "./screens/life/Life";
import LifeLayers, { NO_LIFE, type LifeNav } from "./screens/life/LifeLayers";
import Review from "./screens/Review";
import Me from "./screens/Me";
import LogSheet from "./screens/LogSheet";
import Find from "./screens/Find";
import Notes from "./screens/Notes";
import Care from "./screens/Care";
import { usePager } from "./ui/usePager";

/** 오늘 타임라인 보기: 목록 / 원형 (v0.9.53). 버튼으로 고른 것만 이 기기에 기억해요 (밀어서 지나간 건 기억 안 해요, v0.12) */
const VIEW_KEY = "harusari:todayView";
const savedView = (): TodayView => {
  try { return localStorage.getItem(VIEW_KEY) === "ring" ? "ring" : "list"; } catch { return "list"; }
};
const TABS: { id: Tab; label: string }[] = [
  { id: "today", label: "오늘" },
  { id: "schedule", label: "일정" },
  { id: "review", label: "돌아보기" },
  { id: "life", label: "인생" },
  { id: "me", label: "나" }
];

/** 로그인해야 들어갈 수 있어요. 한 번 로그인하면 이 기기에서는 계속 유지되고, 인터넷이 없어도 열려요 */
export default function App() {
  const sync = useSync();
  // 로딩 화면은 너무 번쩍 지나가지 않게 1.5초는 보여줘요. 그 뒤 로그인 확인이 끝나면 사라져요
  const [minDone, setMinDone] = useState(false);
  useEffect(() => { const t = setTimeout(() => setMinDone(true), 1500); return () => clearTimeout(t); }, []);
  const checking = sync.status === "loading" && !sync.email;
  const body = sync.status !== "off" && !sync.email ? (checking ? null : <Login />) : <Main />;
  return (
    <>
      {body}
      <Splash done={minDone && !checking} />
    </>
  );
}

/** 자동 시작은 이 기기에서 처음 켠 시각 뒤 회차만 (옛 일정이 한꺼번에 채워지지 않게) */
function autoFrom(): number {
  const KEY = "harusari:autoFrom";
  try {
    const v = Number(localStorage.getItem(KEY));
    if (v > 0) return v;
    const now = Date.now();
    localStorage.setItem(KEY, String(now));
    return now;
  } catch { return Date.now(); }
}

/**
 * 끝 예정이 지난 지금 하는 일 끝내기 · 분류 있는 일정 · 예약 자동 시작 (v0.10, auto.ts)
 * 처음 맞추는 중에는 기다려요 (다른 기기에서 지운 일정을 채우지 않게). 20초마다 · 다시 볼 때
 */
function useAutoSettle() {
  // 일정을 고치면 바로 (지난 시각으로 당긴 일정이 20초 동안 일정으로 남지 않게, v0.12.89)
  const { plans } = useData();
  const sync = useSync();
  const ready = sync.status !== "loading" && sync.status !== "linking";
  useEffect(() => {
    if (!ready) return;
    const from = autoFrom();
    const run = () => update((d) => settle(d, Date.now(), { autoFrom: from, catName: (id) => cat(id).name }));
    run();
    const id = setInterval(run, 20_000);
    document.addEventListener("visibilitychange", run);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", run); };
  }, [ready, plans]);
}

/** 새 버전을 받는 동안 (v1.20.110). role="dialog"가 아니어야 새로고침 전 "창이 열려 있나" 확인에 안 걸려요 */
function Updating() {
  return (
    <div className="fixed inset-0 z-[60] flex touch-none items-center justify-center bg-ink/10 backdrop-blur-[2px]">
      <div role="status" className="flex flex-col items-center gap-3 rounded-2xl bg-white px-8 py-6 shadow-lg">
        <img src="./favicon.svg" alt="" className="h-14 w-14 rounded-2xl" />
        <p className="text-[15px] font-bold">업데이트 중이에요</p>
      </div>
    </div>
  );
}

function Main() {
  const data = useData();
  useAutoSettle();
  /** 아침 8시 알림을 눌러 왔어요 (오늘 화면이 일어났어요를 대신 누르고 끄면 false) */
  const [wake, setWake] = useState(false);
  const [tab, setTab] = useState<Tab>("today");
  const [view, setView] = useState<TodayView>(savedView);
  const pickView = (v: TodayView) => {
    pager.go({ tab: "today", view: v });
    try { localStorage.setItem(VIEW_KEY, v); } catch { /* 기억 못 해도 괜찮아요 */ }
  };
  // 옆으로 밀어 넘기기 (v0.12, 12/22 탱이): 오늘 목록 → 원형 → 일정 → 인생 → 돌아보기 → 나
  const main = useRef<HTMLElement>(null);
  const pager = usePager(main, tab, view, (s) => {
    setTab(s.tab);
    if (s.view) setView(s.view);
  });
  const [log, setLog] = useState<LogTarget | null>(null);
  const [notes, setNotes] = useState(false);
  /** 인생 탭: 고른 해 (null = 올해. 다른 탭에 갔다 오면 다시 올해) · 겹쳐 뜬 창들 (v0.16.99) */
  const [lifeYear, setLifeYear] = useState<number | null>(null);
  const [life, setLife] = useState<LifeNav>(NO_LIFE);
  useEffect(() => { if (tab !== "life") setLifeYear(null); }, [tab]);
  const [find, setFind] = useState(false);
  const [planDate, setPlanDate] = useState<string | undefined>();
  /** 챙기기 창: null = 닫힘, "" = 그냥 열기, 항목 id · "plant" = 알림에서 와서 그 칸으로 */
  const [care, setCare] = useState<string | null>(null);

  // 알림을 누르면 주소에 할 일이 붙어서 열려요 (앱이 이미 열려 있으면 서비스 워커가 메시지로 알려줘요)
  // ?log=1 빠른 입력 (&cat=분류면 그 분류가 골라져 있어요, 12시 점심 알림) · ?plan=날짜 일정 탭에서 그날
  // ?wake=날짜 아침 8시 "일어나셨어요?" → 일어났어요 (v0.10. 예전 알림의 ?sleep=날짜도 같이)
  // ?care=항목 id · plant 챙기기 창 (영양제 · 식물 알림)
  useEffect(() => {
    const open = (search: string) => {
      const q = new URLSearchParams(search);
      const plan = q.get("plan");
      const wakeKey = q.get("wake") ?? q.get("sleep");
      // 열려 있던 창이 새 화면을 가리지 않게 먼저 닫아요 (v0.12.91. 챙기기를 열어둔 채 정각 알림을 누르면 빠른 입력이 뒤에 숨었어요)
      if (["care", "log", "plan", "wake", "sleep"].some((k) => q.has(k))) { setNotes(false); setFind(false); setCare(null); setLife(NO_LIFE); }
      if (q.has("care")) { setTab("me"); setLog(null); setCare(q.get("care") ?? ""); }
      else if (q.has("log")) setLog((l) => l ?? { kind: "new", ...(q.get("cat") ? { cat: q.get("cat")! } : {}) }); // 적던 게 있으면 그대로
      else if (isKey(plan)) { setLog(null); setPlanDate(plan); setTab("schedule"); }
      else if (isKey(wakeKey)) { setTab("today"); setLog(null); setWake(wakeKey === keyOf(Date.now())); } // 지난 날 알림이면 오늘 화면만
    };
    if (location.search) {
      open(location.search);
      history.replaceState(null, "", location.pathname);
    }
    const onMsg = (e: MessageEvent) => {
      const d = e.data as { type?: string; url?: string } | null;
      if (d?.type === "harusari-open" && d.url) open(new URL(d.url).search);
    };
    navigator.serviceWorker?.addEventListener("message", onMsg);
    // 알림을 켠 기기면 하루에 한 번 Worker에 다시 등록 (로그인이 풀렸으면 저절로 고쳐져요)
    const t = setTimeout(() => void keepPushAlive().catch(() => { /* 다음에 */ }), 3000);
    return () => { navigator.serviceWorker?.removeEventListener("message", onMsg); clearTimeout(t); };
  }, []);

  const hasNew = data.seenVersion !== LATEST;

  // 새 버전: 열 때 · 다시 볼 때 바로 바꿔요. 창이 열려 있거나 글자를 쓰는 중이면 나 탭에 점만 (나 → 새 버전 받기)
  const busy = !!log || notes || find || care !== null || life !== NO_LIFE;
  const canReload = () => {
    const el = document.activeElement;
    return !busy && !document.querySelector('[role="dialog"]') && !(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement);
  };
  const newVersion = useUpdateAvailable(canReload);
  const updating = useUpdating();
  // "새 버전 받기" 중에 알림을 눌러 창이 떠도 새로고침하지 않게, 늘 지금 상태를 봐요
  const canReloadRef = useRef(canReload);
  canReloadRef.current = canReload;
  const [toast, setToast] = useState("");
  const toastTimer = useRef(0);
  /** 아래에 잠깐 떴다 사라지는 알림 */
  const flash = useCallback((msg: string, ms = 3500) => {
    clearTimeout(toastTimer.current);
    setToast(msg);
    toastTimer.current = window.setTimeout(() => setToast(""), ms);
  }, []);
  useEffect(() => () => clearTimeout(toastTimer.current), []);
  useEffect(() => {
    const done = takeJustUpdated();
    if (!done) return;
    const show = setTimeout(() => flash(`${APP_VERSION}로 ${done.auto ? "자동 " : ""}업데이트됐어요`, 3500), 700);
    return () => clearTimeout(show);
  }, [flash]);
  useEffect(() => {
    const full = () => flash("기기 저장 공간이 부족해요. 백업한 뒤 공간을 비워 주세요", 8000);
    window.addEventListener(SAVE_FAILED, full);
    return () => window.removeEventListener(SAVE_FAILED, full);
  }, [flash]);
  /** 빠른 입력이 저장 · 지우기로 닫히면 오늘 화면으로 돌아와서 알려줘요 (v0.10.58, 탱이 #19) */
  const closeLog = (msg?: string) => {
    setLog(null);
    if (msg) {
      if (!find) setTab("today"); // 기록 찾기에서 고쳤으면 찾던 목록으로 돌아가요
      flash(msg);
    }
  };

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col">
      <main ref={main} className="flex flex-1 flex-col">
        {/* 미는 동안엔 옆 탭도 같이 그려요. key가 탭이라 넘어간 뒤에도 그 화면이 그대로 이어져요 */}
        {(pager.peek && pager.peek.tab !== tab ? [tab, pager.peek.tab] : [tab]).map((t) => {
          const cur = t === tab;
          return (
            <div key={t} aria-hidden={!cur || undefined} className={cur ? "flex-1 overflow-x-clip" : "pointer-events-none fixed inset-0 z-10 overflow-hidden"}>
              <div data-pane={cur ? "cur" : "next"} className="safe-top mx-auto max-w-md px-5 pb-28">
                {t === "today" && (
                  <Today
                    onLog={setLog}
                    view={cur ? view : pager.peek?.view ?? view}
                    peekView={cur && pager.peek?.tab === "today" ? pager.peek.view : undefined}
                    onView={pickView}
                    wake={wake}
                    onWoke={() => setWake(false)}
                  />
                )}
                {t === "schedule" && <Schedule key={planDate} initialDate={planDate} />}
                {t === "life" && <Life picked={lifeYear} onPick={setLifeYear} onNav={setLife} />}
                {t === "review" && <Review />}
                {t === "me" && <Me onFind={() => setFind(true)} onNotes={() => setNotes(true)} onCare={() => setCare("")} hasNew={hasNew} newVersion={newVersion} onUpdate={() => void updateToLatest(newVersion ?? undefined, false, () => canReloadRef.current())} />}
              </div>
            </div>
          );
        })}
      </main>
      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white">
        <div className="mx-auto grid max-w-md grid-cols-5">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => { pager.flush(); if (t.id === "today" && tab !== "today") setView(savedView()); setTab(t.id); }}
              aria-current={tab === t.id ? "page" : undefined}
              className={`relative h-14 text-[13px] ${tab === t.id ? "font-bold text-accent" : "text-sub"}`}
            >
              {t.label}
              {t.id === "me" && !!newVersion && <span aria-label="새 버전" className="absolute right-[30%] top-3 h-1.5 w-1.5 rounded-full bg-peach" />}
            </button>
          ))}
        </div>
      </nav>
      {toast && (
        <div role="status" className="pointer-events-none fixed inset-x-0 bottom-24 z-50 mx-auto w-fit max-w-[90%] rounded-xl bg-ink px-4 py-3 text-sm text-white shadow-lg">
          {toast}
        </div>
      )}
      {find && <Find onOpen={setLog} onClose={() => setFind(false)} />}
      {log && <LogSheet target={log} onClose={closeLog} />}
      <LifeLayers nav={life} onNav={setLife} onPick={setLifeYear} flash={flash} />
      {notes && <Notes onClose={() => setNotes(false)} />}
      {care !== null && <Care key={care} focus={care || undefined} onClose={() => setCare(null)} />}
      {updating && !busy && <Updating />}
    </div>
  );
}
