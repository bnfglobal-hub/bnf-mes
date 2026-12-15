import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export type UserRole = "super_admin" | "hq_admin" | "warehouse" | "franchise_owner" | "franchise_staff" | "brand_hq" | "supplier";

export interface SessionProfile {
  id: string;
  username: string;
  full_name: string;
  role: UserRole;
  store_id: string | null;
  brand_id: string | null;
  supplier_id: string | null;
  is_active: boolean;
  must_change_password: boolean;
}

export const getSessionProfile = cache(async (): Promise<SessionProfile | null> => {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase
    .from("profiles")
    .select("id, username, full_name, role, store_id, brand_id, supplier_id, is_active, must_change_password")
    .eq("id", user.id)
    .single();
  if (!data || !data.is_active) return null;
  return data as SessionProfile; // must_change_password 는 본인이 바꿀 수 없는 profiles 값만 믿는다
});

export const STAFF_ROLES: UserRole[] = ["super_admin", "hq_admin", "warehouse"];
export const ADMIN_ROLES: UserRole[] = ["super_admin", "hq_admin"];
export const FRANCHISE_ROLES: UserRole[] = ["franchise_owner", "franchise_staff"];
export const BRAND_ROLES: UserRole[] = ["brand_hq"];
export const SUPPLIER_ROLES: UserRole[] = ["supplier"];

/** 역할별 첫 화면 */
export function homePathFor(role: UserRole): string {
  if (role === "warehouse") return "/admin/picking";
  if (STAFF_ROLES.includes(role)) return "/admin";
  if (role === "brand_hq") return "/hq";
  if (role === "supplier") return "/supplier";
  return "/app";
}

export async function requireRole(roles: UserRole[]): Promise<SessionProfile> {
  const profile = await getSessionProfile();
  if (!profile) redirect("/login");
  if (profile.must_change_password) redirect("/change-password");
  if (!roles.includes(profile.role)) redirect(homePathFor(profile.role));
  return profile;
}

export async function requireFranchise(): Promise<SessionProfile & { store_id: string }> {
  const profile = await requireRole(FRANCHISE_ROLES);
  if (!profile.store_id) redirect((await listMyStores(profile.id, null)).length ? "/select-store" : "/login?error=no-store");
  return profile as SessionProfile & { store_id: string };
}

/** 한 사업자번호(계정)로 주문할 수 있는 매장 목록. 대부분 1곳이고, 같은 사업자번호로 여러 곳이면 골라서 쓴다. */
export const listMyStores = cache(async (profileId: string, currentStoreId: string | null): Promise<{ id: string; name: string; address: string }[]> => {
  const admin = createAdminClient();
  const { data: links } = await admin.from("store_users").select("store_id").eq("profile_id", profileId);
  const ids = [...new Set([currentStoreId, ...(links ?? []).map((l) => l.store_id as string)].filter((x): x is string => !!x))];
  if (ids.length === 0) return [];
  const { data } = await admin.from("stores").select("id, name, address1, address2").in("id", ids).eq("is_active", true).order("name");
  return (data ?? []).map((s) => ({ id: s.id, name: s.name, address: [s.address1, s.address2].filter(Boolean).join(" ") }));
});

export async function requireBrandHq(): Promise<SessionProfile & { brand_id: string }> {
  const profile = await requireRole(BRAND_ROLES);
  if (!profile.brand_id) redirect("/login?error=no-brand");
  return profile as SessionProfile & { brand_id: string };
}

export async function requireSupplier(): Promise<SessionProfile & { supplier_id: string }> {
  const profile = await requireRole(SUPPLIER_ROLES);
  if (!profile.supplier_id) redirect("/login?error=no-supplier");
  return profile as SessionProfile & { supplier_id: string };
}
