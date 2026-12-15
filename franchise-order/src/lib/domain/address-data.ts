import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

const text = (f: FormData, key: string, max: number) => String(f.get(key) ?? "").trim().slice(0, max) || null;

/** 배송지 저장 (id 가 있으면 수정). 반드시 그 매장의 배송지만 바뀐다. 첫 배송지는 기본 배송지가 된다. */
export async function saveAddress(storeId: string, f: FormData): Promise<void> {
  const address1 = text(f, "address1", 200);
  if (!address1) return;
  const row = {
    label: text(f, "label", 30) ?? "배송지", postal_code: text(f, "postal_code", 10), address1, address2: text(f, "address2", 200),
    door_password: text(f, "door_password", 50), receiver: text(f, "receiver", 30), phone: text(f, "phone", 20), delivery_note: text(f, "delivery_note", 200),
  };
  const admin = createAdminClient();
  const id = String(f.get("id") ?? "");
  if (id) {
    await admin.from("addresses").update(row).eq("id", id).eq("store_id", storeId);
    return;
  }
  const { count } = await admin.from("addresses").select("id", { count: "exact", head: true }).eq("store_id", storeId).eq("is_active", true);
  await admin.from("addresses").insert({ ...row, store_id: storeId, is_default: (count ?? 0) === 0 });
}

export async function removeAddress(storeId: string, id: string): Promise<void> {
  await createAdminClient().from("addresses").update({ is_active: false, is_default: false }).eq("id", id).eq("store_id", storeId);
}

export async function setDefaultAddress(storeId: string, id: string): Promise<void> {
  const admin = createAdminClient();
  const { data } = await admin.from("addresses").select("id").eq("id", id).eq("store_id", storeId).maybeSingle();
  if (!data) return;
  await admin.from("addresses").update({ is_default: false }).eq("store_id", storeId);
  await admin.from("addresses").update({ is_default: true }).eq("id", id);
}

/** 매장 기본 주소(배송지를 고르지 않은 주문)의 출입문 비밀번호 */
export async function saveStoreDoorPassword(storeId: string, value: string | null): Promise<void> {
  await createAdminClient().from("store_private").upsert({ store_id: storeId, door_password: value?.trim().slice(0, 50) || null, updated_at: new Date().toISOString() });
}

/** 주문별 출입문 비밀번호 — 물류·관리자 화면 전용. 프랜차이즈 본사(/hq)·협력사 화면에서 부르지 말 것. */
export async function loadDoorPasswords(orders: { id: string; store_id: string; address_id: string | null }[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (orders.length === 0) return out;
  const admin = createAdminClient();
  const addressIds = [...new Set(orders.map((o) => o.address_id).filter((x): x is string => !!x))];
  const storeIds = [...new Set(orders.filter((o) => !o.address_id).map((o) => o.store_id))];
  const [{ data: addrs }, { data: stores }] = await Promise.all([
    admin.from("addresses").select("id, door_password").in("id", addressIds),
    admin.from("store_private").select("store_id, door_password").in("store_id", storeIds),
  ]);
  const byAddress = new Map((addrs ?? []).map((a) => [a.id as string, a.door_password as string | null]));
  const byStore = new Map((stores ?? []).map((s) => [s.store_id as string, s.door_password as string | null]));
  for (const o of orders) {
    const v = o.address_id ? byAddress.get(o.address_id) : byStore.get(o.store_id);
    if (v) out.set(o.id, v);
  }
  return out;
}
