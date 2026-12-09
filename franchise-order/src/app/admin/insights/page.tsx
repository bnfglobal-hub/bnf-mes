import { requireRole, ADMIN_ROLES } from "@/lib/auth";
import { loadInsights } from "@/lib/domain/insights-data";
import { prevMonth, type RankRow } from "@/lib/domain/insights";
import { formatNumber, formatDate } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const dynamic = "force-dynamic";

function pct(v: number | null) { return v == null ? "-" : `${(v * 100).toFixed(1)}%`; }
function delta(cur: number, prev: number) {
  if (prev === 0) return null;
  const d = (cur - prev) / prev;
  return <span className={d >= 0 ? "text-emerald-600" : "text-danger"}>{d >= 0 ? "▲" : "▼"} {Math.abs(d * 100).toFixed(1)}%</span>;
}

function RankTable({ rows, unit }: { rows: RankRow[]; unit: string }) {
  const max = Math.max(1, ...rows.map((r) => r.sales));
  return (
    <table className="w-full text-sm">
      <thead><tr className="border-b border-border text-left text-xs text-muted">
        <th className="py-2 pr-2">#</th><th className="py-2 pr-2">{unit}</th><th className="py-2 pr-2 text-right">매출</th><th className="py-2 text-right">마진</th>
      </tr></thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={r.id} className="border-b border-border/60">
            <td className="py-2 pr-2 text-muted">{i + 1}</td>
            <td className="py-2 pr-2">
              <p className="truncate">{r.name}</p>
              <div className="mt-1 h-1.5 rounded-full bg-gray-100"><div className="h-1.5 rounded-full bg-primary" style={{ width: `${(r.sales / max) * 100}%` }} /></div>
            </td>
            <td className="py-2 pr-2 text-right font-semibold">{formatNumber(r.sales)}</td>
            <td className="py-2 text-right text-muted">{r.cost > 0 ? formatNumber(r.margin) : "-"}</td>
          </tr>
        ))}
        {rows.length === 0 && <tr><td colSpan={4} className="py-8 text-center text-muted">데이터가 없습니다.</td></tr>}
      </tbody>
    </table>
  );
}

export default async function InsightsPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  await requireRole(ADMIN_ROLES);
  const sp = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : formatDate(new Date()).slice(0, 7);
  const [cur, prev] = await Promise.all([loadInsights(month), loadInsights(prevMonth(month))]);
  const maxDay = Math.max(1, ...cur.daily.map((d) => d.sales));

  const KPIS: [string, string, React.ReactNode][] = [
    ["매출(공급가)", `${formatNumber(cur.sales)}원`, delta(cur.sales, prev.sales)],
    ["매입(원가)", `${formatNumber(cur.cost)}원`, null],
    ["마진", `${formatNumber(cur.margin)}원`, delta(cur.margin, prev.margin)],
    ["마진율", pct(cur.marginRate), null],
    ["주문 건수", `${formatNumber(cur.orderCount)}건`, delta(cur.orderCount, prev.orderCount)],
    ["주문한 가맹점", `${formatNumber(cur.storeCount)}곳`, null],
  ];

  return (
    <div className="max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold">경영 지표</h1>
        <form method="get" className="flex items-center gap-2">
          <input type="month" name="month" defaultValue={month} className="h-10 rounded-lg border border-border bg-surface px-2 text-sm" />
          <button className="h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-white">조회</button>
        </form>
      </div>
      <p className="mt-1 text-xs text-muted">
        출고된 주문(출고·부분출고·배송완료) 기준, 출고예정일 {month}. 원가는 상품의 매입 원가로 계산하며, 원가가 등록된 매출은 전체의 {pct(cur.costCoverage)}입니다. 화살표는 전월 대비.
      </p>

      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        {KPIS.map(([label, value, d]) => (
          <Card key={label}><CardContent className="pt-4">
            <p className="text-xs text-muted">{label}</p>
            <p className="mt-1 text-lg font-bold">{value}</p>
            <p className="text-xs">{d}</p>
          </CardContent></Card>
        ))}
      </div>

      <Card className="mt-4">
        <CardHeader><CardTitle>일별 매출</CardTitle></CardHeader>
        <CardContent>
          <div className="flex h-44 items-end gap-[3px]" role="img" aria-label={`${month} 일별 매출 막대그래프`}>
            {cur.daily.map((d) => (
              <div key={d.date} className="group relative flex flex-1 flex-col items-center justify-end">
                <div className="w-full rounded-t bg-primary/80 transition-colors group-hover:bg-primary" style={{ height: `${Math.max(d.sales > 0 ? 3 : 0, (d.sales / maxDay) * 100)}%` }} />
                <span className="pointer-events-none absolute -top-6 hidden whitespace-nowrap rounded bg-gray-900 px-1.5 py-0.5 text-[10px] text-white group-hover:block">
                  {d.date.slice(5)} · {formatNumber(d.sales)}원
                </span>
              </div>
            ))}
          </div>
          <div className="mt-1 flex justify-between text-[10px] text-muted"><span>1일</span><span>15일</span><span>{cur.daily.length}일</span></div>
        </CardContent>
      </Card>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card><CardHeader><CardTitle>많이 팔린 품목 TOP 10</CardTitle></CardHeader><CardContent><RankTable rows={cur.topProducts} unit="품목" /></CardContent></Card>
        <Card><CardHeader><CardTitle>매출 상위 가맹점 TOP 10</CardTitle></CardHeader><CardContent><RankTable rows={cur.topStores} unit="가맹점" /></CardContent></Card>
      </div>
    </div>
  );
}
