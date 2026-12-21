import { useEffect } from "react";
import { CHANGELOG, LATEST, type NoteTag } from "../lib/changelog";
import { update } from "../lib/store";
import { Sheet } from "../ui/parts";

const TAG_BG: Record<NoteTag, string> = { 신규: "#C9EDD0", 변경: "#DCE4FA", 수정: "#FBE3C9" };

export default function Notes({ onClose }: { onClose: () => void }) {
  // 열어보면 NEW 표시를 지워요
  useEffect(() => { update((d) => (d.seenVersion === LATEST ? d : { ...d, seenVersion: LATEST })); }, []);

  return (
    <Sheet title="업데이트 내역" onClose={onClose}>
      <h1 className="text-[26px] font-bold tracking-tight">업데이트 내역</h1>
      {CHANGELOG.map((r, i) => (
        <section key={r.version} className={`flex flex-col gap-2.5 rounded-2xl p-4 ${i === 0 ? "bg-lav" : "bg-white"}`}>
          <div className="flex items-baseline justify-between">
            <h2 className="flex items-center gap-2"><span className="text-lg font-bold">{r.version}</span><span className="text-[15px] font-bold">{r.title}</span></h2>
            <span className="text-xs text-sub">{r.date}{r.time ? ` ${r.time}` : ""}</span>
          </div>
          <ul className="flex flex-col gap-2">
            {r.items.map((it, j) => (
              <li key={j} className="flex gap-2 text-sm leading-normal">
                <span className="h-[18px] shrink-0 rounded-md px-1.5 text-[11px] font-bold leading-[18px]" style={{ background: TAG_BG[it.tag] }}>{it.tag}</span>
                <span>{it.text}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Sheet>
  );
}
