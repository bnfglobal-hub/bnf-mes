import { requireRole, ADMIN_ROLES } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { ROLE_LABEL } from "@/lib/constants";
import { formatDateTime } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { UserCreateForm, UserRowControls } from "@/components/admin/user-controls";

export const dynamic = "force-dynamic";

export default async function UsersAdminPage({ searchParams }: { searchParams: Promise<{ q?: string; view?: string }> }) {
  const me = await requireRole(ADMIN_ROLES);
  const { q = "", view } = await searchParams;
  const term = q.replace(/[%,()"\\]/g, " ").trim();
  const admin = createAdminClient();
  const listUsers = () => {
    let query = admin.from("profiles").select("*, stores(name), brands(name), suppliers(name)").order("created_at", { ascending: false }).limit(1000);
    if (view === "initial") query = query.eq("must_change_password", true);
    if (term) query = query.or(`username.ilike.%${term.replace(/-/g, "")}%,full_name.ilike.%${term}%`);
    return query;
  };
  const [{ data: users }, { data: stores }, { data: brands }, { data: suppliers }] = await Promise.all([
    listUsers(),
    admin.from("stores").select("id, name").eq("is_active", true).order("name"),
    admin.from("brands").select("id, name").eq("is_active", true).order("name"),
    admin.from("suppliers").select("id, name").eq("is_active", true).order("name"),
  ]);

  return (
    <div>
      <h1 className="text-xl font-bold">사용자·권한</h1>

      <Card className="mt-4">
        <CardHeader><CardTitle>새 계정 생성</CardTitle></CardHeader>
        <CardContent>
          <UserCreateForm stores={stores ?? []} brands={brands ?? []} suppliers={suppliers ?? []} isSuperAdmin={me.role === "super_admin"} />
        </CardContent>
      </Card>

      <form method="get" className="mt-4 flex flex-wrap items-center gap-2">
        <Input name="q" defaultValue={q} placeholder="아이디(사업자번호)·이름 검색" aria-label="사용자 검색" className="h-10 w-64" />
        <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" name="view" value="initial" defaultChecked={view === "initial"} className="h-4 w-4 accent-brand-600" /> 아직 1234인 계정만</label>
        <Button type="submit" size="sm" className="h-10">보기</Button>
        <span className="text-sm text-muted">{(users ?? []).length}명</span>
      </form>

      <div className="mt-3 overflow-x-auto rounded-2xl border border-border bg-surface">
        <table className="w-full min-w-[820px] text-sm">
          <thead><tr className="border-b border-border bg-background text-left text-xs text-muted">
            <th className="px-3 py-2.5">아이디</th><th className="px-3 py-2.5">이름</th><th className="px-3 py-2.5">역할</th>
            <th className="px-3 py-2.5">소속</th><th className="px-3 py-2.5">생성일</th><th className="px-3 py-2.5">상태</th><th className="px-3 py-2.5"></th>
          </tr></thead>
          <tbody>
            {(users ?? []).map((u) => (
              <tr key={u.id} className="border-b border-gray-50">
                <td className="px-3 py-2.5 font-mono text-xs">{u.username}</td>
                <td className="px-3 py-2.5 font-medium">{u.full_name}</td>
                <td className="px-3 py-2.5">{ROLE_LABEL[u.role]}</td>
                <td className="px-3 py-2.5">{(u.stores as { name?: string } | null)?.name ?? ((u.brands as { name?: string } | null)?.name ? `[본사] ${(u.brands as { name?: string }).name}` : (u.suppliers as { name?: string } | null)?.name ? `[협력사] ${(u.suppliers as { name?: string }).name}` : "-")}</td>
                <td className="px-3 py-2.5 text-xs text-muted">{formatDateTime(u.created_at)}</td>
                <td className="px-3 py-2.5">{u.is_active ? <Badge className="bg-emerald-50 text-emerald-600">활성</Badge> : <Badge className="bg-gray-100 text-gray-500">중지</Badge>}{u.must_change_password && <Badge className="ml-1 bg-amber-50 text-amber-700">최초 비밀번호</Badge>}</td>
                <td className="px-3 py-2.5">
                  {u.id !== me.id && <UserRowControls userId={u.id} isActive={u.is_active} />}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
