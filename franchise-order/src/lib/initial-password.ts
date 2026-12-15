import "server-only";
import { randomBytes } from "node:crypto";
import type { createAdminClient } from "@/lib/supabase/admin";

type Admin = ReturnType<typeof createAdminClient>;

/**
 * 최초 비밀번호 1234 처리.
 * Supabase 인증은 6자 미만 비밀번호를 받지 않고, 아이디(사업자번호)가 공개 정보라 1234를 그대로 저장하면
 * 앱의 로그인 실패 제한을 거치지 않고 인증 API로 바로 들어올 수 있다.
 * 그래서 실제 저장값은 아무도 모르는 무작위 문자열이고, 사람이 입력한 1234는 로그인 서버가 아래 표시를 보고 확인한다.
 * 표시(app_metadata)는 서버만 바꿀 수 있고, 비밀번호를 바꾸면(must_change_password=false) 1234는 더 이상 통하지 않는다.
 */
export const randomPassword = () => randomBytes(32).toString("base64url");

export const initialAuthFields = () => ({
  password: randomPassword(),
  app_metadata: { initial_password: true },
  user_metadata: { must_change_password: true },
});

/** 1234로 들어와도 되는 계정이면 이번 로그인에만 쓸 실제 비밀번호를 돌려준다. 아니면 null. */
export async function claimInitialLogin(admin: Admin, username: string): Promise<string | null> {
  const { data: p } = await admin.from("profiles").select("id, must_change_password, is_active").eq("username", username).maybeSingle();
  if (!p?.must_change_password || !p.is_active) return null;
  const { data } = await admin.auth.admin.getUserById(p.id);
  if (data.user?.app_metadata?.initial_password !== true) return null;
  const password = randomPassword();
  const { error } = await admin.auth.admin.updateUserById(p.id, { password });
  return error ? null : password;
}
