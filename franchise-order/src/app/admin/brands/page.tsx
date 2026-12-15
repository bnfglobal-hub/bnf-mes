import { revalidatePath } from "next/cache";
import { requireRole, ADMIN_ROLES } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { auditLog } from "@/lib/audit";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";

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

/** 브랜드 추가 / 프랜차이즈 본사 정보 저장 */
async function saveBrand(formData: FormData) {
  "use server";
  const profile = await requireRole(ADMIN_ROLES);
  const v = (k: string) => String(formData.get(k) ?? "").trim().slice(0, 200) || null;
  const name = v("name");
  if (!name) return;
  const admin = createAdminClient();
  const id = String(formData.get("id") ?? "");
  const patch = { name, ecount_hq_customer_code: v("ecount_hq_customer_code"), hq_name: v("hq_name"), hq_biz_no: v("hq_biz_no"), hq_ceo_name: v("hq_ceo_name"), hq_address: v("hq_address") };
  const { error } = id ? await admin.from("brands").update(patch).eq("id", id) : await admin.from("brands").insert(patch);
  if (error) throw new Error(error.message);
  await auditLog({ actorId: profile.id, actorName: profile.full_name, action: id ? "BRAND_UPDATE" : "BRAND_CREATE", entity: "brands", entityId: id || null, after: patch });
  revalidatePath("/admin/brands");
}

interface BrandHq { id?: string; name?: string; ecount_hq_customer_code?: string | null; hq_name?: string | null; hq_biz_no?: string | null; hq_ceo_name?: string | null; hq_address?: string | null }

function BrandForm({ b = {} }: { b?: BrandHq }) {
  return (
    <form action={saveBrand} className="grid grid-cols-2 gap-3">
      {b.id && <input type="hidden" name="id" value={b.id} />}
      <label><Label>브랜드 이름 *</Label><Input name="name" required maxLength={50} defaultValue={b.name ?? ""} /></label>
      <label><Label>본사 이카운트 거래처코드</Label><Input name="ecount_hq_customer_code" maxLength={30} defaultValue={b.ecount_hq_customer_code ?? ""} placeholder="단가 있는 전표가 들어갈 곳" /></label>
      <label><Label>본사 상호</Label><Input name="hq_name" maxLength={100} defaultValue={b.hq_name ?? ""} /></label>
      <label><Label>본사 사업자번호</Label><Input name="hq_biz_no" maxLength={20} defaultValue={b.hq_biz_no ?? ""} /></label>
      <label><Label>본사 대표자</Label><Input name="hq_ceo_name" maxLength={30} defaultValue={b.hq_ceo_name ?? ""} /></label>
      <label><Label>본사 주소</Label><Input name="hq_address" maxLength={200} defaultValue={b.hq_address ?? ""} /></label>
      <Button type="submit" size="sm" className="col-span-2 justify-self-start">{b.id ? "저장" : "브랜드 추가"}</Button>
    </form>
  );
}

export default async function BrandsPage() {
  await requireRole(ADMIN_ROLES);
  const admin = createAdminClient();
  const [{ data: brands }, { data: stores }] = await Promise.all([
    admin.from("brands").select("id, name, code, logo_url, is_active, ecount_hq_customer_code, hq_name, hq_biz_no, hq_ceo_name, hq_address").order("name"),
    admin.from("stores").select("brand_id"),
  ]);
  const sc = new Map<string, number>(); for (const s of stores ?? []) if (s.brand_id) sc.set(s.brand_id, (sc.get(s.brand_id) ?? 0) + 1);

  return (
    <div className="max-w-5xl">
      <h1 className="text-xl font-bold">브랜드·본사</h1>
      <p className="mt-1 text-xs text-muted">&lsquo;단가 없음(수량만)&rsquo; 매장은 본사 이카운트 거래처코드 앞으로 단가 있는 전표와 명세서가 나갑니다. 로고를 올리면 그 브랜드 가맹점 앱 첫 화면과 본사 열람 화면에 표시됩니다. PNG·JPG·WEBP·SVG, 300KB 이하.</p>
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
            <CardContent className="border-t border-border pt-4"><BrandForm b={b} /></CardContent>
          </Card>
        ))}
        <Card><CardContent className="pt-4"><h2 className="mb-3 font-bold">새 브랜드</h2><BrandForm key={(brands ?? []).length} /></CardContent></Card>
      </div>
    </div>
  );
}
