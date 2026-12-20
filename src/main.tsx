import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { startSync } from "./lib/syncState";
import "./index.css";
import { registerSW } from "virtual:pwa-register";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

// 화면을 먼저 띄우고, 동기화(Firebase)는 그다음에 불러와요
startSync();

// 새 버전이 배포되면 받아서 바로 새로고침해요 (전에는 열려 있던 탭 · 앱이 예전 화면을 계속 보여줬어요)
// 앱을 다시 볼 때마다, 그리고 30분마다 새 버전이 있는지 확인해요
registerSW({
  immediate: true,
  onRegisteredSW(_url, r) {
    if (!r) return;
    const check = () => { void r.update().catch(() => { /* 오프라인이면 다음에 */ }); };
    setInterval(check, 30 * 60_000);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") check(); });
  }
});
