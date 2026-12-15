import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { ChevronLeft } from "lucide-react";
import { requireRole, ADMIN_ROLES } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { auditLog } from "@/lib/audit";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";

export const dynamic = "force-dynamic";

async function updateProduct(formData: FormData) {
  "use server";
  const profile = await requireRole(ADMIN_ROLES);
  const admin = createAdminClient();
  const id = String(formData.get("id"));
  const { data: before } = await admin.from("products").select("*").eq("id", id).single();
  if (!before) return;
  const patch = {
    name: String(formData.get("name") ?? "").trim(),
    category_id: String(formData.get("category_id") ?? "") || null,
    brand_id: String(formData.get("brand_id") ?? "") || null,
    ecount_item_code: String(formData.get("ecount_item_code") ?? "").trim() || null,
    spec: String(formData.get("spec") ?? "").trim() || null,
    barcode: String(formData.get("barcode") ?? "").trim() || null,
    storage_type: String(formData.get("storage_type")),
    tax_type: String(formData.get("tax_type")),
    base_price: Number(formData.get("base_price") ?? 0),
    retail_price: formData.get("retail_price") ? Number(formData.get("retail_price")) : null,
    box_qty: formData.get("box_qty") ? Number(formData.get("box_qty")) : null,
    order_unit: String(formData.get("order_unit") ?? "EA"),
    min_order_qty: Number(formData.get("min_order_qty") ?? 1) || 1,
    max_order_qty: formData.get("max_order_qty") ? Number(formData.get("max_order_qty")) : null,
    qty_step: Number(formData.get("qty_step") ?? 1) || 1,
    thumbnail_url: String(formData.get("thumbnail_url") ?? "").trim() || null,
    description: String(formData.get("description") ?? "").trim() || null,
    sort_order: Number(formData.get("sort_order") ?? 0) || 0,
    is_general: formData.get("is_general") === "on",
    is_soldout: formData.get("is_soldout") === "on",
    is_discontinued: formData.get("is_discontinued") === "on",
    is_new: formData.get("is_new") === "on",
    is_recommended: formData.get("is_recommended") === "on",
    is_active: formData.get("is_active") === "on",
    is_market_price: formData.get("is_market_price") === "on",
    allow_box_order: formData.get("allow_box_order") === "on",
    is_set: formData.get("is_set") === "on",
    requires_trace_no: formData.get("requires_trace_no") === "on",
    cost_price: formData.get("cost_price") ? Math.max(0, Number(formData.get("cost_price")) || 0) : null,
    supplier_id: String(formData.get("supplier_id") ?? "") || null,
    warehouse_id: String(formData.get("warehouse_id") ?? "") || null,
    updated_by: profile.id,
  };
  await admin.from("products").update(patch).eq("id", id);
  await auditLog({
    actorId: profile.id, actorName: profile.full_name, action: "PRODUCT_UPDATE", entity: "products", entityId: id,
    before: { name: before.name, base_price: before.base_price, is_soldout: before.is_soldout, is_active: before.is_active },
    after: { name: patch.name, base_price: patch.base_price, is_soldout: patch.is_soldout, is_active: patch.is_active },
  });
  revalidatePath("/admin/products");
  redirect("/admin/products");
}

/** 세트 구성품 추가/삭제 */
async function addSetItem(formData: FormData) {
  "use server";
  const profile = await requireRole(ADMIN_ROLES);
  const admin = createAdminClient();
  const setId = String(formData.get("set_id"));
  const componentId = String(formData.get("component_id") ?? "");
  const qty = Math.max(1, Math.floor(Number(formData.get("qty") ?? 1)) || 1);
  if (!componentId || componentId === setId) return;
  await admin.from("product_set_items").upsert({ set_product_id: setId, component_product_id: componentId, qty }, { onConflict: "set_product_id,component_product_id" });
  await auditLog({ actorId: profile.id, actorName: profile.full_name, action: "PRODUCT_SET_ITEM_UPSERT", entity: "product_set_items", entityId: `${setId}:${componentId}`, after: { qty } });
  revalidatePath(`/admin/products/${setId}`);
}

