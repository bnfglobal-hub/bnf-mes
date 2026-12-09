import { requireRole, STAFF_ROLES } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatNumber, formatDate } from "@/lib/utils";
import { PrintButton } from "@/components/admin/picking-controls";

export const dynamic = "force-dynamic";

type Item = { qty: number; shipped_qty: number; unit_price: number; supply_amount: number; vat_amount: number; trace_no?: string | null; product_snapshot: { name: string; spec?: string; order_unit?: string; ecount_item_code?: string } };

/** 거래명세서 인쇄: ?id=주문ID (1건) 또는 ?date=출고예정일 (그날 출고분 전체, 가맹점마다 한 장) */
export default async function StatementsPage({ searchParams }: { searchParams: Promise<{ id?: string; date?: string }> }) {
  await requireRole(STAFF_ROLES);
  const sp = await searchParams;
  const date = sp.date ?? formatDate(new Date());
  const admin = createAdminClient();

  let q = admin.from("orders")
    .select("id, order_no, planned_ship_date, supply_amount, vat_amount, delivery_fee, total_amount, memo, ship_to, stores(name, biz_no, ceo_name, phone, address1, address2, delivery_zone), order_items(qty, shipped_qty, unit_price, supply_amount, vat_amount, trace_no, product_snapshot)")
    .order("order_no");
  q = sp.id ? q.eq("id", sp.id) : q.eq("planned_ship_date", date).in("status", ["CONFIRMED", "PICKING", "PICKED", "SHIPPED", "PARTIALLY_SHIPPED", "DELIVERED"]);
  const [{ data: orders }, { data: hq }] = await Promise.all([q, admin.from("headquarters").select("name, biz_no, phone, address").limit(1).maybeSingle()]);

  return (
    <div className="max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <h1 className="text-xl font-bold">거래명세서</h1>
        <div className="flex items-center gap-2">
          {!sp.id && (
            <form method="get" className="flex items-center gap-2">
              <input type="date" name="date" defaultValue={date} className="h-10 rounded-lg border border-border bg-surface px-2 text-sm" />
              <button className="h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-white">조회</button>
            </form>
          )}
          <PrintButton />
        </div>
      </div>
      {(orders ?? []).length === 0 && <p className="mt-8 text-center text-sm text-gray-400">해당 조건의 주문이 없습니다.</p>}

      {(orders ?? []).map((o) => {
        const s = o.stores as { name?: string; biz_no?: string; ceo_name?: string; phone?: string; address1?: string; address2?: string; delivery_zone?: string } | null;
        const items = o.order_items as Item[];
        return (
          <section key={o.id} className="mt-6 break-after-page rounded-2xl border border-border bg-surface p-6 print:mt-0 print:rounded-none print:border-0 print:p-0">
            <h2 className="text-center text-2xl font-black tracking-[0.5em]">거래명세서</h2>
            <p className="mt-1 text-center text-xs text-muted">(공급받는자 보관용)</p>
            <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-lg border border-border p-3">
                <p className="mb-1 text-xs font-bold text-muted">공급받는자</p>
                <p className="font-bold">{s?.name}</p>
                <p>사업자번호 {s?.biz_no ?? "-"} · 대표 {s?.ceo_name ?? "-"}</p>
                <p>{s?.address1 ?? ""} {s?.address2 ?? ""}</p>
                <p>{s?.phone ?? ""}</p>
              </div>
              <div className="rounded-lg border border-border p-3">
                <p className="mb-1 text-xs font-bold text-muted">공급자</p>
                <p className="font-bold">{hq?.name ?? ""}</p>
                <p>사업자번호 {hq?.biz_no ?? "-"}</p>
                <p>{hq?.address ?? ""}</p>
                <p>{hq?.phone ?? ""}</p>
              </div>
            </div>
            <p className="mt-3 text-sm">주문번호 <b>{o.order_no}</b> · 출고일 {o.planned_ship_date ?? "-"}{s?.delivery_zone ? ` · ${s.delivery_zone}` : ""}</p>
            <table className="mt-2 w-full border-collapse text-sm">
              <thead><tr className="bg-gray-50 text-xs">
                {["No", "품목", "규격", "단위", "수량", "단가", "공급가액", "세액"].map((h) => <th key={h} className="border border-border px-2 py-1.5">{h}</th>)}
              </tr></thead>
              <tbody>
                {items.map((it, i) => (
                  <tr key={i}>
                    <td className="border border-border px-2 py-1 text-center">{i + 1}</td>
                    <td className="border border-border px-2 py-1">{it.product_snapshot.name}{it.trace_no ? <span className="block text-[10px] text-muted">이력번호 {it.trace_no}</span> : null}</td>
                    <td className="border border-border px-2 py-1">{it.product_snapshot.spec ?? ""}</td>
                    <td className="border border-border px-2 py-1 text-center">{it.product_snapshot.order_unit ?? ""}</td>
                    <td className="border border-border px-2 py-1 text-right tabular-nums">{formatNumber(it.qty)}</td>
                    <td className="border border-border px-2 py-1 text-right tabular-nums">{formatNumber(Number(it.unit_price))}</td>
                    <td className="border border-border px-2 py-1 text-right tabular-nums">{formatNumber(Number(it.supply_amount))}</td>
                    <td className="border border-border px-2 py-1 text-right tabular-nums">{formatNumber(Number(it.vat_amount))}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="font-bold">
                <tr><td colSpan={6} className="border border-border px-2 py-1 text-right">공급가액 / 세액</td>
                  <td className="border border-border px-2 py-1 text-right tabular-nums">{formatNumber(Number(o.supply_amount))}</td>
                  <td className="border border-border px-2 py-1 text-right tabular-nums">{formatNumber(Number(o.vat_amount))}</td></tr>
                {Number(o.delivery_fee) > 0 && (
                  <tr><td colSpan={6} className="border border-border px-2 py-1 text-right">배송비</td>
                    <td colSpan={2} className="border border-border px-2 py-1 text-right tabular-nums">{formatNumber(Number(o.delivery_fee))}</td></tr>
                )}
                <tr><td colSpan={6} className="border border-border px-2 py-1 text-right">합계금액</td>
                  <td colSpan={2} className="border border-border px-2 py-1 text-right text-base tabular-nums">{formatNumber(Number(o.total_amount))}원</td></tr>
              </tfoot>
            </table>
            {o.memo && <p className="mt-2 text-sm">요청사항: {o.memo}</p>}
            <p className="mt-8 text-right text-sm">인수자 ______________________ (서명)</p>
            <p className="mt-4 text-right text-[10px] text-gray-400">BNF ORDER</p>
          </section>
        );
      })}
    </div>
  );
}
