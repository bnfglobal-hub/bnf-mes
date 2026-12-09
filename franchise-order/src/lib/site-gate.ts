/**
 * 사이트 공용 접속 비밀번호 (테스트 배포용).
 * SITE_PASSWORD 가 설정돼 있으면 모든 화면 앞에 비밀번호 화면을 둔다. 비우면 꺼진다.
 * 쿠키에는 비밀번호 자체가 아니라 HMAC 값만 저장한다.
 */
export const GATE_COOKIE = "bnf_gate";

export function gateEnabled(): boolean {
  return !!process.env.SITE_PASSWORD;
}

export async function gateToken(password: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(password), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode("bnf-order-gate-v1"));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** 게이트 없이 열어 두는 경로 */
export function isGateExempt(path: string): boolean {
  return path === "/gate" || path.startsWith("/api/gate") || path.startsWith("/api/cron")
    || path.startsWith("/manifest") || path === "/sw.js" || path === "/offline.html" || path.startsWith("/icons/");
}
