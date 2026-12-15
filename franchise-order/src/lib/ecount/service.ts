import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { MockEcountClient } from "./mock-client";
import { RealEcountClient } from "./real-client";
import { notifyAdmins } from "@/lib/notify";
import type { EcountClient } from "./types";
import { buildVoucher, summarizeStatus, voucherKey, voucherKinds, SENT_STATUSES, VOUCHER_LABEL, type StatementType, type VoucherKind, type VoucherOrder } from "./vouchers";

const MASK_KEYS = ["password", "api_cert_key", "apikey", "api_key", "session_id", "secret", "token"];

export function maskSensitive(obj: unknown): unknown {
  if (obj == null || typeof obj !== "object") return obj;
  if (Array.isArray(obj)) return obj.map(maskSensitive);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    out[k] = MASK_KEYS.some((m) => k.toLowerCase().includes(m)) ? "***" : maskSensitive(v);
  }
  return out;
}

export function getEcountClient(): EcountClient {
  const mode = (process.env.ECOUNT_SYNC_ENABLED === "true" && process.env.ECOUNT_MODE === "REAL") ? "REAL" : "MOCK";
  return mode === "REAL" ? new RealEcountClient() : new MockEcountClient();
}

/**
 * 읽기 전용(품목·재고 조회) 클라이언트.
 * ECOUNT_READ_ENABLED=true 이면 전표 발행 모드(MOCK)와 무관하게 실제 이카운트에서 조회한다.
 * 조회만 수행하므로 이카운트 데이터를 변경하지 않는다.
 */
export function getEcountReadClient(): EcountClient {
  if (process.env.ECOUNT_READ_ENABLED === "true" && process.env.ECOUNT_COMPANY_CODE && process.env.ECOUNT_API_KEY) {
    return new RealEcountClient();
  }
  return getEcountClient();
}

/** 지수 백오프: 1분 → 2분 → 4분 → 8분 → 16분 */
export function backoffMinutes(attempts: number): number {
  return Math.min(2 ** Math.max(0, attempts - 1), 16);
}

/**
 * 발주 → 이카운트 판매 자동입력 스위치 (환경변수, 기본 꺼짐).
 * 꺼져 있으면 전표 내용만 만들어 두고(드라이런) 아무것도 보내지 않는다.
 * 켜져 있어도 ECOUNT_MODE=REAL · ECOUNT_SYNC_ENABLED=true 가 아니면 Mock 으로만 처리한다.
 */
export function isAutoSaleEnabled(): boolean {
  return process.env.ECOUNT_AUTO_SALE_ENABLED === "true";
}

export interface SaleSettings { deliveryItemCode: string | null; storeQtyWarehouseCode: string | null }

export async function loadSaleSettings(): Promise<SaleSettings> {
  const { data } = await createAdminClient().from("system_settings").select("value").eq("key", "ecount.sale").maybeSingle();
  const v = (data?.value ?? {}) as Partial<SaleSettings>;
  return { deliveryItemCode: v.deliveryItemCode || null, storeQtyWarehouseCode: v.storeQtyWarehouseCode || null };
}

async function loadVoucherOrder(orderId: string): Promise<{ order: VoucherOrder; status: string; warehouseCode: string }> {
  const { data: o, error } = await createAdminClient().from("orders")
    .select("order_no, ordered_at, status, memo, delivery_fee, statement_type, ecount_customer_code, order_items(qty, unit_price, supply_amount, vat_amount, price_pending, product_snapshot, created_at), stores(name, statement_type, ecount_customer_code, brands(name, ecount_hq_customer_code)), warehouses(code)")
    .eq("id", orderId).single();
  if (error || !o) throw new Error("주문을 찾을 수 없습니다.");
  const st = o.stores as unknown as { name: string; statement_type: StatementType; ecount_customer_code: string | null; brands: { name: string; ecount_hq_customer_code: string | null } | null };
  return {
    status: o.status,
    warehouseCode: process.env.ECOUNT_DEFAULT_WAREHOUSE_CODE || (o.warehouses as unknown as { code?: string } | null)?.code || "",
    order: {
      orderNo: o.order_no, orderedAt: o.ordered_at, storeName: st.name,
      storeCustomerCode: o.ecount_customer_code || st.ecount_customer_code,
      brandName: st.brands?.name ?? null, hqCustomerCode: st.brands?.ecount_hq_customer_code || null,
      statementType: (o.statement_type as StatementType | null) ?? st.statement_type,
      deliveryFee: Number(o.delivery_fee), memo: o.memo,
      items: (o.order_items as Record<string, unknown>[]).map((it) => {
        const snap = it.product_snapshot as { name: string; ecount_item_code?: string | null };
        return {
          name: snap.name, itemCode: snap.ecount_item_code || null, qty: Number(it.qty), unitPrice: Number(it.unit_price),
          supplyAmount: Number(it.supply_amount), vatAmount: Number(it.vat_amount), pricePending: !!it.price_pending,
        };
      }),
    },
  };
}

