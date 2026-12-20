import { useEffect, useState } from "react";
import { LATEST } from "./lib/changelog";
import { useData } from "./lib/store";
import { useSync } from "./lib/syncState";
import Login, { Splash } from "./screens/Login";
import Today from "./screens/Today";
import Schedule from "./screens/Schedule";
import Goals from "./screens/Goals";
import Review from "./screens/Review";
import Me from "./screens/Me";
import LogSheet, { type LogTarget } from "./screens/LogSheet";
import Notes from "./screens/Notes";

type Tab = "today" | "schedule" | "goals" | "review" | "me";
const TABS: { id: Tab; label: string }[] = [
  { id: "today", label: "오늘" },
  { id: "schedule", label: "일정" },
  { id: "goals", label: "목표" },
  { id: "review", label: "돌아보기" },
  { id: "me", label: "나" }
];

/** 로그인해야 들어갈 수 있어요. 한 번 로그인하면 이 기기에서는 계속 유지되고, 인터넷이 없어도 열려요 */
export default function App() {
  const sync = useSync();
  if (sync.status !== "off" && !sync.email) return sync.status === "loading" ? <Splash /> : <Login />;
  return <Main />;
}

function Main() {
  const data = useData();
  const [tab, setTab] = useState<Tab>("today");
  const [log, setLog] = useState<LogTarget | null>(null);
  const [notes, setNotes] = useState(false);

  // 알림을 누르면 ./?log=1 로 열려요 → 바로 빠른 입력
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    if (q.has("log")) {
      setLog({ kind: "new" });
      history.replaceState(null, "", location.pathname);
    }
  }, []);

  const hasNew = data.seenVersion !== LATEST;

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col">
      <main className="safe-top flex-1 px-5 pb-28">
        {tab === "today" && <Today onLog={setLog} />}
        {tab === "schedule" && <Schedule />}
        {tab === "goals" && <Goals />}
        {tab === "review" && <Review />}
        {tab === "me" && <Me onNotes={() => setNotes(true)} hasNew={hasNew} />}
      </main>
      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white">
        <div className="mx-auto grid max-w-md grid-cols-5">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              aria-current={tab === t.id ? "page" : undefined}
              className={`relative h-14 text-[13px] ${tab === t.id ? "font-bold text-accent" : "text-sub"}`}
            >
              {t.label}
              {t.id === "me" && hasNew && <span aria-label="새 업데이트" className="absolute right-[30%] top-3 h-1.5 w-1.5 rounded-full bg-peach" />}
            </button>
          ))}
        </div>
      </nav>
      {log && <LogSheet target={log} onClose={() => setLog(null)} />}
      {notes && <Notes onClose={() => setNotes(false)} />}
    </div>
  );
}
