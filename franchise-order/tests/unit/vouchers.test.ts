import { describe, expect, it } from "vitest";
import { buildVoucher, kstYmd, summarizeStatus, voucherKey, voucherKinds, type VoucherOrder } from "@/lib/ecount/vouchers";

const order: VoucherOrder = {
  orderNo: "BNF-20261215-00001", orderedAt: "2026-12-15T16:30:00Z", storeName: "강남점", storeCustomerCode: "S1",
  brandName: "브랜드", hqCustomerCode: "HQ1", statementType: "QTY_ONLY", deliveryFee: 0, memo: "문 앞",
  items: [
    { name: "소스", itemCode: "00025", qty: 2, unitPrice: 1000, supplyAmount: 2000, vatAmount: 200, pricePending: false },
    { name: "새우", itemCode: "00026", qty: 1, unitPrice: 5000, supplyAmount: 5000, vatAmount: 0, pricePending: false },
  ],
};
const settings = { warehouseCode: "100" };

describe("이카운트 판매전표", () => {
  it("단가 있는 매장은 전표 1장, 수량만 매장은 이중전표 2장", () => {
    expect(voucherKinds("PRICED")).toEqual(["SINGLE"]);
    expect(voucherKinds("QTY_ONLY")).toEqual(["HQ_PRICED", "STORE_QTY"]);
  });

  it("이중전표 ①은 본사 거래처 앞으로 단가를 넣고 매장 이름을 남긴다", () => {
    const v = buildVoucher(order, "HQ_PRICED", settings);
    if (!v.ok) throw new Error(v.error);
    expect(v.payload.customerCode).toBe("HQ1");
    expect(v.payload.lines[0]).toMatchObject({ itemCode: "00025", qty: 2, unitPrice: 1000, supplyAmount: 2000, vatAmount: 200 });
    expect(v.payload.memo).toContain("강남점");
  });

  it("이중전표 ②는 가맹점 앞으로 수량만 — 금액이 하나도 없다", () => {
    const v = buildVoucher(order, "STORE_QTY", { ...settings, storeQtyWarehouseCode: "900" });
    if (!v.ok) throw new Error(v.error);
    expect(v.payload.customerCode).toBe("S1");
    expect(v.payload.lines.map((l) => l.qty)).toEqual([2, 1]);
    for (const l of v.payload.lines) expect([l.unitPrice, l.supplyAmount, l.vatAmount, l.warehouseCode]).toEqual([0, 0, 0, "900"]);
  });

  it("본사 거래처코드가 없으면 보내지 않고 이유를 알려준다", () => {
    expect(buildVoucher({ ...order, hqCustomerCode: null }, "HQ_PRICED", settings)).toMatchObject({ ok: false, code: "NO_CUSTOMER", hold: false });
  });

  it("시가 미확정이면 두 전표 모두 기다린다", () => {
    const pending = { ...order, items: [{ ...order.items[0], pricePending: true }] };
    for (const k of ["HQ_PRICED", "STORE_QTY"] as const) expect(buildVoucher(pending, k, settings)).toMatchObject({ ok: false, hold: true, code: "PRICE_PENDING" });
  });

  it("단가 있는 전표에 0원 품목이 섞이면 막는다", () => {
    expect(buildVoucher({ ...order, items: [{ ...order.items[0], unitPrice: 0 }] }, "SINGLE", settings)).toMatchObject({ ok: false, code: "ZERO_PRICE" });
  });

  it("배송비는 품목코드가 있어야 들어간다", () => {
    expect(buildVoucher({ ...order, deliveryFee: 3000 }, "SINGLE", settings)).toMatchObject({ ok: false, code: "NO_DELIVERY_ITEM" });
    const v = buildVoucher({ ...order, deliveryFee: 3000 }, "SINGLE", { ...settings, deliveryItemCode: "D1" });
    expect(v.ok && v.payload.lines.at(-1)).toMatchObject({ itemCode: "D1", qty: 1, unitPrice: 3000 });
  });

  it("전표 일자는 한국 날짜, 중복 방지 키는 전표 종류마다 다르다", () => {
    expect(kstYmd(order.orderedAt)).toBe("20261216");
    expect(voucherKey("A", "HQ_PRICED")).not.toBe(voucherKey("A", "STORE_QTY"));
  });

  it("주문 상태는 가장 급한 전표 상태를 따른다", () => {
    expect(summarizeStatus(["SUCCESS", "FAILED"])).toBe("FAILED");
    expect(summarizeStatus(["SUCCESS", "SUCCESS"])).toBe("SUCCESS");
    expect(summarizeStatus([])).toBe("NOT_READY");
  });
});
