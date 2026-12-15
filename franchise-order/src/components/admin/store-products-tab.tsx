import { revalidatePath } from "next/cache";
import { requireRole, ADMIN_ROLES } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { auditLog } from "@/lib/audit";
import { loadVisibleProducts } from "@/lib/domain/visibility-data";
import { formatNumber } from "@/lib/utils";
import { STORAGE_LABEL, STORAGE_COLOR } from "@/lib/constants";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

async function setVisible(formData: FormData) {
  "use server";
  const profile = await requireRole(ADMIN_ROLES);
  const storeId = String(formData.get("store_id"));
  const productId = String(formData.get("product_id"));
  const visible = formData.get("visible") === "1";
  // 판매이력이 있는 품목은 연결을 지워도 다시 보이므로, 지우지 않고 '숨김'으로 남긴다
  await createAdminClient().from("store_products").upsert({ store_id: storeId, product_id: productId, is_visible: visible, updated_by: profile.id }, { onConflict: "store_id,product_id" });
  await auditLog({ actorId: profile.id, actorName: profile.full_name, action: visible ? "STORE_PRODUCT_SHOW" : "STORE_PRODUCT_HIDE", entity: "store_products", entityId: `${storeId}:${productId}` });
  revalidatePath(`/admin/stores/${storeId}`);
}

async function saveTerms(formData: FormData) {
  "use server";
  const profile = await requireRole(ADMIN_ROLES);
  const storeId = String(formData.get("store_id"));
  const productId = String(formData.get("product_id"));
  const admin = createAdminClient();
  const num = (k: string) => (formData.get(k) ? Math.max(0, Number(formData.get(k)) || 0) : null);
  const { data: before } = await admin.from("store_products").select("custom_price, is_soldout").eq("store_id", storeId).eq("product_id", productId).maybeSingle();
  const patch = { custom_price: num("custom_price"), min_order_qty: num("min_order_qty") || null, max_order_qty: num("max_order_qty") || null, is_soldout: formData.get("is_soldout") === "on", updated_by: profile.id };
  await admin.from("store_products").upsert({ store_id: storeId, product_id: productId, ...patch }, { onConflict: "store_id,product_id" });
  await auditLog({ actorId: profile.id, actorName: profile.full_name, action: "STORE_PRODUCT_UPDATE", entity: "store_products", entityId: `${storeId}:${productId}`, before: before ?? undefined, after: patch });
  revalidatePath(`/admin/stores/${storeId}`);
}

interface P { id: string; name: string; spec: string | null; storage_type: string; base_price: number; ecount_item_code: string | null; is_general: boolean; brand_id: string | null }
const COLS = "id, name, spec, storage_type, base_price, ecount_item_code, is_general, brand_id";

