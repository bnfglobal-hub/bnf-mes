"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole, ADMIN_ROLES, STAFF_ROLES } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { changeOrderStatus, applyOrderItemChanges } from "@/lib/domain/order-service";
import { processSyncQueue, syncStocks, getEcountClient, getEcountReadClient, ensureSaleVouchers, isAutoSaleEnabled, importEcountItems } from "@/lib/ecount/service";
import { rematchSales } from "@/lib/domain/sales-data";
import { auditLog } from "@/lib/audit";
import { initialAuthFields } from "@/lib/initial-password";
import { notifyStore } from "@/lib/notify";
import { usernameToEmail, isValidUsername, normalizeUsername } from "@/lib/login-domain";

// ---------- 주문 ----------

export async function orderStatusAction(orderId: string, toStatus: string, reason?: string) {
  const profile = await requireRole(STAFF_ROLES);
  // 창고 직원은 피킹/출고 관련 상태만
  if (profile.role === "warehouse" && !["PICKING", "PICKED", "SHIPPED", "PARTIALLY_SHIPPED", "DELIVERED"].includes(toStatus)) {
    return { ok: false, error: "권한이 없습니다." };
  }
  const r = await changeOrderStatus({ orderId, toStatus, actorId: profile.id, actorName: profile.full_name, reason });
  revalidatePath("/admin/orders");
  revalidatePath(`/admin/orders/${orderId}`);
  return r;
}

export async function bulkConfirmAction(orderIds: string[]) {
  const profile = await requireRole(ADMIN_ROLES);
  let ok = 0, fail = 0;
  for (const id of orderIds) {
    const r = await changeOrderStatus({ orderId: id, toStatus: "CONFIRMED", actorId: profile.id, actorName: profile.full_name });
    if (r.ok) ok++; else fail++;
  }
  revalidatePath("/admin/orders");
  return { ok: true, confirmed: ok, failed: fail };
}

/** 관리자 주문 수량 수정 (감사 이력 포함) */
export async function updateOrderItemsAction(orderId: string, changes: { orderItemId: string; qty: number }[], reason: string) {
  const profile = await requireRole(ADMIN_ROLES);
  const admin = createAdminClient();
  const { data: order } = await admin.from("orders").select("status").eq("id", orderId).single();
  if (!order) return { ok: false, error: "주문을 찾을 수 없습니다." };
  if (!["PENDING", "CONFIRMED"].includes(order.status)) return { ok: false, error: "접수/확정 상태에서만 수정할 수 있습니다." };
  const res = await applyOrderItemChanges(orderId, changes);
  if (!res.ok) return { ok: false, error: res.error };

  await auditLog({ actorId: profile.id, actorName: profile.full_name, action: "ORDER_ITEMS_UPDATE", entity: "orders", entityId: orderId, before: res.before, after: { ...res.after, reason } });
  await admin.from("order_status_histories").insert({ order_id: orderId, from_status: order.status, to_status: order.status, changed_by: profile.id, reason: `수량 수정: ${reason}` });
  await notifyStore(res.storeId!, "ORDER_UPDATED", "주문이 수정되었습니다", `${res.orderNo} — ${reason}`, `/app/orders/${orderId}`);
  revalidatePath(`/admin/orders/${orderId}`);
  return { ok: true };
}

/** 시가 단가 확정 · 축산물 이력번호 입력 (출고 전후 모두 가능, 취소/반려 제외) */
export async function updateOrderLineDetailsAction(orderId: string, changes: { orderItemId: string; unitPrice?: number; traceNo?: string | null }[]) {
  const profile = await requireRole(STAFF_ROLES);
  const admin = createAdminClient();
  const { data: order } = await admin.from("orders").select("status").eq("id", orderId).single();
  if (!order) return { ok: false, error: "주문을 찾을 수 없습니다." };
  if (["CANCELLED", "REJECTED"].includes(order.status)) return { ok: false, error: "취소·반려된 주문입니다." };
  for (const c of changes) {
    if (c.unitPrice !== undefined && (!Number.isFinite(c.unitPrice) || c.unitPrice < 0 || c.unitPrice > 100_000_000)) return { ok: false, error: "단가를 확인해 주세요." };
    if (c.traceNo && c.traceNo.length > 40) return { ok: false, error: "이력번호가 너무 깁니다." };
  }
  if (profile.role === "warehouse" && changes.some((c) => c.unitPrice !== undefined)) return { ok: false, error: "단가는 관리자만 확정할 수 있습니다." };
  const res = await applyOrderItemChanges(orderId, changes);
  if (!res.ok) return { ok: false, error: res.error };
  await auditLog({ actorId: profile.id, actorName: profile.full_name, action: "ORDER_LINE_DETAILS", entity: "orders", entityId: orderId, before: res.before, after: res.after });
  revalidatePath(`/admin/orders/${orderId}`);
  return { ok: true };
}

