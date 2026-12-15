"use server";

import { randomBytes } from "node:crypto";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { usernameToEmail } from "@/lib/login-domain";
import { DEMO_PORTALS, isDemoLoginEnabled, type DemoPortal } from "@/lib/demo";
import { isDemoPassword } from "@/lib/demo-password";

export interface DemoLoginState {
  error?: string;
}

const DEMO_FAIL_LIMIT = 5;      // 접속한 곳(IP)마다
const DEMO_TOTAL_LIMIT = 50;    // 전체 합계 — 여러 곳에서 나눠 시도하는 경우
const DEMO_WINDOW_MIN = 15;
const LOCKED: DemoLoginState = { error: "테스트 비밀번호를 여러 번 틀려 잠겼습니다. 15분 후 다시 시도해주세요." };
const UNAVAILABLE: DemoLoginState = { error: "지금은 들어갈 수 없습니다. 잠시 후 다시 시도해주세요." };

/** 비밀번호 확인 + 실패 횟수 제한. 통과하면 null. (일반 로그인 잠금과는 따로 센다) */
async function checkDemoPassword(admin: ReturnType<typeof createAdminClient>, input: string): Promise<DemoLoginState | null> {
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const ipKey = `demo:${ip}`;
  const totalKey = "demo-total";
  const { data: lockedUntil, error } = await admin.rpc("login_locked_until", { p_keys: [ipKey, totalKey] });
  if (error) return UNAVAILABLE;
  if (lockedUntil) return LOCKED;
  // 확인 전에 먼저 한 번으로 세어, 동시에 여러 번 보내도 한도를 넘지 못하게 한다
  const { data: tries, error: countError } = await admin.rpc("login_register_failure", { p_key: ipKey, p_limit: DEMO_FAIL_LIMIT, p_window_min: DEMO_WINDOW_MIN, p_lock_min: DEMO_WINDOW_MIN });
  if (countError) return UNAVAILABLE;
  if (Number(tries) > DEMO_FAIL_LIMIT) return LOCKED;
  if (isDemoPassword(input)) {
    await admin.from("login_attempts").delete().eq("key", ipKey);
    return null;
  }
  await admin.rpc("login_register_failure", { p_key: totalKey, p_limit: DEMO_TOTAL_LIMIT, p_window_min: DEMO_WINDOW_MIN, p_lock_min: DEMO_WINDOW_MIN });
  const left = DEMO_FAIL_LIMIT - Number(tries);
  return left <= 0 ? LOCKED : { error: `테스트 비밀번호가 맞지 않습니다. ${left}번 더 틀리면 15분 동안 잠깁니다.` };
}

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

/** 테스트 비밀번호가 맞으면 시연 계정으로 로그인 (DEMO_LOGIN_ENABLED=true 일 때만). */
export async function demoLoginAction(_prev: DemoLoginState, formData: FormData): Promise<DemoLoginState> {
  if (!isDemoLoginEnabled()) redirect("/login");
  const portal = formData.get("portal") as DemoPortal;
  const target = DEMO_PORTALS[portal];
  if (!target) redirect("/login");

  const admin = createAdminClient();
  const denied = await checkDemoPassword(admin, String(formData.get("demo_password") ?? ""));
  if (denied) return denied;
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
