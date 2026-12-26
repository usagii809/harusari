// 새 버전을 받는 동안 화면 가운데에 알려요 (v1.20.109). 곧 새로고침되니까 그동안 다른 걸 못 누르게 덮어요
import { useEffect, useState } from "react";
import { UPDATING } from "../lib/version";

export function Updating() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const show = () => setOn(true);
    window.addEventListener(UPDATING, show);
    return () => window.removeEventListener(UPDATING, show);
  }, []);
  if (!on) return null;
  return (
    <div className="fixed inset-0 z-[110] flex touch-none items-center justify-center bg-black/30" role="status">
      <div className="flex flex-col items-center gap-3 rounded-2xl bg-white px-9 py-6 shadow-lg">
        {/* 점 세 개는 첫 로딩 화면 것 그대로 (index.html) */}
        <div className="splash-dots" aria-hidden="true"><i /><i /><i /></div>
        <p className="text-base font-bold">업데이트 중이에요</p>
      </div>
    </div>
  );
}
