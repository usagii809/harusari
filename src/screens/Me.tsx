import { useEffect, useRef, useState } from "react";
import { downloadBackup } from "../lib/backup";
import { pillCount, plantWaitingOn } from "../lib/care";
import { visibleCats } from "../lib/categories";
import { rowsOf } from "../lib/diff";
import { keyOf } from "../lib/plans";
import { disablePush, enablePush, isPushOn, pushReady, pushStatus, pushSupport, testPush, type PushStatus } from "../lib/push";
import { importJson, update, useData } from "../lib/store";
import { signOutSync, useSync, type SyncView } from "../lib/syncState";
import type { CareItem } from "../lib/types";
import { ask, askEdit, askRemove, askReplace } from "../ui/Confirm";
import { Card, Sheet, Switch } from "../ui/parts";
import Categories from "./Categories";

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
  const out = async () => {
    const note = v.pending
      ? `아직 서버에 올리지 못한 기록이 ${v.pending}개 있어요. 이 기기에는 남아 있어요`
      : "다시 들어오려면 이메일과 비밀번호가 필요해요";
    if (!(await ask({ title: "로그아웃할까요?", note, yes: "로그아웃" }))) return;
    void signOutSync();
  };
  return (
    <Card className="overflow-hidden">
      <div className="px-4 pb-1 pt-3 text-[13px] text-sub">계정</div>
      {/* 맞춰진 상태면 안 보여요. 오프라인 · 올리는 중 · 오류일 때만 (v0.9.44, 12/20 탱이) */}
      {st.tone !== "ok" && (
        <div className="flex min-h-12 items-center justify-between border-b border-[#EFECE5] px-4 text-[15px]">
          <span>동기화</span>
          <span className="flex items-center gap-2 text-sub"><span aria-hidden className={`h-2 w-2 rounded-full ${TONE[st.tone]}`} />{st.text}</span>
        </div>
      )}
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

/** 알림: 이 기기에서 받기 켜기/끄기 (켤 때 확인용 알림) · 서버 상태 */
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
        // 켜는 순간 테스트 알림을 바로 보내요 (따로 누르는 버튼 없이, v0.9.40)
        const sent = await testPush();
        if (!sent.startsWith("보냈어요")) setMsg(`확인용 알림을 못 보냈어요 (${sent})`); // 잘 가면 알림이 오니까 문구 없이
        pushStatus().then(setSt).catch(() => { /* 상태는 다음에 */ });
      }
    }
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
      : "";

  return (
    <Card className="overflow-hidden">
      <div className="flex min-h-12 items-center justify-between border-b border-[#EFECE5] px-4 text-[15px] last:border-b-0">
        <span>알림</span>
        <Switch on={!!on} onChange={() => void toggle()} label="알림" disabled={!canToggle || busy} />
      </div>
      {(note || msg) && <p role="status" className="border-b border-[#EFECE5] px-4 py-2.5 text-[13px] leading-normal text-sub last:border-b-0">{msg || note}</p>}
      {on && server && <p className={`border-b border-[#EFECE5] px-4 py-2.5 text-[13px] leading-normal last:border-b-0 ${st?.error ? "text-accent" : "text-sub"}`}>{server}</p>}
    </Card>
  );
}

