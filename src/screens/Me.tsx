import { useEffect, useRef, useState } from "react";
import { doneOn, plantWaitingOn } from "../lib/care";
import { visibleCats } from "../lib/categories";
import { keyOf } from "../lib/plans";
import { disablePush, enablePush, isPushOn, pushReady, pushStatus, pushSupport, testPush, type PushStatus } from "../lib/push";
import { exportJson, importJson, update, useData } from "../lib/store";
import { signOutSync, useSync, type SyncView } from "../lib/syncState";
import type { CareItem } from "../lib/types";
import { Card } from "../ui/parts";
import Categories from "./Categories";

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
  const left = v.pending ? ` · 올릴 기록 ${v.pending}개` : "";
  switch (v.status) {
    case "synced": return v.pending ? { text: `올리는 중${left}`, tone: "wait" } : { text: `맞춰졌어요${v.lastSync ? ` · ${hhmm(v.lastSync)}` : ""}`, tone: "ok" };
    case "offline": return { text: `오프라인${left || " · 연결되면 맞출게요"}`, tone: "wait" };
    case "linking": return { text: "처음 맞추는 중…", tone: "wait" };
    case "error": return { text: "문제가 생겼어요", tone: "bad" };
    default: return { text: "확인하는 중…", tone: "wait" };
  }
}

const TONE = { ok: "bg-[#C9EDD0]", wait: "bg-[#FBE3C9]", bad: "bg-peach" };

/** 동기화 상태 · 로그아웃 (로그인해야 앱에 들어오니까 여기선 늘 로그인된 상태예요) */
function SyncCard() {
  const v = useSync();
  if (v.status === "off" || !v.email) return null;
  const st = statusText(v);
  const out = () => {
    const ask = v.pending
      ? `아직 서버에 올리지 못한 기록이 ${v.pending}개 있어요. 그래도 로그아웃할까요? (이 기기에는 남아 있어요)`
      : "로그아웃할까요? 다시 들어오려면 이메일과 비밀번호가 필요해요.";
    if (!confirm(ask)) return;
    void signOutSync();
  };
  return (
    <Card className="overflow-hidden">
      <div className="px-4 pb-1 pt-3 text-[13px] text-sub">동기화</div>
      <div className="flex min-h-12 items-center justify-between border-b border-[#EFECE5] px-4 text-[15px]">
        <span>상태</span>
        <span className="flex items-center gap-2 text-sub"><span aria-hidden className={`h-2 w-2 rounded-full ${TONE[st.tone]}`} />{st.text}</span>
      </div>
      {v.status === "error" && v.error && <p role="status" className="border-b border-[#EFECE5] px-4 py-2.5 text-[13px] leading-normal text-accent">{v.error}</p>}
      <button onClick={out} className="flex min-h-12 w-full items-center justify-between px-4 text-[15px]"><span>로그아웃</span><span className="text-sub">›</span></button>
    </Card>
  );
}

/** 알림 시각을 "오늘 22:00" / "12월 21일 08:00"으로 */
function whenKo(t: number) {
  const d = new Date(t);
  const today = new Date().toDateString() === d.toDateString();
  return `${today ? "오늘" : `${d.getMonth() + 1}월 ${d.getDate()}일`} ${hhmm(t)}`;
}

