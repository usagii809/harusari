import { useRef, useState } from "react";
import { CATEGORIES } from "../lib/categories";
import { exportJson, importJson, update, useData } from "../lib/store";
import { signOutSync, useSync, type SyncView } from "../lib/syncState";
import { Card } from "../ui/parts";
import Login from "./Login";

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-h-12 items-center justify-between border-b border-[#EFECE5] px-4 text-[15px] last:border-b-0">
      <span>{label}</span><span className="text-sub">{value}</span>
    </div>
  );
}

const hhmm = (t: number) => new Date(t).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false });

/** 동기화 상태 한 줄 */
function statusText(v: SyncView): { text: string; tone: "ok" | "wait" | "bad" } {
  const left = v.pending ? ` · 올릴 거 ${v.pending}개` : "";
  switch (v.status) {
    case "synced": return v.pending ? { text: `올리는 중${left}`, tone: "wait" } : { text: `맞춰짐${v.lastSync ? ` · ${hhmm(v.lastSync)}` : ""}`, tone: "ok" };
    case "offline": return { text: `오프라인${left || " · 연결되면 맞출게"}`, tone: "wait" };
    case "linking": return { text: "처음 맞추는 중…", tone: "wait" };
    case "error": return { text: "문제가 생겼어", tone: "bad" };
    default: return { text: "확인 중…", tone: "wait" };
  }
}

const TONE = { ok: "bg-[#C9EDD0]", wait: "bg-[#FBE3C9]", bad: "bg-peach" };

function SyncCard() {
  const v = useSync();
  const [login, setLogin] = useState(false);

  if (v.status === "off") {
    return (
      <Card className="overflow-hidden">
        <div className="px-4 pb-1 pt-3 text-[13px] text-sub">동기화</div>
        <Row label="폰 · 노트북 같이 쓰기" value="준비 중" />
      </Card>
    );
  }

  if (!v.email) {
    return (
      <Card className="overflow-hidden">
        <div className="px-4 pb-1 pt-3 text-[13px] text-sub">동기화 <span className="text-xs">· 지금은 이 기기에만 저장돼</span></div>
        <button onClick={() => setLogin(true)} disabled={v.status === "loading"} className="flex min-h-12 w-full items-center justify-between px-4 text-[15px] disabled:opacity-50">
          <span>로그인하고 폰 · 노트북 같이 쓰기</span><span className="text-sub">{v.status === "loading" ? "확인 중…" : "›"}</span>
        </button>
        {v.status === "error" && v.error && <p role="status" className="border-t border-[#EFECE5] px-4 py-2.5 text-[13px] leading-normal text-accent">{v.error}</p>}
        {login && <Login onClose={() => setLogin(false)} />}
      </Card>
    );
  }

  const st = statusText(v);
  const out = () => {
    if (v.pending && !confirm(`아직 서버에 못 올린 게 ${v.pending}개 있어. 그래도 로그아웃할까? (이 기기에는 남아 있어)`)) return;
    void signOutSync();
  };
  return (
    <Card className="overflow-hidden">
      <div className="px-4 pb-1 pt-3 text-[13px] text-sub">동기화</div>
      <Row label="계정" value={v.email ?? ""} />
      <div className="flex min-h-12 items-center justify-between border-b border-[#EFECE5] px-4 text-[15px]">
        <span>상태</span>
        <span className="flex items-center gap-2 text-sub"><span aria-hidden className={`h-2 w-2 rounded-full ${TONE[st.tone]}`} />{st.text}</span>
      </div>
      {v.status === "error" && v.error && <p role="status" className="border-b border-[#EFECE5] px-4 py-2.5 text-[13px] leading-normal text-accent">{v.error}</p>}
      <button onClick={out} className="flex min-h-12 w-full items-center justify-between px-4 text-[15px]"><span>로그아웃</span><span className="text-sub">›</span></button>
    </Card>
  );
}

export default function Me({ onNotes, hasNew }: { onNotes: () => void; hasNew: boolean }) {
  const { name, blocks } = useData();
  const file = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState("");
  const first = blocks.length ? Math.min(...blocks.map((b) => b.start)) : Date.now();
  const daysWith = Math.max(1, Math.floor((Date.now() - first) / 86_400_000) + 1);
  const shown = name || "나";

  const backup = () => {
    const blob = new Blob([exportJson()], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `harusari-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const restore = async (f?: File) => {
    if (!f) return;
    setMsg(importJson(await f.text()) ? "불러왔어" : "이 파일은 못 읽겠어");
  };

  return (
    <div className="flex flex-col gap-3.5 pt-6">
      <h1 className="text-[26px] font-bold tracking-tight">나</h1>

      <div className="flex items-center gap-3.5 rounded-[18px] bg-lav p-[18px]">
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-white text-[22px] font-bold text-lavStrong">{shown.slice(0, 1)}</div>
        <div className="flex flex-col gap-0.5">
          <button
            className="text-left text-lg font-bold"
            onClick={() => {
              const v = prompt("뭐라고 부를까?", name || "");
              if (v !== null) update((d) => ({ ...d, name: v.trim() || undefined }));
            }}
          >
            {shown} <span className="text-xs font-normal text-lavInk">이름 바꾸기</span>
          </button>
          <span className="text-[13px] text-lavInk">하루살이와 함께한 지 {daysWith}일째</span>
        </div>
      </div>

      <SyncCard />

      <Card className="overflow-hidden">
        <div className="px-4 pb-1 pt-3 text-[13px] text-sub">알림 <span className="text-xs">· 다음 버전에서 켜져</span></div>
        <Row label="시간 기록 알림" value="1시간마다" />
        <Row label="방해 금지" value="00:00 – 08:00" />
        <Row label="내일 브리핑" value="22:00" />
        <Row label="일정 알림" value="10분 전" />
      </Card>

      <Card className="overflow-hidden">
        <div className="px-4 pb-1 pt-3 text-[13px] text-sub">기록</div>
        <Row label="기록 단위" value="10분" />
        <Row label="분류" value={`${CATEGORIES.length}개`} />
      </Card>

      <Card className="overflow-hidden">
        <div className="px-4 pb-1 pt-3 text-[13px] text-sub">백업 <span className="text-xs">· 가끔 파일로 받아두면 안심이야</span></div>
        <button onClick={backup} className="flex min-h-12 w-full items-center justify-between border-b border-[#EFECE5] px-4 text-[15px]"><span>백업 파일 내보내기</span><span className="text-sub">›</span></button>
        <button onClick={() => file.current?.click()} className="flex min-h-12 w-full items-center justify-between px-4 text-[15px]"><span>백업 파일 불러오기</span><span className="text-sub">{msg || "›"}</span></button>
        <input ref={file} type="file" accept="application/json,.json" className="hidden" onChange={(e) => restore(e.target.files?.[0])} />
      </Card>

      <Card className="overflow-hidden">
        <button onClick={onNotes} className="flex min-h-[52px] w-full items-center justify-between px-4 text-[15px]">
          <span className="flex items-center gap-2">
            업데이트 내역
            {hasNew && <span className="rounded-md bg-peach px-1.5 py-0.5 text-[11px] font-bold text-peachInk">NEW</span>}
          </span>
          <span className="text-sub">{__APP_VERSION__} ›</span>
        </button>
      </Card>
      <div className="text-center text-xs text-sub">하루살이 {__APP_VERSION__} · {new Date(__APP_BUILT_AT__).toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" })} 배포 · {__APP_SHA__}</div>
    </div>
  );
}
