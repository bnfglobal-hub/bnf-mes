import { afterEach, describe, expect, it, vi } from "vitest";
import { isDemoPassword } from "@/lib/demo-password";

describe("테스트 버튼 비밀번호", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("설정이 없거나 비어 있으면 1234만 통과", () => {
    vi.stubEnv("DEMO_LOGIN_PASSWORD", "");
    expect(isDemoPassword("1234")).toBe(true);
    for (const bad of ["", "123", "12345", " 1234", "0000"]) expect(isDemoPassword(bad)).toBe(false);
  });

  it("환경변수로 바꾸면 1234는 막힌다", () => {
    vi.stubEnv("DEMO_LOGIN_PASSWORD", "other-value");
    expect(isDemoPassword("1234")).toBe(false);
    expect(isDemoPassword("other-value")).toBe(true);
  });
});