/** 알림: 이 기기에서 받기 켜기/끄기 · 테스트 · 서버 상태 */
function NotifyCard() {
  const support = pushSupport();
  const ready = pushReady();
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [st, setSt] = useState<PushStatus | null>(null);

  useEffect(() => {
    if (!ready || support !== "ok") { setOn(false); return; }
    let alive = true;
    void isPushOn().then((v) => {
      if (!alive) return;
      setOn(v);
      if (v) pushStatus().then((s) => alive && setSt(s)).catch((e: Error) => alive && setMsg(e.message));
    });
    return () => { alive = false; };
  }, [ready, support]);

  const toggle = async () => {
    if (busy || on === null) return;
    setBusy(true);
    setMsg("");
    if (on) {
      await disablePush();
      setOn(false);
      setSt(null);
    } else {
      const err = await enablePush(); // 허락 창은 버튼을 누른 바로 그 순간에만 떠요
      if (err) setMsg(err);
      else {
        setOn(true);
        setMsg("켜졌어요. 테스트 알림으로 확인해 보세요");
        pushStatus().then(setSt).catch(() => { /* 상태는 다음에 */ });
      }
    }
    setBusy(false);
  };

  const test = async () => {
    if (busy) return;
    setBusy(true);
    setMsg(await testPush());
    setBusy(false);
  };

  const denied = support === "ok" && typeof Notification !== "undefined" && Notification.permission === "denied";
  const note = !ready
    ? "알림 서버를 준비하고 있어요"
    : support === "install"
      ? "아이폰은 홈 화면에 추가한 하루살이에서만 알림을 받을 수 있어요"
      : support === "unsupported"
        ? "이 브라우저는 알림을 받을 수 없어요"
        : denied
          ? "알림이 막혀 있어요. 아이폰 설정 → 알림 → 하루살이에서 허용해 주세요"
          : "";
  const canToggle = ready && support === "ok" && !denied && on !== null;
  const server = st?.error
    ? st.error
    : st?.last
      ? `마지막 알림 ${whenKo(st.last.at)} · ${st.last.title}`
      : st
        ? `받는 기기 ${st.devices.length}대 (${st.devices.join(" · ")})`
        : "";

  return (
    <Card className="overflow-hidden">
      <div className="px-4 pb-1 pt-3 text-[13px] text-sub">알림</div>
      <div className="flex min-h-12 items-center justify-between border-b border-[#EFECE5] px-4 text-[15px]">
        <span>이 기기에서 알림 받기</span>
        <button
          role="switch"
          aria-checked={!!on}
          aria-label="이 기기에서 알림 받기"
          disabled={!canToggle || busy}
          onClick={() => void toggle()}
          className={`relative h-[30px] w-[50px] shrink-0 rounded-full transition-colors disabled:opacity-50 ${on ? "bg-lavStrong" : "bg-line"}`}
        >
          <span className={`absolute top-[3px] h-6 w-6 rounded-full bg-white shadow transition-all ${on ? "left-[23px]" : "left-[3px]"}`} />
        </button>
      </div>
      {(note || msg) && <p role="status" className="border-b border-[#EFECE5] px-4 py-2.5 text-[13px] leading-normal text-sub">{msg || note}</p>}
      {on && (
        <>
          <button onClick={() => void test()} disabled={busy} className="flex min-h-12 w-full items-center justify-between border-b border-[#EFECE5] px-4 text-[15px] disabled:opacity-50">
            <span>테스트 알림 보내기</span><span className="text-sub">{busy ? "보내는 중…" : "›"}</span>
          </button>
          {server && <p className={`border-b border-[#EFECE5] px-4 py-2.5 text-[13px] leading-normal ${st?.error ? "text-accent" : "text-sub"}`}>{server}</p>}
        </>
      )}
      <Row label="시간 기록 알림" value="정각, 빈 칸이 있을 때" />
      <Row label="방해 금지" value="00:00 – 08:00" />
      <Row label="아침 8시" value="밤사이 수면 채우기" />
      <Row label="내일 브리핑" value="22:00, 일정 있을 때" />
      <Row label="일정 알림" value="10분 전" />
      <Row label="챙기기" value="정한 시각, 아직 안 했을 때" />
    </Card>
  );
}

/** 나 → 챙기기 줄: 오늘 영양제 몇 번 먹었는지 · 물 줄 식물 몇 개 남았는지 */
function careSummary(care: CareItem[]): string {
  if (!care.length) return "›";
  const today = keyOf(Date.now());
  const pills = care.filter((c) => c.kind === "pill");
  const waiting = care.filter((c) => plantWaitingOn(c, today)).length;
  const parts = [
    ...(pills.length ? [`영양제 ${pills.filter((c) => doneOn(c, today)).length}/${pills.length}`] : []),
    ...(waiting ? [`물 줄 식물 ${waiting}`] : [])
  ];
  return `${parts.join(" · ")} ›`;
}

