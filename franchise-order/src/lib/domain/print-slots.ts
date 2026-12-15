/** 거래명세서 출력 회차 계산 (순수 함수) */
export interface PrintTime { printTime: string; isActive: boolean; activeFrom: string }
export interface DueSlot { date: string; slot: string; cutoff: string }

const kstDate = (ms: number) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);

/**
 * 지금까지 지났어야 할 회차(오늘 + 지난 3일).
 * 크론 없이 '관리자 화면이 열려 있을 때' 만들기 때문에, 밤이나 주말에 지나간 회차도 다음에 열 때 만들어진다.
 * 출력 시간을 새로 켠 시각(activeFrom) 이전의 회차는 만들지 않는다.
 */
export function dueSlots(times: PrintTime[], now: Date): DueSlot[] {
  const out: DueSlot[] = [];
  for (let back = 3; back >= 0; back--) {
    const date = kstDate(now.getTime() - back * 86400_000);
    for (const t of times) {
      if (!t.isActive) continue;
      const slot = t.printTime.slice(0, 5);
      const cutoff = new Date(`${date}T${slot}:00+09:00`);
      if (cutoff > now || cutoff < new Date(t.activeFrom)) continue;
      out.push({ date, slot, cutoff: cutoff.toISOString() });
    }
  }
  return out.sort((a, b) => a.cutoff.localeCompare(b.cutoff));
}
