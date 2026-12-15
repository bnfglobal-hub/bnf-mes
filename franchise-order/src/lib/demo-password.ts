import { createHash, timingSafeEqual } from "node:crypto";

/** 테스트 버튼 비밀번호 확인 — DEMO_LOGIN_PASSWORD(비우면 1234). 서버에서만 쓴다. */
export function isDemoPassword(input: string, expected = process.env.DEMO_LOGIN_PASSWORD || "1234"): boolean {
  const h = (v: string) => createHash("sha256").update(v).digest();
  return timingSafeEqual(h(input), h(expected));
}
