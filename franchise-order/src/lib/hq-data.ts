import "server-only";
import { createClient } from "@/lib/supabase/server";

/**
 * 프랜차이즈 본사 포털 데이터 접근.
 * 반드시 로그인 사용자 세션 클라이언트(RLS 적용)를 쓴다 — service role(admin) 클라이언트 사용 금지.
 * DB 정책(00006)이 자기 브랜드 가맹점의 주문만 돌려주므로, 코드 실수로 필터를 빠뜨려도 다른 브랜드 데이터는 나오지 않는다.
 */
export async function hqClient() {
  return createClient();
}

export const HQ_VISIBLE_STATUSES = ["PENDING", "CONFIRMED", "PICKING", "PICKED", "SHIPPED", "PARTIALLY_SHIPPED", "DELIVERED", "CANCEL_REQUESTED", "CANCELLED", "REJECTED"];

export function monthBounds(month: string) {
  const [y, m] = month.split("-").map(Number);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  return { fromTs: `${month}-01T00:00:00+09:00`, toTs: `${next}-01T00:00:00+09:00` };
}

export function validMonth(v: string | undefined, fallback: string) {
  return v && /^\d{4}-\d{2}$/.test(v) ? v : fallback;
}
