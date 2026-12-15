import { NextResponse } from "next/server";
import { getSessionProfile, ADMIN_ROLES } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { BILLABLE_STATUSES, monthRange } from "@/lib/domain/settlement";
import { csvResponse } from "@/lib/csv";

/**
 * 세금계산서·계산서 월 합계 — 가맹점별 과세/면세 공급가·세액.
 * 홈택스 일괄발행 엑셀이나 회계 프로그램에 옮겨 적기 위한 자료 (자동 발행은 발행대행 업체 계약 후 연동).
 */
export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile || !ADMIN_ROLES.includes(profile.role)) return NextResponse.json({ error: "권한이 없습니다." }, { status: 403 });
  const month = new URL(request.url).searchParams.get("month") ?? "";
  if (!/^\d{4}-\d{2}$/.test(month)) return NextResponse.json({ error: "month=YYYY-MM" }, { status: 400 });
  const { from, to } = monthRange(month);
  const admin = createAdminClient();
  const { data: orders } = await admin.from("orders")
    .select("store_id, delivery_fee, statement_type, stores(name, biz_no, ceo_name, address1, address2, email, ecount_customer_code, statement_type, brand_id, brands(name, ecount_hq_customer_code, hq_name, hq_biz_no, hq_ceo_name, hq_address)), order_items(supply_amount, vat_amount, product_snapshot)")
    .in("status", [...BILLABLE_STATUSES]).gte("planned_ship_date", from).lte("planned_ship_date", to).limit(10000);

  type Row = { name: string; bizNo: string; ceo: string; addr: string; email: string; ecount: string; taxSupply: number; taxVat: number; exempt: number; fee: number; count: number };
  const rows = new Map<string, Row>();
  for (const o of orders ?? []) {
    const st = o.stores as unknown as { name: string; biz_no: string | null; ceo_name: string | null; address1: string | null; address2: string | null; email: string | null; ecount_customer_code: string | null; statement_type: string; brand_id: string | null; brands: { name: string; ecount_hq_customer_code: string | null; hq_name: string | null; hq_biz_no: string | null; hq_ceo_name: string | null; hq_address: string | null } | null };
    // 단가 없음(이중전표) 매장의 매출은 프랜차이즈 본사 앞이므로 계산서도 본사로 모은다
    const hq = (o.statement_type ?? st.statement_type) === "QTY_ONLY" ? st.brands : null;
    const key = hq ? `hq:${st.brand_id}` : o.store_id;
    const r = rows.get(key) ?? (hq
      ? { name: `${hq.hq_name ?? hq.name} (프랜차이즈 본사)`, bizNo: hq.hq_biz_no ?? "", ceo: hq.hq_ceo_name ?? "", addr: hq.hq_address ?? "", email: "", ecount: hq.ecount_hq_customer_code ?? "", taxSupply: 0, taxVat: 0, exempt: 0, fee: 0, count: 0 }
      : { name: st.name, bizNo: st.biz_no ?? "", ceo: st.ceo_name ?? "", addr: `${st.address1 ?? ""} ${st.address2 ?? ""}`.trim(), email: st.email ?? "", ecount: st.ecount_customer_code ?? "", taxSupply: 0, taxVat: 0, exempt: 0, fee: 0, count: 0 });
    r.count++;
    r.fee += Number(o.delivery_fee);
    for (const it of o.order_items ?? []) {
      const tax = (it.product_snapshot as { tax_type?: string })?.tax_type ?? "TAXABLE";
      if (tax === "EXEMPT") r.exempt += Number(it.supply_amount);
      else { r.taxSupply += Number(it.supply_amount); r.taxVat += Number(it.vat_amount); }
    }
    rows.set(key, r);
  }
  const lastDay = to;
  return csvResponse(`tax-invoice-${month}.csv`,
    ["작성일자", "거래처(공급받는자)", "사업자번호", "대표자", "주소", "이메일", "이카운트 거래처코드", "출고 건수",
      "세금계산서 공급가액(과세)", "세금계산서 세액", "계산서 공급가액(면세)", "배송비(별도 처리)", "합계"],
    [...rows.values()].sort((a, b) => a.name.localeCompare(b.name, "ko")).map((r) => [
      lastDay, r.name, r.bizNo, r.ceo, r.addr, r.email, r.ecount, r.count,
      r.taxSupply, r.taxVat, r.exempt, r.fee, r.taxSupply + r.taxVat + r.exempt + r.fee,
    ]));
}
