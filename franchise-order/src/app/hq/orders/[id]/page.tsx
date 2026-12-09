import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { requireBrandHq } from "@/lib/auth";
import { hqClient } from "@/lib/hq-data";
import { ORDER_STATUS_LABEL, ORDER_STATUS_COLOR } from "@/lib/constants";
import { formatNumber, formatDateTime } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const dynamic = "force-dynamic";

type Item = { id: string; qty: number; shipped_qty: number; unit_price: number; supply_amount: number; vat_amount: number; product_snapshot: { name: string; spec?: string; order_unit?: string } };

export default async function HqOrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireBrandHq();
  const { id } = await params;
  const supabase = await hqClient();
  // RLS: 다른 브랜드 주문이면 결과가 비어 404가 된다
  const { data: o } = await supabase.from("orders")
    .select("id, order_no, ordered_at, planned_ship_date, status, supply_amount, vat_amount, delivery_fee, total_amount, memo, stores(name, store_code), order_items(id, qty, shipped_qty, unit_price, supply_amount, vat_amount, product_snapshot)")
    .eq("id", id).maybeSingle();
  if (!o) notFound();
  const items = o.order_items as Item[];

  return (
    <div className="max-w-4xl">
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/hq/orders" className="rounded-full p-1.5 hover:bg-gray-100" aria-label="뒤로"><ChevronLeft size={20} /></Link>
        <h1 className="text-xl font-bold">{o.order_no}</h1>
        <Badge className={ORDER_STATUS_COLOR[o.status]}>{ORDER_STATUS_LABEL[o.status] ?? o.status}</Badge>
      </div>
      <Card className="mt-4">
        <CardContent className="grid gap-2 pt-4 text-sm sm:grid-cols-3">
          <div><span className="text-muted">가맹점</span><p className="font-semibold">{(o.stores as { name?: string } | null)?.name}</p></div>
          <div><span className="text-muted">주문일시</span><p>{formatDateTime(o.ordered_at)}</p></div>
          <div><span className="text-muted">출고예정일</span><p>{o.planned_ship_date ?? "-"}</p></div>
        </CardContent>
      </Card>
      <Card className="mt-4">
        <CardHeader><CardTitle>품목</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead><tr className="border-b border-border text-left text-xs text-muted">
              <th className="py-2 pr-3">품목</th><th className="py-2 pr-3">규격</th><th className="py-2 pr-3 text-right">주문</th>
              <th className="py-2 pr-3 text-right">출고</th><th className="py-2 pr-3 text-right">단가</th><th className="py-2 text-right">공급가액</th>
            </tr></thead>
            <tbody>
              {items.map((it) => (
                <tr key={it.id} className="border-b border-gray-50">
                  <td className="py-2 pr-3 font-medium">{it.product_snapshot.name}</td>
                  <td className="py-2 pr-3 text-gray-600">{it.product_snapshot.spec ?? ""}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{formatNumber(it.qty)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{formatNumber(it.shipped_qty)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{formatNumber(Number(it.unit_price))}</td>
                  <td className="py-2 text-right tabular-nums">{formatNumber(Number(it.supply_amount))}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-3 space-y-1 text-right text-sm">
            <p>공급가액 {formatNumber(Number(o.supply_amount))}원 · 세액 {formatNumber(Number(o.vat_amount))}원{Number(o.delivery_fee) > 0 ? ` · 배송비 ${formatNumber(Number(o.delivery_fee))}원` : ""}</p>
            <p className="text-base font-bold">합계 {formatNumber(Number(o.total_amount))}원</p>
          </div>
          {o.memo && <p className="mt-3 rounded-lg bg-gray-50 px-3 py-2 text-sm">요청사항: {o.memo}</p>}
        </CardContent>
      </Card>
      <p className="mt-3 text-xs text-muted">열람 전용 화면입니다. 주문 변경은 가맹점 또는 물류사에 요청해 주세요.</p>
    </div>
  );
}