/** 매장 상세 > 취급상품·단가: 지금 보이는 품목 + 숨긴 품목 + 검색해서 추가 */
export async function StoreProductsTab({ storeId, brandId, allowGeneral, query }: { storeId: string; brandId: string | null; allowGeneral: boolean; query: string }) {
  const admin = createAdminClient();
  const q = query.replace(/[%,()"\\]/g, " ").trim();
  const [visible, { data: sps }, { data: found }] = await Promise.all([
    loadVisibleProducts(storeId),
    admin.from("store_products").select("product_id, custom_price, min_order_qty, max_order_qty, is_visible, is_soldout").eq("store_id", storeId).limit(1000),
    q ? admin.from("products").select(COLS).eq("is_active", true).or(`name.ilike.%${q}%,ecount_item_code.ilike.%${q}%`).order("name").limit(40) : Promise.resolve({ data: [] }),
  ]);
  const spMap = new Map((sps ?? []).map((s) => [s.product_id as string, s]));
  const own = [...visible].filter(([, v]) => v.source !== "GENERAL").map(([id]) => id);
  const generalCount = visible.size - own.length;
  const ids = [...new Set([...own, ...spMap.keys()])];
  const rows: P[] = [];
  for (let i = 0; i < ids.length; i += 150) {
    const { data } = await admin.from("products").select(COLS).in("id", ids.slice(i, i + 150));
    rows.push(...((data ?? []) as P[]));
  }
  rows.sort((a, b) => (visible.get(b.id)?.dealCount ?? -1) - (visible.get(a.id)?.dealCount ?? -1) || a.name.localeCompare(b.name, "ko"));

  const toggle = (id: string, show: boolean, label: string) => (
    <form action={setVisible}>
      <input type="hidden" name="store_id" value={storeId} /><input type="hidden" name="product_id" value={id} /><input type="hidden" name="visible" value={show ? "1" : "0"} />
      <button className={`whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-semibold ${show ? "bg-primary text-white" : "bg-gray-100 text-gray-600"}`}>{label}</button>
    </form>
  );
  const name = (p: P) => (
    <>
      <Badge className={STORAGE_COLOR[p.storage_type]}>{STORAGE_LABEL[p.storage_type]}</Badge>
      <span className="ml-1.5 font-medium">{p.name}</span> <span className="text-xs text-muted">{p.spec}</span>
    </>
  );
  const cell = "h-8 rounded-lg border border-border bg-surface px-1.5 text-right text-sm";

  return (
    <Card className="mt-4">
      <CardHeader>
        <CardTitle>이 매장에 보이는 품목 {own.length}개{allowGeneral ? ` + 범용 상품 ${generalCount}개` : ""}</CardTitle>
        <p className="mt-1 text-xs text-muted">거래한 적이 있거나 여기서 직접 추가한 품목만 매장에 보입니다. 다른 품목은 검색·주소 입력으로도 열리지 않아요. 전용 공급가를 비우면 단가 등급 → 기본 공급가 순으로 적용됩니다.</p>
      </CardHeader>
      <CardContent>
        <form method="get" className="flex max-w-lg gap-2">
          <input type="hidden" name="tab" value="products" />
          <Input name="pq" defaultValue={query} placeholder="추가할 품목 검색 (품명·품목코드)" aria-label="추가할 품목 검색" />
          <Button type="submit" variant="outline">검색</Button>
        </form>
        {q && (
          <ul className="mt-2 divide-y divide-gray-50 rounded-xl border border-border text-sm">
            {(found ?? []).length === 0 && <li className="px-3 py-4 text-center text-muted">찾은 품목이 없습니다.</li>}
            {((found ?? []) as P[]).map((p) => {
              const other = p.brand_id && p.brand_id !== brandId;
              return (
                <li key={p.id} className="flex items-center justify-between gap-3 px-3 py-2">
                  <span className="min-w-0">{name(p)}</span>
                  {other ? <span className="shrink-0 text-xs text-muted">다른 브랜드 전용</span> : visible.has(p.id) ? <span className="shrink-0 text-xs text-muted">이미 보임</span> : toggle(p.id, true, "추가")}
                </li>
              );
            })}
          </ul>
        )}

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[880px] text-sm">
            <thead><tr className="border-b border-border text-left text-xs text-muted">
              <th className="py-2 pr-2">품명</th><th className="py-2 pr-2">최근 거래</th><th className="py-2 pr-2 text-right">기본가</th>
              <th className="py-2 pr-2 text-right">전용 공급가</th><th className="py-2 pr-2">최소/최대</th><th className="py-2 pr-2">품절</th><th className="py-2 pr-2"></th><th className="py-2"></th>
            </tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={8} className="py-10 text-center text-muted">보이는 품목이 없습니다. 위에서 검색해 추가해 주세요.</td></tr>}
              {rows.map((p) => {
                const sp = spMap.get(p.id);
                const v = visible.get(p.id);
                const form = `t-${p.id}`;
                return (
                  <tr key={p.id} className={`border-b border-gray-50 ${v ? "" : "opacity-55"}`}>
                    <td className="py-1.5 pr-2">{name(p)}</td>
                    <td className="whitespace-nowrap py-1.5 pr-2 text-xs text-muted">{v?.lastDealt ? `${v.lastDealt} · ${v.dealCount}번` : v ? "직접 추가" : "안 보임"}</td>
                    <td className="py-1.5 pr-2 text-right tabular-nums text-gray-500">{formatNumber(Number(p.base_price))}</td>
                    <td className="py-1.5 pr-2 text-right"><input form={form} name="custom_price" type="number" min={0} step="any" aria-label="전용 공급가" defaultValue={sp?.custom_price != null ? Number(sp.custom_price) : ""} className={`${cell} w-24`} /></td>
                    <td className="whitespace-nowrap py-1.5 pr-2">
                      <input form={form} name="min_order_qty" type="number" min={1} aria-label="최소 수량" defaultValue={sp?.min_order_qty ?? ""} className={`${cell} w-14`} />
                      <span className="mx-0.5 text-gray-300">/</span>
                      <input form={form} name="max_order_qty" type="number" min={1} aria-label="최대 수량" defaultValue={sp?.max_order_qty ?? ""} className={`${cell} w-14`} />
                    </td>
                    <td className="py-1.5 pr-2"><input form={form} type="checkbox" name="is_soldout" aria-label="품절" defaultChecked={!!sp?.is_soldout} className="h-4 w-4 accent-brand-600" /></td>
                    <td className="py-1.5 pr-2">
                      <form id={form} action={saveTerms}>
                        <input type="hidden" name="store_id" value={storeId} /><input type="hidden" name="product_id" value={p.id} />
                        <button className="rounded-lg bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-600 hover:bg-brand-100 hover:text-primary">저장</button>
                      </form>
                    </td>
                    <td className="py-1.5">{v ? toggle(p.id, false, "숨기기") : toggle(p.id, true, "보이기")}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
