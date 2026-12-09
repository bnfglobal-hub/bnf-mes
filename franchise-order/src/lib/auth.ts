import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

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
    .select("id, username, full_name, role, store_id, brand_id, supplier_id, is_active")
    .eq("id", user.id)
    .single();
  if (!data || !data.is_active) return null;
  return {
    ...data,
    must_change_password: user.user_metadata?.must_change_password === true,
  } as SessionProfile;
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
  if (!profile.store_id) redirect("/login?error=no-store");
  return profile as SessionProfile & { store_id: string };
}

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
