import { Card } from "../ui/parts";

export default function Schedule() {
  return (
    <div className="flex flex-col gap-3.5 pt-6">
      <h1 className="text-[26px] font-bold tracking-tight">일정</h1>
      <Card className="flex flex-col gap-2 p-5 text-sm leading-relaxed">
        <div className="font-bold">다음 버전에서 열려요</div>
        <div className="text-sub">종일 일정은 날짜 위에 띠로, 시간 일정은 타임라인에 미리 자리를 잡아둘 거예요. 알림은 밤 10시 내일 브리핑과 10분 전에 와요.</div>
      </Card>
    </div>
  );
}
