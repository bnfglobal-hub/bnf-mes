"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { usernameToEmail, isValidUsername, normalizeUsername, passwordProblem, INITIAL_PASSWORD } from "@/lib/login-domain";
import { claimInitialLogin } from "@/lib/initial-password";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireRole, listMyStores, FRANCHISE_ROLES } from "@/lib/auth";

const loginSchema = z.object({
  username: z.string().min(2).max(30),
  password: z.string().min(4).max(100),
});

const changePasswordSchema = z.object({
  password: z.string().min(8, "8자 이상").max(100),
  confirm: z.string(),
});

const USER_FAIL_LIMIT = 5;
const IP_FAIL_LIMIT = 30;

export interface LoginState {
  error?: string;
}

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = loginSchema.safeParse({
    username: formData.get("username"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { error: "아이디와 비밀번호를 확인해주세요." };
  if (!isValidUsername(parsed.data.username)) return { error: "아이디 형식이 올바르지 않습니다." };

  // 로그인 실패 제한 (DB 기준이라 서버가 여러 대여도 동일하게 적용)
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim();
  const admin = createAdminClient();
  const userKey = `user:${normalizeUsername(parsed.data.username)}`;
  const ipKey = ip ? `ip:${ip}` : null;
  const { data: lockedUntil, error: lockError } = await admin.rpc("login_locked_until", { p_keys: ipKey ? [userKey, ipKey] : [userKey] });
  if (lockError) return { error: "지금은 로그인할 수 없습니다. 잠시 후 다시 시도해주세요." };
  if (lockedUntil) {
    const min = Math.max(1, Math.ceil((new Date(lockedUntil as string).getTime() - Date.now()) / 60_000));
    return { error: `비밀번호를 여러 번 틀려 잠시 잠겼습니다. ${min}분 후 다시 시도하거나 본사에 문의해주세요.` };
  }

  // 최초 비밀번호(1234)를 아직 안 바꾼 계정이면 서버가 확인하고 들여보낸다
  const initial = parsed.data.password === INITIAL_PASSWORD ? await claimInitialLogin(admin, normalizeUsername(parsed.data.username)) : null;
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: usernameToEmail(parsed.data.username),
    password: initial ?? parsed.data.password,
  });
  if (error) {
    if (error.code !== "invalid_credentials") return { error: "지금은 로그인할 수 없습니다. 잠시 후 다시 시도해주세요." };
    const { data: fails } = await admin.rpc("login_register_failure", { p_key: userKey, p_limit: USER_FAIL_LIMIT, p_window_min: 15, p_lock_min: 15 });
    if (ipKey) await admin.rpc("login_register_failure", { p_key: ipKey, p_limit: IP_FAIL_LIMIT, p_window_min: 15, p_lock_min: 15 });
    const left = USER_FAIL_LIMIT - Number(fails ?? 0);
    return { error: `아이디 또는 비밀번호가 올바르지 않습니다.${left <= 0 ? " 15분 동안 잠겼습니다." : left <= 2 ? ` ${left}번 더 틀리면 15분 동안 잠깁니다.` : ""}` };
  }
  await admin.from("login_attempts").delete().eq("key", userKey);

  // 비활성 계정 차단 (초기 비밀번호 변경 강제는 requireRole 이 모든 화면·요청에서 확인)
  const { data: { user } } = await supabase.auth.getUser();
  if (user) {
    const { data: profile } = await supabase.from("profiles").select("is_active, role").eq("id", user.id).single();
    if (!profile?.is_active) {
      await supabase.auth.signOut({ scope: "local" });
      return { error: "사용이 중지된 계정입니다. 본사에 문의하세요." };
    }
  }
  redirect("/");
}

export interface ChangePasswordState {
  error?: string;
}

export async function changePasswordAction(_prev: ChangePasswordState, formData: FormData): Promise<ChangePasswordState> {
  const parsed = changePasswordSchema.safeParse({
    password: formData.get("password"),
    confirm: formData.get("confirm"),
  });
  if (!parsed.success) return { error: "새 비밀번호는 8자 이상이어야 합니다." };
  if (parsed.data.password !== parsed.data.confirm) return { error: "비밀번호가 서로 일치하지 않습니다." };

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const admin = createAdminClient();
  const { data: me } = await admin.from("profiles").select("username, is_active").eq("id", user.id).single();
  if (!me?.is_active) redirect("/login");
  const problem = passwordProblem(parsed.data.password, me.username);
  if (problem) return { error: problem };

  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password,
    data: { must_change_password: false },
  });
  if (error) {
    if (error.code === "same_password") return { error: "지금 쓰는 비밀번호와 다른 비밀번호를 입력해주세요." };
    return { error: `비밀번호 변경 실패: ${error.message}` };
  }
  const { error: flagError } = await admin.from("profiles").update({ must_change_password: false }).eq("id", user.id);
  if (flagError) return { error: "비밀번호는 바뀌었지만 마무리하지 못했습니다. 다시 로그인해주세요." };
  redirect("/");
}

/** 같은 사업자번호로 매장이 여러 곳일 때 주문할 매장 고르기 */
export async function selectStoreAction(formData: FormData) {
  const profile = await requireRole(FRANCHISE_ROLES);
  const storeId = String(formData.get("store_id") ?? "");
  const mine = await listMyStores(profile.id, profile.store_id);
  if (!mine.some((s) => s.id === storeId)) redirect("/select-store");
  const admin = createAdminClient();
  // 지금 매장도 목록에 남도록 먼저 연결해 둔다
  if (profile.store_id) await admin.from("store_users").upsert({ store_id: profile.store_id, profile_id: profile.id }, { onConflict: "store_id,profile_id", ignoreDuplicates: true });
  await admin.from("profiles").update({ store_id: storeId }).eq("id", profile.id);
  revalidatePath("/app", "layout");
  redirect("/app");
}

export async function logoutAction() {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" }); // 이 기기만 로그아웃 (휴대폰·PC를 함께 쓰는 매장 배려)
  redirect("/login");
}
