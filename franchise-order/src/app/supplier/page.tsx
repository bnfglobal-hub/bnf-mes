import Link from "next/link";
import { requireSupplier } from "@/lib/auth";
import { loadSupplierLines, validRange } from "@/lib/supplier-data";
import { formatNumber } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { SupplierShipTable } from "@/components/supplier/supplier-ship";

export const dynamic = "force-dynamic";

export default async function SupplierHome({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  await requireSupplier();
  const sp = await searchParams;
  const { from, to } = validRange(sp.from, sp.to);
  const lines = await loadSupplierLines(from, to);
  const pending = lines.filter((l) => !l.supplier_shipped_at);
  const total = lines.reduce((s, l) => s + Number(l.supply_amount), 0);
  const stores = new Set(lines.map((l) => l.store_name)).size;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">주문·출고</h1>
          <p className="mt-1 text-xs text-muted">우리 회사 품목 주문만 보여요. 출고하면 확정 버튼을 눌러 주세요. 발주서를 따로 받지 않아도 돼요.</p>
        </div>
        <form method="get" className="flex flex-wrap items-center gap-2">
          <input type="date" name="from" defaultValue={from} className="h-10 rounded-lg border border-border bg-surface px-2 text-sm" />
          <span className="text-muted">~</span>
          <input type="date" name="to" defaultValue={to} className="h-10 rounded-lg border border-border bg-surface px-2 text-sm" />
          <button className="h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-white">조회</button>
          <Link prefetch={false} href={`/supplier/export?from=${from}&to=${to}`} className="flex h-10 items-center rounded-lg border border-border bg-surface px-3 text-sm font-semibold">엑셀(CSV)</Link>
        </form>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        {([["출고 대기", `${pending.length}개 품목`], ["전체 품목", `${lines.length}개`], ["납품처", `${stores}곳`], ["공급가 합계", `${formatNumber(total)}원`]] as const).map(([k, v]) => (
          <Card key={k}><CardContent className="pt-4"><p className="text-xs text-muted">{k}</p><p className="mt-1 text-lg font-bold">{v}</p></CardContent></Card>
        ))}
      </div>

      <div className="mt-4"><SupplierShipTable lines={lines} /></div>
    </div>
  );
}
