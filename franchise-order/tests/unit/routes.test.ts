import { describe, expect, it } from "vitest";
import { groupByRoute, NO_ZONE, type RouteOrder } from "@/lib/domain/routes";

const o = (id: string, storeName: string, zone: string | null, total = 1000, boxCount = 1): RouteOrder =>
  ({ id, orderNo: id, storeName, zone, address: "", phone: "", memo: null, total, itemCount: 1, boxCount });

describe("groupByRoute", () => {
  it("권역별로 묶고 미지정 권역은 맨 뒤", () => {
    const r = groupByRoute([o("1", "하남점", "동부"), o("2", "강남점", null), o("3", "성수점", "동부", 500, 3), o("4", "서초점", "남부")]);
    expect(r.map((g) => g.zone)).toEqual(["남부", "동부", NO_ZONE]);
    expect(r[1].stops.map((s) => s.storeName)).toEqual(["성수점", "하남점"]);
    expect(r[1].total).toBe(1500);
    expect(r[1].boxes).toBe(4);
  });
});
