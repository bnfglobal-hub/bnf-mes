"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { confirmSupplierShipAction } from "@/app/supplier/actions";
import { Button } from "@/components/ui/button";
import { formatNumber } from "@/lib/utils";
import type { SupplierLine } from "@/lib/supplier-data";
import { EmptyIllustration } from "@/components/ui/empty-illustration";

/** 출고일별 라인 목록 + 선택 출고 확정 */
export function SupplierShipTable({ lines }: { lines: SupplierLine[] }) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [trace, setTrace] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const open = lines.filter((l) => !l.supplier_shipped_at);

  const byDate = new Map<string, SupplierLine[]>();
  for (const l of lines) byDate.set(l.planned_ship_date, [...(byDate.get(l.planned_ship_date) ?? []), l]);

  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <div>
      <div className="sticky top-16 z-10 mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface/90 p-3 backdrop-blur">
        <Button size="sm" variant="outline" onClick={() => setSelected(new Set(open.map((l) => l.order_item_id)))}>미출고 전체 선택 ({open.length})</Button>
        <Button size="sm" variant="outline" onClick={() => setSelected(new Set())}>선택 해제</Button>
        <Button size="sm" disabled={pending || selected.size === 0}
          onClick={() => startTransition(async () => {
            const r = await confirmSupplierShipAction([...selected].map((id) => ({ orderItemId: id, traceNo: trace[id] })));
            setMsg(r.ok ? `${r.count}개 품목 출고를 확정했어요.` : r.error ?? "실패했어요.");
            if (r.ok) { setSelected(new Set()); router.refresh(); }
          })}>
          <CheckCircle2 size={15} /> 선택 {selected.size}개 출고 확정
        </Button>
        {msg && <span className="text-sm text-muted">{msg}</span>}
      </div>

      {[...byDate.entries()].map(([date, rows]) => (
        <section key={date} className="mb-4 overflow-x-auto rounded-2xl border border-border bg-surface">
          <h2 className="border-b border-border px-4 py-2.5 text-sm font-bold">출고일 {date} <span className="font-normal text-muted">· {rows.length}개 품목</span></h2>
          <table className="w-full min-w-[820px] text-sm">
            <thead><tr className="border-b border-border text-left text-xs text-muted">
              <th className="w-10 px-3 py-2" /><th className="py-2 pr-3">주문번호</th><th className="py-2 pr-3">납품처</th><th className="py-2 pr-3">품목</th>
              <th className="py-2 pr-3 text-right">수량</th><th className="py-2 pr-3 text-right">공급가</th><th className="py-2 pr-3">이력번호</th><th className="py-2 pr-3">상태</th>
            </tr></thead>
            <tbody>
              {rows.map((l) => (
                <tr key={l.order_item_id} className="border-b border-border/60">
                  <td className="px-3 py-2">
                    {!l.supplier_shipped_at && <input type="checkbox" className="h-4 w-4" checked={selected.has(l.order_item_id)} onChange={() => toggle(l.order_item_id)} aria-label="선택" />}
                  </td>
                  <td className="py-2 pr-3 font-mono text-xs">{l.order_no}</td>
                  <td className="py-2 pr-3">
                    <p className="font-semibold">{l.store_name}</p>
                    <p className="text-xs text-muted">{l.ship_to?.address1 ?? ""} {l.ship_to?.address2 ?? ""}</p>
                  </td>
                  <td className="py-2 pr-3">{l.product_name} {l.spec && <span className="text-xs text-muted">({l.spec})</span>}</td>
                  <td className="py-2 pr-3 text-right font-semibold">{formatNumber(l.qty)}</td>
                  <td className="py-2 pr-3 text-right">{formatNumber(Number(l.supply_amount))}</td>
                  <td className="py-2 pr-3">
                    {l.supplier_shipped_at ? (l.trace_no ?? "-") : (
                      <input value={trace[l.order_item_id] ?? l.trace_no ?? ""} onChange={(e) => setTrace((t) => ({ ...t, [l.order_item_id]: e.target.value }))}
                        maxLength={40} placeholder="필요 시" className="h-8 w-36 rounded-lg border border-border bg-surface px-2 text-xs" />
                    )}
                  </td>
                  <td className="py-2 pr-3">
                    {l.supplier_shipped_at
                      ? <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">출고 확정</span>
                      : <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">출고 대기</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
      {lines.length === 0 && <div className="flex flex-col items-center rounded-2xl border border-border bg-surface py-12 text-center text-sm text-muted"><EmptyIllustration kind="delivery" /><p className="mt-3">이 기간에 출고할 주문이 없어요.</p></div>}
    </div>
  );
}
