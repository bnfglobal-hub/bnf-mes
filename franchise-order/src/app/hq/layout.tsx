import { requireBrandHq } from "@/lib/auth";
import { hqClient } from "@/lib/hq-data";
import { HqHeader } from "@/components/hq/hq-nav";

export default async function HqLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireBrandHq();
  const supabase = await hqClient();
  const { data: brand } = await supabase.from("brands").select("name, logo_url").eq("id", profile.brand_id).maybeSingle();
  return (
    <div className="min-h-dvh bg-background">
      <HqHeader brandName={brand?.name ?? "프랜차이즈"} userName={profile.full_name} logoUrl={brand?.logo_url ?? null} />
      <main className="mx-auto max-w-6xl px-4 py-6 lg:px-8">{children}</main>
    </div>
  );
}
