"use server";

import { revalidatePath } from "next/cache";
import { requireRole, ADMIN_ROLES, STAFF_ROLES } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { auditLog } from "@/lib/audit";

export async function markBatchPrintedAction(batchId: string) {
  const profile = await requireRole(STAFF_ROLES);
  const { error } = await createAdminClient().from("statement_batches")
    .update({ status: "PRINTED", printed_at: new Date().toISOString(), printed_by: profile.id }).eq("id", batchId).eq("status", "READY");
  revalidatePath("/admin/statements");
  return { ok: !error, error: error?.message };
}

/** 시각을 기다리지 않고 지금까지 들어온 발주를 바로 한 회차로 묶기 */
export async function createBatchNowAction(): Promise<{ ok: boolean; error?: string }> {
  const profile = await requireRole(STAFF_ROLES);
  const admin = createAdminClient();
  const now = new Date();
  const { data, error } = await admin.rpc("create_statement_batch", {
    p_date: new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10), p_slot: null, p_cutoff: now.toISOString(), p_actor: profile.id,
  });
  if (error) return { ok: false, error: error.message };
  if (!data) return { ok: false, error: "아직 묶지 않은 발주가 없습니다." };
  // 누른 사람이 직접 인쇄하므로 자동 인쇄가 겹치지 않게 차례를 잡아 둔다
  await admin.from("statement_batches").update({ print_claimed_at: now.toISOString() }).eq("id", data as string);
  revalidatePath("/admin/statements");
  return { ok: true };
}

export async function addPrintTimeAction(formData: FormData) {
  const profile = await requireRole(ADMIN_ROLES);
  const time = String(formData.get("time") ?? "");
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return;
  const admin = createAdminClient();
  const { data: prev } = await admin.from("statement_print_times").select("id, is_active").eq("print_time", time).maybeSingle();
  if (prev?.is_active) return; // 이미 켜져 있으면 시작 시각을 건드리지 않는다
  const row = { is_active: true, active_from: new Date().toISOString(), created_by: profile.id };
  if (prev) await admin.from("statement_print_times").update(row).eq("id", prev.id);
  else await admin.from("statement_print_times").insert({ ...row, print_time: time });
  await auditLog({ actorId: profile.id, actorName: profile.full_name, action: "PRINT_TIME_ADD", entity: "statement_print_times", entityId: time });
  revalidatePath("/admin/statements");
}

export async function removePrintTimeAction(formData: FormData) {
  const profile = await requireRole(ADMIN_ROLES);
  const id = String(formData.get("id") ?? "");
  await createAdminClient().from("statement_print_times").update({ is_active: false }).eq("id", id);
  await auditLog({ actorId: profile.id, actorName: profile.full_name, action: "PRINT_TIME_REMOVE", entity: "statement_print_times", entityId: id });
  revalidatePath("/admin/statements");
}
