import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { groupByRoute, type RouteOrder } from "@/lib/domain/routes";
import { loadDoorPasswords } from "@/lib/domain/address-data";

export const ROUTE_STATUSES = ["CONFIRMED", "PICKING", "PICKED", "SHIPPED", "PARTIALLY_SHIPPED", "DELIVERED"];

export async function loadRoutes(date: string) {
  const admin = createAdminClient();
  const { data } = await admin.from("orders")
    .select("id, order_no, total_amount, memo, ship_to, store_id, address_id, stores(name, phone, address1, address2, delivery_zone, delivery_note), order_items(qty, product_snapshot)")
    .eq("planned_ship_date", date).in("status", ROUTE_STATUSES);
  const doors = await loadDoorPasswords(data ?? []);
  const orders: (RouteOrder & { items: { name: string; qty: number; unit: string }[] })[] = (data ?? []).map((o) => {
    const s = o.stores as { name?: string; phone?: string; address1?: string; address2?: string; delivery_zone?: string; delivery_note?: string } | null;
    const ship = o.ship_to as { address1?: string; address2?: string; phone?: string; delivery_note?: string } | null;
    const items = (o.order_items as { qty: number; product_snapshot: { name: string; order_unit?: string } }[])
      .map((i) => ({ name: i.product_snapshot.name, qty: i.qty, unit: i.product_snapshot.order_unit ?? "" }));
    const note = [ship?.delivery_note ?? s?.delivery_note, o.memo].filter(Boolean).join(" / ");
    return {
      id: o.id, orderNo: o.order_no, storeName: s?.name ?? "", zone: s?.delivery_zone ?? null,
      address: `${ship?.address1 ?? s?.address1 ?? ""} ${ship?.address2 ?? s?.address2 ?? ""}`.trim(),
      phone: ship?.phone ?? s?.phone ?? "", memo: note || null, door: doors.get(o.id) ?? null, total: Number(o.total_amount),
      itemCount: items.length, boxCount: items.reduce((a, i) => a + i.qty, 0), items,
    };
  });
  return groupByRoute(orders);
}
