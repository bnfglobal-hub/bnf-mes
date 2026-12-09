import Link from "next/link";
import { revalidatePath } from "next/cache";
import { requireRole, ADMIN_ROLES } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { auditLog } from "@/lib/audit";
import { formatNumber } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const dynamic = "force-dynamic";

async function createGrade(formData: FormData) {
  "use server";
  const profile = await requireRole(ADMIN_ROLES);
  const name = String(formData.get("name") ?? "").trim().slice(0, 30);
  if (!name) return;
  const admin = createAdminClient();
  const { data } = await admin.from("price_grades").insert({ name, memo: String(formData.get("memo") ?? "").trim() || null }).select("id").single();
  await auditLog({ actorId: profile.id, actorName: profile.full_name, action: "PRICE_GRADE_CREATE", entity: "price_grades", entityId: data?.id, after: { name } });
  revalidatePath("/admin/price-grades");
}

async function deleteGrade(formData: FormData) {
  "use server";
  const profile = await requireRole(ADMIN_ROLES);
  const id = String(formData.get("id"));
  const admin = createAdminClient();
  const { count } = await admin.from("stores").select("id", { count: "exact", head: true }).eq("price_grade_id", id);
  if ((count ?? 0) > 0) return; // 사용 중인 등급은 삭제하지 않는다
  await admin.from("price_grades").delete().eq("id", id);
  await auditLog({ actorId: profile.id, actorName: profile.full_name, action: "PRICE_GRADE_DELETE", entity: "price_grades", entityId: id });
  revalidatePath("/admin/price-grades");
}

/** 등급 단가 일괄 저장 — 빈칸은 등급 단가 삭제(기본 공급가 적용) */
async function saveGradePrices(formData: FormData) {
  "use server";
  const profile = await requireRole(ADMIN_ROLES);
  const gradeId = String(formData.get("grade_id"));
  const admin = createAdminClient();
  const upserts: { grade_id: string; product_id: string; price: number; updated_at: string }[] = [];
  const deletes: string[] = [];
  for (const [key, raw] of formData.entries()) {
    if (!key.startsWith("price_")) continue;
    const productId = key.slice(6);
    const v = String(raw).trim();
    if (v === "") deletes.push(productId);
    else {
      const n = Math.round(Number(v));
      if (Number.isFinite(n) && n >= 0 && n < 100_000_000) upserts.push({ grade_id: gradeId, product_id: productId, price: n, updated_at: new Date().toISOString() });
    }
  }
  if (upserts.length) await admin.from("price_grade_items").upsert(upserts, { onConflict: "grade_id,product_id" });
  if (deletes.length) await admin.from("price_grade_items").delete().eq("grade_id", gradeId).in("product_id", deletes);
  await auditLog({ actorId: profile.id, actorName: profile.full_name, action: "PRICE_GRADE_PRICES", entity: "price_grades", entityId: gradeId, after: { set: upserts.length, cleared: deletes.length } });
  revalidatePath("/admin/price-grades");
}

