/**
 * 테스트(시연) 모드 — 로그인 화면에 3개 포털 바로가기 버튼을 노출한다.
 * 운영 전환 시 .env.local 의 DEMO_LOGIN_ENABLED 를 지우거나 false 로 바꾸면 버튼과 기능이 모두 꺼진다.
 */
export function isDemoLoginEnabled(): boolean {
  return process.env.DEMO_LOGIN_ENABLED === "true";
}

export type DemoPortal = "store" | "logistics" | "brand" | "supplier";

export const DEMO_PORTALS: Record<DemoPortal, { label: string; desc: string; username: string }> = {
  store: { label: "가맹점", desc: "강남점으로 발주하기", username: "1234567890" },
  logistics: { label: "물류 관리자", desc: "우리 회사 관리 화면", username: "hq" },
  brand: { label: "프랜차이즈 본사", desc: "거래내역 열람 전용", username: "brandhq" },
  supplier: { label: "협력사", desc: "자기 품목 출고 처리", username: "supplierdemo" },
};