/** 이 주문을 전표로 보내면 안 되는 상태 */
const STOPPED_STATUSES = ["DRAFT", "CANCEL_REQUESTED", "CANCELLED", "REJECTED"];

/**
 * 주문의 판매전표 작업을 만들거나(중복 없음) 아직 안 보낸 작업의 내용을 최신으로 맞춘다.
 * 이미 보낸(SYNCING/SUCCESS/MANUAL_REVIEW) 작업은 절대 건드리지 않는다.
 * @param send 관리자가 직접 전송을 누른 경우 — 자동입력이 꺼져 있던 동안 쌓인 작업도 대기열에 올린다
 */
export async function ensureSaleVouchers(orderId: string, send = false): Promise<void> {
  const admin = createAdminClient();
  const { order, status, warehouseCode } = await loadVoucherOrder(orderId);
  const settings = await loadSaleSettings();
  const { data: existing } = await admin.from("ecount_sync_jobs")
    .select("id, idempotency_key, status, last_error_code").eq("order_id", orderId).eq("job_type", "SALE_PUSH");
  const byKey = new Map((existing ?? []).map((j) => [j.idempotency_key as string, j]));
  const stopped = STOPPED_STATUSES.includes(status);
  const now = new Date().toISOString();

  for (const kind of voucherKinds(order.statementType)) {
    const key = voucherKey(order.orderNo, kind);
    const prev = byKey.get(key);
    if (prev && SENT_STATUSES.includes(prev.status)) continue;

    const v = buildVoucher(order, kind, { warehouseCode, ...settings });
    // 자동입력을 끈 동안 쌓인 전표는 스위치를 켜도 저절로 나가지 않는다 — 관리자가 '전송'을 눌러야 나간다
    const parked = !isAutoSaleEnabled() || (prev?.last_error_code === "AUTO_OFF" && !send);
    const state = stopped
      ? { status: "NOT_READY", next_retry_at: null, last_error_code: "ORDER_STOPPED", last_error_message: "취소 요청·취소·반려된 주문이라 보내지 않습니다." }
      : !v.ok
        ? { status: v.hold ? "NOT_READY" : "FAILED", next_retry_at: null, last_error_code: v.code, last_error_message: v.error }
        : parked
          ? { status: "NOT_READY", next_retry_at: null, last_error_code: "AUTO_OFF", last_error_message: "자동입력 꺼짐 — 전표 내용만 만들어 두었습니다(이카운트에 보내지 않음)." }
          : { status: "QUEUED", next_retry_at: now, last_error_code: null, last_error_message: null };
    const row = {
      ...state, voucher_kind: kind, customer_code: v.ok ? v.payload.customerCode : v.customerCode,
      payload: v.ok ? (v.payload as unknown as object) : null,
    };
    if (prev) {
      // 그 사이 전송이 시작됐으면(상태 바뀜) 덮어쓰지 않는다
      await admin.from("ecount_sync_jobs").update(send ? { ...row, attempts: 0 } : row).eq("id", prev.id).eq("status", prev.status);
    } else {
      const { error } = await admin.from("ecount_sync_jobs").insert({ ...row, job_type: "SALE_PUSH", order_id: orderId, idempotency_key: key });
      if (error && error.code !== "23505") throw new Error(error.message); // 23505 = 이미 있음(동시 실행)
    }
  }
  await refreshOrderErp(orderId);
}

/** 이카운트에 이미 들어갔거나 들어갔을 수 있는 전표가 있는 주문인지 */
export async function hasSentVoucher(orderId: string): Promise<boolean> {
  const { count } = await createAdminClient().from("ecount_sync_jobs").select("id", { count: "exact", head: true })
    .eq("order_id", orderId).in("status", SENT_STATUSES);
  return (count ?? 0) > 0;
}

