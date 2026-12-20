import { useRef, useState } from "react";
import { CATEGORIES } from "../lib/categories";
import { exportJson, importJson, update, useData } from "../lib/store";
import { Card } from "../ui/parts";

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-h-12 items-center justify-between border-b border-[#EFECE5] px-4 text-[15px] last:border-b-0">
      <span>{label}</span><span className="text-sub">{value}</span>
    </div>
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
        <div className="px-4 pb-1 pt-3 text-[13px] text-sub">백업 <span className="text-xs">· 지금은 이 기기에만 저장돼</span></div>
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
