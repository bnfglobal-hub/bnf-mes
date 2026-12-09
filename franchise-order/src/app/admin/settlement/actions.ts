"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole, ADMIN_ROLES } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { auditLog } from "@/lib/audit";

const paySchema = z.object({
  storeId: z.string().uuid(),
  paidOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  amount: z.number().int().refine((n) => n !== 0, "금액을 입력하세요."),
  method: z.string().min(1).max(20),
  memo: z.string().max(200).optional(),
});

export async function addPaymentAction(input: z.infer<typeof paySchema>) {
  const profile = await requireRole(ADMIN_ROLES);
  const parsed = paySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "입력값을 확인하세요." };
  const d = parsed.data;
  const admin = createAdminClient();
  const { data, error } = await admin.from("store_payments")
    .insert({ store_id: d.storeId, paid_on: d.paidOn, amount: d.amount, method: d.method, memo: d.memo || null, created_by: profile.id })
    .select("id").single();
  if (error) return { ok: false, error: "입금 등록에 실패했습니다." };
  await auditLog({ actorId: profile.id, actorName: profile.full_name, action: "PAYMENT_ADD", entity: "store_payments", entityId: data.id, after: d });
  revalidatePath("/admin/settlement");
  return { ok: true };
}

export async function deletePaymentAction(id: string) {
  const profile = await requireRole(ADMIN_ROLES);
  const admin = createAdminClient();
  const { data: before } = await admin.from("store_payments").select("*").eq("id", id).single();
  if (!before) return { ok: false, error: "입금 내역을 찾을 수 없습니다." };
  await admin.from("store_payments").delete().eq("id", id);
  await auditLog({ actorId: profile.id, actorName: profile.full_name, action: "PAYMENT_DELETE", entity: "store_payments", entityId: id, before });
  revalidatePath("/admin/settlement");
  return { ok: true };
}