async function refreshOrderErp(orderId: string): Promise<void> {
  const admin = createAdminClient();
  const { data } = await admin.from("ecount_sync_jobs").select("status, ecount_doc_no").eq("order_id", orderId).eq("job_type", "SALE_PUSH").order("voucher_kind");
  await admin.from("orders").update({
    erp_status: summarizeStatus((data ?? []).map((j) => j.status)),
    ecount_doc_no: (data ?? []).map((j) => j.ecount_doc_no).filter(Boolean).join(", ") || null,
  }).eq("id", orderId);
}

/**
 * 큐 처리 — 발주 직후(after), 관리자 화면이 열려 있는 동안, 크론, 관리자 버튼에서 실행된다.
 *
 * ⚠️ 이카운트 저장(전표 발행)은 **10초에 1건** 제한이라 클라이언트가 호출 간격을 강제한다(3건 ≈ 30초).
 * 작업은 조건부 UPDATE 로 선점하므로 여러 곳에서 동시에 돌려도 같은 전표가 두 번 나가지 않는다.
 */
export async function processSyncQueue(limit = 3, orderId?: string): Promise<{ processed: number; success: number; failed: number; off?: boolean }> {
  const result = { processed: 0, success: 0, failed: 0 };
  if (!isAutoSaleEnabled()) return { ...result, off: true };
  const admin = createAdminClient();
  const client = getEcountClient();

  // 보내는 도중 서버가 멈춘 작업: 전표가 생겼는지 알 수 없으므로 사람이 확인한다
  const { data: stale } = await admin.from("ecount_sync_jobs").update({
    status: "MANUAL_REVIEW", next_retry_at: null, last_error_code: "STALE",
    last_error_message: "전송 중 멈췄습니다. 이카운트 판매현황에서 전표가 있는지 확인하세요.",
  }).eq("status", "SYNCING").eq("job_type", "SALE_PUSH").lt("claimed_at", new Date(Date.now() - 5 * 60_000).toISOString()).select("order_id");
  for (const j of stale ?? []) await refreshOrderErp(j.order_id);

  let q = admin.from("ecount_sync_jobs").select("id, order_id, voucher_kind, attempts, max_attempts, status, idempotency_key")
    .eq("job_type", "SALE_PUSH").in("status", ["QUEUED", "RETRYING"])
    .or(`next_retry_at.is.null,next_retry_at.lte.${new Date().toISOString()}`)
    .order("created_at").order("voucher_kind").limit(limit);
  if (orderId) q = q.eq("order_id", orderId);
  const { data: jobs } = await q;

  for (const job of jobs ?? []) {
    // 선점: 상태가 그대로일 때만 SYNCING 으로 바꾼다
    const { data: claimed } = await admin.from("ecount_sync_jobs")
      .update({ status: "SYNCING", attempts: job.attempts + 1, claimed_at: new Date().toISOString() })
      .eq("id", job.id).eq("status", job.status).eq("attempts", job.attempts).select("id");
    if (!claimed?.length) continue;
    result.processed++;
    const finish = async (patch: Record<string, unknown>) => {
      await admin.from("ecount_sync_jobs").update(patch).eq("id", job.id);
      await refreshOrderErp(job.order_id);
    };
    let sending = false;
    try {
      const { order, status, warehouseCode } = await loadVoucherOrder(job.order_id);
      if (STOPPED_STATUSES.includes(status)) {
        await finish({ status: "NOT_READY", attempts: job.attempts, next_retry_at: null, last_error_code: "ORDER_STOPPED", last_error_message: "취소 요청·취소·반려된 주문이라 보내지 않습니다." });
        continue;
      }
      const v = buildVoucher(order, job.voucher_kind as VoucherKind, { warehouseCode, ...(await loadSaleSettings()) });
      if (!v.ok) {
        await finish({ status: v.hold ? "NOT_READY" : "FAILED", attempts: job.attempts, next_retry_at: null, last_error_code: v.code, last_error_message: v.error });
        result.failed++;
        continue;
      }
      await admin.from("ecount_sync_jobs").update({ payload: v.payload as unknown as object, customer_code: v.payload.customerCode }).eq("id", job.id);
      await admin.from("ecount_sync_logs").insert({
        job_id: job.id, direction: "REQUEST", summary: `${client.mode} 판매입력 ${v.payload.orderNo} ${VOUCHER_LABEL[job.voucher_kind as VoucherKind]}`,
        masked_payload: maskSensitive(v.payload) as object,
      });
      sending = true;
      const r = await client.pushSale(v.payload);
      await admin.from("ecount_sync_logs").insert({
        job_id: job.id, direction: "RESPONSE", summary: r.ok ? `성공 ${r.docNo}` : `${r.notSent ? "보내지 않음" : "실패"} ${r.errorCode}`,
        masked_payload: maskSensitive(r) as object,
      });
      if (r.ok) {
        await finish({ status: "SUCCESS", next_retry_at: null, ecount_doc_no: r.docNo ?? null, response: maskSensitive(r.raw) as object, last_error_code: null, last_error_message: null });
        result.success++;
        continue;
      }
      result.failed++;
      const err = { last_error_code: r.errorCode ?? null, last_error_message: r.errorMessage ?? null };
      if (r.notSent) {
        // 보내기 전에 멈춤(로그인 10분 제한 등) → 시도 횟수에 넣지 않고 그대로 다시 대기
        await finish({ ...err, status: "RETRYING", attempts: job.attempts, next_retry_at: new Date(Date.now() + (r.retryAfterSec ?? 60) * 1000).toISOString() });
      } else if (r.indeterminate) {
        await finish({ ...err, status: "MANUAL_REVIEW", next_retry_at: null });
        await notifyAdmins("ERP_FAILED", "이카운트 전표 확인이 필요합니다", `${order.orderNo} — ${r.errorMessage}`, "/admin/ecount");
      } else if (r.errorCode === "VALIDATION" || job.attempts + 1 >= job.max_attempts) {
        // 미등록 코드 같은 데이터 오류는 다시 보내도 같은 결과 → 이카운트 오류 한도(시간당 30건)를 쓰지 않게 멈춘다
        await finish({ ...err, status: "FAILED", next_retry_at: null });
        await notifyAdmins("ERP_FAILED", "이카운트 판매 입력 실패", `${order.orderNo} — ${r.errorMessage}`, "/admin/ecount");
      } else {
        await finish({ ...err, status: "RETRYING", next_retry_at: new Date(Date.now() + backoffMinutes(job.attempts + 1) * 60_000).toISOString() });
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      result.failed++;
      // 보내기 시작한 뒤의 예외는 전표가 생겼을 수 있다 → 수동 확인. 그 전이면 안전하게 재시도.
      await finish(sending
        ? { status: "MANUAL_REVIEW", next_retry_at: null, last_error_code: "EXCEPTION", last_error_message: msg }
        : { status: "RETRYING", attempts: job.attempts, next_retry_at: new Date(Date.now() + 60_000).toISOString(), last_error_code: "PREPARE", last_error_message: msg });
    }
  }
  return result;
}

/**
 * 이카운트 품목명 파싱 — "[그룹]품목명[단위]" 형태를 분리한다.
 * (기존 BNF 재고 동기화 스크립트와 동일 규칙)
 */
export function parseEcountItemName(raw: string): { group: string; name: string } {
  let group = "기타";
  const m = raw.match(/^\[([^\]]+)\]/);
  if (m) group = m[1];
  let name = raw.replace(/^\[[^\]]+\]/, "");
  name = name.replace(/\[[a-zA-Z가-힣]+\]\s*$/, "").trim();
  return { group, name: name.slice(0, 100) };
}

