import { Component, type ReactNode } from "react";
import { downloadBackup } from "../lib/backup";

/** 화면을 그리다 오류가 나면 하얀 화면 대신 이걸 보여줘요 (v0.12.91). 홈 화면 앱은 새로고침 버튼이 없어서요 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div role="alert" className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-3 px-5 text-center">
        <h1 className="text-xl font-bold">화면을 열지 못했어요</h1>
        <p className="break-all text-[13px] text-sub">{error.message}</p>
        <button onClick={() => location.reload()} className="mt-2 h-[54px] w-full rounded-[14px] bg-peach text-base font-bold text-peachInk">다시 열기</button>
        <button onClick={downloadBackup} className="min-h-11 text-sm text-sub">백업 파일 내보내기</button>
      </div>
    );
  }
}
