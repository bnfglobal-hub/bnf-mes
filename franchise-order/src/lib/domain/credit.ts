/** 선입금·외상 한도 계산 (순수 함수) */

export type PaymentMode = "POSTPAID" | "PREPAID";

/** 아직 청구(출고) 전이지만 이미 잡힌 주문 — 한도 계산에 포함 */
export const OPEN_ORDER_STATUSES = ["PENDING", "CONFIRMED", "PICKING", "PICKED", "CANCEL_REQUESTED"] as const;

export interface CreditInput {
  mode: PaymentMode;
  creditLimit: number | null; // 후불 외상 한도 (null = 무제한)
  outstanding: number;        // 누적 청구 − 누적 입금 (음수면 선입금 잔액)
  openAmount: number;         // 출고 전 주문 합계
}

export interface CreditStatus {
  mode: PaymentMode;
  /** 지금 더 주문할 수 있는 금액 (null = 제한 없음) */
  available: number | null;
  /** 선입금 잔액 (선불일 때) */
  prepaidBalance: number;
  outstanding: number;
  openAmount: number;
  creditLimit: number | null;
}

export function computeCredit(input: CreditInput): CreditStatus {
  const committed = input.outstanding + input.openAmount;
  let available: number | null;
  if (input.mode === "PREPAID") available = Math.max(0, -committed);
  else available = input.creditLimit == null ? null : Math.max(0, input.creditLimit - committed);
  return {
    mode: input.mode,
    available,
    prepaidBalance: Math.max(0, -input.outstanding),
    outstanding: input.outstanding,
    openAmount: input.openAmount,
    creditLimit: input.creditLimit,
  };
}

export function checkCredit(status: CreditStatus, orderTotal: number): { ok: true } | { ok: false; message: string } {
  if (status.available == null || orderTotal <= status.available) return { ok: true };
  const short = orderTotal - status.available;
  return status.mode === "PREPAID"
    ? { ok: false, message: `선입금 잔액이 부족합니다. ${short.toLocaleString()}원을 더 입금해 주세요.` }
    : { ok: false, message: `외상 한도를 ${short.toLocaleString()}원 초과합니다. 미수금을 입금하거나 본사에 문의해 주세요.` };
}