export default function Me({ onNotes, onCare, hasNew, newVersion, onUpdate }: { onNotes: () => void; onCare: () => void; hasNew: boolean; newVersion: string | null; onUpdate: () => void }) {
  const { name, blocks, care } = useData();
  const [catsOpen, setCatsOpen] = useState(false);
  const { email } = useSync();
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
    setMsg(importJson(await f.text()) ? "불러왔어요" : "이 파일은 읽을 수 없어요");
  };

  return (
    <div className="flex flex-col gap-3.5 pt-6">
      <h1 className="text-[26px] font-bold tracking-tight">나</h1>

      <div className="flex items-center gap-3.5 rounded-[18px] bg-lav p-[18px]">
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-white text-[22px] font-bold text-lavStrong">{shown.slice(0, 1)}</div>
        <div className="flex min-w-0 flex-col gap-0.5">
          <button
            className="text-left text-lg font-bold"
            onClick={() => {
              const v = prompt("뭐라고 불러드릴까요?", name || "");
              if (v !== null) update((d) => ({ ...d, name: v.trim() || undefined }));
            }}
          >
            {shown} <span className="text-xs font-normal text-lavInk">이름 바꾸기</span>
          </button>
          <span className="text-[13px] text-lavInk">하루살이와 함께한 지 {daysWith}일째</span>
          {email && <span className="truncate text-xs text-lavInk">{email}로 로그인했어요</span>}
        </div>
      </div>

      <Card className="overflow-hidden">
        <button onClick={onCare} className="flex min-h-[52px] w-full items-center justify-between px-4 text-[15px]">
          <span className="flex flex-col items-start">
            <span>챙기기</span>
            <span className="text-xs text-sub">영양제 · 식물 물 주기</span>
          </span>
          <span className="text-sub">{careSummary(care)}</span>
        </button>
      </Card>

      <SyncCard />

      <NotifyCard />

      <Card className="overflow-hidden">
        <div className="px-4 pb-1 pt-3 text-[13px] text-sub">기록</div>
        <Row label="기록 단위" value="10분" />
        <button onClick={() => setCatsOpen(true)} className="flex min-h-12 w-full items-center justify-between px-4 text-[15px]">
          <span>분류 · 세부 관리</span><span className="text-sub">{visibleCats().length}개 ›</span>
        </button>
      </Card>

      <Card className="overflow-hidden">
        <div className="px-4 pb-1 pt-3 text-[13px] text-sub">백업 <span className="text-xs">· 가끔 파일로 받아두면 안심이에요</span></div>
        <button onClick={backup} className="flex min-h-12 w-full items-center justify-between border-b border-[#EFECE5] px-4 text-[15px]"><span>백업 파일 내보내기</span><span className="text-sub">›</span></button>
        <button onClick={() => file.current?.click()} className="flex min-h-12 w-full items-center justify-between px-4 text-[15px]"><span>백업 파일 불러오기</span><span className="text-sub">{msg || "›"}</span></button>
        <input ref={file} type="file" accept="application/json,.json" className="hidden" onChange={(e) => restore(e.target.files?.[0])} />
      </Card>

      <Card className="overflow-hidden">
        {newVersion && (
          <button onClick={onUpdate} className="flex min-h-[52px] w-full items-center justify-between border-b border-[#EFECE5] bg-cream px-4 text-[15px]">
            <span className="font-bold">새 버전 {newVersion} 받기</span>
            <span className="text-sm text-accent">지금 업데이트 ›</span>
          </button>
        )}
        <button onClick={onNotes} className="flex min-h-[52px] w-full items-center justify-between px-4 text-[15px]">
          <span className="flex items-center gap-2">
            업데이트 내역
            {hasNew && <span className="rounded-md bg-peach px-1.5 py-0.5 text-[11px] font-bold text-peachInk">NEW</span>}
          </span>
          <span className="text-sub">{__APP_VERSION__} ›</span>
        </button>
      </Card>
      {catsOpen && <Categories onClose={() => setCatsOpen(false)} />}
      <div className="text-center text-xs text-sub">하루살이 {__APP_VERSION__} · {new Date(__APP_BUILT_AT__).toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" })} 배포 · {__APP_SHA__}</div>
    </div>
  );
}
