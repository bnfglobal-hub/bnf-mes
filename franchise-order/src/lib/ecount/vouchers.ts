/** 이카운트 판매전표 구성 (순수 함수) — 단일 전표 / 이중전표(본사 단가 + 가맹점 수량만) */
import type { EcountOrderPayload } from "./types";

export type StatementType = "PRICED" | "QTY_ONLY";
export type VoucherKind = "SINGLE" | "HQ_PRICED" | "STORE_QTY";

export const VOUCHER_LABEL: Record<VoucherKind, string> = {
  SINGLE: "가맹점 전표(단가 있음)",
  HQ_PRICED: "이중전표 ① 본사 전표(단가 있음)",
  STORE_QTY: "이중전표 ② 가맹점 전표(수량만)",
};

export interface VoucherOrder {
  orderNo: string;
  orderedAt: string;
  storeName: string;
  storeCustomerCode: string | null;
  brandName: string | null;
  hqCustomerCode: string | null;
  statementType: StatementType;
  deliveryFee: number;
  memo: string | null;
  items: {
    name: string; itemCode: string | null; qty: number; unitPrice: number;
    supplyAmount: number; vatAmount: number; pricePending: boolean;
  }[];
}

export interface VoucherSettings {
  warehouseCode: string;
  /** 배송비를 전표에 넣을 때 쓰는 이카운트 품목코드 */
  deliveryItemCode?: string | null;
  /** 수량 전표(②)만 다른 창고로 입력할 때 — 재고가 두 번 빠지는 것을 막는 용도 */
  storeQtyWarehouseCode?: string | null;
}

export function voucherKinds(type: StatementType): VoucherKind[] {
  return type === "QTY_ONLY" ? ["HQ_PRICED", "STORE_QTY"] : ["SINGLE"];
}

export const voucherKey = (orderNo: string, kind: VoucherKind) => `SALE:${orderNo}:${kind}`;

/** 한국 날짜 YYYYMMDD (서버 시간대와 무관) */
export function kstYmd(iso: string): string {
  return new Date(new Date(iso).getTime() + 9 * 3600_000).toISOString().slice(0, 10).replace(/-/g, "");
}

export type VoucherResult =
  | { ok: true; payload: EcountOrderPayload }
  | { ok: false; hold: boolean; code: string; error: string; customerCode: string | null };

/** 전표 1건 만들기. hold=true 는 값이 정해지면 자동으로 풀리는 대기(시가 미확정) */
export function buildVoucher(order: VoucherOrder, kind: VoucherKind, s: VoucherSettings): VoucherResult {
  const toHq = kind === "HQ_PRICED";
  const withPrice = kind !== "STORE_QTY";
  const customerCode = toHq ? order.hqCustomerCode : order.storeCustomerCode;
  const fail = (code: string, error: string, hold = false): VoucherResult => ({ ok: false, hold, code, error, customerCode });

  if (!customerCode) {
    return fail("NO_CUSTOMER", toHq
      ? `브랜드(${order.brandName ?? "미지정"})에 프랜차이즈 본사 이카운트 거래처코드가 없습니다. 브랜드·본사 화면에서 넣어 주세요.`
      : `가맹점(${order.storeName})에 이카운트 거래처코드가 없습니다.`);
  }
  if (order.items.length === 0) return fail("NO_ITEMS", "주문 품목이 없습니다.");
  const noCode = order.items.find((i) => !i.itemCode);
  if (noCode) return fail("NO_ITEM_CODE", `품목(${noCode.name})에 이카운트 품목코드가 없습니다.`);

  // 본사 전표와 가맹점 수량 전표가 함께 움직이도록 두 전표 모두 단가 확정을 기다린다
  const pending = order.items.find((i) => i.pricePending);
  if (pending) return fail("PRICE_PENDING", `단가 확정 대기: ${pending.name}`, true);
  const zero = order.items.find((i) => i.unitPrice <= 0);
  if (withPrice && zero) return fail("ZERO_PRICE", `단가가 0원인 품목이 있습니다: ${zero.name}`);

  const warehouseCode = (kind === "STORE_QTY" && s.storeQtyWarehouseCode) || s.warehouseCode;
  const lines: EcountOrderPayload["lines"] = order.items.map((i) => ({
    itemCode: i.itemCode!, qty: i.qty, warehouseCode,
    unitPrice: withPrice ? i.unitPrice : 0,
    supplyAmount: withPrice ? i.supplyAmount : 0,
    vatAmount: withPrice ? i.vatAmount : 0,
  }));
  if (withPrice && order.deliveryFee > 0) {
    if (!s.deliveryItemCode) return fail("NO_DELIVERY_ITEM", "배송비가 있는 주문입니다. 이카운트 연동 화면에서 배송비 품목코드를 넣어 주세요.");
    lines.push({ itemCode: s.deliveryItemCode, qty: 1, warehouseCode, unitPrice: order.deliveryFee, supplyAmount: order.deliveryFee, vatAmount: 0 });
  }
  const memo = [toHq ? order.storeName : null, order.memo].filter(Boolean).join(" / ");
  return {
    ok: true,
    payload: {
      idempotencyKey: voucherKey(order.orderNo, kind), orderNo: order.orderNo, customerCode,
      orderDate: kstYmd(order.orderedAt), lines, memo: memo || undefined,
    },
  };
}

/** 전표 여러 건의 상태를 주문 상태 하나로 요약 */
export function summarizeStatus(statuses: string[]): string {
  for (const s of ["MANUAL_REVIEW", "FAILED", "SYNCING", "RETRYING", "QUEUED"]) if (statuses.includes(s)) return s;
  return statuses.length > 0 && statuses.every((s) => s === "SUCCESS") ? "SUCCESS" : "NOT_READY";
}

/** 이미 이카운트에 들어갔거나 들어갔을 수 있는 상태 */
export const SENT_STATUSES = ["SYNCING", "SUCCESS", "MANUAL_REVIEW"];
