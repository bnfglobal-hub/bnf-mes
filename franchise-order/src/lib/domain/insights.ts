/** 경영 지표 집계 (순수 함수) */

export interface InsightLine {
  orderId: string;
  storeId: string;
  storeName: string;
  date: string;          // 출고(예정)일 YYYY-MM-DD
  productId: string;
  productName: string;
  qty: number;
  supply: number;        // 공급가 합계(매출)
  cost: number | null;   // 원가 합계 (원가 미등록이면 null)
}

export interface RankRow { id: string; name: string; sales: number; cost: number; margin: number; qty: number }

export interface Insights {
  sales: number;
  cost: number;            // 원가 등록된 라인만
  margin: number;          // 원가 등록된 라인의 매출 − 원가
  marginRate: number | null;
  costCoverage: number;    // 원가가 등록된 매출 비율 0~1
  orderCount: number;
  storeCount: number;
  daily: { date: string; sales: number }[];
  topProducts: RankRow[];
  topStores: RankRow[];
}

export function computeInsights(lines: InsightLine[], days: string[], top = 10): Insights {
  let sales = 0, cost = 0, coveredSales = 0;
  const orders = new Set<string>(), stores = new Set<string>();
  const daily = new Map(days.map((d) => [d, 0]));
  const prod = new Map<string, RankRow>(), store = new Map<string, RankRow>();
  const bump = (m: Map<string, RankRow>, id: string, name: string, l: InsightLine) => {
    const r = m.get(id) ?? { id, name, sales: 0, cost: 0, margin: 0, qty: 0 };
    r.sales += l.supply; r.qty += l.qty;
    if (l.cost != null) { r.cost += l.cost; r.margin += l.supply - l.cost; }
    m.set(id, r);
  };
  for (const l of lines) {
    sales += l.supply;
    if (l.cost != null) { cost += l.cost; coveredSales += l.supply; }
    orders.add(l.orderId); stores.add(l.storeId);
    if (daily.has(l.date)) daily.set(l.date, daily.get(l.date)! + l.supply);
    bump(prod, l.productId, l.productName, l);
    bump(store, l.storeId, l.storeName, l);
  }
  const margin = coveredSales - cost;
  const rank = (m: Map<string, RankRow>) => [...m.values()].sort((a, b) => b.sales - a.sales).slice(0, top);
  return {
    sales, cost, margin,
    marginRate: coveredSales > 0 ? margin / coveredSales : null,
    costCoverage: sales > 0 ? coveredSales / sales : 0,
    orderCount: orders.size, storeCount: stores.size,
    daily: [...daily.entries()].map(([date, s]) => ({ date, sales: s })),
    topProducts: rank(prod), topStores: rank(store),
  };
}

export function daysOfMonth(month: string): string[] {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: last }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
}

export function prevMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
