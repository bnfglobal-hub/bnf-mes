import Link from "next/link";
import { revalidatePath } from "next/cache";
import { requireRole, ADMIN_ROLES } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { auditLog } from "@/lib/audit";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export const dynamic = "force-dynamic";

const str = (f: FormData, k: string, max = 100) => String(f.get(k) ?? "").trim().slice(0, max) || null;

async function saveSupplier(formData: FormData) {
  "use server";
  const profile = await requireRole(ADMIN_ROLES);
  const admin = createAdminClient();
  const id = str(formData, "id", 40);
  const row = {
    name: str(formData, "name") ?? "",
    biz_no: str(formData, "biz_no", 20),
    manager_name: str(formData, "manager_name", 30),
    phone: str(formData, "phone", 30),
    email: str(formData, "email"),
    memo: str(formData, "memo", 300),
    is_active: id ? formData.get("is_active") === "on" : true,
  };
  if (!row.name) return;
  if (id) await admin.from("suppliers").update(row).eq("id", id);
  else await admin.from("suppliers").insert(row);
  await auditLog({ actorId: profile.id, actorName: profile.full_name, action: id ? "SUPPLIER_UPDATE" : "SUPPLIER_CREATE", entity: "suppliers", entityId: id ?? undefined, after: row });
  revalidatePath("/admin/suppliers");
}

export default async function SuppliersPage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  await requireRole(ADMIN_ROLES);
  const { edit } = await searchParams;
  const admin = createAdminClient();
  const [{ data: suppliers }, { data: products }, { data: users }] = await Promise.all([
    admin.from("suppliers").select("*").order("name"),
    admin.from("products").select("supplier_id").not("supplier_id", "is", null),
    admin.from("profiles").select("supplier_id").eq("role", "supplier"),
  ]);
  const pc = new Map<string, number>(); for (const p of products ?? []) pc.set(p.supplier_id!, (pc.get(p.supplier_id!) ?? 0) + 1);
  const uc = new Map<string, number>(); for (const u of users ?? []) uc.set(u.supplier_id!, (uc.get(u.supplier_id!) ?? 0) + 1);
  const editing = (suppliers ?? []).find((s) => s.id === edit);

  return (
    <div className="max-w-6xl">
      <h1 className="text-xl font-bold">협력사(공급사)</h1>
      <p className="mt-1 text-xs text-muted">협력사가 직접 출고하는 품목은 상품 수정 화면에서 협력사를 지정하세요. 협력사 담당자 계정은 사용자·권한에서 역할 &quot;협력사&quot;로 만들면 자기 품목 주문만 보입니다.</p>
      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_340px]">
        <Card>
          <CardContent className="overflow-x-auto pt-4">
            <table className="w-full min-w-[600px] text-sm">
              <thead><tr className="border-b border-border text-left text-xs text-muted">
                <th className="py-2 pr-3">협력사</th><th className="py-2 pr-3">사업자번호</th><th className="py-2 pr-3">담당자·연락처</th>
                <th className="py-2 pr-3 text-right">품목</th><th className="py-2 pr-3 text-right">계정</th><th className="py-2" />
              </tr></thead>
              <tbody>
                {(suppliers ?? []).map((s) => (
                  <tr key={s.id} className="border-b border-border/60">
                    <td className="py-2 pr-3 font-semibold">{s.name} {!s.is_active && <Badge className="bg-gray-100 text-gray-500">중지</Badge>}</td>
                    <td className="py-2 pr-3 font-mono text-xs">{s.biz_no ?? "-"}</td>
                    <td className="py-2 pr-3 text-xs">{s.manager_name ?? "-"} {s.phone ?? ""}</td>
                    <td className="py-2 pr-3 text-right">{pc.get(s.id) ?? 0}</td>
                    <td className="py-2 pr-3 text-right">{uc.get(s.id) ?? 0}</td>
                    <td className="py-2 text-right"><Link className="text-xs font-semibold text-primary" href={`/admin/suppliers?edit=${s.id}`}>수정</Link></td>
                  </tr>
                ))}
                {(suppliers ?? []).length === 0 && <tr><td colSpan={6} className="py-10 text-center text-muted">등록된 협력사가 없습니다.</td></tr>}
              </tbody>
            </table>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{editing ? `${editing.name} 수정` : "협력사 등록"}</CardTitle></CardHeader>
          <CardContent>
            <form action={saveSupplier} className="space-y-2" key={editing?.id ?? "new"}>
              {editing && <input type="hidden" name="id" value={editing.id} />}
              <div><Label>상호 *</Label><Input name="name" required defaultValue={editing?.name ?? ""} /></div>
              <div><Label>사업자번호</Label><Input name="biz_no" defaultValue={editing?.biz_no ?? ""} /></div>
              <div><Label>담당자</Label><Input name="manager_name" defaultValue={editing?.manager_name ?? ""} /></div>
              <div><Label>연락처</Label><Input name="phone" defaultValue={editing?.phone ?? ""} /></div>
              <div><Label>이메일</Label><Input name="email" type="email" defaultValue={editing?.email ?? ""} /></div>
              <div><Label>메모</Label><Input name="memo" defaultValue={editing?.memo ?? ""} /></div>
              {editing && <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" name="is_active" defaultChecked={editing.is_active} className="h-4 w-4" /> 사용</label>}
              <div className="flex gap-2 pt-1">
                <Button type="submit" className="flex-1">{editing ? "저장" : "등록"}</Button>
                {editing && <Link href="/admin/suppliers" className="flex h-10 items-center rounded-lg border border-border px-3 text-sm">취소</Link>}
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
