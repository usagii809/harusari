// 업데이트 내역 (앱의 나 → 업데이트 내역에 보여요)
// 새 버전을 낼 때: package.json version을 올리고, 여기 맨 위에 같은 번호로 한 묶음을 더해요.
export type NoteTag = "새로움" | "바뀜" | "고침";

export interface Release {
  version: string;
  date: string;
  title: string;
  items: { tag: NoteTag; text: string }[];
}

export const CHANGELOG: Release[] = [
  {
    version: "v0.3.1",
    date: "12/20",
    title: "새 버전 바로 받기",
    items: [
      { tag: "고침", text: "새 버전이 나오면 앱이 알아서 새로고침돼요. 예전 화면이 계속 보이던 문제를 고쳤어요" }
    ]
  },
  {
    version: "v0.3.0",
    date: "12/20",
    title: "로그인하고 들어가기 · 존댓말",
    items: [
      { tag: "바뀜", text: "앱을 열면 로그인 화면이 먼저 나와요. 한 번 로그인하면 계속 유지되고, 인터넷이 없어도 열려요" },
      { tag: "새로움", text: "나 화면에서 어떤 계정으로 로그인했는지 보여요" },
      { tag: "바뀜", text: "앱 문구를 모두 존댓말로 바꿨어요" },
      { tag: "바뀜", text: "평가 4단계: 최고예요 / 좋아요 / 그저 그래요 / 최악이에요" }
    ]
  },
  {
    version: "v0.2.1",
    date: "12/20",
    title: "Firebase 연결",
    items: [
      { tag: "새로움", text: "나 → 동기화에서 로그인할 수 있어요. 폰을 먼저 로그인하면 기록이 서버로 올라가요" }
    ]
  },
  {
    version: "v0.2.0",
    date: "12/20",
    title: "폰 · 노트북 같이 쓰기 준비",
    items: [
      { tag: "새로움", text: "로그인하면 폰이랑 노트북 기록 · 목표가 같이 맞춰져요 (Firebase)" },
      { tag: "새로움", text: "인터넷이 없을 때 쓴 기록도 기기에 모아뒀다가 연결되면 올라가요" },
      { tag: "새로움", text: "나 → 동기화에서 맞춰진 시각 · 못 올린 개수를 볼 수 있어요" },
      { tag: "바뀜", text: "Firebase 프로젝트를 연결하기 전까지는 \"준비 중\"으로 보이고, 지금처럼 기기에만 저장돼요" }
    ]
  },
  {
    version: "v0.1.1",
    date: "12/20",
    title: "분류 다시 짜기",
    items: [
      { tag: "새로움", text: "프로젝트 · 씻기 · 취미 분류 추가 (13개)" },
      { tag: "바뀜", text: "집안일 → 살림 (장보기도 여기에), 약속 → 모임" },
      { tag: "바뀜", text: "휴식은 쉬려고 하는 것만, 게임 같은 건 취미로" }
    ]
  },
  {
    version: "v0.1.0",
    date: "12/20",
    title: "하루살이 시작",
    items: [
      { tag: "새로움", text: "\"지금 하는 일\" 카드: 분류를 누르면 바로 바뀌고, 앞 칸은 그 시각에 끝나요" },
      { tag: "새로움", text: "빠른 입력: 이전이랑 같음 · 10분 단위 나누기 · 비고 자동완성" },
      { tag: "새로움", text: "\"이 시간은 어땠어?\" 최고야 / 좋아 / 그저 그래 / 최악이야" },
      { tag: "새로움", text: "오늘 타임라인: 빈 시간을 눌러 바로 채우기" },
      { tag: "새로움", text: "목표 (독서 하루 30분 · 운동 주 3회 · 공부 주 5시간)와 돌아보기" },
      { tag: "새로움", text: "백업 파일로 내보내기 · 불러오기" }
    ]
  }
];

export const LATEST = CHANGELOG[0].version;
