"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { requireFranchise } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { placeOrder, applyOrderItemChanges, canStoreEditOrder } from "@/lib/domain/order-service";
import { validateQty, checkMinOrderAmount, type MinAmountBasis } from "@/lib/domain/pricing";
import { loadCreditStatus } from "@/lib/domain/credit-data";
import { checkCredit } from "@/lib/domain/credit";
import { rateLimit } from "@/lib/rate-limit";
import { notifyAdmins } from "@/lib/notify";
import { loadVisibleProducts, canSeePrices } from "@/lib/domain/visibility-data";
import { getCatalog } from "@/lib/franchise-data";
import { ensureSaleVouchers, processSyncQueue } from "@/lib/ecount/service";

async function getOrCreateCartId(storeId: string, profileId: string): Promise<string> {
  const admin = createAdminClient();
  const { data: existing } = await admin.from("carts").select("id").eq("store_id", storeId).eq("profile_id", profileId).maybeSingle();
  if (existing) return existing.id;
  const { data: created, error } = await admin.from("carts").insert({ store_id: storeId, profile_id: profileId }).select("id").single();
  if (error || !created) throw new Error("장바구니 생성 실패");
  return created.id;
}

const setItemSchema = z.object({ productId: z.string().uuid(), qty: z.number().int().min(0).max(9999) });

export async function setCartItemAction(productId: string, qty: number): Promise<{ ok: boolean; error?: string }> {
  const profile = await requireFranchise();
  const parsed = setItemSchema.safeParse({ productId, qty });
  if (!parsed.success) return { ok: false, error: "잘못된 요청입니다." };

  const admin = createAdminClient();
  // 이 매장에 허용된 품목만 담기 가능 (URL·요청 조작 방어)
  if (qty > 0 && !(await loadVisibleProducts(profile.store_id)).has(productId)) return { ok: false, error: "취급하지 않는 상품입니다." };

  const cartId = await getOrCreateCartId(profile.store_id, profile.id);
  if (qty === 0) {
    await admin.from("cart_items").delete().eq("cart_id", cartId).eq("product_id", productId);
  } else {
    await admin.from("cart_items").upsert({ cart_id: cartId, product_id: productId, qty }, { onConflict: "cart_id,product_id" });
  }
  revalidatePath("/app", "layout");
  return { ok: true };
}

export async function clearCartAction(): Promise<void> {
  const profile = await requireFranchise();
  const admin = createAdminClient();
  const { data: cart } = await admin.from("carts").select("id").eq("store_id", profile.store_id).eq("profile_id", profile.id).maybeSingle();
  if (cart) await admin.from("cart_items").delete().eq("cart_id", cart.id);
  revalidatePath("/app", "layout");
}

const placeSchema = z.object({
  memo: z.string().max(500).optional(),
  requestedDeliveryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  addressId: z.string().uuid().optional(),
  clientRequestId: z.string().min(8).max(64),
  storeId: z.string().uuid().optional(),
});

export async function placeOrderAction(input: {
  memo?: string;
  requestedDeliveryDate?: string;
  addressId?: string;
  clientRequestId: string;
  /** 화면을 연 매장 — 다른 창에서 매장을 바꿨으면 엉뚱한 매장으로 발주되지 않게 막는다 */
  storeId?: string;
}): Promise<{ ok: boolean; orderNo?: string; orderId?: string; plannedShipDate?: string; error?: string }> {
  const profile = await requireFranchise();
  const parsed = placeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "요청 값이 올바르지 않습니다." };

  if (parsed.data.storeId && parsed.data.storeId !== profile.store_id) return { ok: false, error: "선택한 매장이 바뀌었습니다. 화면을 새로고침해 주세요." };

  const rl = rateLimit(`order:${profile.id}`, 5, 60_000);
  if (!rl.ok) return { ok: false, error: "주문 요청이 너무 잦습니다. 잠시 후 다시 시도해주세요." };

  const admin = createAdminClient();
  const { data: cart } = await admin.from("carts").select("id, cart_items(product_id, qty)").eq("store_id", profile.store_id).eq("profile_id", profile.id).maybeSingle();
  const items = (cart?.cart_items ?? []).map((ci: { product_id: string; qty: number }) => ({ productId: ci.product_id, qty: ci.qty }));
  if (items.length === 0) return { ok: false, error: "장바구니가 비어 있습니다." };

  const result = await placeOrder({
    storeId: profile.store_id,
    profileId: profile.id,
    items,
    memo: parsed.data.memo,
    requestedDeliveryDate: parsed.data.requestedDeliveryDate,
    addressId: parsed.data.addressId,
    clientRequestId: parsed.data.clientRequestId,
  });
  if (result.ok) {
    revalidatePath("/app", "layout");
    // 발주 응답을 먼저 보낸 뒤 이 주문의 전표를 이카운트에 입력한다 (자동입력이 꺼져 있으면 아무것도 하지 않음)
    if (result.orderId) { const id = result.orderId; after(() => processSyncQueue(2, id).then(() => undefined)); }
  }
  return result;
}

