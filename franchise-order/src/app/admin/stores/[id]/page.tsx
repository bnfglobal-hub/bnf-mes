import Link from "next/link";
import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { ChevronLeft } from "lucide-react";
import { requireRole, ADMIN_ROLES } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { auditLog } from "@/lib/audit";
import { saveStoreDoorPassword } from "@/lib/domain/address-data";
import { StoreProductsTab } from "@/components/admin/store-products-tab";
import { StoreAddressesTab } from "@/components/admin/store-addresses-tab";
import { ROLE_LABEL, DOW_LABEL } from "@/lib/constants";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const dynamic = "force-dynamic";

async function updateStore(formData: FormData) {
  "use server";
  const profile = await requireRole(ADMIN_ROLES);
  const admin = createAdminClient();
  const id = String(formData.get("id"));
  const { data: before } = await admin.from("stores").select("*").eq("id", id).single();
  if (!before) return;
  const deliveryDays = [0, 1, 2, 3, 4, 5, 6].filter((d) => formData.get(`dd_${d}`) === "on");
  const patch = {
    name: String(formData.get("name") ?? "").trim(),
    store_code: String(formData.get("store_code") ?? "").trim(),
    ecount_customer_code: String(formData.get("ecount_customer_code") ?? "").trim() || null,
    biz_no: String(formData.get("biz_no") ?? "").trim() || null,
    ceo_name: String(formData.get("ceo_name") ?? "").trim() || null,
    manager_name: String(formData.get("manager_name") ?? "").trim() || null,
    phone: String(formData.get("phone") ?? "").trim() || null,
    email: String(formData.get("email") ?? "").trim() || null,
    postal_code: String(formData.get("postal_code") ?? "").trim() || null,
    address1: String(formData.get("address1") ?? "").trim() || null,
    address2: String(formData.get("address2") ?? "").trim() || null,
    delivery_note: String(formData.get("delivery_note") ?? "").trim() || null,
    delivery_zone: String(formData.get("delivery_zone") ?? "").trim() || null,
    default_warehouse_id: String(formData.get("warehouse_id") ?? "") || null,
    delivery_days: deliveryDays.length ? deliveryDays : [1, 2, 3, 4, 5],
    order_cutoff: String(formData.get("order_cutoff") ?? "15:00"),
    min_order_amount: Number(formData.get("min_order_amount") ?? 0) || 0,
    min_amount_basis: String(formData.get("min_amount_basis") ?? "SUPPLY"),
    delivery_fee: Number(formData.get("delivery_fee") ?? 0) || 0,
    free_delivery_threshold: formData.get("free_delivery_threshold") ? Number(formData.get("free_delivery_threshold")) : null,
    payment_terms: String(formData.get("payment_terms") ?? "").trim() || null,
    is_active: formData.get("is_active") === "on",
    order_blocked: formData.get("order_blocked") === "on",
    is_dormant: formData.get("is_dormant") === "on",
    admin_memo: String(formData.get("admin_memo") ?? "").trim() || null,
    payment_mode: formData.get("payment_mode") === "PREPAID" ? "PREPAID" : "POSTPAID",
    credit_limit: formData.get("credit_limit") ? Math.max(0, Number(formData.get("credit_limit")) || 0) : null,
    price_grade_id: String(formData.get("price_grade_id") ?? "") || null,
    brand_id: String(formData.get("brand_id") ?? "") || null,
    statement_type: formData.get("statement_type") === "QTY_ONLY" ? "QTY_ONLY" : "PRICED",
    allow_general_products: formData.get("allow_general_products") === "on",
    updated_by: profile.id,
  };
  const { error } = await admin.from("stores").update(patch).eq("id", id);
  if (error) throw new Error(error.message);
  await saveStoreDoorPassword(id, String(formData.get("door_password") ?? ""));
  await auditLog({
    actorId: profile.id, actorName: profile.full_name, action: "STORE_UPDATE", entity: "stores", entityId: id,
    before: { min_order_amount: before.min_order_amount, order_blocked: before.order_blocked, is_active: before.is_active, payment_mode: before.payment_mode, credit_limit: before.credit_limit, price_grade_id: before.price_grade_id, brand_id: before.brand_id, statement_type: before.statement_type, allow_general_products: before.allow_general_products },
    after: { min_order_amount: patch.min_order_amount, order_blocked: patch.order_blocked, is_active: patch.is_active, payment_mode: patch.payment_mode, credit_limit: patch.credit_limit, price_grade_id: patch.price_grade_id, brand_id: patch.brand_id, statement_type: patch.statement_type, allow_general_products: patch.allow_general_products },
  });
  revalidatePath(`/admin/stores/${id}`);
}

