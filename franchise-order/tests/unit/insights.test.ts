import { describe, it, expect } from "vitest";
import { computeInsights, daysOfMonth, prevMonth } from "@/lib/domain/insights";

const L = (o: Partial<Parameters<typeof computeInsights>[0][number]>) => ({
  orderId: "o1", storeId: "s1", storeName: "강남점", date: "2026-12-01", productId: "p1", productName: "A", qty: 1, supply: 1000, cost: 700, ...o,
});

describe("computeInsights", () => {
  it("매출·원가·마진·순위", () => {
    const r = computeInsights([
      L({}),
      L({ orderId: "o2", storeId: "s2", storeName: "하남점", productId: "p2", productName: "B", supply: 3000, cost: null, date: "2026-12-02" }),
    ], daysOfMonth("2026-12"));
    expect(r.sales).toBe(4000);
    expect(r.cost).toBe(700);
    expect(r.margin).toBe(300);
    expect(r.marginRate).toBeCloseTo(0.3);
    expect(r.costCoverage).toBeCloseTo(0.25);
    expect(r.orderCount).toBe(2);
    expect(r.topProducts[0].name).toBe("B");
    expect(r.daily.find((d) => d.date === "2026-12-02")!.sales).toBe(3000);
    expect(r.daily).toHaveLength(31);
  });
  it("prevMonth", () => {
    expect(prevMonth("2026-01")).toBe("2025-12");
    expect(prevMonth("2026-12")).toBe("2026-11");
  });
});