/** 이전 주문 다시 담기 */
export async function reorderAction(orderId: string): Promise<{ ok: boolean; added: number; skipped: number; error?: string }> {
  const profile = await requireFranchise();
  const admin = createAdminClient();
  const { data: order } = await admin.from("orders").select("id, store_id, order_items(product_id, qty)").eq("id", orderId).single();
  if (!order || order.store_id !== profile.store_id) return { ok: false, added: 0, skipped: 0, error: "주문을 찾을 수 없습니다." };

  const { all } = await getCatalog(profile.store_id); // 허용된 품목만 들어 있다
  const available = new Set(all.filter((i) => !i.isSoldout).map((i) => i.productId));

  const cartId = await getOrCreateCartId(profile.store_id, profile.id);
  let added = 0, skipped = 0;
  for (const item of order.order_items as { product_id: string; qty: number }[]) {
    if (!available.has(item.product_id)) { skipped++; continue; }
    await admin.from("cart_items").upsert({ cart_id: cartId, product_id: item.product_id, qty: item.qty }, { onConflict: "cart_id,product_id" });
    added++;
  }
  revalidatePath("/app", "layout");
  return { ok: true, added, skipped };
}

/** 주문 취소 요청 (PENDING 상태만) */
export async function requestCancelAction(orderId: string, reason: string): Promise<{ ok: boolean; error?: string }> {
  const profile = await requireFranchise();
  const admin = createAdminClient();
  const { data: order } = await admin.from("orders").select("id, order_no, status, store_id").eq("id", orderId).single();
  if (!order || order.store_id !== profile.store_id) return { ok: false, error: "주문을 찾을 수 없습니다." };
  if (!["PENDING", "CONFIRMED"].includes(order.status)) return { ok: false, error: "이 상태에서는 취소 요청할 수 없습니다. 본사에 문의하세요." };

  await admin.from("orders").update({ status: "CANCEL_REQUESTED" }).eq("id", orderId);
  await admin.from("order_status_histories").insert({
    order_id: orderId, from_status: order.status, to_status: "CANCEL_REQUESTED", changed_by: profile.id, reason: reason || null,
  });
  await ensureSaleVouchers(orderId).catch(() => undefined); // 아직 안 보낸 전표는 멈춘다
  await notifyAdmins("ORDER_CANCELLED", "주문 취소 요청", `${order.order_no}${reason ? ` — ${reason}` : ""}`, `/admin/orders/${orderId}`);
  revalidatePath("/app/orders");
  return { ok: true };
}

const claimSchema = z.object({
  orderId: z.string().uuid(),
  claimType: z.enum(["NOT_DELIVERED", "WRONG_ITEM", "SHORTAGE", "DAMAGED", "THAWED", "QUALITY", "EXPIRY", "OTHER"]),
  resolution: z.enum(["REDELIVERY", "RETURN", "REFUND", "NEGOTIATE"]),
  reason: z.string().min(1).max(200),
  detail: z.string().max(2000).optional(),
  items: z.array(z.object({ orderItemId: z.string().uuid(), qty: z.number().int().min(1) })).min(1),
});

