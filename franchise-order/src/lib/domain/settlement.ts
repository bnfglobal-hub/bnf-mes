/** 정산·미수금 계산 (순수 함수) */

/** 청구 대상 주문 상태: 실제로 출고된 주문만 청구한다 */
export const BILLABLE_STATUSES = ["SHIPPED", "PARTIALLY_SHIPPED", "DELIVERED"] as const;

export interface BillRow { storeId: string; date: string; amount: number }
export interface PayRow { storeId: string; date: string; amount: number }

export interface StoreBalance {
  storeId: string;
  carriedOver: number; // 전월 이월 미수금 (from 이전 누적 청구 − 누적 입금)
  billed: number;      // 기간 청구
  paid: number;        // 기간 입금
  outstanding: number; // 기간 말 미수금
}

export function monthRange(month: string): { from: string; to: string } {
  if (!/^\d{4}-\d{2}$/.test(month)) throw new Error("월 형식은 YYYY-MM 입니다.");
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
}

export function computeBalances(storeIds: string[], bills: BillRow[], pays: PayRow[], from: string, to: string): StoreBalance[] {
  const map = new Map<string, StoreBalance>(storeIds.map((id) => [id, { storeId: id, carriedOver: 0, billed: 0, paid: 0, outstanding: 0 }]));
  const get = (id: string) => {
    let b = map.get(id);
    if (!b) { b = { storeId: id, carriedOver: 0, billed: 0, paid: 0, outstanding: 0 }; map.set(id, b); }
    return b;
  };
  for (const r of bills) {
    if (r.date > to) continue;
    const b = get(r.storeId);
    if (r.date < from) b.carriedOver += r.amount; else b.billed += r.amount;
  }
  for (const r of pays) {
    if (r.date > to) continue;
    const b = get(r.storeId);
    if (r.date < from) b.carriedOver -= r.amount; else b.paid += r.amount;
  }
  for (const b of map.values()) b.outstanding = b.carriedOver + b.billed - b.paid;
  return [...map.values()];
}
