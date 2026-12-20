# 하루살이

오늘이 마지막인 것처럼, 하루를 10분씩 쪼개서 기록하는 웹앱이에요. 아이폰 홈 화면에 추가해서 앱처럼 써요.

- **주소:** https://usagii809.github.io/harusari/
- **기술:** TypeScript · React · Vite · Tailwind CSS · PWA
- **저장:** 지금은 기기(브라우저)에만 저장돼요. `나 → 백업 파일 내보내기`로 백업해 두세요. Firebase 동기화는 다음 단계예요.

## 처음 한 번만

1. [Node.js](https://nodejs.org) 22 버전을 설치해요.
2. 이 폴더에서 `npm install`을 실행해요.
3. GitHub 레포 **Settings → Pages → Build and deployment → Source**를 **GitHub Actions**로 바꿔요.

## 자주 쓰는 명령

| 명령 | 하는 일 |
|---|---|
| `npm run dev` | 내 컴퓨터에서 미리보기 |
| `npm test` | 시간 계산 로직 자동 테스트 |
| `npm run build` | 배포용 파일 만들기 (`dist/`) |

`main`에 올라가면 GitHub Actions가 테스트 → 빌드 → GitHub Pages 배포까지 자동으로 해요.

## 폴더 구조

| 위치 | 내용 |
|---|---|
| `src/lib/blocks.ts` | 기록 칸 계산: 겹치면 자르기, 지금 하는 일 바꾸기, 타임라인, 합계, 목표 |
| `src/lib/time.ts` | 10분 단위 · 하루 · 주(월요일 시작) 계산 |
| `src/lib/store.ts` | 저장 (localStorage) · 백업 |
| `src/lib/categories.ts` | 분류 10개 · 평가 4단계 |
| `src/lib/changelog.ts` | 앱 안 업데이트 내역 |
| `src/screens/` | 오늘 · 빠른 입력(LogSheet) · 일정 · 목표 · 돌아보기 · 나 · 업데이트 내역 |

## 버전

앱에 보이는 버전 = `package.json`의 `version` = `src/lib/changelog.ts` 맨 위 번호. 셋 다 늘 같아요.
새 버전을 낼 때 `package.json` 버전을 올리고, `changelog.ts` 맨 위에 같은 번호로 한 묶음을 더해요.
앱의 **나 → 업데이트 내역**에서 보이고, 새 버전이면 NEW가 붙어요.
