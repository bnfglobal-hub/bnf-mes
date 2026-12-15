import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { productMatcher, storeMatcher, type MatchProduct, type MatchStore } from "./sales-match";

/** 매장·상품이 비어 있는 판매 이력 줄을 지금 등록된 매장·상품으로 다시 맞춘다. 이미 연결된 줄은 건드리지 않는다. */
export async function rematchSales(): Promise<{ stores: number; products: number }> {
  const admin = createAdminClient();
  const products: MatchProduct[] = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await admin.from("products").select("id, name, spec, ecount_item_code, product_categories(name)").order("id").range(i, i + 999);
    if (error) throw new Error(error.message);
    products.push(...data.map((p) => ({ ...p, group: (p.product_categories as unknown as { name: string } | null)?.name ?? null })));
    if (data.length < 1000) break;
  }
  const { data: stores } = await admin.from("stores").select("id, ecount_customer_code, biz_no").limit(1000);
  const findProduct = productMatcher(products);
  const findStore = storeMatcher((stores ?? []) as MatchStore[]);

  const items = new Set<string>();
  const customers = new Map<string, { customer_name: string; customer_code: string | null; biz_no: string | null }>();
  for (let i = 0; ; i += 1000) {
    const { data, error } = await admin.from("ecount_sales_history").select("item_name, customer_name, customer_code, biz_no, store_id, product_id")
      .or("store_id.is.null,product_id.is.null").order("id").range(i, i + 999);
    if (error) throw new Error(error.message);
    for (const r of data) {
      if (!r.product_id) items.add(r.item_name);
      if (!r.store_id) customers.set(r.customer_name, r);
    }
    if (data.length < 1000) break;
  }
  const result = { stores: 0, products: 0 };
  for (const name of items) {
    const p = findProduct(name);
    if (!p) continue;
    const { count } = await admin.from("ecount_sales_history").update({ product_id: p.id, item_code: p.ecount_item_code }, { count: "exact" }).eq("item_name", name).is("product_id", null);
    result.products += count ?? 0;
  }
  for (const c of customers.values()) {
    const s = findStore(c.customer_code, c.biz_no);
    if (!s) continue;
    const { count } = await admin.from("ecount_sales_history").update({ store_id: s.id }, { count: "exact" }).eq("customer_name", c.customer_name).is("store_id", null);
    result.stores += count ?? 0;
  }
  return result;
}
