import type { FirebaseOptions } from "firebase/app";

// Firebase 웹 앱 설정 (콘솔 → 프로젝트 설정 → 내 앱 → SDK 설정의 firebaseConfig)
// 이 값들은 비밀이 아니에요. 웹 앱이면 누구나 볼 수 있는 값이고,
// 데이터는 Firestore 보안 규칙(firestore.rules)과 로그인으로 지켜요.
// null이면 동기화 기능이 꺼진 채로 (기기에만 저장) 동작해요.
export const firebaseConfig: FirebaseOptions | null = null;
