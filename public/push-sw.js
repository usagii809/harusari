// 알림(웹 푸시) 받기 · 서비스 워커에 붙어서 돌아가요 (vite.config.ts의 importScripts)
// 보내는 쪽: worker/harusari-push.js. 내용 { title, body, tag, url }
self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { title: event.data && event.data.text() }; }
  event.waitUntil(
    // 브라우저 규칙상 알림은 꼭 띄워야 해요
    self.registration.showNotification(data.title || "하루살이", {
      body: data.body || "",
      tag: data.tag || "harusari",
      renotify: true,
      icon: "icon-192.png",
      badge: "icon-192.png",
      data: { url: data.url || "./" }
    })
  );
});

// 알림을 누르면 앱을 열어요. 주소에 ?log=1 (빠른 입력) · ?sleep=날짜 · ?plan=날짜 · ?care=챙기기가 붙어 있으면 앱이 그 화면을 띄워요
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || "./", self.registration.scope).href;
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const win = wins.find((w) => w.url.startsWith(self.registration.scope));
    if (win) {
      await win.focus().catch(() => { /* 앞으로 못 가져와도 화면은 바꿔둬요 */ });
      win.postMessage({ type: "harusari-open", url: target });
      return;
    }
    await self.clients.openWindow(target);
  })());
});
