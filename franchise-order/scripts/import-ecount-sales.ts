/**
 * 이카운트 3개월 판매 내역(data/ecount-sales/*.json)을 DB에 반영한다. 여러 번 실행해도 결과가 같다.
 *
 *   npm run ecount:sales            수집 + 반영 (사무실 PC, 이카운트 조회만 함)
 *   npm run ecount:sales:import     이미 받은 파일만 다시 반영
 *   … -- --dry                      DB에 쓰지 않고 결과만 보기
 *
 * 1) ecount_sales_history 에 전표 줄 단위로 저장 (거래처 → 사업자번호 → 매장, 품목명 → 품목코드 → 상품)
 * 2) 매장별 마지막 판매단가를 매장 전용 공급가로 저장 — 관리자가 화면에서 고친 단가(updated_by 있음)는 건드리지 않음
 * 3) 판매 내역에서 부가세가 한 번도 없던 품목은 면세로 표시 — 역시 관리자가 고친 상품은 건드리지 않음
 * 2·3 에서 바꾸기 전 값은 data/ecount-import/backup-*.json 에 남긴다.
 */
import fs from "node:fs";
import { config } from "dotenv";
import { normName as norm, productMatcher, storeMatcher } from "@/lib/domain/sales-match";
config({ path: ".env.local", quiet: true });

interface Line { date: string; slipNo: string; line: number; cust: string; item: string; qty: number | null; priceVat: number | null; supply: number | null; vat: number | null }

const DRY = process.argv.includes("--dry");
const DIR = "data/ecount-sales";

