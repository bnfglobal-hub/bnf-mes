import { describe, expect, it } from "vitest";
import { INITIAL_PASSWORD, isValidUsername, normalizeUsername, passwordProblem, usernameToEmail } from "@/lib/login-domain";
import { dueSlots } from "@/lib/domain/print-slots";
import { buildSheets, type StatementOrderRow } from "@/lib/domain/statement";

describe("로그인 아이디·비밀번호", () => {
  it("사업자번호는 하이픈이 있어도 없어도 같은 아이디", () => {
    expect(normalizeUsername("123-45-67890")).toBe("1234567890");
    expect(usernameToEmail("123-45-67890")).toBe(usernameToEmail("1234567890"));
    expect(isValidUsername("123-45-67890")).toBe(true);
  });
  it("최초 비밀번호는 1234이고, 새 비밀번호로는 못 쓴다", () => {
    expect(INITIAL_PASSWORD).toBe("1234");
    for (const bad of ["1234", "12345678", "11111111", "1234567890", "123-45-67890"]) expect(passwordProblem(bad, "1234567890")).not.toBeNull();
    expect(passwordProblem("bunbun2026", "1234567890")).toBeNull();
  });
});

describe("거래명세서 출력 회차", () => {
  const now = new Date("2026-12-15T06:00:00Z"); // 한국 15:00
  const on = (printTime: string, activeFrom = "2026-12-01T00:00:00Z", isActive = true) => ({ printTime, isActive, activeFrom });
  it("오늘 지난 시각만, 지난 3일분까지 만든다", () => {
    const s = dueSlots([on("11:00"), on("16:00")], now).map((x) => `${x.date} ${x.slot}`);
    expect(s).toContain("2026-12-15 11:00");
    expect(s).not.toContain("2026-12-15 16:00");
    expect(s[0]).toBe("2026-12-12 11:00");
  });
  it("새로 켠 시간 이전 회차와 꺼진 시간은 안 만든다", () => {
    expect(dueSlots([on("11:00", "2026-12-15T05:00:00Z")], now)).toEqual([]);
    expect(dueSlots([on("11:00", undefined, false)], now)).toEqual([]);
  });
});

describe("거래명세서 장 만들기", () => {
  const supplier = { name: "BNF", bizNo: null, ceoName: null, address: null, phone: null };
  const row = (type: string): StatementOrderRow => ({
    id: "o", order_no: "N1", ordered_at: "2026-12-15T00:00:00Z", planned_ship_date: null, supply_amount: 2000, vat_amount: 200, delivery_fee: 0, total_amount: 2200,
    memo: null, statement_type: type,
    stores: { name: "강남점", biz_no: null, ceo_name: null, phone: null, address1: "서울", address2: null, delivery_zone: null, statement_type: type,
      brands: { name: "브랜드", hq_name: "브랜드본사", hq_biz_no: null, hq_ceo_name: null, hq_address: null } },
    order_items: [{ qty: 2, unit_price: 1000, supply_amount: 2000, vat_amount: 200, trace_no: null, price_pending: false, product_snapshot: { name: "소스" } }],
  });
  it("단가 있는 매장은 가맹점 앞 단가 명세서", () => {
    const s = buildSheets([row("PRICED")], supplier);
    expect(s.length).toBeGreaterThan(0);
    expect(s.every((x) => x.priced && x.receiver.name === "강남점")).toBe(true);
  });
  it("수량만 매장은 본사용(단가) + 가맹점용(금액 값 자체가 없음)", () => {
    const s = buildSheets([row("QTY_ONLY")], supplier);
    expect(s.filter((x) => x.priced).every((x) => x.receiver.name === "브랜드본사")).toBe(true);
    const store = s.filter((x) => !x.priced);
    expect(store.length).toBeGreaterThan(0);
    expect(store[0].receiver.name).toBe("강남점");
    for (const it of [store[0], ...store[0].lines]) expect(JSON.stringify(it)).not.toMatch(/1000|2000|2200/);
  });
});
