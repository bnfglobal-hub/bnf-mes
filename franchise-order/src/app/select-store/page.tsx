import { redirect } from "next/navigation";
import { ChevronRight, Store } from "lucide-react";
import { requireRole, listMyStores, FRANCHISE_ROLES } from "@/lib/auth";
import { selectStoreAction } from "@/app/login/actions";
import { CompanyLogo } from "@/components/ui/logo";

export const dynamic = "force-dynamic";

/** 같은 사업자번호로 매장이 여러 곳일 때 */
export default async function SelectStorePage() {
  const profile = await requireRole(FRANCHISE_ROLES);
  const stores = await listMyStores(profile.id, profile.store_id);
  if (stores.length === 0) redirect("/login?error=no-store");

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-5 py-10">
      <div className="w-full max-w-md">
        <CompanyLogo />
        <h1 className="mt-6 text-xl font-bold">어느 매장으로 발주할까요?</h1>
        <p className="mt-1 text-sm text-muted">장바구니와 주문내역은 매장마다 따로 관리됩니다.</p>
        <ul className="mt-5 space-y-2">
          {stores.map((s) => (
            <li key={s.id}>
              <form action={selectStoreAction}>
                <input type="hidden" name="store_id" value={s.id} />
                <button className="lift flex w-full items-center gap-3 rounded-2xl border border-border bg-surface p-4 text-left">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-light text-primary"><Store size={20} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold">{s.name}{s.id === profile.store_id && <span className="ml-2 text-xs font-semibold text-primary">지금 매장</span>}</span>
                    {s.address && <span className="block truncate text-xs text-muted">{s.address}</span>}
                  </span>
                  <ChevronRight size={18} className="shrink-0 text-gray-400" />
                </button>
              </form>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