// ---------- 피킹/출고 ----------

export async function setPickedQtyAction(orderItemId: string, pickedQty: number) {
  const profile = await requireRole(STAFF_ROLES);
  const admin = createAdminClient();
  const { data: item } = await admin.from("order_items").select("id, qty, order_id").eq("id", orderItemId).single();
  if (!item) return { ok: false, error: "품목을 찾을 수 없습니다." };
  const shortage = Math.max(0, item.qty - pickedQty);
  await admin.from("order_items").update({ shipped_qty: pickedQty, unshipped_reason: shortage > 0 ? "재고 부족" : null }).eq("id", orderItemId);
  await auditLog({ actorId: profile.id, actorName: profile.full_name, action: "PICKING_QTY", entity: "order_items", entityId: orderItemId, after: { pickedQty, shortage } });
  revalidatePath("/admin/picking");
  return { ok: true };
}

const shipSchema = z.object({
  orderId: z.string().uuid(),
  driverName: z.string().max(30).optional(),
  vehicleNo: z.string().max(20).optional(),
  trackingNo: z.string().max(40).optional(),
  memo: z.string().max(300).optional(),
});

export async function createShipmentAction(input: z.infer<typeof shipSchema>) {
  const profile = await requireRole(STAFF_ROLES);
  const parsed = shipSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "입력값이 올바르지 않습니다." };
  const admin = createAdminClient();
  const { data: order } = await admin.from("orders").select("id, order_no, status, store_id, order_items(id, qty, shipped_qty)").eq("id", input.orderId).single();
  if (!order) return { ok: false, error: "주문을 찾을 수 없습니다." };

  const items = order.order_items as { id: string; qty: number; shipped_qty: number }[];
  const anyShort = items.some((i) => (i.shipped_qty || i.qty) < i.qty);
  // shipped_qty가 0(피킹 입력 안함)이면 전량 출고 처리
  for (const i of items) {
    if (!i.shipped_qty) await admin.from("order_items").update({ shipped_qty: i.qty }).eq("id", i.id);
  }

  const { data: shipment } = await admin.from("shipments").insert({
    order_id: order.id, driver_name: parsed.data.driverName ?? null, vehicle_no: parsed.data.vehicleNo ?? null,
    tracking_no: parsed.data.trackingNo ?? null, memo: parsed.data.memo ?? null,
    departed_at: new Date().toISOString(), created_by: profile.id,
  }).select("id").single();
  if (shipment) {
    await admin.from("shipment_items").insert(items.map((i) => ({ shipment_id: shipment.id, order_item_id: i.id, qty: i.shipped_qty || i.qty })));
  }
  await admin.from("inventory_reservations").update({ released: true }).eq("order_id", order.id);
  const r = await changeOrderStatus({
    orderId: order.id, toStatus: anyShort ? "PARTIALLY_SHIPPED" : "SHIPPED",
    actorId: profile.id, actorName: profile.full_name,
  });
  revalidatePath("/admin/shipping");
  revalidatePath("/admin/orders");
  return r;
}

// ---------- 이카운트 ----------

export async function runSyncQueueAction() {
  await requireRole(ADMIN_ROLES);
  const r = await processSyncQueue(3);
  revalidatePath("/admin/ecount");
  revalidatePath("/admin/orders");
  return { ok: true, ...r };
}

