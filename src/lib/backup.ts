import { keyOf } from "./plans";
import { exportJson } from "./store";

/** 백업 파일 받기. 이름의 날짜는 한국 날짜로 (v0.12.91, 전엔 아침 9시 전이면 어제 날짜로 나왔어요) */
export function downloadBackup() {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([exportJson()], { type: "application/json" }));
  a.download = `harusari-backup-${keyOf(Date.now())}.json`;
  a.click();
  // 바로 지우면 사파리가 파일을 못 받을 때가 있어요
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}
