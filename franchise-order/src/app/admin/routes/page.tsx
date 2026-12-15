import Link from "next/link";
import { requireRole, STAFF_ROLES } from "@/lib/auth";
import { loadRoutes } from "@/lib/domain/routes-data";
import { formatNumber, formatDate } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PrintButton } from "@/components/admin/picking-controls";
import { EmptyIllustration } from "@/components/ui/empty-illustration";

export const dynamic = "force-dynamic";

export default async function RoutesPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  await requireRole(STAFF_ROLES);
  const sp = await searchParams;
  const date = sp.date ?? formatDate(new Date());
  const routes = await loadRoutes(date);

  return (
    <div className="max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <h1 className="text-xl font-bold">코스별 배송리스트</h1>
        <div className="flex items-center gap-2">
          <form method="get" className="flex items-center gap-2">
            <input type="date" name="date" defaultValue={date} className="h-10 rounded-lg border border-border bg-surface px-2 text-sm" />
            <button className="h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-white">조회</button>
          </form>
          <Link href={`/admin/statements?date=${date}`} className="flex h-9 items-center rounded-xl border border-border bg-surface px-3 text-sm font-semibold">거래명세서 일괄</Link>
          <Link prefetch={false} href={`/admin/routes/export?date=${date}`} className="flex h-9 items-center rounded-xl border border-border bg-surface px-3 text-sm font-semibold">엑셀(CSV)</Link>
          <PrintButton />
        </div>
      </div>
      <p className="mt-1 text-xs text-muted print:hidden">출고예정일 {date} · 확정 이후 주문 · 권역은 가맹점관리의 &lsquo;배송권역&rsquo; 값 기준</p>

      {routes.length === 0 && <div className="mt-8 flex flex-col items-center text-center text-sm text-gray-400"><EmptyIllustration kind="delivery" /><p className="mt-3">해당 날짜에 배송할 주문이 없습니다.</p></div>}
      {routes.map((r) => (
        <Card key={r.zone} className="mt-4 break-after-page print:mt-0 print:border-0">
          <CardHeader>
            <CardTitle>{r.zone} <span className="ml-2 text-sm font-normal text-muted">{date} · {r.stops.length}곳 · 총 {formatNumber(r.boxes)}개 · {formatNumber(r.total)}원</span></CardTitle>
            <p className="text-xs text-muted">BNF ORDER 배송리스트 · 기사 ____________ 차량 ____________</p>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead><tr className="border-b border-border text-left text-xs text-muted">
                <th className="py-2 pr-2">순번</th><th className="py-2 pr-3">가맹점</th><th className="py-2 pr-3">주소 / 연락처</th>
                <th className="py-2 pr-3">품목</th><th className="py-2 pr-3 text-right">수량</th><th className="py-2 pr-3">요청사항</th><th className="py-2 w-24">인수 서명</th>
              </tr></thead>
              <tbody>
                {r.stops.map((s, i) => (
                  <tr key={s.id} className="border-b border-gray-100 align-top">
                    <td className="py-2 pr-2">{i + 1}</td>
                    <td className="py-2 pr-3 font-semibold">{s.storeName}<div className="text-xs font-normal text-muted">{s.orderNo}</div></td>
                    <td className="py-2 pr-3 text-xs">{s.address}<br />{s.phone}{s.door && <div className="mt-0.5 font-bold text-foreground">출입문 {s.door}</div>}</td>
                    <td className="py-2 pr-3 text-xs">{s.items.map((it) => `${it.name} ${it.qty}${it.unit}`).join(", ")}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{formatNumber(s.boxCount)}</td>
                    <td className="py-2 pr-3 text-xs">{s.memo ?? ""}</td>
                    <td className="py-2"></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
