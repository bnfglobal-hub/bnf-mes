import { NextResponse } from "next/server";
import { getSessionProfile } from "@/lib/auth";
import { loadSupplierLines, validRange } from "@/lib/supplier-data";
import { csvResponse } from "@/lib/csv";

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile || profile.role !== "supplier" || !profile.supplier_id) return NextResponse.json({ error: "권한이 없습니다." }, { status: 403 });
  const url = new URL(request.url);
  const { from, to } = validRange(url.searchParams.get("from") ?? undefined, url.searchParams.get("to") ?? undefined);
  const lines = await loadSupplierLines(from, to);
  return csvResponse(`supplier-orders-${from}-${to}.csv`,
    ["출고일", "주문번호", "납품처", "주소", "받는분", "연락처", "품목", "규격", "수량", "단가", "공급가", "이력번호", "출고확정"],
    lines.map((l) => [l.planned_ship_date, l.order_no, l.store_name, `${l.ship_to?.address1 ?? ""} ${l.ship_to?.address2 ?? ""}`.trim(),
      l.ship_to?.receiver ?? "", l.ship_to?.phone ?? "", l.product_name, l.spec ?? "", l.qty, Number(l.unit_price), Number(l.supply_amount),
      l.trace_no ?? "", l.supplier_shipped_at ? "확정" : "대기"]));
}
