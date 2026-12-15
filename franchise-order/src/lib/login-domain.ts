/** 아이디 → 내부 인증 이메일 변환. Supabase Auth는 이메일 기반이므로 아이디를 가상 도메인 이메일로 매핑한다. */
export const AUTH_EMAIL_DOMAIN = "bnf-order.local";

/** 가맹점 아이디는 사업자등록번호. 하이픈/공백을 제거하고 소문자로 정규화한다. (예: "123-45-67890" → "1234567890") */
export function normalizeUsername(username: string): string {
  return username.trim().toLowerCase().replace(/[-\s]/g, "");
}

export function usernameToEmail(username: string): string {
  return `${normalizeUsername(username)}@${AUTH_EMAIL_DOMAIN}`;
}

/** 가맹점은 사업자등록번호(10자리), 본사 계정은 짧은 아이디도 허용 */
export function isValidUsername(username: string): boolean {
  return /^[a-z0-9._]{2,30}$/i.test(normalizeUsername(username));
}

/** 사업자등록번호 형식(숫자 10자리) 여부 — 안내 문구용 */
export function isBizNo(username: string): boolean {
  return /^\d{10}$/.test(normalizeUsername(username));
}

export const INITIAL_PASSWORD = "1234";

/** 새 비밀번호로 쓸 수 없는 이유(없으면 null). 아이디가 공개된 사업자번호라서 번호와 같은 비밀번호는 막는다. */
export function passwordProblem(password: string, username: string): string | null {
  if (password.length < 8) return "새 비밀번호는 8자 이상이어야 합니다.";
  if (password.startsWith(INITIAL_PASSWORD) && /^\d+$/.test(password)) return "1234로 시작하는 숫자 비밀번호는 쓸 수 없습니다.";
  if (/^(.)\1+$/.test(password)) return "같은 글자만 반복한 비밀번호는 쓸 수 없습니다.";
  const id = normalizeUsername(username);
  if (id.length >= 8 && password.replace(/[-\s]/g, "").toLowerCase().includes(id)) return "사업자번호(아이디)가 들어간 비밀번호는 쓸 수 없습니다.";
  return null;
}
