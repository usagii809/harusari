import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

// 버전: package.json의 version 그대로 (예: v0.1.0)
// 바꿀 때마다 package.json 버전을 올리고, src/lib/changelog.ts 맨 위에 같은 번호로 업데이트 내역을 적어요
const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string };
const sha = (process.env.GITHUB_SHA || (() => {
  try { return execSync("git rev-parse HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { return "local"; }
})()).slice(0, 7);

// GitHub Pages(usagii809.github.io/harusari/) 하위 경로에서도 동작하도록 상대 경로로 빌드
export default defineConfig({
  base: "./",
  define: {
    __APP_VERSION__: JSON.stringify(`v${pkg.version}`),
    __APP_SHA__: JSON.stringify(sha),
    __APP_BUILT_AT__: JSON.stringify(Date.now())
  },
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: false, // main.tsx에서 직접 등록해요 (새 버전이면 바로 새로고침)
      includeAssets: ["apple-touch-icon.png", "favicon.svg", "push-sw.js"],
      manifest: {
        name: "하루살이",
        short_name: "하루살이",
        description: "오늘이 마지막인 것처럼, 10분씩 기록하는 하루",
        lang: "ko",
        start_url: "./",
        scope: "./",
        display: "standalone",
        background_color: "#FFF1E6",
        theme_color: "#F6F4EF",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }
        ]
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,png,svg}"],
        navigateFallback: "index.html",
        // 알림 받기 · 누르면 앱 열기 (public/push-sw.js)
        importScripts: ["push-sw.js"]
      }
    })
  ],
  // Firebase(sync 조각)가 800KB쯤이라 경고 기준만 올려요. 앱 시작 때가 아니라 그다음에 따로 불러와요
  build: { chunkSizeWarningLimit: 900 },
  test: {
    include: ["src/**/*.test.ts", "worker/**/*.test.js"]
  }
});
