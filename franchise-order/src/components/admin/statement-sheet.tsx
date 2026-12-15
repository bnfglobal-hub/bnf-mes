import { formatDate, formatNumber } from "@/lib/utils";
import type { Party, StatementSheetData } from "@/lib/domain/statement";

function PartyBox({ title, p }: { title: string; p: Party }) {
  return (
    <div className="rounded-lg border border-border p-3 print:border-black/40">
      <p className="mb-1 text-xs font-bold text-muted">{title}</p>
      <p className="font-bold">{p.name}</p>
      <p>사업자번호 {p.bizNo ?? "-"}{p.ceoName ? ` · 대표 ${p.ceoName}` : ""}</p>
      {p.address && <p>{p.address}</p>}
      {p.phone && <p>{p.phone}</p>}
    </div>
  );
}

/** 거래명세서 한 장 (인쇄할 때 장마다 새 페이지 — globals.css .statement-sheet) */
export function StatementSheet({ s }: { s: StatementSheetData }) {
  const cell = "border border-border px-2 py-1 print:border-black/40";
  const num = `${cell} text-right tabular-nums`;
  const pending = s.lines.some((l) => l.pricePending);
  return (
    <section className="statement-sheet mt-6 rounded-2xl border border-border bg-surface p-6 print:mt-0 print:rounded-none print:border-0 print:p-0">
      <h2 className="text-center text-2xl font-black tracking-[0.5em]">거래명세서</h2>
      <p className="mt-1 text-center text-xs text-muted">({s.copyLabel})</p>
      <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <PartyBox title="공급받는자" p={s.receiver} />
        <PartyBox title="공급자" p={s.supplier} />
      </div>
      <p className="mt-3 text-sm">
        주문번호 <b>{s.orderNo}</b> · 주문일 {formatDate(s.orderedAt)} · 출고일 {s.shipDate ?? "-"}{s.zone ? ` · ${s.zone}` : ""}
        {s.deliverTo && <> · 납품처 <b>{s.deliverTo}</b></>}
      </p>
      <table className="mt-2 w-full border-collapse text-sm">
        <thead><tr className="bg-gray-50 text-xs">
          {["No", "품목", "규격", "단위", "수량", ...(s.priced ? ["단가", "공급가액", "세액"] : ["확인"])].map((h) => <th key={h} className={cell}>{h}</th>)}
        </tr></thead>
        <tbody>
          {s.lines.map((l, i) => (
            <tr key={i} className="break-inside-avoid">
              <td className={`${cell} text-center`}>{i + 1}</td>
              <td className={cell}>{l.name}{l.traceNo ? <span className="block text-[10px] text-muted">이력번호 {l.traceNo}</span> : null}</td>
              <td className={cell}>{l.spec}</td>
              <td className={`${cell} text-center`}>{l.unit}</td>
              <td className={`${num} font-bold`}>{formatNumber(l.qty)}</td>
              {!s.priced ? <td className={`${cell} w-16`} />
                : l.pricePending ? <td colSpan={3} className={`${cell} text-center text-xs font-semibold`}>단가 미확정 (예상 {formatNumber(l.unitPrice)}원)</td>
                : <><td className={num}>{formatNumber(l.unitPrice)}</td><td className={num}>{formatNumber(l.supply)}</td><td className={num}>{formatNumber(l.vat)}</td></>}
            </tr>
          ))}
        </tbody>
        <tfoot className="font-bold">
          {s.totals ? (
            <>
              <tr><td colSpan={6} className={`${cell} text-right`}>공급가액 / 세액</td><td className={num}>{formatNumber(s.totals.supply)}</td><td className={num}>{formatNumber(s.totals.vat)}</td></tr>
              {s.totals.delivery > 0 && <tr><td colSpan={6} className={`${cell} text-right`}>배송비</td><td colSpan={2} className={num}>{formatNumber(s.totals.delivery)}</td></tr>}
              <tr><td colSpan={6} className={`${cell} text-right`}>합계금액{pending ? " (미확정 품목은 예상 단가)" : ""}</td><td colSpan={2} className={`${num} text-base`}>{formatNumber(s.totals.total)}원</td></tr>
            </>
          ) : (
            <tr><td colSpan={4} className={`${cell} text-right`}>수량 합계</td><td className={num}>{formatNumber(s.lines.reduce((a, l) => a + l.qty, 0))}</td><td className={cell} /></tr>
          )}
        </tfoot>
      </table>
      {s.memo && <p className="mt-2 text-sm">요청사항: {s.memo}</p>}
      <p className="mt-8 text-right text-sm">인수자 ______________________ (서명)</p>
    </section>
  );
}
