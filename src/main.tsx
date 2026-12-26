import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { startSync } from "./lib/syncState";
import { SW_READY } from "./lib/version";
import { ErrorBoundary } from "./ui/ErrorBoundary";
import { Updating } from "./ui/Updating";
import "./index.css";
import { registerSW } from "virtual:pwa-register";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary><App /></ErrorBoundary>
    <Updating />
  </StrictMode>
);

// 화면을 먼저 띄우고, 동기화(Firebase)는 그다음에 불러와요
startSync();

// 새 버전이 배포되면 받아둬요. 새로고침은 여기서 하지 않고 version.ts가 정해요 (v0.12.91): 노트북에서 탭을 두 개 열어두면
// 한쪽이 새 버전을 켤 때 다른 쪽도 새로고침되는데, 거기서 글을 쓰는 중이면 사라지지 않게 나 탭에 점만 띄워요
// 앱을 다시 볼 때마다, 그리고 30분마다 새 버전이 있는지 확인해요
registerSW({
  immediate: true,
  onNeedReload: () => window.dispatchEvent(new Event(SW_READY)),
  onRegisteredSW(_url, r) {
    if (!r) return;
    const check = () => { void r.update().catch(() => { /* 오프라인이면 다음에 */ }); };
    setInterval(check, 30 * 60_000);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") check(); });
  }
});