async function main() {
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const db = createAdminClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- 표 이름이 바뀌는 공용 조회
  const all = async <T,>(table: string, cols: string, filter: (q: any) => any = (q) => q): Promise<T[]> => {
    const out: T[] = [];
    for (let i = 0; ; i += 1000) {
      const { data, error } = await filter(db.from(table).select(cols)).order("id").range(i, i + 999);
      if (error) throw new Error(`${table}: ${error.message}`);
      out.push(...data);
      if (data.length < 1000) return out;
    }
  };
  const ok = <T extends { error: { message: string } | null }>(r: T): T => { if (r.error) throw new Error(r.error.message); return r; };

  const files = fs.readdirSync(DIR).filter((f) => /^\d{4}-.*\.json$/.test(f)).sort()
    .map((f) => JSON.parse(fs.readFileSync(`${DIR}/${f}`, "utf8")) as { from: string; to: string; lines: Line[] });
  const lines = [...new Map(files.flatMap((f) => f.lines).map((l) => [`${l.slipNo}#${l.line}`, l])).values()];
  // 수량 없는 줄은 이력번호 같은 메모라 판매로 치지 않는다
  const sales = lines.filter((l) => l.qty);

  // ---- 품목명 → 상품 (DB 상품은 이카운트 품목 마스터에서 만든 것: "[그룹]품명 [규격]" → 분류=그룹, 품명, 규격)
  const products = await all<{ id: string; ecount_item_code: string | null; tax_type: string; updated_by: string | null; name: string; spec: string | null; product_categories: { name: string } | null }>(
    "products", "id, ecount_item_code, tax_type, updated_by, name, spec, product_categories(name)");
  const findProduct = productMatcher(products.map((p) => ({ ...p, group: p.product_categories?.name ?? null })));

  // ---- 거래처 → 사업자번호 → 매장
  const customers = JSON.parse(fs.readFileSync("data/ecount-import/customers.json", "utf8")) as { code: string; name: string; bizNo: string }[];
  const custByName = new Map<string, { code: string; biz: string | null }[]>();
  for (const c of customers) {
    const biz = [c.bizNo, c.code].map((v) => (v ?? "").replace(/\D/g, "")).find((v) => v.length === 10) ?? null;
    custByName.set(norm(c.name), [...(custByName.get(norm(c.name)) ?? []), { code: c.code, biz }]);
  }
  const stores = await all<{ id: string; name: string; ecount_customer_code: string | null; biz_no: string | null }>("stores", "id, name, ecount_customer_code, biz_no");
  const findStore = storeMatcher(stores);

  const missItems = new Map<string, number>();
  const missCust = new Map<string, number>();
  const startedAt = new Date().toISOString();
  const rows = sales.map((l) => {
    const c = custByName.get(norm(l.cust));
    const cust = c?.length === 1 ? c[0] : null;
    const store = cust ? findStore(cust.code, cust.biz) : undefined;
    const product = findProduct(l.item);
    if (!store) missCust.set(l.cust, (missCust.get(l.cust) ?? 0) + 1);
    if (!product) missItems.set(l.item, (missItems.get(l.item) ?? 0) + 1);
    const unit = l.supply ? Math.round((l.supply / l.qty!) * 100) / 100 : 0;
    return {
      slip_date: l.date, slip_no: l.slipNo, line_no: l.line, customer_code: cust?.code ?? null, customer_name: l.cust, biz_no: cust?.biz ?? null,
      store_id: store?.id ?? null, item_name: l.item, item_code: product?.ecount_item_code ?? null, product_id: product?.id ?? null,
      qty: l.qty, unit_price: unit, supply_amount: l.supply ?? 0, vat_amount: l.vat ?? 0, imported_at: startedAt,
    };
  });

  const dates = rows.map((r) => r.slip_date).sort();
  console.log(`파일 ${files.length}개 · 전표 줄 ${lines.length} · 판매 ${rows.length}줄 (메모 줄 ${lines.length - sales.length} 제외)`);
  console.log(`기간 ${dates[0]} ~ ${dates.at(-1)} · 거래처 ${new Set(rows.map((r) => r.customer_name)).size}곳 · 전표 ${new Set(rows.map((r) => r.slip_no)).size}장`);
  console.log(`매장 연결 ${rows.filter((r) => r.store_id).length}줄(${new Set(rows.filter((r) => r.store_id).map((r) => r.store_id)).size}곳) · 상품 연결 ${rows.filter((r) => r.product_id).length}줄(${new Set(rows.filter((r) => r.product_id).map((r) => r.product_id)).size}개)`);
  console.log("매장을 못 찾은 거래처:", [...missCust].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}줄`).join(", ") || "없음");
  console.log("상품을 못 찾은 품목:", [...missItems].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}줄`).join(", ") || "없음");

  // ---- 매장 단가: 마지막 정상 판매(수량·금액 모두 있음)의 공급단가
  const latest = new Map<string, (typeof rows)[number]>();
  const dealt = new Set<string>();
  for (const r of [...rows].sort((a, b) => a.slip_date.localeCompare(b.slip_date) || a.slip_no.localeCompare(b.slip_no, undefined, { numeric: true }) || a.line_no - b.line_no)) {
    if (!r.store_id || !r.product_id || Number(r.qty) <= 0) continue;
    dealt.add(`${r.store_id}|${r.product_id}`);
    if (r.unit_price > 0) latest.set(`${r.store_id}|${r.product_id}`, r);
  }
  const links = await all<{ id: string; store_id: string; product_id: string; custom_price: number | null; updated_by: string | null }>("store_products", "id, store_id, product_id, custom_price, updated_by");
  const linkBy = new Map(links.map((l) => [`${l.store_id}|${l.product_id}`, l]));
  const newLinks: { store_id: string; product_id: string; custom_price: number | null }[] = [];
  const priceFix: { id: string; before: number | null; after: number }[] = [];
  for (const key of dealt) {
    const [store_id, product_id] = key.split("|");
    const last = latest.get(key);
    const price = last ? Math.round(last.unit_price) : null;
    const link = linkBy.get(key);
    if (!link) newLinks.push({ store_id, product_id, custom_price: price });
    else if (price != null && !link.updated_by && Number(link.custom_price) !== price) priceFix.push({ id: link.id, before: link.custom_price == null ? null : Number(link.custom_price), after: price });
  }

  // ---- 면세 품목
  const vatSeen = new Map<string, boolean>();
  for (const r of rows) if (r.product_id && r.supply_amount > 0) vatSeen.set(r.product_id, (vatSeen.get(r.product_id) ?? false) || r.vat_amount > 0);
  const toExempt = products.filter((p) => p.tax_type === "TAXABLE" && !p.updated_by && vatSeen.get(p.id) === false);
  console.log(`매장-품목 연결 추가 ${newLinks.length} · 전용단가 바로잡음 ${priceFix.length} · 면세로 바꿀 상품 ${toExempt.length}`);
  if (DRY) {
    console.log("면세:", toExempt.map((p) => p.name).join(", "));
    return;
  }

  for (let i = 0; i < rows.length; i += 500) ok(await db.from("ecount_sales_history").upsert(rows.slice(i, i + 500), { onConflict: "slip_no,line_no" }));
  // 다시 받은 기간에서 이카운트에서 지워진 줄은 이력에서도 뺀다
  for (const f of files) ok(await db.from("ecount_sales_history").delete().gte("slip_date", f.from).lte("slip_date", f.to).lt("imported_at", startedAt));

  if (priceFix.length + toExempt.length + newLinks.length > 0) {
    fs.writeFileSync(`data/ecount-import/backup-${startedAt.replace(/[:.]/g, "-")}.json`, JSON.stringify({ priceFix, newLinks, toExempt: toExempt.map((p) => ({ id: p.id, name: p.name, before: p.tax_type })) }, null, 1));
  }
  for (let i = 0; i < newLinks.length; i += 500) ok(await db.from("store_products").upsert(newLinks.slice(i, i + 500), { onConflict: "store_id,product_id", ignoreDuplicates: true }));
  for (const p of priceFix) ok(await db.from("store_products").update({ custom_price: p.after }).eq("id", p.id).is("updated_by", null));
  for (let i = 0; i < toExempt.length; i += 100) ok(await db.from("products").update({ tax_type: "EXEMPT" }).in("id", toExempt.slice(i, i + 100).map((p) => p.id)).is("updated_by", null));
  const { count } = await db.from("ecount_sales_history").select("id", { count: "exact", head: true });
  console.log(`저장 완료 — 판매 이력 총 ${count}줄`);
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
