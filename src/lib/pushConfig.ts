// 알림(웹 푸시) 서버 주소: Cloudflare Worker harusari-push (코드: worker/harusari-push.js, 설정: docs/push-setup.md)
// 비워두면 나 → 알림에 "준비 중"으로만 보여요.
// 알림용 공개키는 앱에 적어두지 않아요. Worker가 처음에 직접 만들고, 앱은 /vapid로 받아 써요.
export const PUSH_WORKER_URL: string = "https://harusari-push.wooth809.workers.dev";
