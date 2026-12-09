import { describe, expect, it } from "vitest";
import { computeBalances, monthRange } from "@/lib/domain/settlement";

describe("monthRange", () => {
  it("월의 시작·끝 날짜", () => {
    expect(monthRange("2026-02")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(monthRange("2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(monthRange("2026-12")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
  });
  it("잘못된 형식은 오류", () => {
    expect(() => monthRange("2026-1")).toThrow();
  });
});

describe("computeBalances", () => {
  const { from, to } = monthRange("2026-12");
  it("이월 + 당월 청구 − 당월 입금 = 미수금", () => {
    const [b] = computeBalances(
      ["s1"],
      [
        { storeId: "s1", date: "2026-11-20", amount: 300000 },
        { storeId: "s1", date: "2026-12-03", amount: 200000 },
        { storeId: "s1", date: "2027-01-02", amount: 999999 }, // 기간 이후 제외
      ],
      [
        { storeId: "s1", date: "2026-11-30", amount: 100000 },
        { storeId: "s1", date: "2026-12-10", amount: 250000 },
      ],
      from, to,
    );
    expect(b).toEqual({ storeId: "s1", carriedOver: 200000, billed: 200000, paid: 250000, outstanding: 150000 });
  });
  it("거래 없는 가맹점도 0으로 포함, 과입금은 음수 미수금", () => {
    const r = computeBalances(["s1", "s2"], [], [{ storeId: "s2", date: "2026-12-01", amount: 5000 }], from, to);
    expect(r.find((x) => x.storeId === "s1")?.outstanding).toBe(0);
    expect(r.find((x) => x.storeId === "s2")?.outstanding).toBe(-5000);
  });
});