async function removeSetItem(formData: FormData) {
  "use server";
  const profile = await requireRole(ADMIN_ROLES);
  const admin = createAdminClient();
  const id = String(formData.get("id"));
  const setId = String(formData.get("set_id"));
  await admin.from("product_set_items").delete().eq("id", id).eq("set_product_id", setId);
  await auditLog({ actorId: profile.id, actorName: profile.full_name, action: "PRODUCT_SET_ITEM_DELETE", entity: "product_set_items", entityId: id });
  revalidatePath(`/admin/products/${setId}`);
}

export default async function ProductEditPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireRole(ADMIN_ROLES);
  const admin = createAdminClient();
  const { data: p } = await admin.from("products").select("*").eq("id", id).single();
  if (!p) notFound();
  const [{ data: suppliers }, { data: warehouses }, { data: setItems }, { data: allProducts }, { data: categories }, { data: brands }] = await Promise.all([
    admin.from("suppliers").select("id, name").eq("is_active", true).order("name"),
    admin.from("warehouses").select("id, name").eq("is_active", true).order("name"),
    admin.from("product_set_items").select("id, qty, products:component_product_id(name, spec)").eq("set_product_id", id),
    p.is_set ? admin.from("products").select("id, name, spec").eq("is_active", true).eq("is_set", false).neq("id", id).order("name") : Promise.resolve({ data: [] as { id: string; name: string; spec: string | null }[] }),
    admin.from("product_categories").select("id, name").order("sort_order").order("name"),
    admin.from("brands").select("id, name").order("name"),
  ]);

  const CHECKS = [
    { name: "is_active", label: "사용", checked: p.is_active },
    { name: "is_general", label: "범용 상품 (끄면 프랜차이즈 전용상품)", checked: p.is_general },
    { name: "is_soldout", label: "품절", checked: p.is_soldout },
    { name: "is_discontinued", label: "판매중지", checked: p.is_discontinued },
    { name: "is_new", label: "신상품", checked: p.is_new },
    { name: "is_recommended", label: "추천상품", checked: p.is_recommended },
    { name: "is_market_price", label: "시가 품목 (출고 시 단가 확정)", checked: p.is_market_price },
    { name: "allow_box_order", label: "박스 단위 주문 허용", checked: p.allow_box_order },
    { name: "is_set", label: "세트 품목", checked: p.is_set },
    { name: "requires_trace_no", label: "축산물 이력번호 필요", checked: p.requires_trace_no },
  ];

  return (
    <div className="max-w-3xl">
      <div className="flex items-center gap-2">
        <Link href="/admin/products" className="rounded-full p-1.5 hover:bg-gray-100" aria-label="뒤로"><ChevronLeft size={20} /></Link>
        <h1 className="text-xl font-bold">상품 수정 — {p.name}</h1>
      </div>

      <form action={updateProduct} className="mt-4 rounded-2xl border border-border bg-surface p-5">
        <input type="hidden" name="id" value={p.id} />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          <div className="col-span-2"><Label>품명 *</Label><Input name="name" required defaultValue={p.name} maxLength={100} /></div>
          <div><Label>이카운트 품목코드</Label><Input name="ecount_item_code" defaultValue={p.ecount_item_code ?? ""} maxLength={30} /></div>
          <div><Label>규격</Label><Input name="spec" defaultValue={p.spec ?? ""} maxLength={50} /></div>
          <div><Label>바코드</Label><Input name="barcode" defaultValue={p.barcode ?? ""} maxLength={30} /></div>
          <div><Label>정렬순서</Label><Input name="sort_order" type="number" defaultValue={p.sort_order} /></div>
          <div><Label>분류</Label>
            <Select name="category_id" defaultValue={p.category_id ?? ""}>
              <option value="">분류 없음</option>
              {(categories ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </div>
          <div><Label>전용 브랜드</Label>
            <Select name="brand_id" defaultValue={p.brand_id ?? ""}>
              <option value="">정하지 않음</option>
              {(brands ?? []).map((b) => <option key={b.id} value={b.id}>{b.name} 매장에만</option>)}
            </Select>
          </div>
          <div><Label>보관구분</Label>
            <Select name="storage_type" defaultValue={p.storage_type}>
              <option value="ROOM">상온</option><option value="CHILLED">냉장</option><option value="FROZEN">냉동</option>
            </Select>
          </div>
          <div><Label>과세구분</Label>
            <Select name="tax_type" defaultValue={p.tax_type}>
              <option value="TAXABLE">과세</option><option value="EXEMPT">면세</option>
            </Select>
          </div>
          <div><Label>주문단위</Label><Input name="order_unit" defaultValue={p.order_unit} maxLength={10} /></div>
          <div><Label>기본 공급가(원)</Label><Input name="base_price" type="number" min={0} defaultValue={Number(p.base_price)} /></div>
          <div><Label>소비자가(원)</Label><Input name="retail_price" type="number" min={0} defaultValue={p.retail_price != null ? Number(p.retail_price) : undefined} /></div>
          <div><Label>박스 입수량</Label><Input name="box_qty" type="number" min={1} defaultValue={p.box_qty ?? undefined} /></div>
          <div><Label>최소주문수량</Label><Input name="min_order_qty" type="number" min={1} defaultValue={p.min_order_qty} /></div>
          <div><Label>최대주문수량</Label><Input name="max_order_qty" type="number" min={1} defaultValue={p.max_order_qty ?? undefined} /></div>
          <div><Label>수량 증감단위</Label><Input name="qty_step" type="number" min={1} defaultValue={p.qty_step} /></div>
          <div><Label>매입 원가(원)</Label><Input name="cost_price" type="number" min={0} defaultValue={p.cost_price != null ? Number(p.cost_price) : undefined} placeholder="경영 지표 마진 계산용" /></div>
          <div><Label>협력사(직송)</Label>
            <Select name="supplier_id" defaultValue={p.supplier_id ?? ""}>
              <option value="">없음(우리 물류센터 출고)</option>
              {(suppliers ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </div>
          <div><Label>담당 물류센터</Label>
            <Select name="warehouse_id" defaultValue={p.warehouse_id ?? ""}>
              <option value="">가맹점 기본 창고 따름</option>
              {(warehouses ?? []).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </Select>
          </div>
          <div className="col-span-2 md:col-span-3"><Label>썸네일 URL</Label><Input name="thumbnail_url" defaultValue={p.thumbnail_url ?? ""} /></div>
          <div className="col-span-2 md:col-span-3"><Label>설명</Label><Input name="description" defaultValue={p.description ?? ""} maxLength={500} /></div>
        </div>
        <div className="mt-4 flex flex-wrap gap-4">
          {CHECKS.map((c) => (
            <label key={c.name} className="flex items-center gap-1.5 text-sm">
              <input type="checkbox" name={c.name} defaultChecked={c.checked} className="h-4 w-4 accent-brand-600" /> {c.label}
            </label>
          ))}
        </div>
        <Button type="submit" className="mt-5">저장</Button>
      </form>

      {p.is_set && (
        <section className="mt-4 rounded-2xl border border-border bg-surface p-5">
          <h2 className="font-bold">세트 구성품</h2>
          <p className="mt-1 text-xs text-muted">세트 1개를 주문하면 피킹 리스트에 아래 구성품이 함께 표시됩니다.</p>
          <ul className="mt-3 divide-y divide-border text-sm">
            {(setItems ?? []).map((si) => {
              const c = si.products as unknown as { name: string; spec: string | null } | null;
              return (
                <li key={si.id} className="flex items-center justify-between py-2">
                  <span>{c?.name} {c?.spec ? <span className="text-muted">({c.spec})</span> : null} × {si.qty}</span>
                  <form action={removeSetItem}>
                    <input type="hidden" name="id" value={si.id} /><input type="hidden" name="set_id" value={p.id} />
                    <Button type="submit" size="sm" variant="outline">빼기</Button>
                  </form>
                </li>
              );
            })}
            {(setItems ?? []).length === 0 && <li className="py-2 text-muted">아직 구성품이 없습니다.</li>}
          </ul>
          <form action={addSetItem} className="mt-3 flex flex-wrap items-end gap-2">
            <input type="hidden" name="set_id" value={p.id} />
            <div className="min-w-60 flex-1"><Label>구성품</Label>
              <Select name="component_id" required defaultValue="">
                <option value="" disabled>상품 선택</option>
                {(allProducts ?? []).map((x) => <option key={x.id} value={x.id}>{x.name}{x.spec ? ` (${x.spec})` : ""}</option>)}
              </Select>
            </div>
            <div className="w-24"><Label>수량</Label><Input name="qty" type="number" min={1} defaultValue={1} /></div>
            <Button type="submit">추가</Button>
          </form>
        </section>
      )}
    </div>
  );
}