export default async function StoreDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; pq?: string }> }) {
  const { id } = await params;
  const { tab = "info", pq = "" } = await searchParams;
  await requireRole(ADMIN_ROLES);
  const admin = createAdminClient();

  const [{ data: store }, { data: warehouses }, { data: grades }, { data: brands }, { data: priv }] = await Promise.all([
    admin.from("stores").select("*, brands(name)").eq("id", id).single(),
    admin.from("warehouses").select("id, name").eq("is_active", true),
    admin.from("price_grades").select("id, name").order("sort_order").order("name"),
    admin.from("brands").select("id, name, ecount_hq_customer_code").order("name"),
    admin.from("store_private").select("door_password").eq("store_id", id).maybeSingle(),
  ]);
  if (!store) notFound();

  const TABS = [
    { key: "info", label: "기본 정보" },
    { key: "products", label: "취급상품·단가" },
    { key: "addresses", label: "배송지" },
    { key: "users", label: "사용자" },
  ];

  return (
    <div>
      <div className="flex items-center gap-2">
        <Link href="/admin/stores" className="rounded-full p-1.5 hover:bg-gray-100" aria-label="뒤로"><ChevronLeft size={20} /></Link>
        <h1 className="text-xl font-bold">{store.name}</h1>
        <span className="font-mono text-xs text-muted">{store.store_code}</span>
        {(store.brands as { name?: string } | null)?.name && <Badge className="bg-gray-100 text-gray-600">{(store.brands as { name?: string }).name}</Badge>}
      </div>

      <div className="mt-4 flex gap-1.5">
        {TABS.map((t) => (
          <Link key={t.key} href={`/admin/stores/${id}?tab=${t.key}`}
            className={`rounded-full px-4 py-2 text-sm font-semibold ${tab === t.key ? "bg-primary text-white" : "bg-surface text-gray-600 border border-border"}`}>
            {t.label}
          </Link>
        ))}
      </div>

      {tab === "info" && (
        <form action={updateStore} className="mt-4 rounded-2xl border border-border bg-surface p-5">
          <input type="hidden" name="id" value={store.id} />
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <div><Label>상호 *</Label><Input name="name" required defaultValue={store.name} /></div>
            <div><Label>고객 고유코드 *</Label><Input name="store_code" required defaultValue={store.store_code} /></div>
            <div><Label>이카운트 거래처코드</Label><Input name="ecount_customer_code" defaultValue={store.ecount_customer_code ?? ""} /></div>
            <div><Label>사업자번호</Label><Input name="biz_no" defaultValue={store.biz_no ?? ""} /></div>
            <div><Label>대표자</Label><Input name="ceo_name" defaultValue={store.ceo_name ?? ""} /></div>
            <div><Label>담당자</Label><Input name="manager_name" defaultValue={store.manager_name ?? ""} /></div>
            <div><Label>전화번호</Label><Input name="phone" defaultValue={store.phone ?? ""} /></div>
            <div><Label>이메일</Label><Input name="email" type="email" defaultValue={store.email ?? ""} /></div>
            <div><Label>우편번호</Label><Input name="postal_code" defaultValue={store.postal_code ?? ""} /></div>
            <div><Label>프랜차이즈 브랜드</Label>
              <Select name="brand_id" defaultValue={store.brand_id ?? ""}>
                <option value="">브랜드 없음</option>
                {(brands ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </Select>
            </div>
            <div className="col-span-2"><Label>기본 배송지</Label><Input name="address1" defaultValue={store.address1 ?? ""} /></div>
            <div className="col-span-2 grid gap-3">
              <div><Label>상세 배송지 (정확한 적재 장소 기입)</Label><Input name="address2" defaultValue={store.address2 ?? ""} /></div>
              <div><Label>출입문 비밀번호</Label><Input name="door_password" maxLength={50} autoComplete="off" defaultValue={priv?.door_password ?? ""} placeholder="배송 기사·물류 담당자만 봅니다" /></div>
            </div>
            <div className="col-span-2"><Label>배송 요청사항</Label><Input name="delivery_note" defaultValue={store.delivery_note ?? ""} /></div>
            <div><Label>배송 권역</Label><Input name="delivery_zone" defaultValue={store.delivery_zone ?? ""} placeholder="예: 강남" /></div>
            <div><Label>기본 출고창고</Label>
              <Select name="warehouse_id" defaultValue={store.default_warehouse_id ?? ""}>
                <option value="">선택 안함</option>
                {(warehouses ?? []).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </Select>
            </div>
            <div><Label>주문 마감시간</Label><Input name="order_cutoff" type="time" defaultValue={String(store.order_cutoff).slice(0, 5)} /></div>
            <div><Label>최소 주문금액(원)</Label><Input name="min_order_amount" type="number" min={0} defaultValue={Number(store.min_order_amount)} /></div>
            <div><Label>최소금액 기준</Label>
              <Select name="min_amount_basis" defaultValue={store.min_amount_basis}>
                <option value="SUPPLY">공급가 기준</option><option value="WITH_VAT">VAT 포함 기준</option>
              </Select>
            </div>
            <div><Label>배송비(원)</Label><Input name="delivery_fee" type="number" min={0} defaultValue={Number(store.delivery_fee)} /></div>
            <div><Label>무료배송 기준(원)</Label><Input name="free_delivery_threshold" type="number" min={0} defaultValue={store.free_delivery_threshold != null ? Number(store.free_delivery_threshold) : undefined} /></div>
            <div><Label>결제조건</Label><Input name="payment_terms" defaultValue={store.payment_terms ?? ""} placeholder="예: 월말 정산" /></div>
            <div><Label>결제 방식</Label>
              <Select name="payment_mode" defaultValue={store.payment_mode ?? "POSTPAID"}>
                <option value="POSTPAID">후입금(외상)</option><option value="PREPAID">선입금(잔액 안에서 주문)</option>
              </Select>
            </div>
            <div><Label>외상 한도(원, 비우면 무제한)</Label><Input name="credit_limit" type="number" min={0} defaultValue={store.credit_limit != null ? Number(store.credit_limit) : undefined} /></div>
            <div><Label>단가 등급</Label>
              <Select name="price_grade_id" defaultValue={store.price_grade_id ?? ""}>
                <option value="">등급 없음(기본 공급가)</option>
                {(grades ?? []).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </Select>
            </div>
            <div className="col-span-2 md:col-span-4"><Label>관리자 메모</Label><Input name="admin_memo" defaultValue={store.admin_memo ?? ""} /></div>
          </div>

          <fieldset className="mt-5 rounded-xl border border-border p-4">
            <legend className="px-1.5 text-sm font-bold">거래명세서 · 품목 노출</legend>
            <div className="space-y-2 text-sm">
              <label className="flex items-start gap-2"><input type="radio" name="statement_type" value="PRICED" defaultChecked={store.statement_type !== "QTY_ONLY"} className="mt-0.5 h-4 w-4 accent-brand-600" />
                <span><b>단가 있음</b> <span className="text-muted">— 가맹점에 단가 있는 명세서를 보냅니다.</span></span></label>
              <label className="flex items-start gap-2"><input type="radio" name="statement_type" value="QTY_ONLY" defaultChecked={store.statement_type === "QTY_ONLY"} className="mt-0.5 h-4 w-4 accent-brand-600" />
                <span><b>단가 없음(수량만)</b> <span className="text-muted">— 이중전표: 프랜차이즈 본사 앞 단가 전표 + 가맹점 앞 수량 전표. 가맹점 앱에서도 금액을 숨깁니다.</span></span></label>
              {store.statement_type === "QTY_ONLY" && !(brands ?? []).find((b) => b.id === store.brand_id)?.ecount_hq_customer_code && (
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-700">브랜드의 본사 거래처코드가 없어 본사 전표를 만들 수 없습니다. <Link href="/admin/brands" className="underline">브랜드에서 입력하기</Link></p>
              )}
              <label className="flex items-start gap-2 border-t border-border pt-3"><input type="checkbox" name="allow_general_products" defaultChecked={store.allow_general_products} className="mt-0.5 h-4 w-4 accent-brand-600" />
                <span><b>범용 상품 노출 허용</b> <span className="text-muted">— 끄면 이 매장은 기존 거래품목만 봅니다.</span></span></label>
            </div>
          </fieldset>

          <div className="mt-4">
            <Label>배송요일</Label>
            <div className="flex gap-3">
              {DOW_LABEL.map((d, i) => (
                <label key={i} className="flex items-center gap-1 text-sm">
                  <input type="checkbox" name={`dd_${i}`} defaultChecked={(store.delivery_days ?? []).includes(i)} className="h-4 w-4 accent-brand-600" /> {d}
                </label>
              ))}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-4">
            <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" name="is_active" defaultChecked={store.is_active} className="h-4 w-4 accent-brand-600" /> 사용</label>
            <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" name="order_blocked" defaultChecked={store.order_blocked} className="h-4 w-4 accent-brand-600" /> 주문 차단</label>
            <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" name="is_dormant" defaultChecked={store.is_dormant} className="h-4 w-4 accent-brand-600" /> 휴면</label>
          </div>
          <Button type="submit" className="mt-5">저장</Button>
        </form>
      )}

      {tab === "products" && <StoreProductsTab storeId={id} brandId={store.brand_id} allowGeneral={store.allow_general_products} query={pq} />}
      {tab === "addresses" && <StoreAddressesTab storeId={id} />}
      {tab === "users" && <StoreUsersTab storeId={id} />}
    </div>
  );
}

async function StoreUsersTab({ storeId }: { storeId: string }) {
  const admin = createAdminClient();
  const { data: links } = await admin.from("store_users").select("profile_id").eq("store_id", storeId);
  const linked = (links ?? []).map((l) => l.profile_id as string);
  const base = admin.from("profiles").select("*");
  const { data: users } = await (linked.length ? base.or(`store_id.eq.${storeId},id.in.(${linked.join(",")})`) : base.eq("store_id", storeId)).order("created_at");
  return (
    <Card className="mt-4">
      <CardHeader>
        <CardTitle>가맹점 사용자</CardTitle>
        <p className="mt-1 text-xs text-muted">계정 생성/비밀번호 초기화는 <Link href="/admin/users" className="text-primary underline">사용자·권한</Link> 메뉴에서 할 수 있습니다.</p>
      </CardHeader>
      <CardContent>
        {(users ?? []).length === 0 ? <p className="py-6 text-center text-sm text-gray-400">등록된 사용자가 없습니다.</p> : (
          <table className="w-full text-sm">
            <thead><tr className="border-b border-border text-left text-xs text-muted">
              <th className="py-2">아이디</th><th className="py-2">이름</th><th className="py-2">역할</th><th className="py-2">연락처</th><th className="py-2">상태</th>
            </tr></thead>
            <tbody>
              {(users ?? []).map((u) => (
                <tr key={u.id} className="border-b border-gray-50">
                  <td className="py-2 font-mono text-xs">{u.username}</td>
                  <td className="py-2">{u.full_name}</td>
                  <td className="py-2">{ROLE_LABEL[u.role]}</td>
                  <td className="py-2 text-gray-500">{u.phone ?? "-"}</td>
                  <td className="py-2">{u.is_active ? <Badge className="bg-emerald-50 text-emerald-600">활성</Badge> : <Badge className="bg-gray-100 text-gray-500">중지</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </CardContent>
    </Card>
  );
}
