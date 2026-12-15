/** 배송 코스(권역)별 배송리스트 구성 (순수 함수) */
export interface RouteOrder {
  id: string;
  orderNo: string;
  storeName: string;
  zone: string | null;
  address: string;
  phone: string;
  memo: string | null;
  /** 출입문 비밀번호 (물류 화면 전용) */
  door?: string | null;
  total: number;
  itemCount: number;
  boxCount: number;
}

export const NO_ZONE = "권역 미지정";

export function groupByRoute<T extends RouteOrder>(orders: T[]): { zone: string; stops: T[]; total: number; boxes: number }[] {
  const map = new Map<string, T[]>();
  for (const o of orders) {
    const z = o.zone?.trim() || NO_ZONE;
    (map.get(z) ?? map.set(z, []).get(z)!).push(o);
  }
  return [...map.entries()]
    .sort(([a], [b]) => (a === NO_ZONE ? 1 : b === NO_ZONE ? -1 : a.localeCompare(b, "ko")))
    .map(([zone, stops]) => {
      stops.sort((a, b) => a.storeName.localeCompare(b.storeName, "ko"));
      return { zone, stops, total: stops.reduce((s, x) => s + x.total, 0), boxes: stops.reduce((s, x) => s + x.boxCount, 0) };
    });
}
