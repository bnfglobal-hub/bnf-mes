import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { BILLABLE_STATUSES, computeBalances, monthRange, type StoreBalance } from "@/lib/domain/settlement";

export interface SettlementRow extends StoreBalance {
  storeName: string;
  storeCode: string;
  ecountCode: string | null;
  paymentTerms: string | null;
}

/** 월 정산 데이터 로드: 해당 월 말일까지의 청구·입금을 모두 읽어 이월/당월/미수를 계산 */
export async function loadSettlement(month: string): Promise<{ rows: SettlementRow[]; from: string; to: string }> {
  const { from, to } = monthRange(month);
  const admin = createAdminClient();
  const [{ data: stores }, { data: orders }, { data: pays }] = await Promise.all([
    admin.from("stores").select("id, name, store_code, ecount_customer_code, payment_terms").eq("is_active", true).order("name"),
    admin.from("orders").select("store_id, planned_ship_date, total_amount")
      .in("status", [...BILLABLE_STATUSES]).lte("planned_ship_date", to).limit(100000),
    admin.from("store_payments").select("store_id, paid_on, amount").lte("paid_on", to).limit(100000),
  ]);
  const balances = computeBalances(
    (stores ?? []).map((s) => s.id),
    (orders ?? []).filter((o) => o.planned_ship_date).map((o) => ({ storeId: o.store_id, date: o.planned_ship_date as string, amount: Number(o.total_amount) })),
    (pays ?? []).map((p) => ({ storeId: p.store_id, date: p.paid_on, amount: Number(p.amount) })),
    from, to,
  );
  const byId = new Map((stores ?? []).map((s) => [s.id, s]));
  const rows = balances
    .filter((b) => byId.has(b.storeId))
    .map((b) => {
      const s = byId.get(b.storeId)!;
      return { ...b, storeName: s.name, storeCode: s.store_code, ecountCode: s.ecount_customer_code, paymentTerms: s.payment_terms };
    });
  return { rows, from, to };
}
