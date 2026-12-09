"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSupplier } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { auditLog } from "@/lib/audit";
import { notifyAdmins } from "@/lib/notify";

const schema = z.array(z.object({ orderItemId: z.string().uuid(), traceNo: z.string().max(40).optional() })).min(1).max(300);

/** 협력사 출고 확정 — 자기 품목 라인만 (서버에서 소유 재확인) */
export async function confirmSupplierShipAction(lines: { orderItemId: string; traceNo?: string }[]): Promise<{ ok: boolean; error?: string; count?: number }> {
  const profile = await requireSupplier();
  const parsed = schema.safeParse(lines);
  if (!parsed.success) return { ok: false, error: "요청 값을 확인해 주세요." };
  const admin = createAdminClient();
  const ids = parsed.data.map((l) => l.orderItemId);
  const { data: owned } = await admin.from("order_items").select("id, order_id, orders(status, order_no)").in("id", ids).eq("supplier_id", profile.supplier_id);
  const ok = (owned ?? []).filter((o) => !["CANCELLED", "REJECTED", "DRAFT"].includes((o.orders as unknown as { status: string }).status));
  if (ok.length !== ids.length) return { ok: false, error: "확정할 수 없는 품목이 포함되어 있습니다." };
  const now = new Date().toISOString();
  for (const l of parsed.data) {
    const patch: Record<string, unknown> = { supplier_shipped_at: now };
    if (l.traceNo !== undefined) patch.trace_no = l.traceNo.trim() || null;
    await admin.from("order_items").update(patch).eq("id", l.orderItemId).eq("supplier_id", profile.supplier_id);
  }
  await auditLog({ actorId: profile.id, actorName: profile.full_name, action: "SUPPLIER_SHIP_CONFIRM", entity: "order_items", entityId: ids.join(","), after: { count: ids.length } });
  const orderNos = [...new Set(ok.map((o) => (o.orders as unknown as { order_no: string }).order_no))];
  await notifyAdmins("ORDER_CONFIRMED", "협력사 출고 확정", `${profile.full_name} · ${orderNos.slice(0, 3).join(", ")}${orderNos.length > 3 ? ` 외 ${orderNos.length - 3}건` : ""}`, "/admin/orders");
  revalidatePath("/supplier");
  return { ok: true, count: ids.length };
}