/** 전표 1건 다시 보내기. '수동 확인' 작업은 관리자가 이카운트에 전표가 없는 것을 확인한 뒤 눌러야 한다. */
export async function retrySyncJobAction(jobId: string) {
  const profile = await requireRole(ADMIN_ROLES);
  const admin = createAdminClient();
  const { data: job } = await admin.from("ecount_sync_jobs").select("order_id, status, job_type").eq("id", jobId).single();
  if (!job) return { ok: false, message: "전송 작업을 찾을 수 없습니다." };
  if (job.job_type !== "SALE_PUSH") return { ok: false, message: "예전 방식의 작업입니다. 주문 상세에서 전표 만들기를 눌러 주세요." };
  if (["SUCCESS", "SYNCING"].includes(job.status)) return { ok: false, message: "이미 보냈거나 보내는 중입니다." };
  if (job.status === "MANUAL_REVIEW") await admin.from("ecount_sync_jobs").update({ status: "FAILED" }).eq("id", jobId).eq("status", "MANUAL_REVIEW");
  await auditLog({ actorId: profile.id, actorName: profile.full_name, action: "ERP_RETRY", entity: "ecount_sync_jobs", entityId: jobId });
  return sendOrderVouchers(job.order_id);
}

/** 이카운트에 전표가 이미 있는 것을 확인 → 완료로 표시 */
export async function markSyncJobDoneAction(jobId: string) {
  const profile = await requireRole(ADMIN_ROLES);
  const admin = createAdminClient();
  const { data: job } = await admin.from("ecount_sync_jobs").update({ status: "SUCCESS", next_retry_at: null, last_error_code: null, last_error_message: "관리자가 이카운트에서 확인함" })
    .eq("id", jobId).eq("status", "MANUAL_REVIEW").select("order_id").maybeSingle();
  if (!job) return { ok: false, message: "확인할 수 있는 상태가 아닙니다." };
  await auditLog({ actorId: profile.id, actorName: profile.full_name, action: "ERP_MARK_DONE", entity: "ecount_sync_jobs", entityId: jobId });
  await ensureSaleVouchers(job.order_id);
  revalidatePath("/admin/ecount");
  return { ok: true, message: "완료로 표시했습니다." };
}

export async function requeueOrderAction(orderId: string) {
  const profile = await requireRole(ADMIN_ROLES);
  await auditLog({ actorId: profile.id, actorName: profile.full_name, action: "ERP_SEND", entity: "orders", entityId: orderId });
  return sendOrderVouchers(orderId);
}

async function sendOrderVouchers(orderId: string): Promise<{ ok: boolean; message: string }> {
  await ensureSaleVouchers(orderId, true);
  revalidatePath(`/admin/orders/${orderId}`);
  revalidatePath("/admin/ecount");
  if (!isAutoSaleEnabled()) return { ok: true, message: "자동입력이 꺼져 있어 전표 내용만 새로 만들었습니다. 이카운트에는 보내지 않았습니다." };
  const r = await processSyncQueue(2, orderId);
  return { ok: r.failed === 0, message: r.failed > 0 ? "보내지 못한 전표가 있습니다. 오류 내용을 확인해 주세요." : `전표 ${r.success}건을 보냈습니다.` };
}

/** 전표 설정: 배송비 품목코드 / 수량 전표 창고 */
export async function saveSaleSettingsAction(formData: FormData) {
  const profile = await requireRole(ADMIN_ROLES);
  const value = {
    deliveryItemCode: String(formData.get("delivery_item_code") ?? "").trim().slice(0, 20) || null,
    storeQtyWarehouseCode: String(formData.get("store_qty_warehouse") ?? "").trim().slice(0, 10) || null,
  };
  await createAdminClient().from("system_settings").upsert({ key: "ecount.sale", value, updated_by: profile.id });
  await auditLog({ actorId: profile.id, actorName: profile.full_name, action: "ECOUNT_SALE_SETTINGS", entity: "system_settings", entityId: "ecount.sale", after: value });
  revalidatePath("/admin/ecount");
}

export async function testEcountConnectionAction() {
  await requireRole(ADMIN_ROLES);
  const writeClient = getEcountClient();
  const readClient = getEcountReadClient();

  const write = await writeClient.testConnection();
  // 읽기 클라이언트가 다를 때만 별도로 확인 (같으면 중복 호출·로그인 제한 낭비)
  const read = readClient.mode === writeClient.mode ? null : await readClient.testConnection();

  const parts = [
    `전표 발행: ${writeClient.mode === "REAL" ? "실서버" : "Mock(실전송 안함)"} — ${write.message}`,
  ];
  if (read) {
    parts.push(`품목·재고 조회: 실서버 — ${read.ok ? "정상" : "실패"} (${read.message})`);
  }
  return { ok: write.ok && (read?.ok ?? true), message: parts.join("\n"), mode: writeClient.mode };
}

