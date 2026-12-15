/**
 * 사업자등록번호가 있는 매장마다 로그인 계정을 만든다. 여러 번 실행해도 안전하다.
 *   npm run accounts:create            만들기      npm run accounts:create -- --dry   결과만 보기
 *
 * - 아이디 = 사업자등록번호 10자리, 최초 비밀번호 = 1234, 첫 로그인 때 비밀번호 변경 강제
 * - 같은 사업자번호의 매장이 여러 곳이면 계정 하나에 매장을 모두 연결 (로그인 후 매장 선택)
 * - 이미 있는 계정: 아직 최초 비밀번호를 안 바꾼 계정만 1234로 되돌리고, 바꿔서 쓰는 계정은 건드리지 않는다
 */
import fs from "node:fs";
import { config } from "dotenv";
import { usernameToEmail } from "@/lib/login-domain";
import { initialAuthFields } from "@/lib/initial-password";
config({ path: ".env.local", quiet: true });

const DRY = process.argv.includes("--dry");

async function main() {
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const db = createAdminClient();
  const { data: stores, error } = await db.from("stores").select("id, name, store_code, biz_no, ceo_name, phone").eq("is_active", true).order("store_code").limit(1000);
  if (error) throw new Error(error.message);
  const { data: profiles, error: e2 } = await db.from("profiles").select("id, username, role, store_id, must_change_password").limit(1000);
  if (e2) throw new Error(e2.message);
  const byName = new Map((profiles ?? []).map((p) => [p.username, p]));

  const groups = new Map<string, typeof stores>();
  const noBiz: string[] = [];
  for (const s of stores) {
    const biz = (s.biz_no ?? "").replace(/\D/g, "");
    if (biz.length === 10) groups.set(biz, [...(groups.get(biz) ?? []), s]);
    else noBiz.push(`${s.store_code} ${s.name}`);
  }

  let created = 0, reset = 0, kept = 0, linked = 0;
  const failed: string[] = [];
  for (const [biz, list] of groups) {
    const prev = byName.get(biz);
    if (DRY) { if (!prev) created++; else if (prev.must_change_password) reset++; else kept++; continue; }
    let id = prev?.id as string | undefined;
    if (prev) {
      if (!["franchise_owner", "franchise_staff"].includes(prev.role)) { failed.push(`${biz}: 가맹점 계정이 아닌 같은 아이디가 있음`); continue; }
      if (prev.must_change_password) {
        const { error: e } = await db.auth.admin.updateUserById(prev.id, initialAuthFields());
        if (e) failed.push(`${biz}: ${e.message}`); else reset++;
      } else kept++;
    } else {
      const { data, error: e } = await db.auth.admin.createUser({
        email: usernameToEmail(biz), email_confirm: true, ...initialAuthFields(),
      });
      if (e || !data.user) { failed.push(`${biz} ${list[0].name}: ${e?.message}`); continue; }
      id = data.user.id;
      const { error: pe } = await db.from("profiles").insert({
        id, username: biz, full_name: list[0].ceo_name || list[0].name, role: "franchise_owner",
        store_id: list[0].id, phone: list[0].phone, must_change_password: true,
      });
      if (pe) { await db.auth.admin.deleteUser(id); failed.push(`${biz} ${list[0].name}: ${pe.message}`); continue; }
      created++;
    }
    if (id && list.length > 1) {
      const { error: le } = await db.from("store_users").upsert(list.map((s) => ({ store_id: s.id, profile_id: id })), { onConflict: "store_id,profile_id", ignoreDuplicates: true });
      if (le) failed.push(`${biz} 매장 연결: ${le.message}`); else linked++;
    }
  }
  console.log(`${DRY ? "[미리보기] " : ""}매장 ${stores.length}곳 · 사업자번호 ${groups.size}개`);
  console.log(`새 계정 ${created} · 1234로 맞춤 ${reset} · 이미 쓰는 계정(그대로) ${kept} · 여러 매장 연결 ${linked} · 실패 ${failed.length}`);
  if (failed.length) console.log(failed.join("\n"));
  console.log(`사업자번호가 없어 못 만든 매장 ${noBiz.length}곳:\n  ${noBiz.join("\n  ")}`);
  if (!DRY) fs.writeFileSync("data/ecount-import/no-biz-stores.json", JSON.stringify(noBiz, null, 1));
  if (failed.length) process.exitCode = 1;
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
