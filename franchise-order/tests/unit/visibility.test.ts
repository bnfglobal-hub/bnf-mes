import { describe, expect, it } from "vitest";
import { isProductVisible } from "@/lib/domain/visibility";
import { productMatcher, storeMatcher } from "@/lib/domain/sales-match";

const p = { isActive: true, isDiscontinued: false, isGeneral: false, brandId: null };
const s = { brandId: "A", allowGeneral: false };
const none = { link: null, inSalesHistory: false, inPastOrders: false };

describe("가맹점 품목 노출 규칙", () => {
  it("거래한 적 없는 품목은 전용·범용 모두 안 보인다", () => {
    expect(isProductVisible(p, s, none)).toBe(false);
    expect(isProductVisible({ ...p, isGeneral: true }, s, none)).toBe(false);
  });
  it("판매이력·앱 주문·관리자 추가 중 하나면 보인다", () => {
    expect(isProductVisible(p, s, { ...none, inSalesHistory: true })).toBe(true);
    expect(isProductVisible(p, s, { ...none, inPastOrders: true })).toBe(true);
    expect(isProductVisible(p, s, { ...none, link: { visible: true } })).toBe(true);
  });
  it("범용 허용을 켜면 범용 상품만 더 보이고 전용상품은 여전히 안 보인다", () => {
    const open = { ...s, allowGeneral: true };
    expect(isProductVisible({ ...p, isGeneral: true }, open, none)).toBe(true);
    expect(isProductVisible(p, open, none)).toBe(false);
  });
  it("다른 브랜드 전용·숨김·중지 품목은 이력이 있어도 안 보인다", () => {
    const hist = { ...none, inSalesHistory: true };
    expect(isProductVisible({ ...p, brandId: "B" }, s, hist)).toBe(false);
    expect(isProductVisible(p, s, { ...hist, link: { visible: false } })).toBe(false);
    expect(isProductVisible({ ...p, isActive: false }, s, hist)).toBe(false);
    expect(isProductVisible({ ...p, isDiscontinued: true }, s, hist)).toBe(false);
  });
});

describe("판매현황 이름 맞추기", () => {
  const find = productMatcher([
    { id: "1", name: "간장새우장(페루)", spec: "1.5kg*5", ecount_item_code: "00025", group: "편백집" },
    { id: "2", name: "전용소스", spec: "2kg", ecount_item_code: "1", group: "퍼틴" },
    { id: "3", name: "전용소스", spec: "2kg", ecount_item_code: "2", group: "분분" },
    { id: "4", name: "코드없음", spec: null, ecount_item_code: null, group: null },
  ]);
  it("[그룹]품명 [규격]을 상품에 맞춘다", () => expect(find("[편백집]간장새우장(페루) [1.5kg*5]")?.id).toBe("1"));
  it("이름이 같으면 그룹으로 가리고, 못 가리면 추측하지 않는다", () => {
    expect(find("[분분]전용소스 [2kg]")?.id).toBe("3");
    expect(find("전용소스 [2kg]")).toBeUndefined();
    expect(find("코드없음")).toBeUndefined();
  });
  it("매장은 거래처코드 → 사업자번호, 같은 번호가 여러 곳이면 보류", () => {
    const f = storeMatcher([
      { id: "a", ecount_customer_code: "C1", biz_no: "111-11-11111" },
      { id: "b", ecount_customer_code: null, biz_no: "2222222222" },
      { id: "c", ecount_customer_code: null, biz_no: "2222222222" },
    ]);
    expect(f("C1", null)?.id).toBe("a");
    expect(f("X", "1111111111")?.id).toBe("a");
    expect(f("X", "2222222222")).toBeUndefined();
  });
});
