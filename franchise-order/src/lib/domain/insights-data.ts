import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { BILLABLE_STATUSES, monthRange } from "./settlement";
import { computeInsights, daysOfMonth, type InsightLine, type Insights } from "./insights";

export async function loadInsights(month: string): Promise<Insights> {
  const { from, to } = monthRange(month);
  const admin = createAdminClient();
  const { data: orders } = await admin.from("orders")
    .select("id, store_id, planned_ship_date, stores(name), order_items(product_id, qty, shipped_qty, supply_amount, cost_price, product_snapshot)")
    .in("status", [...BILLABLE_STATUSES]).gte("planned_ship_date", from).lte("planned_ship_date", to).limit(5000);

  // 주문 시점 원가가 없으면 현재 상품 원가로 보충
  const missing = new Set<string>();
  for (const o of orders ?? []) for (const it of o.order_items ?? []) if (it.cost_price == null) missing.add(it.product_id);
  const costNow = new Map<string, number>();
  if (missing.size) {
    const { data: ps } = await admin.from("products").select("id, cost_price").in("id", [...missing]).not("cost_price", "is", null);
    for (const p of ps ?? []) costNow.set(p.id, Number(p.cost_price));
  }

  const lines: InsightLine[] = [];
  for (const o of orders ?? []) {
    const storeName = (o.stores as unknown as { name: string } | null)?.name ?? "-";
    for (const it of o.order_items ?? []) {
      const unitCost = it.cost_price != null ? Number(it.cost_price) : costNow.get(it.product_id) ?? null;
      const qty = Number(it.qty);
      lines.push({
        orderId: o.id, storeId: o.store_id, storeName, date: o.planned_ship_date ?? from,
        productId: it.product_id, productName: (it.product_snapshot as { name?: string })?.name ?? "-",
        qty, supply: Number(it.supply_amount), cost: unitCost != null ? unitCost * qty : null,
      });
    }
  }
  return computeInsights(lines, daysOfMonth(month));
}
