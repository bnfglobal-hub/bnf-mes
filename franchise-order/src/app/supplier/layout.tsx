import { LogOut } from "lucide-react";
import { requireSupplier } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Logo } from "@/components/ui/logo";

export default async function SupplierLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireSupplier();
  const supabase = await createClient(); // RLS: 자기 협력사만 보임
  const { data: supplier } = await supabase.from("suppliers").select("name").eq("id", profile.supplier_id).maybeSingle();
  return (
    <div className="min-h-dvh bg-background">
      <header className="sticky top-0 z-40 border-b border-border bg-surface/85 backdrop-blur-md print:hidden">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 lg:px-8">
          <Logo sub={`${supplier?.name ?? "협력사"} · 협력사`} />
          <div className="ml-auto flex items-center gap-2 text-sm">
            <span className="hidden text-muted sm:inline">{profile.full_name}</span>
            <form action="/api/logout" method="post">
              <button type="submit" className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-foreground" aria-label="로그아웃" title="로그아웃"><LogOut size={16} /></button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6 lg:px-8">{children}</main>
    </div>
  );
}