/** 이카운트 품목 마스터 가져오기 (읽기 전용 — 이카운트 데이터를 변경하지 않음) */
export async function importEcountItemsAction() {
  const profile = await requireRole(ADMIN_ROLES);
  try {
    const r = await importEcountItems();
    await auditLog({
      actorId: profile.id, actorName: profile.full_name, action: "ECOUNT_ITEM_IMPORT",
      entity: "products", after: r,
    });
    revalidatePath("/admin/products");
    return { ok: true, ...r };
  } catch (e) {
    return { ok: false, added: 0, updated: 0, total: 0, error: e instanceof Error ? e.message : "가져오기 실패" };
  }
}

/** 상품 구분 바꾸기: 범용 상품 / 프랜차이즈 전용상품. 범용은 '범용 상품 노출 허용' 매장에만 추가로 보인다. */
export async function setGeneralProductsAction(productIds: string[], isGeneral: boolean) {
  const profile = await requireRole(ADMIN_ROLES);
  if (productIds.length === 0) return { ok: false, error: "선택된 상품이 없습니다." };
  const admin = createAdminClient();
  const { error } = await admin.from("products").update({ is_general: isGeneral, updated_by: profile.id }).in("id", productIds);
  if (error) return { ok: false, error: error.message };
  await auditLog({
    actorId: profile.id, actorName: profile.full_name,
    action: isGeneral ? "PRODUCT_SET_GENERAL" : "PRODUCT_UNSET_GENERAL",
    entity: "products", after: { count: productIds.length, productIds },
  });
  revalidatePath("/admin/products");
  return { ok: true, count: productIds.length };
}

/** 선택한 상품의 분류를 한 번에 바꾸기 */
export async function setProductsCategoryAction(productIds: string[], categoryId: string) {
  const profile = await requireRole(ADMIN_ROLES);
  if (productIds.length === 0) return { ok: false, error: "선택된 상품이 없습니다." };
  const admin = createAdminClient();
  const { data: cat } = await admin.from("product_categories").select("id, name").eq("id", categoryId).maybeSingle();
  if (!cat) return { ok: false, error: "분류를 골라 주세요." };
  const { error } = await admin.from("products").update({ category_id: cat.id, updated_by: profile.id }).in("id", productIds);
  if (error) return { ok: false, error: error.message };
  await auditLog({ actorId: profile.id, actorName: profile.full_name, action: "PRODUCT_SET_CATEGORY", entity: "products", after: { category: cat.name, count: productIds.length, productIds } });
  revalidatePath("/admin/products");
  return { ok: true, count: productIds.length, name: cat.name };
}

/** 범용 상품 분류 추가 / 이름 바꾸기 */
export async function saveGeneralCategoryAction(formData: FormData) {
  const profile = await requireRole(ADMIN_ROLES);
  const name = String(formData.get("name") ?? "").trim().slice(0, 30);
  const id = String(formData.get("id") ?? "");
  if (!name) return;
  const admin = createAdminClient();
  if (id) {
    await admin.from("product_categories").update({ name }).eq("id", id).not("parent_id", "is", null);
  } else {
    const { data: parent } = await admin.from("product_categories").select("id").eq("name", "공산품").is("parent_id", null).limit(1).maybeSingle();
    if (!parent) return;
    const { data: dup } = await admin.from("product_categories").select("id").eq("parent_id", parent.id).eq("name", name).limit(1);
    if (dup?.length) return;
    await admin.from("product_categories").insert({ name, parent_id: parent.id, sort_order: 500 });
  }
  await auditLog({ actorId: profile.id, actorName: profile.full_name, action: id ? "CATEGORY_RENAME" : "CATEGORY_CREATE", entity: "product_categories", entityId: id || null, after: { name } });
  revalidatePath("/admin/products");
}

export async function syncStocksAction() {
  await requireRole(STAFF_ROLES);
  const r = await syncStocks();
  revalidatePath("/admin/inventory");
  return { ok: true, ...r };
}

export async function setMockFailAction(fail: boolean) {
  await requireRole(ADMIN_ROLES);
  const admin = createAdminClient();
  await admin.from("system_settings").upsert({ key: "mock_ecount.fail_next", value: fail });
  return { ok: true };
}

// ---------- 클레임 ----------

