import { useState } from "react";
import { resetPassword, signIn } from "../lib/syncState";
import { Sheet } from "../ui/parts";

const field = "h-12 rounded-[10px] border border-[#D9D4C9] bg-white px-3 text-base outline-none focus:border-lavStrong";

/** 로그인 (계정은 Firebase 콘솔에서 만들어요. 앱에서는 가입을 안 받아요) */
export default function Login({ onClose }: { onClose: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const submit = async () => {
    if (!email.trim() || !password) { setMsg("이메일이랑 비밀번호를 적어줘"); return; }
    setBusy(true);
    setMsg("");
    const err = await signIn(email, password).catch(() => "동기화 기능을 못 불러왔어. 인터넷을 확인해줘");
    setBusy(false);
    if (err) setMsg(err);
    else onClose();
  };

  const forgot = async () => {
    if (!email.trim()) { setMsg("위에 이메일을 먼저 적어줘"); return; }
    setMsg(await resetPassword(email).catch(() => "메일을 못 보냈어. 인터넷을 확인해줘"));
  };

  return (
    <Sheet title="로그인" onClose={onClose}>
      <h1 className="text-[26px] font-bold tracking-tight">로그인</h1>
      <p className="text-sm leading-relaxed text-sub">
        로그인하면 폰이랑 노트북 기록이 같이 맞춰져. 한 번 들어오면 로그인이 계속 유지돼.
        지금 이 기기에 있는 기록도 그대로 올라가.
      </p>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => { e.preventDefault(); void submit(); }}
      >
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          이메일
          <input className={field} type="email" inputMode="email" autoComplete="username" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          비밀번호
          <input className={field} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {msg && <p role="status" className="rounded-[10px] bg-cream px-3 py-2.5 text-sm text-peachInk">{msg}</p>}
        <button type="submit" disabled={busy} className="mt-1 h-[54px] rounded-[14px] bg-peach text-base font-bold text-peachInk disabled:opacity-50">
          {busy ? "들어가는 중…" : "로그인"}
        </button>
      </form>
      <button onClick={forgot} className="min-h-11 text-sm text-sub underline underline-offset-2">비밀번호를 잊었어</button>
    </Sheet>
  );
}