export async function createClaimAction(input: z.infer<typeof claimSchema>): Promise<{ ok: boolean; claimNo?: string; error?: string }> {
  const profile = await requireFranchise();
  const parsed = claimSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "입력값을 확인해주세요." };

  const admin = createAdminClient();
  const { data: order } = await admin.from("orders").select("id, order_no, store_id, order_items(id, product_id)").eq("id", parsed.data.orderId).single();
  if (!order || order.store_id !== profile.store_id) return { ok: false, error: "주문을 찾을 수 없습니다." };
  const validItemIds = new Set((order.order_items as { id: string }[]).map((i) => i.id));
  for (const it of parsed.data.items) {
    if (!validItemIds.has(it.orderItemId)) return { ok: false, error: "주문에 없는 상품이 포함되어 있습니다." };
  }

  const claimNo = `CLM-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
  const { data: claim, error } = await admin.from("claims").insert({
    claim_no: claimNo, order_id: order.id, store_id: profile.store_id,
    claim_type: parsed.data.claimType, resolution: parsed.data.resolution,
    reason: parsed.data.reason, detail: parsed.data.detail ?? null, created_by: profile.id,
  }).select("id").single();
  if (error || !claim) return { ok: false, error: "클레임 등록에 실패했습니다." };

  const itemMap = new Map((order.order_items as { id: string; product_id: string }[]).map((i) => [i.id, i.product_id]));
  await admin.from("claim_items").insert(parsed.data.items.map((it) => ({
    claim_id: claim.id, order_item_id: it.orderItemId, product_id: itemMap.get(it.orderItemId), qty: it.qty,
  })));
  await notifyAdmins("CLAIM", "새 클레임 접수", `${order.order_no} · ${parsed.data.reason}`, `/admin/claims`);
  revalidatePath("/app/orders");
  return { ok: true, claimNo };
}

export async function markNotificationReadAction(notificationId: string): Promise<void> {
  const profile = await requireFranchise();
  const admin = createAdminClient();
  await admin.from("notifications").update({ is_read: true }).eq("id", notificationId).eq("profile_id", profile.id);
}

export async function markAnnouncementReadAction(announcementId: string): Promise<void> {
  const profile = await requireFranchise();
  const admin = createAdminClient();
  await admin.from("announcement_reads").upsert({ announcement_id: announcementId, profile_id: profile.id });
}

// ---------- 가맹점 주문 직접 수정 (접수 상태 + 마감 전) ----------

const editSchema = z.array(z.object({ orderItemId: z.string().uuid(), qty: z.number().int().min(0).max(9999) })).min(1).max(200);

export async function editMyOrderAction(orderId: string, changes: { orderItemId: string; qty: number }[]): Promise<{ ok: boolean; error?: string }> {
  const profile = await requireFranchise();
  const parsed = editSchema.safeParse(changes);
  if (!parsed.success) return { ok: false, error: "수량을 확인해 주세요." };
  const admin = createAdminClient();
  const { data: order } = await admin.from("orders")
    .select("id, order_no, status, store_id, delivery_fee, order_items(id, qty, unit_price, product_snapshot, product_id), stores(order_cutoff, min_order_amount, min_amount_basis, delivery_fee, free_delivery_threshold)")
    .eq("id", orderId).single();
  if (!order || order.store_id !== profile.store_id) return { ok: false, error: "주문을 찾을 수 없습니다." };
  const store = order.stores as unknown as { order_cutoff: string | null; min_order_amount: number; min_amount_basis: string; delivery_fee: number; free_delivery_threshold: number | null };
  const can = await canStoreEditOrder(order, store);
  if (!can.ok) return { ok: false, error: can.reason };

  const items = order.order_items as { id: string; qty: number; unit_price: number; product_id: string; product_snapshot: { name: string; tax_type?: string } }[];
  const qtyById = new Map(items.map((i) => [i.id, Number(i.qty)]));
  for (const c of parsed.data) {
    if (!qtyById.has(c.orderItemId)) return { ok: false, error: "주문에 없는 품목입니다." };
    qtyById.set(c.orderItemId, c.qty);
  }
  if ([...qtyById.values()].every((q) => q === 0)) return { ok: false, error: "모든 품목을 빼려면 주문 취소 요청을 이용해 주세요." };

  // 수량 규칙 (품목 기본값 기준)
  const { data: products } = await admin.from("products").select("id, name, min_order_qty, max_order_qty, qty_step").in("id", items.map((i) => i.product_id));
  const pMap = new Map((products ?? []).map((p) => [p.id, p]));
  for (const c of parsed.data) {
    if (c.qty === 0) continue;
    const it = items.find((i) => i.id === c.orderItemId)!;
    const p = pMap.get(it.product_id);
    if (p) {
      const v = validateQty(c.qty, { minQty: p.min_order_qty, maxQty: p.max_order_qty, step: p.qty_step });
      if (!v.ok) return { ok: false, error: `${p.name}: ${v.message}` };
    }
  }

  // 최소주문금액·한도 사전 확인
  let supply = 0, vat = 0;
  for (const it of items) {
    const q = qtyById.get(it.id) ?? 0;
    const lineSupply = Number(it.unit_price) * q;
    supply += lineSupply;
    if ((it.product_snapshot.tax_type ?? "TAXABLE") === "TAXABLE") vat += Math.floor(lineSupply * 0.1);
  }
  const basis = store.min_amount_basis as MinAmountBasis;
  const basisAmount = basis === "WITH_VAT" ? supply + vat : supply;
  const fee = store.free_delivery_threshold != null && basisAmount >= Number(store.free_delivery_threshold) ? 0 : Number(store.delivery_fee);
  const min = checkMinOrderAmount({ supplyAmount: supply, vatAmount: vat }, Number(store.min_order_amount), basis);
  const showPrice = await canSeePrices(profile.store_id);
  if (!min.ok && !showPrice) return { ok: false, error: "최소 주문금액에 못 미칩니다. 본사에 문의해 주세요." };
  if (!min.ok) return { ok: false, error: `최소 주문금액까지 ${min.shortage.toLocaleString()}원 부족합니다.` };
  const credit = checkCredit(await loadCreditStatus(profile.store_id, orderId), supply + vat + fee);
  if (!credit.ok) return { ok: false, error: showPrice ? credit.message : "주문 한도를 넘었습니다. 본사에 문의해 주세요." };

  const res = await applyOrderItemChanges(orderId, parsed.data);
  if (!res.ok) return { ok: false, error: res.error };
  await admin.from("order_status_histories").insert({ order_id: orderId, from_status: "PENDING", to_status: "PENDING", changed_by: profile.id, reason: "가맹점 주문 수정" });
  await notifyAdmins("ORDER_PLACED", "가맹점이 주문을 수정했습니다", `${order.order_no}`, `/admin/orders/${orderId}`);
  revalidatePath(`/app/orders/${orderId}`);
  revalidatePath("/app", "layout");
  return { ok: true };
}