export async function updateClaimAction(claimId: string, status: string, adminNote?: string) {
  const profile = await requireRole(ADMIN_ROLES);
  const admin = createAdminClient();
  const { data: claim } = await admin.from("claims").select("id, claim_no, status, store_id").eq("id", claimId).single();
  if (!claim) return { ok: false, error: "클레임을 찾을 수 없습니다." };
  const patch: Record<string, unknown> = { status, admin_note: adminNote ?? null };
  if (status === "RESOLVED") { patch.resolved_by = profile.id; patch.resolved_at = new Date().toISOString(); }
  await admin.from("claims").update(patch).eq("id", claimId);
  await auditLog({ actorId: profile.id, actorName: profile.full_name, action: "CLAIM_UPDATE", entity: "claims", entityId: claimId, before: { status: claim.status }, after: { status, adminNote } });
  await notifyStore(claim.store_id, "CLAIM", "클레임 처리 상태가 변경되었습니다", `${claim.claim_no}`, "/app/my/claims");
  revalidatePath("/admin/claims");
  return { ok: true };
}

// ---------- 공지 ----------

const annSchema = z.object({
  title: z.string().min(1).max(200),
  body: z.string().min(1).max(10000),
  isPinned: z.boolean(),
  isImportant: z.boolean(),
  endsAt: z.string().optional(),
  targetAll: z.boolean(),
  targetStoreIds: z.array(z.string().uuid()).optional(),
  targetBrandIds: z.array(z.string().uuid()).optional(),
});

export async function createAnnouncementAction(input: z.infer<typeof annSchema>) {
  const profile = await requireRole(ADMIN_ROLES);
  const parsed = annSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "입력값을 확인해주세요." };
  const admin = createAdminClient();
  const { data: ann, error } = await admin.from("announcements").insert({
    title: parsed.data.title, body: parsed.data.body,
    is_pinned: parsed.data.isPinned, is_important: parsed.data.isImportant,
    ends_at: parsed.data.endsAt || null, target_all: parsed.data.targetAll, created_by: profile.id,
  }).select("id").single();
  if (error || !ann) return { ok: false, error: "등록 실패" };
  if (!parsed.data.targetAll) {
    const targets = [
      ...(parsed.data.targetStoreIds ?? []).map((sid) => ({ announcement_id: ann.id, store_id: sid })),
      ...(parsed.data.targetBrandIds ?? []).map((bid) => ({ announcement_id: ann.id, brand_id: bid })),
    ];
    if (targets.length) await admin.from("announcement_targets").insert(targets);
  }
  revalidatePath("/admin/announcements");
  return { ok: true };
}

export async function deleteAnnouncementAction(id: string) {
  const profile = await requireRole(ADMIN_ROLES);
  const admin = createAdminClient();
  await admin.from("announcements").delete().eq("id", id);
  await auditLog({ actorId: profile.id, actorName: profile.full_name, action: "ANNOUNCEMENT_DELETE", entity: "announcements", entityId: id });
  revalidatePath("/admin/announcements");
  return { ok: true };
}

// ---------- 사용자 ----------

const userSchema = z.object({
  username: z.string().min(2).max(30),
  password: z.string().min(8).max(100).optional(), // 미입력 시 초기 비밀번호 1234
  fullName: z.string().min(1).max(50),
  role: z.enum(["super_admin", "hq_admin", "warehouse", "franchise_owner", "franchise_staff", "brand_hq", "supplier"]),
  storeId: z.string().uuid().optional(),
  brandId: z.string().uuid().optional(),
  supplierId: z.string().uuid().optional(),
  phone: z.string().max(20).optional(),
});

