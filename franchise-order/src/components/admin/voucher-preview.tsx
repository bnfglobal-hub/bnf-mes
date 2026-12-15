import type { EcountOrderPayload } from "@/lib/ecount/types";
import { formatNumber } from "@/lib/utils";

/** 이카운트에 보낼(보낸) 전표 내용 — 보내기 전에 눈으로 확인하는 용도 */
export function VoucherPreview({ payload }: { payload: unknown }) {
  const p = payload as EcountOrderPayload | null;
  if (!p?.lines) return null;
  return (
    <details className="mt-1 text-xs">
      <summary className="cursor-pointer text-primary">전표 내용 ({p.lines.length}줄)</summary>
      <div className="mt-1 rounded-lg bg-gray-50 p-2 tabular-nums">
        <p>거래처 {p.customerCode} · 일자 {p.orderDate}{p.memo ? ` · ${p.memo}` : ""}</p>
        <ul className="mt-1 space-y-0.5">
          {p.lines.map((l, i) => (
            <li key={i}>{l.itemCode} × {l.qty} · {l.unitPrice > 0 ? `단가 ${formatNumber(l.unitPrice)} · 공급 ${formatNumber(l.supplyAmount)} · 부가세 ${formatNumber(l.vatAmount)}` : "단가 없음"} · 창고 {l.warehouseCode || "-"}</li>
          ))}
        </ul>
      </div>
    </details>
  );
}
