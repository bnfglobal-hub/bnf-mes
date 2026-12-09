import { NextResponse } from "next/server";
import { getSessionProfile } from "@/lib/auth";
import { hqClient, monthBounds, validMonth, HQ_VISIBLE_STATUSES } from "@/lib/hq-data";
import { ORDER_STATUS_LABEL } from "@/lib/constants";
import { csvResponse } from "@/lib/csv";

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile || profile.role !== "brand_hq" || !profile.brand_id) {
    return NextResponse.json({ error: "권한이 없습니다." }, { status: 403 });
  }
  const p = new URL(request.url).searchParams;
  const month = validMonth(p.get("month") ?? undefined, new Date().toISOString().slice(0, 7));
  const { fromTs, toTs } = monthBounds(month);
  const supabase = await hqClient();
  let q = supabase.from("orders")
    .select("order_no, ordered_at, planned_ship_date, status, total_amount, stores(name, store_code), order_items(qty, shipped_qty, unit_price, supply_amount, vat_amount, product_snapshot)")
    .gte("ordered_at", fromTs).lt("ordered_at", toTs).in("status", HQ_VISIBLE_STATUSES)
    .order("ordered_at", { ascending: false }).limit(5000);
  const store = p.get("store"); const status = p.get("status");
  if (store && /^[0-9a-f-]{36}$/.test(store)) q = q.eq("store_id", store);
  if (status && HQ_VISIBLE_STATUSES.includes(status)) q = q.eq("status", status);
  const { data } = await q;
  const rows: unknown[][] = [];
  for (const o of data ?? []) {
    const s = o.stores as { name?: string; store_code?: string } | null;
    for (const it of (o.order_items as { qty: number; shipped_qty: number; unit_price: number; supply_amount: number; vat_amount: number; product_snapshot: { name?: string; spec?: string } }[]) ?? []) {
      rows.push([o.order_no, s?.name, s?.store_code, String(o.ordered_at).slice(0, 16).replace("T", " "), o.planned_ship_date ?? "",
        ORDER_STATUS_LABEL[o.status] ?? o.status, it.product_snapshot?.name ?? "", it.product_snapshot?.spec ?? "", it.qty, it.shipped_qty,
        it.unit_price, it.supply_amount, it.vat_amount, o.total_amount]);
    }
  }
  return csvResponse(`hq-orders-${month}.csv`,
    ["주문번호", "가맹점", "고객코드", "주문일시", "출고예정일", "상태", "품목", "규격", "주문수량", "출고수량", "단가", "공급가액", "세액", "주문합계"], rows);
}
