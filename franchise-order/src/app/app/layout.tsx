import { requireFranchise, listMyStores } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCartLines } from "@/lib/franchise-data";
import { AppHeader } from "@/components/franchise/app-header";
import { BottomNav } from "@/components/franchise/bottom-nav";

/** 발주 화면 공통 틀. 휴대폰은 하단탭, PC(lg 이상)는 위쪽 메뉴 + 넓은 화면. */
export default async function FranchiseLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireFranchise();
  const admin = createAdminClient();
  const [cartLines, stores, { data: store }, { count: unread }] = await Promise.all([
    getCartLines(profile.store_id, profile.id),
    listMyStores(profile.id, profile.store_id),
    admin.from("stores").select("name").eq("id", profile.store_id).single(),
    admin.from("notifications").select("id", { count: "exact", head: true }).eq("profile_id", profile.id).eq("is_read", false),
  ]);
  return (
    <div className="min-h-dvh bg-background pb-[76px] lg:pb-12">
      <AppHeader storeName={store?.name ?? ""} cartCount={cartLines.length} unread={unread ?? 0} canSwitch={stores.length > 1} />
      <div className="mx-auto max-w-lg lg:max-w-6xl xl:max-w-7xl lg:px-2 lg:pt-3">{children}</div>
      <BottomNav cartCount={cartLines.length} />
    </div>
  );
}
