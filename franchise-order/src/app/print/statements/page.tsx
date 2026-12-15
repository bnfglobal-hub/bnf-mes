import { requireRole, STAFF_ROLES } from "@/lib/auth";
import { loadStatementSheets } from "@/lib/domain/statement-data";
import { StatementSheet } from "@/components/admin/statement-sheet";
import { PrintButton } from "@/components/admin/picking-controls";
import { AutoPrint } from "./auto-print";

export const dynamic = "force-dynamic";
export const metadata = { title: "거래명세서 인쇄" };

/** 인쇄 전용 화면(메뉴 없음): ?batch=회차ID[&auto=1] */
export default async function PrintStatementsPage({ searchParams }: { searchParams: Promise<{ batch?: string; auto?: string }> }) {
  await requireRole(STAFF_ROLES);
  const { batch, auto } = await searchParams;
  const sheets = batch && /^[0-9a-f-]{36}$/i.test(batch) ? await loadStatementSheets({ batchId: batch }) : [];
  return (
    <main className="mx-auto max-w-4xl px-4 py-5 print:max-w-none print:p-0">
      <div className="flex items-center justify-between print:hidden">
        <h1 className="text-lg font-bold">거래명세서 {sheets.length}장</h1>
        <PrintButton />
      </div>
      {sheets.length === 0 && <p className="mt-10 text-center text-sm text-muted">인쇄할 명세서가 없습니다. 취소된 주문은 빠집니다.</p>}
      {sheets.map((s) => <StatementSheet key={s.key} s={s} />)}
      {auto === "1" && sheets.length > 0 && <AutoPrint />}
    </main>
  );
}
