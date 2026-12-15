"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Minus, Plus, Pencil } from "lucide-react";
import { editMyOrderAction } from "@/app/app/actions";
import { Button } from "@/components/ui/button";
import { formatNumber } from "@/lib/utils";

interface Line { id: string; name: string; qty: number; unitPrice: number }

/** 가맹점: 접수 상태·마감 전 주문 수량 직접 수정 */
export function OrderEdit({ orderId, lines, showPrice }: { orderId: string; lines: Line[]; showPrice: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [qty, setQty] = useState<Record<string, number>>(Object.fromEntries(lines.map((l) => [l.id, l.qty])));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (!open) {
    return (
      <Button variant="outline" className="w-full" onClick={() => setOpen(true)}>
        <Pencil size={15} /> 주문 수정 (마감 전까지)
      </Button>
    );
  }

  const total = lines.reduce((s, l) => s + l.unitPrice * (qty[l.id] ?? 0), 0);
  const changed = lines.filter((l) => qty[l.id] !== l.qty);

  return (
    <div className="rounded-2xl border border-border bg-surface p-4">
      <p className="mb-3 text-sm font-bold">수량을 바꾸고 저장하세요 (0이면 빠져요)</p>
      <ul className="space-y-2">
        {lines.map((l) => (
          <li key={l.id} className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-sm">{l.name}</span>
            <div className="flex shrink-0 items-center rounded-xl border border-border">
              <button className="flex h-9 w-9 items-center justify-center" aria-label="감소" onClick={() => setQty((q) => ({ ...q, [l.id]: Math.max(0, (q[l.id] ?? 0) - 1) }))}><Minus size={14} /></button>
              <input
                type="number" inputMode="numeric" value={qty[l.id] ?? 0}
                onChange={(e) => { const v = parseInt(e.target.value || "0", 10); if (!Number.isNaN(v)) setQty((q) => ({ ...q, [l.id]: Math.max(0, v) })); }}
                className="w-12 border-0 bg-transparent text-center text-sm font-bold outline-none"
              />
              <button className="flex h-9 w-9 items-center justify-center text-primary" aria-label="증가" onClick={() => setQty((q) => ({ ...q, [l.id]: (q[l.id] ?? 0) + 1 }))}><Plus size={14} /></button>
            </div>
          </li>
        ))}
      </ul>
      {showPrice && <p className="mt-3 text-right text-sm text-muted">공급가 합계 {formatNumber(total)}원</p>}
      {error && <p className="mt-2 text-xs text-danger">{error}</p>}
      <div className="mt-3 flex gap-2">
        <Button variant="outline" className="flex-1" disabled={pending} onClick={() => setOpen(false)}>닫기</Button>
        <Button
          className="flex-1" disabled={pending || changed.length === 0}
          onClick={() => startTransition(async () => {
            const r = await editMyOrderAction(orderId, changed.map((l) => ({ orderItemId: l.id, qty: qty[l.id] ?? 0 })));
            if (r.ok) { setOpen(false); setError(null); router.refresh(); } else setError(r.error ?? "수정하지 못했어요.");
          })}
        >
          {pending ? "저장 중..." : "수정 저장"}
        </Button>
      </div>
    </div>
  );
}
