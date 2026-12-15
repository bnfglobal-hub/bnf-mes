import Link from "next/link";
import { requireRole, ADMIN_ROLES } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadSettlement } from "@/lib/domain/settlement-data";
import { formatNumber, formatDate } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PaymentForm, DeletePaymentButton } from "@/components/admin/payment-controls";

export const dynamic = "force-dynamic";

export default async function SettlementPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  await requireRole(ADMIN_ROLES);
  const sp = await searchParams;
  const today = formatDate(new Date());
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : today.slice(0, 7);
  const { rows, from, to } = await loadSettlement(month);
  const admin = createAdminClient();
  const { data: payments } = await admin.from("store_payments")
    .select("id, paid_on, amount, method, memo, stores(name)")
    .gte("paid_on", from).lte("paid_on", to).order("paid_on", { ascending: false }).limit(500);

  const sum = rows.reduce((a, r) => ({ carried: a.carried + r.carriedOver, billed: a.billed + r.billed, paid: a.paid + r.paid, out: a.out + r.outstanding }), { carried: 0, billed: 0, paid: 0, out: 0 });
  const sorted = [...rows].sort((a, b) => b.outstanding - a.outstanding);

  return (
    <div className="max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold">정산·미수금</h1>
        <div className="flex items-center gap-2">
          <form method="get" className="flex items-center gap-2">
            <input type="month" name="month" defaultValue={month} className="h-10 rounded-lg border border-border bg-surface px-2 text-sm" />
            <button className="h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-white">조회</button>
          </form>
          <Link prefetch={false} href={`/admin/settlement/export?month=${month}`} className="flex h-10 items-center rounded-lg border border-border bg-surface px-3 text-sm font-semibold">엑셀(CSV)</Link>
          <Link href={`/admin/settlement/tax-invoice?month=${month}`} className="flex h-10 items-center rounded-lg border border-border bg-surface px-3 text-sm font-semibold" title="가맹점별 과세·면세 월 합계">세금계산서용 합계</Link>
        </div>
      </div>
      <p className="mt-1 text-xs text-muted">청구액 = 출고된 주문(출고·부분출고·배송완료)의 합계금액, 출고예정일 기준. 미수금 = 이월 + 당월 청구 − 당월 입금.</p>

      <div className="mt-4 grid gap-3 sm:grid-cols-4">
        {[["전월 이월", sum.carried], ["당월 청구", sum.billed], ["당월 입금", sum.paid], ["미수금 합계", sum.out]].map(([label, v]) => (
          <Card key={label as string}><CardContent className="pt-4">
            <p className="text-xs text-muted">{label}</p>
            <p className={`mt-1 text-xl font-bold ${label === "미수금 합계" && Number(v) > 0 ? "text-danger" : ""}`}>{formatNumber(Number(v))}원</p>
          </CardContent></Card>
        ))}
      </div>

      <Card className="mt-4">
        <CardHeader><CardTitle>입금 등록</CardTitle></CardHeader>
        <CardContent><PaymentForm stores={rows.map((r) => ({ id: r.storeId, name: r.storeName }))} today={today} /></CardContent>
      </Card>

      <Card className="mt-4">
        <CardHeader><CardTitle>가맹점별 {month} 정산</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead><tr className="border-b border-border text-left text-xs text-muted">
              <th className="py-2 pr-3">가맹점</th><th className="py-2 pr-3">결제조건</th>
              <th className="py-2 pr-3 text-right">이월</th><th className="py-2 pr-3 text-right">당월 청구</th>
              <th className="py-2 pr-3 text-right">당월 입금</th><th className="py-2 text-right">미수금</th>
            </tr></thead>
            <tbody>
              {sorted.map((r) => (
                <tr key={r.storeId} className="border-b border-gray-50">
                  <td className="py-2 pr-3 font-semibold">{r.storeName} <span className="text-xs font-normal text-muted">{r.storeCode}</span></td>
                  <td className="py-2 pr-3 text-gray-600">{r.paymentTerms ?? "-"}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{formatNumber(r.carriedOver)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{formatNumber(r.billed)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{formatNumber(r.paid)}</td>
                  <td className={`py-2 text-right font-bold tabular-nums ${r.outstanding > 0 ? "text-danger" : ""}`}>{formatNumber(r.outstanding)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <Card className="mt-4">
        <CardHeader><CardTitle>{month} 입금 내역</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          {(payments ?? []).length === 0 ? <p className="py-6 text-center text-sm text-gray-400">입금 내역이 없습니다.</p> : (
            <table className="w-full min-w-[560px] text-sm">
              <thead><tr className="border-b border-border text-left text-xs text-muted">
                <th className="py-2 pr-3">입금일</th><th className="py-2 pr-3">가맹점</th><th className="py-2 pr-3 text-right">금액</th>
                <th className="py-2 pr-3">방법</th><th className="py-2 pr-3">메모</th><th className="py-2"></th>
              </tr></thead>
              <tbody>
                {(payments ?? []).map((p) => (
                  <tr key={p.id} className="border-b border-gray-50">
                    <td className="py-2 pr-3">{p.paid_on}</td>
                    <td className="py-2 pr-3">{(p.stores as { name?: string } | null)?.name}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{formatNumber(Number(p.amount))}</td>
                    <td className="py-2 pr-3">{p.method}</td>
                    <td className="py-2 pr-3 text-gray-600">{p.memo ?? ""}</td>
                    <td className="py-2 text-right"><DeletePaymentButton id={p.id} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
