import "server-only";
import { createClient } from "@/lib/supabase/server";

/** 협력사 포털 데이터 — RLS 세션 클라이언트 + security definer 함수(자기 품목 라인만)만 사용 */
export interface SupplierLine {
  order_item_id: string; order_id: string; order_no: string; ordered_at: string; planned_ship_date: string;
  order_status: string; store_name: string; ship_to: { address1?: string; address2?: string; receiver?: string; phone?: string } | null;
  product_name: string; spec: string | null; qty: number; shipped_qty: number; unit_price: number; supply_amount: number;
  trace_no: string | null; supplier_shipped_at: string | null;
}

export async function loadSupplierLines(from: string, to: string): Promise<SupplierLine[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("supplier_order_lines", { p_from: from, p_to: to });
  if (error) throw new Error(error.message);
  return (data ?? []) as SupplierLine[];
}

export function kstToday(): string {
  return new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
}

export function addDays(ymd: string, n: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function validRange(from?: string, to?: string): { from: string; to: string } {
  const re = /^\d{4}-\d{2}-\d{2}$/;
  const today = kstToday();
  const f = from && re.test(from) ? from : today;
  let t = to && re.test(to) ? to : addDays(f, 6);
  if (t < f) t = f;
  if (addDays(f, 92) < t) t = addDays(f, 92); // 최대 3개월
  return { from: f, to: t };
}
