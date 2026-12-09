"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { updateOrderLineDetailsAction } from "@/app/admin/actions";
import { Button } from "@/components/ui/button";
import { formatNumber } from "@/lib/utils";

export interface LineDetail {
  id: string; name: string; qty: number; unitPrice: number;
  marketPrice: boolean; pricePending: boolean; needsTrace: boolean; traceNo: string | null;
  supplierName: string | null; supplierShippedAt: string | null;
}

/** 시가 단가 확정 · 축산물 이력번호 입력 · 협력사 출고 현황 */
export function OrderLineDetails({ orderId, lines, canPrice, locked }: { orderId: string; lines: LineDetail[]; canPrice: boolean; locked: boolean }) {
  const router = useRouter();
  const [price, setPrice] = useState<Record<string, string>>({});
  const [trace, setTrace] = useState<Record<string, string>>(Object.fromEntries(lines.map((l) => [l.id, l.traceNo ?? ""])));
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  if (lines.length === 0) return null;

  const save = () => startTransition(async () => {
    const changes = lines.flatMap((l) => {
      const c: { orderItemId: string; unitPrice?: number; traceNo?: string | null } = { orderItemId: l.id };
      if (canPrice && l.marketPrice && price[l.id]?.trim()) c.unitPrice = Math.round(Number(price[l.id]));
      if ((trace[l.id] ?? "") !== (l.traceNo ?? "")) c.traceNo = trace[l.id] || null;
      return c.unitPrice !== undefined || c.traceNo !== undefined ? [c] : [];
    });
    if (changes.length === 0) { setMsg("바뀐 내용이 없어요."); return; }
    const r = await updateOrderLineDetailsAction(orderId, changes);
    setMsg(r.ok ? "저장했어요." : r.error ?? "실패했어요.");
    if (r.ok) { setPrice({}); router.refresh(); }
  });

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-sm">
        <thead><tr className="border-b border-border text-left text-xs text-muted">
          <th className="py-2 pr-3">품목</th><th className="py-2 pr-3 text-right">수량</th><th className="py-2 pr-3">단가</th>
          <th className="py-2 pr-3">이력번호</th><th className="py-2">협력사 출고</th>
        </tr></thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.id} className="border-b border-border/60">
              <td className="py-2 pr-3">{l.name}</td>
              <td className="py-2 pr-3 text-right">{formatNumber(l.qty)}</td>
              <td className="py-2 pr-3">
                {l.marketPrice ? (
                  <div className="flex items-center gap-2">
                    <span className={l.pricePending ? "text-amber-700" : "text-muted"}>{l.pricePending ? "예상" : "확정"} {formatNumber(l.unitPrice)}</span>
                    {canPrice && !locked && (
                      <input type="number" min={0} value={price[l.id] ?? ""} onChange={(e) => setPrice((p) => ({ ...p, [l.id]: e.target.value }))}
                        placeholder="실제 단가" className="h-8 w-28 rounded-lg border border-border bg-surface px-2 text-right text-xs" />
                    )}
                  </div>
                ) : <span className="text-muted">{formatNumber(l.unitPrice)}</span>}
              </td>
              <td className="py-2 pr-3">
                {l.needsTrace || l.traceNo ? (
                  <input value={trace[l.id] ?? ""} disabled={locked} maxLength={40} onChange={(e) => setTrace((t) => ({ ...t, [l.id]: e.target.value }))}
                    placeholder={l.needsTrace ? "이력번호 입력" : ""} className={`h-8 w-40 rounded-lg border bg-surface px-2 text-xs ${l.needsTrace && !trace[l.id] ? "border-amber-400" : "border-border"}`} />
                ) : <span className="text-muted">-</span>}
              </td>
              <td className="py-2 text-xs">
                {l.supplierName ? (l.supplierShippedAt ? <span className="text-emerald-700">{l.supplierName} · 출고 확정</span> : <span className="text-amber-700">{l.supplierName} · 대기</span>) : <span className="text-muted">자사 출고</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!locked && (
        <div className="mt-3 flex items-center justify-end gap-3">
          {msg && <span className="text-sm text-muted">{msg}</span>}
          <Button size="sm" disabled={pending} onClick={save}>{pending ? "저장 중..." : "단가·이력번호 저장"}</Button>
        </div>
      )}
    </div>
  );
}
