import Link from "next/link";
import { requireFranchise } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { canSeePrices } from "@/lib/domain/visibility-data";
import { formatDateTime, formatNumber } from "@/lib/utils";
import { ORDER_STATUS_LABEL, ORDER_STATUS_COLOR } from "@/lib/constants";
import { Badge } from "@/components/ui/badge";
import { EmptyIllustration } from "@/components/ui/empty-illustration";

export const dynamic = "force-dynamic";

export default async function OrdersPage() {
  const profile = await requireFranchise();
  const admin = createAdminClient();
  const { data: orders } = await admin
    .from("orders")
    .select("id, order_no, status, total_amount, ordered_at, planned_ship_date, statement_type, order_items(id, product_snapshot)")
    .eq("store_id", profile.store_id)
    .neq("status", "DRAFT")
    .order("ordered_at", { ascending: false })
    .limit(100);

  const showPrice = await canSeePrices(profile.store_id);
  const amount = (o: { total_amount: unknown; statement_type: string | null }) =>
    showPrice && o.statement_type !== "QTY_ONLY" ? `${formatNumber(Number(o.total_amount))}원` : null;
  const names = (o: { order_items: { product_snapshot: unknown }[] }) => {
    const first = (o.order_items[0]?.product_snapshot as { name?: string } | undefined)?.name;
    return first ? `${first}${o.order_items.length > 1 ? ` 외 ${o.order_items.length - 1}개` : ""}` : "-";
  };

  return (
    <main className="px-4 pt-2 lg:pt-4">
      <h1 className="text-lg font-bold lg:text-2xl">주문내역</h1>
      {(orders ?? []).length === 0 ? (
        <div className="flex flex-col items-center py-24 text-gray-400">
          <EmptyIllustration kind="orders" />
          <p className="mt-3 text-sm">주문 내역이 없습니다.</p>
        </div>
      ) : (
        <>
        {/* PC: 표 */}
        <div className="mt-4 hidden overflow-hidden rounded-2xl border border-border bg-surface lg:block">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-border bg-gray-50 text-left text-xs text-muted">
              <th className="px-4 py-3">주문번호</th><th className="px-4 py-3">주문일시</th><th className="px-4 py-3">품목</th><th className="px-4 py-3">출고예정</th>
              {showPrice && <th className="px-4 py-3 text-right">금액</th>}<th className="px-4 py-3">상태</th>
            </tr></thead>
            <tbody>
              {(orders ?? []).map((o) => (
                <tr key={o.id} className="border-b border-gray-50 last:border-0 hover:bg-gray-50">
                  <td className="px-4 py-3"><Link href={`/app/orders/${o.id}`} className="font-bold text-primary hover:underline">{o.order_no}</Link></td>
                  <td className="px-4 py-3 tabular-nums">{formatDateTime(o.ordered_at)}</td>
                  <td className="max-w-72 truncate px-4 py-3">{names(o)}</td>
                  <td className="px-4 py-3 tabular-nums">{o.planned_ship_date ?? "-"}</td>
                  {showPrice && <td className="px-4 py-3 text-right font-bold tabular-nums">{amount(o) ?? "-"}</td>}
                  <td className="px-4 py-3"><Badge className={ORDER_STATUS_COLOR[o.status]}>{ORDER_STATUS_LABEL[o.status]}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="mt-3 space-y-2 pb-4 lg:hidden">
          {(orders ?? []).map((o) => (
            <li key={o.id}>
              <Link href={`/app/orders/${o.id}`} className="block rounded-2xl border border-border bg-surface p-4 active:bg-gray-50">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-bold">{o.order_no}</p>
                  <Badge className={ORDER_STATUS_COLOR[o.status]}>{ORDER_STATUS_LABEL[o.status]}</Badge>
                </div>
                <p className="mt-1 text-xs text-muted">
                  {formatDateTime(o.ordered_at)} · {o.order_items.length}개 품목
                  {o.planned_ship_date ? ` · 출고예정 ${o.planned_ship_date}` : ""}
                </p>
                <p className="mt-1.5 truncate text-sm">{names(o)}</p>
                {amount(o) && <p className="mt-1 text-[15px] font-bold">{amount(o)}</p>}
              </Link>
            </li>
          ))}
        </ul>
        </>
      )}
    </main>
  );
}
