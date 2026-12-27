import { APP_VERSION } from "../lib/version";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { resetPassword, signIn, useSync } from "../lib/syncState";
import { Gap, useReveal } from "../ui/useReveal";

const field = "h-12 rounded-[10px] border border-[#D9D4C9] bg-white px-3 text-base outline-none focus:border-lavStrong";

/** 앱을 열면 가장 먼저 보이는 로그인 화면 (로그인해야 들어갈 수 있어요)
 *  계정은 Firebase 콘솔에서 만들어요. 앱에서는 가입을 받지 않아요 */
export default function Login() {
  const sync = useSync();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setText] = useState("");
  // 오류 · 안내 문구가 키보드에 가리지 않게 (v1.20.114)
  const note = useReveal<HTMLParagraphElement>();
  const setMsg = (t: string) => { setText(t); if (t) note.show(); };

  const submit = async () => {
    if (!email.trim() || !password) { setMsg("이메일과 비밀번호를 입력해 주세요"); return; }
    setBusy(true);
    setMsg("");
    const err = await signIn(email, password).catch(() => "로그인 기능을 불러오지 못했어요. 인터넷 연결을 확인해 주세요");
    setBusy(false);
    if (err) setMsg(err);
    // 잘 되면 App이 알아서 오늘 화면으로 넘어가요
  };

  const forgot = async () => {
    if (!email.trim()) { setMsg("위에 이메일을 먼저 입력해 주세요"); return; }
    setMsg(await resetPassword(email).catch(() => "메일을 보내지 못했어요. 인터넷 연결을 확인해 주세요"));
  };

  const shown = msg || (sync.status === "error" ? sync.error ?? "" : "");

  return (
    <div data-scroll="page">
    <div className="safe-top safe-bottom mx-auto flex min-h-screen max-w-md flex-col gap-3 px-5">
      <div className="flex flex-col items-center gap-2 pb-4 pt-14 text-center">
        <img src="./icon-192.png" alt="" className="h-16 w-16 rounded-[18px]" />
        <h1 className="text-[28px] font-bold tracking-tight">하루살이</h1>
        <p className="text-sm text-sub">오늘 하루가 마지막인 것처럼, 모든 순간을 알차게</p>
      </div>

      <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          이메일
          <input className={field} type="email" inputMode="email" autoComplete="username" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          비밀번호
          <input className={field} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {shown && <p ref={note.ref} role="status" className="rounded-[10px] bg-cream px-3 py-2.5 text-sm text-peachInk">{shown}</p>}
        <button type="submit" disabled={busy} className="mt-1 h-[54px] rounded-[14px] bg-peach text-base font-bold text-peachInk disabled:opacity-50">
          {busy ? "로그인하는 중…" : "로그인"}
        </button>
      </form>
      <button onClick={forgot} className="min-h-11 text-sm text-sub underline underline-offset-2">비밀번호를 잊었어요</button>

      <p className="mt-auto pb-2 text-center text-xs leading-relaxed text-sub">
        한 번 로그인하면 계속 유지돼요. 폰과 노트북 기록이 같이 맞춰지고,<br />
        이 기기에 이미 적어둔 기록도 그대로 올라가요.
      </p>
    </div>
    <Gap />
    </div>
  );
}

/**
 * 첫 로딩 화면 (v0.7.33, 부자와 같은 방식). 모양 · 스타일은 index.html에 있어요 (React가 뜨기 전부터 같은 화면이 보이게)
 * done이 되면 스르륵 사라지고, 다 사라지면 화면에서 빠져요. updating이면 부제목만 "업데이트 중이에요" (v1.20.113)
 */
export function Splash({ done = false, updating = false }: { done?: boolean; updating?: boolean }) {
  const [gone, setGone] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // 사라지는 동안엔 문구를 바꾸지 않아요
  const shown = useRef(updating);
  if (!done) shown.current = updating;
  // index.html 화면에서 넘어올 때 · 새로고침할 때 움직임이 처음부터 다시 시작하지 않게 실제 시각에 맞춰요 (index.html과 같은 식)
  useLayoutEffect(() => {
    box.current?.getAnimations?.({ subtree: true }).forEach((a) => { if (a instanceof CSSAnimation) a.startTime = -(performance.timeOrigin % 9000) - 9000; });
  }, [gone]);
  useEffect(() => {
    if (!done) { setGone(false); return; }
    const t = window.setTimeout(() => setGone(true), 400);
    return () => window.clearTimeout(t);
  }, [done]);
  if (gone) return null;
  return (
    <div ref={box} className={`splash${done ? " is-done" : ""}`} role="status" aria-label={shown.current ? "업데이트 중" : "불러오는 중"} aria-hidden={done}>
      <img className="splash-icon" src="./icon-192.png" alt="" />
      <div className="splash-title">하루살이</div>
      <div className="splash-sub">{shown.current ? "업데이트 중이에요" : "오늘 하루가 마지막인 것처럼, 모든 순간을 알차게"}</div>
      <div className="splash-dots" aria-hidden="true"><i /><i /><i /></div>
      <div className="splash-ver">{APP_VERSION}</div>
    </div>
  );
}
