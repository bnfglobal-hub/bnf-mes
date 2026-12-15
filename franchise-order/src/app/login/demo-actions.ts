"use server";

import { randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { usernameToEmail } from "@/lib/login-domain";
import { DEMO_PORTALS, isDemoLoginEnabled, type DemoPortal } from "@/lib/demo";

/** 프랜차이즈 본사 시연 계정이 없으면 첫 번째 브랜드로 만든다. */
async function ensureBrandDemoUser(admin: ReturnType<typeof createAdminClient>, username: string) {
  const { data: existing } = await admin.from("profiles").select("id").eq("username", username).maybeSingle();
  if (existing) return;
  const { data: brand } = await admin.from("brands").select("id").order("created_at").limit(1).maybeSingle();
  if (!brand) throw new Error("브랜드가 없어 본사 시연 계정을 만들 수 없습니다.");
  const { data: created, error } = await admin.auth.admin.createUser({
    email: usernameToEmail(username),
    password: randomBytes(24).toString("base64url"),
    email_confirm: true,
    user_metadata: { must_change_password: false, demo: true },
  });
  if (error || !created.user) throw new Error(`본사 시연 계정 생성 실패: ${error?.message ?? ""}`);
  const { error: pErr } = await admin.from("profiles").insert({
    id: created.user.id, username, full_name: "프랜차이즈 본사(시연)", role: "brand_hq", brand_id: brand.id, store_id: null,
  });
  if (pErr) {
    await admin.auth.admin.deleteUser(created.user.id);
    throw new Error(`본사 시연 프로필 생성 실패: ${pErr.message}`);
  }
}

/** 협력사 시연 계정이 없으면 첫 번째 협력사(없으면 새로 만든 시연 협력사)로 만든다. */
async function ensureSupplierDemoUser(admin: ReturnType<typeof createAdminClient>, username: string) {
  const { data: existing } = await admin.from("profiles").select("id").eq("username", username).maybeSingle();
  if (existing) return;
  let { data: supplier } = await admin.from("suppliers").select("id").order("created_at").limit(1).maybeSingle();
  if (!supplier) {
    const { data: created } = await admin.from("suppliers").insert({ name: "BNF 테스트 협력사" }).select("id").single();
    supplier = created;
  }
  if (!supplier) throw new Error("협력사 시연 계정을 만들 수 없습니다.");
  const { data: created, error } = await admin.auth.admin.createUser({
    email: usernameToEmail(username),
    password: randomBytes(24).toString("base64url"),
    email_confirm: true,
    user_metadata: { must_change_password: false, demo: true },
  });
  if (error || !created.user) throw new Error(`협력사 시연 계정 생성 실패: ${error?.message ?? ""}`);
  const { error: pErr } = await admin.from("profiles").insert({
    id: created.user.id, username, full_name: "협력사(시연)", role: "supplier", supplier_id: supplier.id, store_id: null, brand_id: null,
  });
  if (pErr) {
    await admin.auth.admin.deleteUser(created.user.id);
    throw new Error(`협력사 시연 프로필 생성 실패: ${pErr.message}`);
  }
}

/** 비밀번호 없이 시연 계정으로 로그인 (DEMO_LOGIN_ENABLED=true 일 때만). */
export async function demoLoginAction(formData: FormData) {
  if (!isDemoLoginEnabled()) redirect("/login");
  const portal = formData.get("portal") as DemoPortal;
  const target = DEMO_PORTALS[portal];
  if (!target) redirect("/login");

  const admin = createAdminClient();
  if (portal === "brand") await ensureBrandDemoUser(admin, target.username);
  if (portal === "supplier") await ensureSupplierDemoUser(admin, target.username);

  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email: usernameToEmail(target.username) });
  if (error || !data.properties?.hashed_token) throw new Error(`시연 로그인 실패: ${error?.message ?? "토큰 없음"}`);

  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  const { error: vErr } = await supabase.auth.verifyOtp({ type: "email", token_hash: data.properties.hashed_token });
  if (vErr) throw new Error(`시연 로그인 실패: ${vErr.message}`);
  redirect("/");
}