export async function createUserAction(input: z.infer<typeof userSchema>) {
  const profile = await requireRole(ADMIN_ROLES);
  const parsed = userSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "입력값을 확인해주세요." };
  if (!isValidUsername(parsed.data.username)) return { ok: false, error: "아이디는 영문/숫자/._- 3~30자입니다." };
  // hq_admin은 super_admin 생성 불가
  if (profile.role !== "super_admin" && parsed.data.role === "super_admin") return { ok: false, error: "권한이 없습니다." };
  if (["franchise_owner", "franchise_staff"].includes(parsed.data.role) && !parsed.data.storeId) {
    return { ok: false, error: "가맹점 계정은 소속 가맹점을 선택해야 합니다." };
  }
  if (parsed.data.role === "brand_hq" && !parsed.data.brandId) {
    return { ok: false, error: "프랜차이즈 본사 계정은 브랜드를 선택해야 합니다." };
  }
  // 데이터 분리: 본사 계정은 브랜드만, 가맹점 계정은 가맹점만, 물류 직원은 둘 다 없음
  if (parsed.data.role === "supplier" && !parsed.data.supplierId) {
    return { ok: false, error: "협력사 계정은 협력사를 선택해야 합니다." };
  }
  const scope = parsed.data.role === "supplier"
    ? { store_id: null, brand_id: null, supplier_id: parsed.data.supplierId! }
    : parsed.data.role === "brand_hq"
    ? { store_id: null, brand_id: parsed.data.brandId! }
    : ["franchise_owner", "franchise_staff"].includes(parsed.data.role)
      ? { store_id: parsed.data.storeId!, brand_id: null }
      : { store_id: null, brand_id: null };

  const admin = createAdminClient();
  // 같은 사업자번호로 매장을 하나 더 쓰는 경우: 새 계정 대신 기존 계정에 매장을 연결한다 (로그인 후 매장 선택)
  if (["franchise_owner", "franchise_staff"].includes(parsed.data.role)) {
    const { data: same } = await admin.from("profiles").select("id, store_id, role").eq("username", normalizeUsername(parsed.data.username)).maybeSingle();
    if (same) {
      if (!["franchise_owner", "franchise_staff"].includes(same.role)) return { ok: false, error: "이미 다른 용도로 쓰는 아이디입니다." };
      const ids = [...new Set([same.store_id, parsed.data.storeId!].filter(Boolean))];
      await admin.from("store_users").upsert(ids.map((store_id) => ({ store_id, profile_id: same.id })), { onConflict: "store_id,profile_id", ignoreDuplicates: true });
      await auditLog({ actorId: profile.id, actorName: profile.full_name, action: "USER_LINK_STORE", entity: "profiles", entityId: same.id, after: { storeId: parsed.data.storeId } });
      revalidatePath("/admin/users");
      return { ok: true, linked: true };
    }
  }
  const { data: created, error } = await admin.auth.admin.createUser({
    email: usernameToEmail(parsed.data.username),
    email_confirm: true,
    ...(parsed.data.password ? { password: parsed.data.password, user_metadata: { must_change_password: true } } : initialAuthFields()),
  });
  if (error || !created.user) return { ok: false, error: `계정 생성 실패: ${error?.message ?? ""}` };
  const { error: pErr } = await admin.from("profiles").insert({
    id: created.user.id, username: normalizeUsername(parsed.data.username), full_name: parsed.data.fullName,
    role: parsed.data.role, ...scope, phone: parsed.data.phone ?? null, must_change_password: true,
  });
  if (pErr) {
    await admin.auth.admin.deleteUser(created.user.id);
    return { ok: false, error: `프로필 생성 실패: ${pErr.message}` };
  }
  await auditLog({ actorId: profile.id, actorName: profile.full_name, action: "USER_CREATE", entity: "profiles", entityId: created.user.id, after: { username: parsed.data.username, role: parsed.data.role } });
  revalidatePath("/admin/users");
  return { ok: true };
}

/** 비밀번호 초기화 — 초기값(1234)으로 리셋하고 다음 로그인 시 변경을 강제한다. */
export async function resetPasswordAction(userId: string) {
  const profile = await requireRole(ADMIN_ROLES);
  const admin = createAdminClient();
  const { data: target } = await admin.from("profiles").select("username, role").eq("id", userId).single();
  if (!target) return { ok: false, error: "계정을 찾을 수 없습니다." };
  if (target.role === "super_admin" && profile.role !== "super_admin") return { ok: false, error: "권한이 없습니다." };
  // 비밀번호를 바꾸기 전에 먼저 '변경 강제'를 켠다 (중간에 끊겨도 1234로 계속 쓰는 일이 없게)
  const { error: flagError } = await admin.from("profiles").update({ must_change_password: true }).eq("id", userId);
  if (flagError) return { ok: false, error: flagError.message };

  const { error } = await admin.auth.admin.updateUserById(userId, initialAuthFields());
  if (error) return { ok: false, error: error.message };
  await admin.from("login_attempts").delete().eq("key", `user:${target.username}`); // 잠김도 함께 풀기
  await auditLog({ actorId: profile.id, actorName: profile.full_name, action: "USER_PASSWORD_RESET", entity: "profiles", entityId: userId });
  return { ok: true };
}

