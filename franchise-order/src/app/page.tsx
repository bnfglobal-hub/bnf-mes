import { redirect } from "next/navigation";
import { getSessionProfile, homePathFor, listMyStores, FRANCHISE_ROLES } from "@/lib/auth";

export default async function RootPage() {
  const profile = await getSessionProfile();
  if (!profile) redirect("/login");
  if (profile.must_change_password) redirect("/change-password");
  // 같은 사업자번호로 매장이 여러 곳이면 먼저 고른다
  if (FRANCHISE_ROLES.includes(profile.role) && (await listMyStores(profile.id, profile.store_id)).length > 1) redirect("/select-store");
  redirect(homePathFor(profile.role));
}
