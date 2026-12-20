# 알림 서버 설정 (Cloudflare Worker `harusari-push`)

하루살이 알림은 Cloudflare Workers(무료)에서 보내요. 코드는 `worker/harusari-push.js` 파일 하나예요.
부자 가계부의 `buja-push`와 같은 계정에 **새 Worker를 하나 더** 만들어요. 부자 쪽은 건드리지 않아요.

## 무엇을 언제 보내나요

Worker가 **1분마다** 깨어나서 지금 보낼 게 있는지 봐요.

| 언제 | 무엇 | 누르면 |
|---|---|---|
| 일정 10분 전 | 시간 일정 중 "10분 전 알림"을 켠 것만. 방해 금지 시간에도 울려요 (직접 켠 알림이라서) | 앱 (분류가 있으면 시간이 되면 저절로 시작) |
| 끝 예정 10분 전 | 지금 하는 일에 끝 시각이 있을 때 (빠른 입력에서 지금을 걸쳐 고르거나 일정이 자동 시작될 때). 방해 금지 시간에도 울려요 | 앱 |
| 09:00 ~ 23:00 정각 | 지난 한 시간에 빈 칸이 10분 이상 있을 때만. 지금 하는 일이 이어지고 있으면 안 울려요 | 빠른 입력 |
| 22:00 | 위 시간 알림 + 내일 일정 브리핑을 하나로. 내일 일정이 없으면 보통 시간 알림만 | 빈 칸이 있으면 빠른 입력, 없으면 일정 탭의 내일 |
| 08:00 | 00:00 ~ 08:00에 빈 칸이 있으면 "일어나셨어요?" (v0.10) | 일어났어요: 수면 중이면 끝, 8시까지 채운 수면은 누른 시각까지 늘리기, 없으면 잔 시각 고르기 |
| 00:00 ~ 07:59 | 방해 금지 (일정 10분 전만 예외) | |

## 1. Worker 만들기 (한 번만)

1. [Cloudflare 대시보드](https://dash.cloudflare.com) → **Workers & Pages** → **Create** → **Create Worker** (Hello World).
2. 이름을 **harusari-push**로 하고 **Deploy**.
3. 만들어진 Worker에서 **Edit code** → 왼쪽 `worker.js` 내용을 전부 지우고 아래 파일 내용을 붙여넣고 → **Deploy**.
   - https://raw.githubusercontent.com/usagii809/harusari/main/worker/harusari-push.js
   - (노트북이면 GitHub에서 `worker/harusari-push.js` → **Raw** → 전체 복사가 편해요)

## 2. 저장소(KV) 연결 (한 번만)

Worker가 기기 목록 · 로그인 · 일정 사본을 여기 둬요.

1. 대시보드 왼쪽 **Storage & Databases → Workers KV** → **Create** (이름: `harusari-push`).
2. **Workers & Pages → harusari-push → Settings → Bindings** → **Add** → **KV namespace**
   - **Variable name:** `STATE` (꼭 이 이름, 대문자)
   - **KV namespace:** 방금 만든 `harusari-push`
3. 저장(Deploy)해요.

## 3. 1분마다 깨우기 (Cron, 한 번만)

1. **harusari-push → Settings → Trigger Events**(또는 Triggers) → **Add** → **Cron Triggers**.
2. **Every minute**(`* * * * *`)를 골라 저장해요.
   - 무료 요금제는 계정 전체에 Cron이 5개까지예요. 부자 `buja-push`는 Cron을 안 써서, 이걸로 1개째예요.

## 4. 확인

1. 브라우저에서 https://harusari-push.wooth809.workers.dev 를 열어 `{"ok":true,"service":"harusari-push",…}`가 보이면 끝이에요.
   - 주소가 다르게 나왔으면(부자와 다른 계정 등) Claude에게 알려주세요. `src/lib/pushConfig.ts`를 고쳐야 해요.
2. 아이폰 홈 화면의 하루살이 → **나 → 알림 → 이 기기에서 알림 받기**를 켜고 **허용**.
3. **테스트 알림 보내기**를 눌러 알림이 오면 성공이에요.

넣을 비밀값은 없어요. 알림용 키(VAPID)는 Worker가 처음에 직접 만들어 KV에 둬서 아무도 볼 일이 없어요.

## 알아둘 것

- **아이폰은 iOS 16.4 이상, 홈 화면에 추가한 앱에서만** 알림을 받아요. 사파리 탭에서는 안 돼요.
- **알림 안의 버튼은 아이폰 웹 푸시에서 안 돼요.** 그래서 알림을 누르면 앱이 해당 화면(빠른 입력 · 일정 · 수면 채우기)을 바로 띄워요.
- **로그인 정보:** 알림을 켜면 앱이 Firebase 갱신 토큰을 Worker에 보내고, Worker는 그게 탱이 계정인지 확인한 뒤 KV에 둬요. 그 토큰으로는 Firestore 보안 규칙대로 `users/탱이 uid/` 안만 읽을 수 있어요.
  - 알림을 끄면 이 기기만 빠져요. 로그아웃하면 이 기기 알림도 같이 꺼져요.
  - Worker에서 로그인 정보까지 지우고 싶으면 KV에서 `auth` · `idtoken` 키를 지우거나, 비밀번호를 바꾸면 돼요.
  - 비밀번호를 바꾸면 Worker 로그인이 풀려요. 앱을 열면 하루에 한 번 저절로 다시 등록돼서, 다음 날쯤이면 고쳐져요 (바로 고치려면 알림을 껐다 켜요).
- **무료 한도 (넉넉해요):** Worker 하루 1,440번 (한도 10만) · Firestore 읽기 하루 약 1,500번 (일정 바뀐 것 확인 1분마다 1번 + 정각 기록 확인, 한도 5만) · KV 읽기 하루 약 7천 번 (한도 10만) · KV 쓰기 하루 수십 번 (한도 1천).
- **알림 기기가 하나도 없으면** Worker는 깨어나도 아무것도 읽지 않아요.
- **고장 났을 때:** 앱의 나 → 알림 아래에 Worker가 남긴 마지막 문제가 빨간 글씨로 보여요. 대시보드 **harusari-push → Logs**에서도 볼 수 있어요.
- **코드를 고치면** 1번의 3처럼 다시 붙여넣고 Deploy 해요. 파일 맨 위 `VERSION`을 올려두면, Worker 주소를 열었을 때 새 버전이 올라갔는지 보여요.
