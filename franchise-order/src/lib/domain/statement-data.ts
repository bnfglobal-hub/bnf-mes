import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { dueSlots } from "./print-slots";
import { buildSheets, type StatementOrderRow, type StatementSheetData, type Party } from "./statement";

const ISSUABLE = ["PENDING", "CONFIRMED", "PICKING", "PICKED", "SHIPPED", "PARTIALLY_SHIPPED", "DELIVERED"];
const SELECT = "id, order_no, ordered_at, planned_ship_date, supply_amount, vat_amount, delivery_fee, total_amount, memo, statement_type, stores(name, biz_no, ceo_name, phone, address1, address2, delivery_zone, statement_type, brands(name, hq_name, hq_biz_no, hq_ceo_name, hq_address)), order_items(qty, unit_price, supply_amount, vat_amount, trace_no, price_pending, product_snapshot)";

export async function loadStatementSheets(by: { orderId: string } | { batchId: string } | { shipDate: string }): Promise<StatementSheetData[]> {
  const admin = createAdminClient();
  const { data: hq } = await admin.from("headquarters").select("name, biz_no, phone, address").order("created_at").limit(1).maybeSingle();
  const rows: StatementOrderRow[] = [];
  if ("batchId" in by) {
    const { data: links, error: linkError } = await admin.from("statement_batch_orders").select("order_id").eq("batch_id", by.batchId).limit(1000);
    if (linkError) throw new Error(linkError.message);
    const ids = (links ?? []).map((l) => l.order_id as string);
    for (let i = 0; i < ids.length; i += 100) {
      const { data, error } = await admin.from("orders").select(SELECT).in("id", ids.slice(i, i + 100)).in("status", ISSUABLE);
      if (error) throw new Error(error.message);
      rows.push(...((data ?? []) as unknown as StatementOrderRow[]));
    }
  } else {
    const q = admin.from("orders").select(SELECT);
    const { data, error } = await ("orderId" in by ? q.eq("id", by.orderId) : q.eq("planned_ship_date", by.shipDate).in("status", ISSUABLE.slice(1)));
    if (error) throw new Error(error.message);
    rows.push(...((data ?? []) as unknown as StatementOrderRow[]));
  }
  const supplier: Party = { name: hq?.name ?? "㈜비엔에프글로벌", bizNo: hq?.biz_no ?? null, ceoName: null, address: hq?.address ?? null, phone: hq?.phone ?? null };
  return buildSheets(rows, supplier);
}

/** 시각이 지난 출력 회차를 만든다 (여러 번 불러도 같은 회차는 한 번만 생김) */
export async function createDueBatches(now = new Date()): Promise<number> {
  const admin = createAdminClient();
  const { data: times } = await admin.from("statement_print_times").select("print_time, is_active, active_from").eq("is_active", true);
  const due = dueSlots((times ?? []).map((t) => ({ printTime: t.print_time, isActive: t.is_active, activeFrom: t.active_from })), now);
  if (due.length === 0) return 0;
  const { data: existing } = await admin.from("statement_batches").select("batch_date, slot_time").gte("batch_date", due[0].date).not("slot_time", "is", null);
  const have = new Set((existing ?? []).map((b) => `${b.batch_date} ${String(b.slot_time).slice(0, 5)}`));
  let made = 0;
  for (const d of due) {
    if (have.has(`${d.date} ${d.slot}`)) continue;
    const { data: id, error } = await admin.rpc("create_statement_batch", { p_date: d.date, p_slot: d.slot, p_cutoff: d.cutoff });
    if (error) throw new Error(error.message);
    if (id) made++;
  }
  return made;
}

export interface BatchRow {
  id: string; date: string; slot: string | null; cutoffAt: string; status: "READY" | "PRINTED" | "EMPTY";
  orderCount: number; printedAt: string | null; printedBy: string | null;
}

export async function loadBatches(limit = 30): Promise<BatchRow[]> {
  const { data, error } = await createAdminClient().from("statement_batches")
    .select("id, batch_date, slot_time, cutoff_at, status, order_count, printed_at, printer:profiles!statement_batches_printed_by_fkey(full_name)")
    .order("cutoff_at", { ascending: false }).limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []).map((b) => ({
    id: b.id, date: b.batch_date, slot: b.slot_time ? String(b.slot_time).slice(0, 5) : null, cutoffAt: b.cutoff_at, status: b.status,
    orderCount: b.order_count, printedAt: b.printed_at, printedBy: (b.printer as unknown as { full_name?: string } | null)?.full_name ?? null,
  }));
}
