import { revalidatePath } from "next/cache";
import { requireRole, ADMIN_ROLES } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { auditLog } from "@/lib/audit";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export const dynamic = "force-dynamic";

const MAX_LOGO_BYTES = 300 * 1024;
const ALLOWED = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];

/** 브랜드 로고 등록 — 작은 이미지라 별도 저장소 없이 data URL 로 저장한다 */
async function uploadLogo(formData: FormData) {
  "use server";
  const profile = await requireRole(ADMIN_ROLES);
  const id = String(formData.get("id"));
  const file = formData.get("logo");
  if (!(file instanceof File) || file.size === 0) return;
  if (!ALLOWED.includes(file.type) || file.size > MAX_LOGO_BYTES) return;
  let bytes = Buffer.from(await file.arrayBuffer());
  if (file.type === "image/svg+xml") {
    // SVG 안의 스크립트·이벤트 속성 제거 (img 태그로만 쓰지만 방어적으로)
    const cleaned = bytes.toString("utf8").replace(/<script[\s\S]*?<\/script>/gi, "").replace(/\son\w+="[^"]*"/gi, "");
    bytes = Buffer.from(cleaned, "utf8");
  }
  const dataUrl = `data:${file.type};base64,${bytes.toString("base64")}`;
  const admin = createAdminClient();
  await admin.from("brands").update({ logo_url: dataUrl }).eq("id", id);
  await auditLog({ actorId: profile.id, actorName: profile.full_name, action: "BRAND_LOGO_UPDATE", entity: "brands", entityId: id });
  revalidatePath("/admin/brands");
}

async function removeLogo(formData: FormData) {
  "use server";
  const profile = await requireRole(ADMIN_ROLES);
  const id = String(formData.get("id"));
  const admin = createAdminClient();
  await admin.from("brands").update({ logo_url: null }).eq("id", id);
  await auditLog({ actorId: profile.id, actorName: profile.full_name, action: "BRAND_LOGO_REMOVE", entity: "brands", entityId: id });
  revalidatePath("/admin/brands");
}

export default async function BrandsPage() {
  await requireRole(ADMIN_ROLES);
  const admin = createAdminClient();
  const [{ data: brands }, { data: stores }] = await Promise.all([
    admin.from("brands").select("id, name, code, logo_url, is_active").order("name"),
    admin.from("stores").select("brand_id"),
  ]);
  const sc = new Map<string, number>(); for (const s of stores ?? []) if (s.brand_id) sc.set(s.brand_id, (sc.get(s.brand_id) ?? 0) + 1);

  return (
    <div className="max-w-5xl">
      <h1 className="text-xl font-bold">브랜드·로고</h1>
      <p className="mt-1 text-xs text-muted">로고를 올리면 그 브랜드 가맹점 앱 첫 화면과 본사 열람 화면에 표시됩니다. PNG·JPG·WEBP·SVG, 300KB 이하.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {(brands ?? []).map((b) => (
          <Card key={b.id}>
            <CardContent className="flex items-center gap-4 pt-4">
              <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-border bg-gray-50">
                {b.logo_url
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={b.logo_url} alt={`${b.name} 로고`} className="h-full w-full object-contain p-2" />
                  : <span className="text-xs text-muted">로고 없음</span>}
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-bold">{b.name}</p>
                <p className="text-xs text-muted">가맹점 {sc.get(b.id) ?? 0}곳{b.code ? ` · ${b.code}` : ""}</p>
                <form action={uploadLogo} className="mt-2 flex items-center gap-2">
                  <input type="hidden" name="id" value={b.id} />
                  <input type="file" name="logo" accept="image/png,image/jpeg,image/webp,image/svg+xml" required className="w-full text-xs" />
                  <Button type="submit" size="sm">올리기</Button>
                </form>
                {b.logo_url && (
                  <form action={removeLogo} className="mt-1"><input type="hidden" name="id" value={b.id} /><button className="text-xs text-muted hover:text-danger">로고 삭제</button></form>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
