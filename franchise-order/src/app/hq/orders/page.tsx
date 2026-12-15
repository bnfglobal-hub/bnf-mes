import Link from "next/link";
import { requireBrandHq } from "@/lib/auth";
import { hqClient, monthBounds, validMonth, HQ_VISIBLE_STATUSES } from "@/lib/hq-data";
import { ORDER_STATUS_LABEL, ORDER_STATUS_COLOR } from "@/lib/constants";
import { formatNumber, formatDate, formatDateTime } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default async function HqOrdersPage({ searchParams }: { searchParams: Promise<{ month?: string; store?: string; status?: string }> }) {
  await requireBrandHq();
  const sp = await searchParams;
  const month = validMonth(sp.month, formatDate(new Date()).slice(0, 7));
  const { fromTs, toTs } = monthBounds(month);
  const supabase = await hqClient();

  let q = supabase.from("orders")
    .select("id, order_no, ordered_at, planned_ship_date, status, supply_amount, total_amount, stores(name)")
    .gte("ordered_at", fromTs).lt("ordered_at", toTs).in("status", HQ_VISIBLE_STATUSES)
    .order("ordered_at", { ascending: false }).limit(1000);
  if (sp.store && /^[0-9a-f-]{36}$/.test(sp.store)) q = q.eq("store_id", sp.store);
  if (sp.status && HQ_VISIBLE_STATUSES.includes(sp.status)) q = q.eq("status", sp.status);
  const [{ data: orders }, { data: stores }] = await Promise.all([q, supabase.from("stores").select("id, name").order("name")]);
  const qs = new URLSearchParams({ month, ...(sp.store ? { store: sp.store } : {}), ...(sp.status ? { status: sp.status } : {}) }).toString();

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold">거래내역</h1>
        <div className="flex flex-wrap items-center gap-2">
          <form method="get" className="flex flex-wrap items-center gap-2">
            <input type="month" name="month" defaultValue={month} className="h-10 rounded-lg border border-border bg-surface px-2 text-sm" />
            <select name="store" defaultValue={sp.store ?? ""} className="h-10 rounded-lg border border-border bg-surface px-2 text-sm">
              <option value="">전체 가맹점</option>
              {(stores ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <select name="status" defaultValue={sp.status ?? ""} className="h-10 rounded-lg border border-border bg-surface px-2 text-sm">
              <option value="">전체 상태</option>
              {HQ_VISIBLE_STATUSES.map((s) => <option key={s} value={s}>{ORDER_STATUS_LABEL[s] ?? s}</option>)}
            </select>
            <button className="h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-white">조회</button>
          </form>
          <Link prefetch={false} href={`/hq/orders/export?${qs}`} className="flex h-10 items-center rounded-lg border border-border bg-surface px-3 text-sm font-semibold">엑셀(CSV)</Link>
        </div>
      </div>

      <Card className="mt-4">
        <CardContent className="overflow-x-auto pt-4">
          <table className="w-full min-w-[720px] text-sm">
            <thead><tr className="border-b border-border text-left text-xs text-muted">
              <th className="py-2 pr-3">주문번호</th><th className="py-2 pr-3">가맹점</th><th className="py-2 pr-3">주문일시</th>
              <th className="py-2 pr-3">출고예정</th><th className="py-2 pr-3">상태</th><th className="py-2 pr-3 text-right">공급가액</th><th className="py-2 text-right">합계</th>
            </tr></thead>
            <tbody>
              {(orders ?? []).map((o) => (
                <tr key={o.id} className="border-b border-gray-50">
                  <td className="py-2 pr-3"><Link href={`/hq/orders/${o.id}`} className="font-semibold text-primary hover:underline">{o.order_no}</Link></td>
                  <td className="py-2 pr-3">{(o.stores as { name?: string } | null)?.name}</td>
                  <td className="py-2 pr-3 text-gray-600">{formatDateTime(o.ordered_at)}</td>
                  <td className="py-2 pr-3 text-gray-600">{o.planned_ship_date ?? "-"}</td>
                  <td className="py-2 pr-3"><Badge className={ORDER_STATUS_COLOR[o.status]}>{ORDER_STATUS_LABEL[o.status] ?? o.status}</Badge></td>
                  <td className="py-2 pr-3 text-right tabular-nums">{formatNumber(Number(o.supply_amount))}</td>
                  <td className="py-2 text-right font-semibold tabular-nums">{formatNumber(Number(o.total_amount))}</td>
                </tr>
              ))}
              {(orders ?? []).length === 0 && <tr><td colSpan={7} className="py-8 text-center text-gray-400">해당 조건의 거래가 없습니다.</td></tr>}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