/** 사진 파일 → 가운데를 정사각으로 잘라 240px JPEG data URL (20KB쯤, 계정 profile 문서에 같이 들어가요) */
async function squarePhoto(f: File): Promise<string> {
  const url = URL.createObjectURL(f);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const c = document.createElement("canvas");
    c.width = c.height = 240;
    c.getContext("2d")!.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, 240, 240);
    return c.toDataURL("image/jpeg", 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** 나 → 챙기기 줄: 오늘 영양제 몇 개 먹었는지 · 물 줄 식물 몇 개 남았는지 */
function careSummary(care: CareItem[]): string {
  if (!care.length) return "›";
  const today = keyOf(Date.now());
  const pills = pillCount(care, today);
  const waiting = care.filter((c) => plantWaitingOn(c, today)).length;
  const parts = [
    ...(pills.total ? [`영양제 ${pills.done}/${pills.total}`] : []),
    ...(waiting ? [`물 줄 식물 ${waiting}`] : [])
  ];
  return `${parts.join(" · ")} ›`;
}

export default function Me({ onFind, onNotes, onCare, hasNew, newVersion, onUpdate }: { onFind: () => void; onNotes: () => void; onCare: () => void; hasNew: boolean; newVersion: string | null; onUpdate: () => void }) {
  const { name, care, photo } = useData();
  const pic = useRef<HTMLInputElement>(null);
  const [picMenu, setPicMenu] = useState(false);
  const pickPhoto = async (f?: File) => {
    if (!f) return;
    setPicMenu(false);
    let v: string;
    try {
      v = await squarePhoto(f);
    } catch {
      alert("이 사진은 열 수 없어요");
      return;
    }
    if (photo && !(await askReplace("프로필 사진을 바꿀까요?"))) return;
    update((d) => ({ ...d, photo: v }));
  };
  const removePhoto = async () => {
    setPicMenu(false);
    if (!(await askRemove("프로필 사진을 지울까요?"))) return;
    update((d) => { const n = { ...d }; delete n.photo; return n; });
  };
  const rename = async () => {
    const v = prompt("뭐라고 불러드릴까요?", name || "")?.trim();
    if (v === undefined) return;
    // 처음 정하는 이름은 고치는 게 아니라서 안 물어요
    if (name && !(await askEdit(rowsOf([["이름", name, v]])))) return;
    update((d) => ({ ...d, name: v || undefined }));
  };
  const [catsOpen, setCatsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const sync = useSync();
  const { email } = sync;
  const file = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState("");
  const shown = name || "나";

  const restore = async (f?: File) => {
    if (!f) return;
    if (!(await askReplace("지금 기록을 백업 파일로 바꿀까요?", "지금 있는 기록 · 일정 · 할 일은 사라지고, 되돌릴 수 없어요"))) return;
    setMsg(importJson(await f.text()) ? "불러왔어요" : "이 파일은 읽을 수 없어요");
  };

  return (
    <div className="flex flex-col gap-3.5 pt-6">
      <h1 className="text-[26px] font-bold tracking-tight">나</h1>

      <div className="flex items-center gap-3.5 rounded-[18px] bg-lav p-[18px]">
        {/* 프로필 사진 (v0.9.46): 없으면 눌러서 바로 고르고, 있으면 바꾸기 · 지우기 */}
        <div className="relative shrink-0">
          <button
            aria-label="프로필 사진"
            onClick={() => (photo ? setPicMenu(!picMenu) : pic.current?.click())}
            className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-full bg-white text-[22px] font-bold text-lavStrong"
          >
            {photo ? <img src={photo} alt="" className="h-full w-full object-cover" /> : shown.slice(0, 1)}
          </button>
          {picMenu && (
            <div className="absolute left-0 top-[62px] z-10 flex w-28 flex-col overflow-hidden rounded-xl bg-white text-[14px] shadow-lg">
              <button onClick={() => pic.current?.click()} className="min-h-11 border-b border-[#EFECE5] px-3 text-left">사진 바꾸기</button>
              <button onClick={() => void removePhoto()} className="min-h-11 px-3 text-left text-accent">사진 지우기</button>
            </div>
          )}
          <input ref={pic} type="file" accept="image/*" className="hidden" onChange={(e) => { void pickPhoto(e.target.files?.[0]); e.target.value = ""; }} />
        </div>
        <div className="flex min-w-0 flex-col gap-0.5">
          <button
            className="text-left text-lg font-bold"
            onClick={() => void rename()}
          >
            {shown}
          </button>
          {email && <span className="truncate text-xs text-lavInk">{email}</span>}
        </div>
      </div>

      <Card className="overflow-hidden">
        <button onClick={onCare} className="flex min-h-12 w-full items-center justify-between px-4 text-[15px]">
          <span>챙기기</span>
          <span className="text-sub">{careSummary(care)}</span>
        </button>
      </Card>

      <Card className="overflow-hidden">
        <div className="px-4 pb-1 pt-3 text-[13px] text-sub">기록</div>
        <button onClick={onFind} className="flex min-h-12 w-full items-center justify-between border-b border-[#EFECE5] px-4 text-[15px]"><span>기록 찾기</span><span className="text-sub">›</span></button>
        <button onClick={() => setCatsOpen(true)} className="flex min-h-12 w-full items-center justify-between px-4 text-[15px]">
          <span>분류 · 세부 관리</span><span className="text-sub">{visibleCats().length}개 ›</span>
        </button>
      </Card>

      <Card className="overflow-hidden">
        <button onClick={() => setSettingsOpen(true)} className="flex min-h-12 w-full items-center justify-between px-4 text-[15px]">
          <span className="flex items-center gap-2">
            설정
            {hasNew && <span className="rounded-md bg-peach px-1.5 py-0.5 text-[11px] font-bold text-peachInk">NEW</span>}
          </span>
          <span className="text-sub">{sync.status === "error" ? "동기화 문제 ›" : "›"}</span>
        </button>
      </Card>

      {newVersion && (
        <Card className="overflow-hidden">
          <button onClick={onUpdate} className="flex min-h-[52px] w-full items-center justify-between bg-cream px-4 text-[15px]">
            <span className="font-bold">새 버전 {newVersion} 받기</span>
            <span className="text-sm text-accent">지금 업데이트 ›</span>
          </button>
        </Card>
      )}
      {catsOpen && <Categories onClose={() => setCatsOpen(false)} />}
      {settingsOpen && (
        <Sheet title="설정" back="뒤로" onClose={() => setSettingsOpen(false)}>
          <h1 className="text-[26px] font-bold tracking-tight">설정</h1>
          <NotifyCard />
          <Card className="overflow-hidden">
            <div className="px-4 pb-1 pt-3 text-[13px] text-sub">백업</div>
            <button onClick={downloadBackup} className="flex min-h-12 w-full items-center justify-between border-b border-[#EFECE5] px-4 text-[15px]"><span>백업 파일 내보내기</span><span className="text-sub">›</span></button>
            <button onClick={() => file.current?.click()} className="flex min-h-12 w-full items-center justify-between px-4 text-[15px]"><span>백업 파일 불러오기</span><span className="text-sub">{msg || "›"}</span></button>
            <input ref={file} type="file" accept="application/json,.json" className="hidden" onChange={(e) => { void restore(e.target.files?.[0]); e.target.value = ""; }} />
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
          <SyncCard />
        </Sheet>
      )}
    </div>
  );
}
