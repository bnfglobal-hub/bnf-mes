import { describe, it, expect } from "vitest";
import { computeCredit, checkCredit } from "@/lib/domain/credit";
import { resolveUnitPrice } from "@/lib/domain/pricing";

describe("computeCredit", () => {
  it("후불 무제한이면 제한 없음", () => {
    const s = computeCredit({ mode: "POSTPAID", creditLimit: null, outstanding: 500000, openAmount: 100000 });
    expect(s.available).toBeNull();
    expect(checkCredit(s, 10_000_000).ok).toBe(true);
  });
  it("후불 한도 = 한도 − 미수금 − 출고 전 주문", () => {
    const s = computeCredit({ mode: "POSTPAID", creditLimit: 1_000_000, outstanding: 600_000, openAmount: 100_000 });
    expect(s.available).toBe(300_000);
    expect(checkCredit(s, 300_000).ok).toBe(true);
    const r = checkCredit(s, 300_001);
    expect(r.ok).toBe(false);
  });
  it("선불은 입금 잔액 안에서만", () => {
    const s = computeCredit({ mode: "PREPAID", creditLimit: null, outstanding: -200_000, openAmount: 50_000 });
    expect(s.prepaidBalance).toBe(200_000);
    expect(s.available).toBe(150_000);
    expect(checkCredit(s, 150_001).ok).toBe(false);
  });
  it("선불인데 미수금이 있으면 0", () => {
    const s = computeCredit({ mode: "PREPAID", creditLimit: null, outstanding: 10_000, openAmount: 0 });
    expect(s.available).toBe(0);
  });
});

describe("resolveUnitPrice 단가 등급", () => {
  it("등급 단가는 개별 단가보다 낮은 우선순위", () => {
    expect(resolveUnitPrice({ basePrice: 1000, gradePrice: 900 })).toBe(900);
    expect(resolveUnitPrice({ basePrice: 1000, gradePrice: 900, customPrice: 950 })).toBe(950);
    expect(resolveUnitPrice({ basePrice: 1000, gradePrice: 900, discountRate: 50 })).toBe(900);
  });
});
