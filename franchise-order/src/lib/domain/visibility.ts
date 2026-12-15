/**
 * 가맹점 품목 노출 규칙 (순수 함수).
 * 실제 판정은 DB 함수 store_visible_products(00009)가 하고, 이 함수는 같은 규칙을 글로 남겨 테스트·전수 대조에 쓴다.
 *
 * 보이는 품목 = 매장 연결 품목 ∪ 이카운트 판매이력 ∪ 앱 과거 주문 ∪ (매장이 '범용 상품 노출 허용'일 때) 범용 상품
 * 단, 관리자가 숨긴 품목·판매 중지 품목·다른 브랜드 전용 품목은 어떤 경우에도 보이지 않는다.
 */
export interface VisibilityProduct { isActive: boolean; isDiscontinued: boolean; isGeneral: boolean; brandId: string | null }
export interface VisibilityStore { brandId: string | null; allowGeneral: boolean }
export interface VisibilityFacts {
  /** 매장 연결(store_products): null = 연결 없음 */
  link: { visible: boolean } | null;
  inSalesHistory: boolean;
  inPastOrders: boolean;
}

export function isProductVisible(p: VisibilityProduct, s: VisibilityStore, f: VisibilityFacts): boolean {
  if (!p.isActive || p.isDiscontinued) return false;
  if (p.brandId !== null && p.brandId !== s.brandId) return false;
  if (f.link && !f.link.visible) return false;
  if (f.link || f.inSalesHistory || f.inPastOrders) return true;
  return s.allowGeneral && p.isGeneral;
}

/** 자주·최근 거래한 순서 (거래 횟수 → 최근 거래일 → 이름) */
export function byDealt(a: { dealCount: number; lastDealt: string | null; name: string }, b: { dealCount: number; lastDealt: string | null; name: string }): number {
  return b.dealCount - a.dealCount
    || (b.lastDealt ?? "").localeCompare(a.lastDealt ?? "")
    || a.name.localeCompare(b.name, "ko");
}