export default async function PriceGradesPage({ searchParams }: { searchParams: Promise<{ grade?: string; q?: string }> }) {
  await requireRole(ADMIN_ROLES);
  const { grade: gradeParam, q = "" } = await searchParams;
  const admin = createAdminClient();
  const [{ data: grades }, { data: stores }] = await Promise.all([
    admin.from("price_grades").select("id, name, memo").order("sort_order").order("name"),
    admin.from("stores").select("price_grade_id").not("price_grade_id", "is", null),
  ]);
  const storeCount = new Map<string, number>();
  for (const s of stores ?? []) storeCount.set(s.price_grade_id!, (storeCount.get(s.price_grade_id!) ?? 0) + 1);
  const selected = (grades ?? []).find((g) => g.id === gradeParam) ?? (grades ?? [])[0];

  let products: { id: string; name: string; spec: string | null; base_price: number; ecount_item_code: string | null }[] = [];
  const gradePrices = new Map<string, number>();
  if (selected) {
    let pq = admin.from("products").select("id, name, spec, base_price, ecount_item_code").eq("is_active", true).order("name").limit(500);
    if (q) pq = pq.or(`name.ilike.%${q.replace(/[%,()]/g, "")}%,ecount_item_code.ilike.%${q.replace(/[%,()]/g, "")}%`);
    const [{ data: ps }, { data: items }] = await Promise.all([
      pq,
      admin.from("price_grade_items").select("product_id, price").eq("grade_id", selected.id),
    ]);
    products = ps ?? [];
    for (const it of items ?? []) gradePrices.set(it.product_id, Number(it.price));
  }

  return (
    <div className="max-w-6xl">
      <h1 className="text-xl font-bold">단가 등급</h1>
      <p className="mt-1 text-xs text-muted">A·B·C처럼 등급을 만들고 품목별 단가를 정하면, 그 등급을 지정한 가맹점에 자동 적용됩니다. 적용 순서: 기간 단가 → 가맹점 전용 단가 → 등급 단가 → 할인율 → 기본 공급가.</p>

      <div className="mt-4 grid gap-4 lg:grid-cols-[280px_1fr]">
        <Card>
          <CardHeader><CardTitle>등급 목록</CardTitle></CardHeader>
          <CardContent>
            <ul className="space-y-1">
              {(grades ?? []).map((g) => (
                <li key={g.id} className={`flex items-center justify-between rounded-lg px-3 py-2 text-sm ${selected?.id === g.id ? "bg-primary-light font-semibold text-primary" : "hover:bg-gray-50"}`}>
                  <Link href={`/admin/price-grades?grade=${g.id}`} className="flex-1">{g.name} <span className="text-xs text-muted">· 가맹점 {storeCount.get(g.id) ?? 0}곳</span></Link>
                  {(storeCount.get(g.id) ?? 0) === 0 && (
                    <form action={deleteGrade}><input type="hidden" name="id" value={g.id} /><button className="text-xs text-muted hover:text-danger">삭제</button></form>
                  )}
                </li>
              ))}
              {(grades ?? []).length === 0 && <li className="text-sm text-muted">아직 등급이 없습니다.</li>}
            </ul>
            <form action={createGrade} className="mt-4 space-y-2 border-t border-border pt-4">
              <div><Label>새 등급 이름</Label><Input name="name" required maxLength={30} placeholder="예: A등급" /></div>
              <div><Label>메모</Label><Input name="memo" maxLength={100} placeholder="예: 직영점" /></div>
              <Button type="submit" className="w-full">등급 추가</Button>
            </form>
          </CardContent>
        </Card>

        {selected ? (
          <Card>
            <CardHeader>
              <CardTitle>{selected.name} 품목 단가</CardTitle>
              <form method="get" className="mt-2 flex gap-2">
                <input type="hidden" name="grade" value={selected.id} />
                <Input name="q" defaultValue={q} placeholder="품명·품목코드 검색" />
                <Button type="submit" variant="outline">검색</Button>
              </form>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <form action={saveGradePrices}>
                <input type="hidden" name="grade_id" value={selected.id} />
                <table className="w-full min-w-[640px] text-sm">
                  <thead><tr className="border-b border-border text-left text-xs text-muted">
                    <th className="py-2 pr-3">품목코드</th><th className="py-2 pr-3">품명</th>
                    <th className="py-2 pr-3 text-right">기본 공급가</th><th className="py-2 text-right">등급 단가(빈칸=기본가)</th>
                  </tr></thead>
                  <tbody>
                    {products.map((p) => (
                      <tr key={p.id} className="border-b border-border/60">
                        <td className="py-1.5 pr-3 font-mono text-xs text-muted">{p.ecount_item_code ?? "-"}</td>
                        <td className="py-1.5 pr-3">{p.name} {p.spec && <span className="text-xs text-muted">({p.spec})</span>}</td>
                        <td className="py-1.5 pr-3 text-right text-muted">{formatNumber(Number(p.base_price))}</td>
                        <td className="py-1.5 text-right">
                          <input name={`price_${p.id}`} type="number" min={0} defaultValue={gradePrices.get(p.id) ?? ""}
                            className="h-9 w-32 rounded-lg border border-border bg-surface px-2 text-right" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="sticky bottom-0 mt-3 flex justify-end bg-surface py-2"><Button type="submit">단가 저장</Button></div>
              </form>
            </CardContent>
          </Card>
        ) : (
          <Card><CardContent className="py-12 text-center text-sm text-muted">왼쪽에서 등급을 먼저 만들어 주세요.</CardContent></Card>
        )}
      </div>
    </div>
  );
}
