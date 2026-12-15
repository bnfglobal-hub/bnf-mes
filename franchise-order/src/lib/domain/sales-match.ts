/** 이카운트 판매현황의 품목명·거래처명을 우리 상품·매장에 맞추는 규칙 (순수 함수 — 가져오기 스크립트와 관리자 '다시 연결'이 함께 씀) */

export const normName = (s: string) => s.normalize("NFC").replace(/\s+/g, "").toLowerCase();

export interface MatchProduct { id: string; name: string; spec: string | null; ecount_item_code: string | null; group: string | null }

/**
 * "[그룹]품명 [규격]" → 상품. DB 상품은 이카운트 품목 마스터에서 온 것이라 분류=그룹, 품명, 규격으로 나뉘어 있다.
 * 같은 이름이 여러 개면 그룹으로 가리고, 그래도 여러 개면 추측하지 않고 undefined.
 */
export function productMatcher<P extends MatchProduct>(products: P[]): (raw: string) => P | undefined {
  const index = new Map<string, P[]>();
  for (const p of products) {
    if (!p.ecount_item_code) continue;
    for (const k of new Set([normName(`${p.name}${p.spec ? `[${p.spec}]` : ""}`), `N:${normName(p.name)}`])) index.set(k, [...(index.get(k) ?? []), p]);
  }
  return (raw) => {
    const group = raw.match(/^\[([^\]]+)\]/)?.[1];
    const full = raw.replace(/^\[[^\]]+\]/, "").trim();
    const bare = full.replace(/\s*\[[^\]]*\]$/, "").trim();
    for (const key of [normName(raw), normName(full), `N:${normName(full)}`, `N:${normName(bare)}`]) {
      const hit = index.get(key) ?? [];
      if (hit.length === 1) return hit[0];
      if (hit.length > 1) {
        const same = hit.filter((p) => group && p.group === group);
        return same.length === 1 ? same[0] : undefined;
      }
    }
    return undefined;
  };
}

export interface MatchStore { id: string; ecount_customer_code: string | null; biz_no: string | null }

/** 거래처코드 → 사업자번호 순으로 매장을 찾는다. 같은 사업자번호 매장이 여러 곳이면 추측하지 않는다. */
export function storeMatcher<S extends MatchStore>(stores: S[]): (customerCode: string | null, bizNo: string | null) => S | undefined {
  const byCode = new Map(stores.filter((s) => s.ecount_customer_code).map((s) => [s.ecount_customer_code!, s]));
  const byBiz = new Map<string, S[]>();
  for (const s of stores) {
    const b = (s.biz_no ?? "").replace(/\D/g, "");
    if (b.length === 10) byBiz.set(b, [...(byBiz.get(b) ?? []), s]);
  }
  return (code, biz) => {
    const direct = code ? byCode.get(code) : undefined;
    if (direct) return direct;
    const list = byBiz.get((biz ?? "").replace(/\D/g, "")) ?? [];
    return list.length === 1 ? list[0] : undefined;
  };
}
