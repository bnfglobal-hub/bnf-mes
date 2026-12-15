/** 거래명세서 장 구성 (순수 함수) */
export interface Party { name: string; bizNo: string | null; ceoName: string | null; address: string | null; phone: string | null }

export interface StatementSheetData {
  key: string;
  orderNo: string;
  orderedAt: string;
  shipDate: string | null;
  zone: string | null;
  memo: string | null;
  /** 단가·금액을 보여주는 장인지. false면 금액 값 자체가 들어 있지 않다. */
  priced: boolean;
  copyLabel: string;
  deliverTo: string | null;
  receiver: Party;
  supplier: Party;
  lines: {
    name: string; spec: string; unit: string; qty: number; traceNo: string | null; pricePending: boolean;
    unitPrice: number | null; supply: number | null; vat: number | null;
  }[];
  totals: { supply: number; vat: number; delivery: number; total: number } | null;
}

export interface StatementOrderRow {
  id: string; order_no: string; ordered_at: string; planned_ship_date: string | null;
  supply_amount: number; vat_amount: number; delivery_fee: number; total_amount: number;
  memo: string | null; statement_type: string | null;
  stores: {
    name: string; biz_no: string | null; ceo_name: string | null; phone: string | null; address1: string | null; address2: string | null;
    delivery_zone: string | null; statement_type: string;
    brands: { name: string; hq_name: string | null; hq_biz_no: string | null; hq_ceo_name: string | null; hq_address: string | null } | null;
  };
  order_items: {
    qty: number; unit_price: number; supply_amount: number; vat_amount: number; trace_no: string | null; price_pending: boolean;
    product_snapshot: { name: string; spec?: string | null; order_unit?: string | null };
  }[];
}

/**
 * - 단가 있음 매장: 가맹점용 1장(단가 있음)
 * - 단가 없음 매장: 가맹점용 1장(수량만) + 프랜차이즈 본사용 1장(단가 있음)
 */
export function buildSheets(rows: StatementOrderRow[], supplier: Party): StatementSheetData[] {
  const sorted = [...rows].sort((a, b) => a.stores.name.localeCompare(b.stores.name, "ko") || a.order_no.localeCompare(b.order_no));
  return sorted.flatMap((o) => {
    const s = o.stores;
    const store: Party = { name: s.name, bizNo: s.biz_no, ceoName: s.ceo_name, address: [s.address1, s.address2].filter(Boolean).join(" ") || null, phone: s.phone };
    const sheet = (priced: boolean, copyLabel: string, receiver: Party, deliverTo: string | null): StatementSheetData => ({
      key: `${o.id}-${copyLabel}`, orderNo: o.order_no, orderedAt: o.ordered_at, shipDate: o.planned_ship_date,
      zone: s.delivery_zone, memo: o.memo, priced, copyLabel, deliverTo, receiver, supplier,
      lines: o.order_items.map((it) => ({
        name: it.product_snapshot.name, spec: it.product_snapshot.spec ?? "", unit: it.product_snapshot.order_unit ?? "", qty: Number(it.qty),
        traceNo: it.trace_no, pricePending: priced && it.price_pending,
        unitPrice: priced ? Number(it.unit_price) : null, supply: priced ? Number(it.supply_amount) : null, vat: priced ? Number(it.vat_amount) : null,
      })),
      totals: priced ? { supply: Number(o.supply_amount), vat: Number(o.vat_amount), delivery: Number(o.delivery_fee), total: Number(o.total_amount) } : null,
    });
    if ((o.statement_type ?? s.statement_type) !== "QTY_ONLY") return [sheet(true, "공급받는자 보관용", store, null)];
    const b = s.brands;
    return [
      sheet(false, "가맹점용 · 수량 확인", store, null),
      sheet(true, "프랜차이즈 본사용", {
        name: b?.hq_name || (b?.name ? `${b.name} 본사` : "프랜차이즈 본사(브랜드 미지정)"),
        bizNo: b?.hq_biz_no ?? null, ceoName: b?.hq_ceo_name ?? null, address: b?.hq_address ?? null, phone: null,
      }, s.name),
    ];
  });
}
