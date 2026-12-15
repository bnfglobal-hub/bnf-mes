import Link from "next/link";
import { X } from "lucide-react";
import { requireRole, STAFF_ROLES, ADMIN_ROLES } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatDate, formatDateTime } from "@/lib/utils";
import { createDueBatches, loadBatches, loadStatementSheets } from "@/lib/domain/statement-data";
import { PrintButton } from "@/components/admin/picking-controls";
import { StatementSheet } from "@/components/admin/statement-sheet";
import { BatchNowButton, BatchRowActions } from "@/components/admin/statement-batches";
import { AutoPrintToggle } from "@/components/admin/admin-ticker";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { addPrintTimeAction, removePrintTimeAction } from "./actions";

export const dynamic = "force-dynamic";

/** 거래명세서: 시간별 일괄 출력 회차 + 개별(?id=) / 출고예정일(?date=) 인쇄 */
export default async function StatementsPage({ searchParams }: { searchParams: Promise<{ id?: string; date?: string }> }) {
  const profile = await requireRole(STAFF_ROLES);
  const sp = await searchParams;
  const viewing = !!sp.id || !!sp.date;
  const sheets = sp.id ? await loadStatementSheets({ orderId: sp.id }) : sp.date ? await loadStatementSheets({ shipDate: sp.date }) : [];

  return (
    <div className="max-w-5xl">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <h1 className="text-xl font-bold">거래명세서</h1>
        <div className="flex flex-wrap items-center gap-2">
          {viewing && <Link href="/admin/statements" className="px-2 text-sm font-semibold text-primary">회차 목록으로</Link>}
          <form method="get" className="flex items-center gap-2">
            <label className="text-xs text-muted" htmlFor="st-date">출고예정일</label>
            <input id="st-date" type="date" name="date" defaultValue={sp.date ?? formatDate(new Date())} className="h-10 rounded-lg border border-border bg-surface px-2 text-sm" />
            <button className="h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-white">조회</button>
          </form>
          {viewing && <PrintButton />}
        </div>
      </div>
      {viewing ? (
        <>
          {sheets.length === 0 && <p className="mt-8 text-center text-sm text-muted">해당 조건의 주문이 없습니다.</p>}
          {sheets.map((s) => <StatementSheet key={s.key} s={s} />)}
        </>
      ) : <BatchSection isAdmin={ADMIN_ROLES.includes(profile.role)} />}
    </div>
  );
}

async function BatchSection({ isAdmin }: { isAdmin: boolean }) {
  await createDueBatches();
  const admin = createAdminClient();
  const [batches, { data: times }] = await Promise.all([
    loadBatches(),
    admin.from("statement_print_times").select("id, print_time").eq("is_active", true).order("print_time"),
  ]);
  return (
    <>
      <Card className="mt-4">
        <CardHeader>
          <CardTitle>일괄 출력 시간</CardTitle>
          <p className="mt-1 text-xs text-muted">정한 시각이 되면 그때까지 들어온 발주의 명세서를 한 번에 묶습니다. 한 번 묶은 발주는 다음 회차에 다시 나오지 않아요. 발주 마감보다 조금 뒤로 잡는 것이 좋습니다.</p>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-center gap-2">
            {(times ?? []).length === 0 && <p className="text-sm text-muted">정해 둔 시간이 없습니다.</p>}
            {(times ?? []).map((t) => (
              <span key={t.id} className="flex items-center gap-1 rounded-xl bg-primary-light py-1.5 pl-3.5 pr-1.5 text-base font-bold tabular-nums text-primary">
                {String(t.print_time).slice(0, 5)}
                {isAdmin && (
                  <form action={removePrintTimeAction} className="flex">
                    <input type="hidden" name="id" value={t.id} />
                    <button aria-label={`${String(t.print_time).slice(0, 5)} 지우기`} className="rounded-lg p-1.5 hover:bg-brand-100"><X size={14} /></button>
                  </form>
                )}
              </span>
            ))}
            {isAdmin && (
              <form action={addPrintTimeAction} className="flex items-center gap-2">
                <input type="time" name="time" required aria-label="출력 시간" className="h-10 rounded-xl border border-border bg-surface px-3 text-sm" />
                <Button type="submit" size="sm" variant="outline" className="h-10">시간 추가</Button>
              </form>
            )}
          </div>
          <div className="mt-4 border-t border-border pt-3">
            <AutoPrintToggle />
            <p className="mt-1 text-xs text-muted">관리자 화면이 열려 있으면 시간에 맞춰 인쇄 창이 뜹니다. 닫혀 있었으면 아래에 &lsquo;미출력&rsquo;으로 남아 있어요.</p>
          </div>
        </CardContent>
      </Card>

      <Card className="mt-4">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2"><CardTitle>출력 회차</CardTitle><BatchNowButton /></CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-sm">
            <thead><tr className="border-b border-border text-left text-xs text-muted">
              <th className="py-2 pr-3">회차</th><th className="py-2 pr-3 text-right">발주</th><th className="py-2 pl-4 pr-3">상태</th><th className="py-2 pr-3">출력한 때</th><th className="py-2"></th>
            </tr></thead>
            <tbody>
              {batches.length === 0 && <tr><td colSpan={5} className="py-10 text-center text-muted">아직 만들어진 회차가 없습니다.</td></tr>}
              {batches.map((b) => (
                <tr key={b.id} className="border-b border-gray-50">
                  <td className="py-2.5 pr-3 font-semibold">{b.date} {b.slot ?? `${formatDateTime(b.cutoffAt).slice(11)} 바로 묶음`}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">{b.orderCount}건</td>
                  <td className="py-2.5 pl-4 pr-3">
                    {b.status === "PRINTED" ? <Badge className="bg-emerald-50 text-emerald-600">출력 완료</Badge>
                      : b.status === "EMPTY" ? <Badge className="bg-gray-100 text-gray-500">발주 없음</Badge>
                      : <Badge className="bg-amber-50 text-amber-700">미출력</Badge>}
                  </td>
                  <td className="py-2.5 pr-3 text-xs text-muted">{b.printedAt ? `${formatDateTime(b.printedAt)} ${b.printedBy ?? ""}` : ""}</td>
                  <td className="py-2.5"><BatchRowActions id={b.id} status={b.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </>
  );
}