/**
 * 이카운트 품목 마스터를 내부 상품으로 가져온다 (읽기 전용).
 * - 신규 품목: 등록 (공산품 아님 / 판매 가능 상태, 단가 0 → 관리자가 지정)
 * - 기존 품목: 품명·규격만 갱신 (단가·공산품 지정·노출 설정은 건드리지 않음)
 */
export async function importEcountItems(): Promise<{ added: number; updated: number; total: number }> {
  const admin = createAdminClient();
  const client = getEcountReadClient();
  const items = await client.fetchItems();
  if (items.length === 0) return { added: 0, updated: 0, total: 0 };

  // 이카운트 품목 그룹([원재료], [제품] 등)을 상품 분류로 매핑 — 공산품 지정 시 필터에 사용
  const groups = new Set<string>();
  for (const item of items) groups.add(parseEcountItemName(item.itemName).group);
  const { data: existingCats } = await admin.from("product_categories").select("id, name");
  const catMap = new Map((existingCats ?? []).map((c) => [c.name, c.id]));
  const newCats = [...groups].filter((g) => !catMap.has(g)).map((name) => ({ name }));
  if (newCats.length > 0) {
    const { data: created } = await admin.from("product_categories").insert(newCats).select("id, name");
    for (const c of created ?? []) catMap.set(c.name, c.id);
  }

  const codes = items.map((i) => i.itemCode);
  const existing = new Map<string, { id: string; name: string; base_price: number; category_id: string | null }>();
  // in() 인자 수 제한을 피하려고 청크 단위로 조회
  for (let i = 0; i < codes.length; i += 200) {
    const { data } = await admin.from("products").select("id, name, base_price, category_id, ecount_item_code").in("ecount_item_code", codes.slice(i, i + 200));
    for (const p of data ?? []) existing.set(p.ecount_item_code!, { id: p.id, name: p.name, base_price: Number(p.base_price), category_id: p.category_id });
  }

  const toInsert: Record<string, unknown>[] = [];
  const toUpdate: { id: string; patch: Record<string, unknown> }[] = [];
  for (const item of items) {
    const { name, group } = parseEcountItemName(item.itemName);
    if (!name) continue;
    const categoryId = catMap.get(group) ?? null;
    const prev = existing.get(item.itemCode);
    if (prev) {
      const patch: Record<string, unknown> = {};
      // 분류는 관리자가 정리하므로 비어 있을 때만 채운다
      if (prev.name !== name) { patch.name = name; patch.spec = item.spec ?? null; if (!prev.category_id) patch.category_id = categoryId; }
      // 단가는 내부에서 0(미설정)일 때만 이카운트 판매단가로 채운다 — 운영 중 단가를 덮어쓰지 않음
      if (prev.base_price === 0 && item.outPrice && item.outPrice > 0) patch.base_price = item.outPrice;
      if (Object.keys(patch).length > 0) toUpdate.push({ id: prev.id, patch });
    } else {
      toInsert.push({
        ecount_item_code: item.itemCode,
        name,
        spec: item.spec ?? null,
        barcode: item.barcode || null,
        category_id: categoryId,
        order_unit: item.unit || "EA",
        base_price: item.outPrice && item.outPrice > 0 ? item.outPrice : 0,
        storage_type: "ROOM",
        tax_type: "TAXABLE", // 과세구분은 이카운트 필드가 모호해 기본 과세 — 관리자가 확인 후 조정
        is_general: false,   // 기본 전용상품 — 범용으로 지정하고 매장이 허용돼야 노출
        is_active: true,
      });
    }
  }

  for (let i = 0; i < toInsert.length; i += 100) {
    await admin.from("products").upsert(toInsert.slice(i, i + 100), { onConflict: "ecount_item_code", ignoreDuplicates: true });
  }
  for (const u of toUpdate) {
    await admin.from("products").update(u.patch).eq("id", u.id);
  }
  return { added: toInsert.length, updated: toUpdate.length, total: items.length };
}

/** 재고 동기화: 이카운트 재고를 스냅샷 테이블에 반영 */
export async function syncStocks(): Promise<{ updated: number }> {
  const admin = createAdminClient();
  const client = getEcountReadClient();
  const rows = await client.fetchStocks();
  const { data: whs } = await admin.from("warehouses").select("id, code");
  const { data: prods } = await admin.from("products").select("id, ecount_item_code").not("ecount_item_code", "is", null);
  const whMap = new Map((whs ?? []).map((w) => [w.code, w.id]));
  const prodMap = new Map((prods ?? []).map((p) => [p.ecount_item_code!, p.id]));
  let updated = 0;
  const syncedAt = new Date().toISOString();
  for (const row of rows) {
    const productId = prodMap.get(row.itemCode);
    const warehouseId = whMap.get(row.warehouseCode);
    if (!productId || !warehouseId) continue;
    await admin.from("inventory_snapshots").upsert(
      { product_id: productId, warehouse_id: warehouseId, qty: row.qty, synced_at: syncedAt },
      { onConflict: "product_id,warehouse_id" }
    );
    updated++;
  }
  return { updated };
}
