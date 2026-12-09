import Link from "next/link";
import { requireBrandHq } from "@/lib/auth";
import { hqClient, monthBounds, validMonth } from "@/lib/hq-data";
import { formatNumber, formatDate } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CountUp } from "@/components/motion/count-up";

export const dynamic = "force-dynamic";

const COUNTED = ["CONFIRMED", "PICKING", "PICKED", "SHIPPED", "PARTIALLY_SHIPPED", "DELIVERED"];

export default async function HqSummaryPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  await requireBrandHq();
  const sp = await searchParams;
  const month = validMonth(sp.month, formatDate(new Date()).slice(0, 7));
  const { fromTs, toTs } = monthBounds(month);
  const supabase = await hqClient();

  const [{ data: stores }, { data: orders }] = await Promise.all([
    supabase.from("stores").select("id, name, store_code, is_active").order("name"),
    supabase.from("orders").select("store_id, status, supply_amount, total_amount")
      .gte("ordered_at", fromTs).lt("ordered_at", toTs).in("status", COUNTED).limit(20000),
  ]);

  const per = new Map<string, { count: number; supply: number; total: number }>();
  for (const o of orders ?? []) {
    const cur = per.get(o.store_id) ?? { count: 0, supply: 0, total: 0 };
    cur.count++; cur.supply += Number(o.supply_amount); cur.total += Number(o.total_amount);
    per.set(o.store_id, cur);
  }
  const rows = (stores ?? []).map((s) => ({ ...s, ...(per.get(s.id) ?? { count: 0, supply: 0, total: 0 }) })).sort((a, b) => b.total - a.total);
  const sum = rows.reduce((a, r) => ({ count: a.count + r.count, supply: a.supply + r.supply, total: a.total + r.total }), { count: 0, supply: 0, total: 0 });
  const ordering = rows.filter((r) => r.count > 0).length;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">거래 요약</h1>
          <p className="mt-0.5 text-xs text-muted">우리 브랜드 가맹점의 발주 실적만 표시됩니다. 접수 대기·취소 건은 제외한 확정 이후 주문 기준(주문일)입니다.</p>
        </div>
        <form method="get" className="flex items-center gap-2">
          <input type="month" name="month" defaultValue={month} className="h-10 rounded-lg border border-border bg-surface px-2 text-sm" />
          <button className="h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-white">조회</button>
        </form>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-4">
        {([["주문 건수", sum.count, "건"], ["공급가액", sum.supply, "원"], ["합계(VAT·배송비 포함)", sum.total, "원"], ["발주 가맹점", ordering, ` / ${rows.length}곳`]] as const).map(([k, v, unit]) => (
          <Card key={k} className="card-hover"><CardContent className="pt-4"><p className="text-xs text-muted">{k}</p><p className="mt-1 text-xl font-bold tabular-nums"><CountUp value={v} suffix={unit} /></p></CardContent></Card>
        ))}
      </div>

      <Card className="mt-4">
        <CardHeader><CardTitle>가맹점별 {month} 실적</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead><tr className="border-b border-border text-left text-xs text-muted">
              <th className="py-2 pr-3">가맹점</th><th className="py-2 pr-3 text-right">주문</th>
              <th className="py-2 pr-3 text-right">공급가액</th><th className="py-2 pr-3 text-right">합계</th><th className="py-2"></th>
            </tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-gray-50">
                  <td className="py-2 pr-3 font-semibold">{r.name} <span className="text-xs font-normal text-muted">{r.store_code}</span></td>
                  <td className="py-2 pr-3 text-right tabular-nums">{formatNumber(r.count)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{formatNumber(r.supply)}</td>
                  <td className="py-2 pr-3 text-right font-semibold tabular-nums">{formatNumber(r.total)}</td>
                  <td className="py-2 text-right"><Link className="text-xs text-primary underline" href={`/hq/orders?month=${month}&store=${r.id}`}>내역</Link></td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={5} className="py-8 text-center text-gray-400">연결된 가맹점이 없습니다.</td></tr>}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
