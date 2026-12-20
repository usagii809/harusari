import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { startSync } from "./lib/syncState";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

// 화면을 먼저 띄우고, 동기화(Firebase)는 그다음에 불러와요
startSync();