export async function toggleUserActiveAction(userId: string, isActive: boolean) {
  const profile = await requireRole(ADMIN_ROLES);
  const admin = createAdminClient();
  const { data: target } = await admin.from("profiles").select("role").eq("id", userId).single();
  if (target?.role === "super_admin" && profile.role !== "super_admin") return { ok: false, error: "권한이 없습니다." };
  await admin.from("profiles").update({ is_active: isActive }).eq("id", userId);
  await auditLog({ actorId: profile.id, actorName: profile.full_name, action: "USER_TOGGLE", entity: "profiles", entityId: userId, after: { isActive } });
  revalidatePath("/admin/users");
  return { ok: true };
}

// ---------- 설정 ----------

export async function updateDeliveryRuleAction(input: {
  weekdayCutoff: string; allowSaturdayOrder: boolean; allowHolidayOrder: boolean;
  minLeadDays: number; allowSameDay: boolean; shipDays: number[];
}) {
  const profile = await requireRole(ADMIN_ROLES);
  const admin = createAdminClient();
  const { data: rule } = await admin.from("delivery_rules").select("id").order("created_at").limit(1).single();
  if (!rule) return { ok: false, error: "배송 규칙이 없습니다." };
  await admin.from("delivery_rules").update({
    weekday_cutoff: input.weekdayCutoff, allow_saturday_order: input.allowSaturdayOrder,
    allow_holiday_order: input.allowHolidayOrder, min_lead_days: input.minLeadDays,
    allow_same_day: input.allowSameDay, ship_days: input.shipDays,
  }).eq("id", rule.id);
  await auditLog({ actorId: profile.id, actorName: profile.full_name, action: "DELIVERY_RULE_UPDATE", entity: "delivery_rules", entityId: rule.id, after: input });
  revalidatePath("/admin/settings");
  return { ok: true };
}

/** 거래명세서 '공급자' 칸에 찍히는 우리 회사 정보 */
export async function saveHeadquartersAction(formData: FormData) {
  const profile = await requireRole(ADMIN_ROLES);
  const v = (k: string) => String(formData.get(k) ?? "").trim().slice(0, 200) || null;
  const name = v("name");
  if (!name) return;
  const admin = createAdminClient();
  const patch = { name, biz_no: v("biz_no"), phone: v("phone"), address: v("address") };
  const { data: hq } = await admin.from("headquarters").select("id").order("created_at").limit(1).maybeSingle();
  if (hq) await admin.from("headquarters").update(patch).eq("id", hq.id); else await admin.from("headquarters").insert(patch);
  await auditLog({ actorId: profile.id, actorName: profile.full_name, action: "HEADQUARTERS_UPDATE", entity: "headquarters", entityId: hq?.id, after: patch });
  revalidatePath("/admin/settings");
}

export async function addHolidayAction(date: string, name: string) {
  await requireRole(ADMIN_ROLES);
  const admin = createAdminClient();
  const { error } = await admin.from("holidays").insert({ holiday_date: date, name: name || null });
  revalidatePath("/admin/settings");
  return { ok: !error, error: error?.message };
}

export async function removeHolidayAction(id: string) {
  await requireRole(ADMIN_ROLES);
  const admin = createAdminClient();
  await admin.from("holidays").delete().eq("id", id);
  revalidatePath("/admin/settings");
  return { ok: true };
}

export async function setStockDisplayAction(mode: string) {
  const profile = await requireRole(ADMIN_ROLES);
  const admin = createAdminClient();
  await admin.from("system_settings").upsert({ key: "public.stock_display", value: mode, updated_by: profile.id });
  revalidatePath("/admin/settings");
  return { ok: true };
}

/** 판매 이력 중 매장·상품이 연결되지 않은 줄을 다시 맞춘다 (새 매장·새 품목을 등록한 뒤) */
export async function rematchSalesAction() {
  const profile = await requireRole(ADMIN_ROLES);
  const r = await rematchSales();
  await auditLog({ actorId: profile.id, actorName: profile.full_name, action: "SALES_REMATCH", entity: "ecount_sales_history", after: r });
  revalidatePath("/admin/ecount");
  return { ok: true, message: r.stores + r.products > 0 ? `매장 ${r.stores}줄, 상품 ${r.products}줄을 새로 연결했습니다.` : "새로 연결할 수 있는 줄이 없습니다." };
}
