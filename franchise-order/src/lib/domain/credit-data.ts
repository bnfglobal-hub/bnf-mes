import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { BILLABLE_STATUSES } from "./settlement";
import { computeCredit, OPEN_ORDER_STATUSES, type CreditStatus, type PaymentMode } from "./credit";

/** 가맹점의 선입금 잔액 / 외상 한도 현황 (excludeOrderId: 수정 중인 주문은 open 합계에서 뺀다) */
export async function loadCreditStatus(storeId: string, excludeOrderId?: string): Promise<CreditStatus> {
  const admin = createAdminClient();
  const [{ data: store }, { data: billed }, { data: open }, { data: pays }] = await Promise.all([
    admin.from("stores").select("payment_mode, credit_limit").eq("id", storeId).single(),
    admin.from("orders").select("total_amount").eq("store_id", storeId).in("status", [...BILLABLE_STATUSES]),
    admin.from("orders").select("id, total_amount").eq("store_id", storeId).in("status", [...OPEN_ORDER_STATUSES]),
    admin.from("store_payments").select("amount").eq("store_id", storeId),
  ]);
  const sum = (rows: { total_amount?: unknown; amount?: unknown }[] | null, key: "total_amount" | "amount") =>
    (rows ?? []).reduce((s, r) => s + Number(r[key] ?? 0), 0);
  return computeCredit({
    mode: ((store?.payment_mode as PaymentMode) ?? "POSTPAID"),
    creditLimit: store?.credit_limit != null ? Number(store.credit_limit) : null,
    outstanding: sum(billed, "total_amount") - sum(pays, "amount"),
    openAmount: sum((open ?? []).filter((o) => o.id !== excludeOrderId), "total_amount"),
  });
}
