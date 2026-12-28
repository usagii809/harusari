# 하루살이

오늘 하루가 마지막인 것처럼, 모든 순간을 알차게 하루를 5분씩 쪼개서 기록하는 웹앱이에요. 아이폰 홈 화면에 추가해서 앱처럼 써요.

- **주소:** https://usagii809.github.io/harusari/
- **기술:** TypeScript · React · Vite · Tailwind CSS · PWA
- **알림:** Cloudflare Worker `harusari-push`가 1분마다 깨어나 웹 푸시를 보내요. 처음 설정은 [docs/push-setup.md](docs/push-setup.md).
- **저장:** 기기(localStorage)에 저장하고, 로그인하면 Firebase(Firestore)로 폰 · 노트북이 같이 맞춰져요. 처음 설정은 [docs/firebase-setup.md](docs/firebase-setup.md). `나 → 설정 → 백업 파일 내보내기`도 가끔 해두세요.

## 처음 한 번만

1. [Node.js](https://nodejs.org) 22 버전을 설치해요.
2. 이 폴더에서 `npm install`을 실행해요.
3. GitHub 레포 **Settings → Pages → Build and deployment → Source**를 **GitHub Actions**로 바꿔요.

## 자주 쓰는 명령

| 명령 | 하는 일 |
|---|---|
| `npm run dev` | 내 컴퓨터에서 미리보기 |
| `npm test` | 시간 계산 · 동기화 · 알림 서버 자동 테스트 |
| `npm run build` | 배포용 파일 만들기 (`dist/`) |

`main`에 올라가면 GitHub Actions가 테스트 → 빌드 → GitHub Pages 배포까지 자동으로 해요.

## 폴더 구조

| 위치 | 내용 |
|---|---|
| `src/lib/blocks.ts` | 기록 칸 계산: 겹치면 자르기, 지금 하는 일 바꾸기 · 시작 칩(startAt), 미리 적은 기록 시작(startDue), 타임라인, 합계 · 세부별 합계, 비고 칩 |
| `src/lib/time.ts` | 5분 단위 · 하루 · 주(월요일 시작) 계산 |
| `src/lib/auto.ts` | 끝 예정 지난 일 끝내기 · 분류 있는 일정 · 미리 적은 기록 자동 시작 · 예전 예약 옮기기 |
| `src/lib/care.ts` | 챙기기 계산: 영양제 하나하나 체크 · 식물 물 줄 차례(며칠마다 주기 · 내일 다시) · 물 준 기록 넣기/고치기/지우기 · "5일 3시간 전" · 기본 목록. 화면은 `screens/Care.tsx` · `screens/Plants.tsx`. 테스트 있음 |
| `src/lib/plans.ts` | 일정 계산: 날짜 문자열 · 반복(매주 · 매년) 펼치기 · 그날 일정 · 다가오는 일정 · 달력 칸 · 기록과 겹치는지(hitsBlock). 테스트 있음 |
| `src/lib/todos.ts` | 할 일 계산: 오늘 · 나중에 나누기, 중요도 · 다시 볼 날 정렬, 시작(기록 켜기) · 완료(기록 끝내기) · 완료 취소(기록 잇기), 서버에서 온 것 읽기. 화면은 `screens/Todos.tsx` · `screens/TodoCard.tsx`. 테스트 있음 |
| `src/lib/life.ts` | 인생 탭 계산: 세는나이 · 1년/한 달/하루 날짜 · 시기 · 서버에서 온 것 읽기. 테스트 있음 |
| `src/lib/store.ts` | 저장 (localStorage) · 백업. 화면은 늘 이 기기 데이터를 봐요 |
| `src/lib/syncState.ts` | 동기화 상태 · 아직 못 올린 기록 표시 (가벼워서 앱 시작부터 돌아요) |
| `src/lib/sync.ts` | Firebase 로그인 · Firestore 올리기/받기: 기록(blocks) · 일정(plans) · 챙기기(care) · 인생(lifeEntries · lifeEras) · 할 일(todos) · 이름 · 분류 목록 · 태어난 해(profile) (무거워서 나중에 불러와요) |
| `src/lib/syncCore.ts` | 동기화 계산 (합치기 · 충돌 규칙). 기록 · 일정 · 챙기기 · 인생 · 할 일은 `CHANNELS` 하나로 같이 돌아요 (모음을 더할 땐 여기 한 줄). 테스트 있음, sync.ts는 가짜 서버로 `sync.test.ts` |
| `src/lib/firebaseConfig.ts` | Firebase 웹 설정값 (비밀 아님). `null`이면 동기화 꺼짐 |
| `firestore.rules` | Firestore 보안 규칙 (콘솔에 붙여 넣는 원본) |
| `worker/harusari-push.js` | 알림 서버 (Cloudflare Worker, 대시보드에 붙여넣는 파일 하나). 테스트: `worker/harusari-push.test.js` |
| `src/lib/push.ts` · `pushConfig.ts` | 이 기기를 알림 받을 기기로 Worker에 등록 · 테스트 알림 · 서버 상태 |
| `public/push-sw.js` | 알림 받기 · 누르면 앱 열기 (서비스 워커에 붙어요) |
| `widget/harusari.js` | 아이폰 위젯 (Scriptable). 설정법은 [docs/widget.md](docs/widget.md). 계산 테스트: `widget/harusari.test.js` |
| `src/lib/categories.ts` | 기본 분류 13개 · 세부 기본값 · 지금 분류 목록 읽기(`cat` · `subsOf` · `visibleCats`) · 평가 4단계 |
| `src/lib/catsCore.ts` | 서버 · 백업에서 온 분류 목록 다듬기 (`cleanCats`). 테스트 있음 |
| `src/lib/logOpen.ts` | 빠른 입력을 열 때 고를 날 · 칸 · 보여줄 범위 계산 |
| `src/ui/Confirm.tsx` | 지우기 · 수정 · 바꾸기 확인 창 (`askRemove` · `askEdit` · `askReplace`). "전 → 후" 계산은 `src/lib/diff.ts`, 테스트 있음 |
| `src/ui/entry.tsx` | 빠른 입력 · 일정 고치기가 같이 쓰는 칸 (시작 · 끝, 5분 · 1시간 버튼, 휠, 분류 4칸, 세부). 여기만 고치면 두 화면이 같이 바뀌어요 |
| `src/lib/find.ts` | 기록 찾기 (비고 · 분류 · 세부 이름). 테스트 있음 |
| `src/lib/changelog.ts` | 앱 안 업데이트 내역 |
| `docs/icon.svg` · `scripts/make-icons.sh` | 앱 아이콘 원본 (하루살이) · PNG 만들기 (`public/` 아이콘들) |
| `src/screens/` | 오늘 · 빠른 입력(LogSheet, 타임라인 그림은 LogTimeline) · 일정 · 일정 추가/고치기(PlanSheet) · 할 일(Todos · TodoCard, 오늘 화면에서) · 인생(`life/`: 100칸 · 해 · 달 · 기록 · 시기) · 돌아보기 · 나 · 분류 · 세부 관리(Categories) · 챙기기(Care) · 기록 찾기(Find) · 로그인 · 업데이트 내역 |

## 버전

앱에 보이는 버전 = `package.json`의 `version` = `src/lib/changelog.ts` 맨 위 번호. 화면이 바뀐 버전이면 셋 다 같아요 (문서만 바꾼 업로드는 changelog에 안 더해서 package.json이 더 앞설 수 있어요).
셋째 자리는 GitHub에 올린 횟수예요 (부자와 같게, 가운데 숫자가 바뀌어도 이어서 세요). 올릴 때마다 `package.json` 셋째 자리를 1 올리고, 화면이 바뀌었으면 `changelog.ts` 맨 위에 같은 번호로 한 묶음을 더해요.
앱의 **나 → 설정 → 업데이트 내역**에서 보이고, 새 버전이면 NEW가 붙어요.
