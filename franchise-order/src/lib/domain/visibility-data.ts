import "server-only";
import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/admin";

export interface VisibleProduct { source: "HISTORY" | "LINKED" | "GENERAL"; lastDealt: string | null; dealCount: number }

/**
 * 이 매장이 볼 수 있고 주문할 수 있는 품목의 전부.
 * 목록·검색·장바구니·다시 담기·주문 생성이 모두 이 결과만 쓴다. 조회에 실패하면 오류를 던진다(빈틈으로 전체가 보이는 일이 없게).
 */
export const loadVisibleProducts = cache(async (storeId: string): Promise<Map<string, VisibleProduct>> => {
  const admin = createAdminClient();
  const map = new Map<string, VisibleProduct>();
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin.rpc("store_visible_products", { p_store: storeId }).order("product_id").range(from, from + PAGE - 1);
    if (error) throw new Error(`품목 노출 규칙을 불러오지 못했습니다: ${error.message}`);
    for (const r of (data ?? []) as { product_id: string; source: VisibleProduct["source"]; last_dealt: string | null; deal_count: number }[]) {
      map.set(r.product_id, { source: r.source, lastDealt: r.last_dealt, dealCount: Number(r.deal_count) });
    }
    if ((data ?? []).length < PAGE) return map;
  }
});

export interface StoreFlags { statementType: "PRICED" | "QTY_ONLY"; allowGeneral: boolean; priceGradeId: string | null }

export const loadStoreFlags = cache(async (storeId: string): Promise<StoreFlags> => {
  const { data, error } = await createAdminClient().from("stores").select("statement_type, allow_general_products, price_grade_id").eq("id", storeId).single();
  if (error) throw new Error(error.message);
  return { statementType: data.statement_type, allowGeneral: !!data.allow_general_products, priceGradeId: data.price_grade_id };
});

/** 단가 없음(수량만) 매장에는 앱에서도 금액을 보여주지 않는다 */
export async function canSeePrices(storeId: string): Promise<boolean> {
  return (await loadStoreFlags(storeId)).statementType !== "QTY_ONLY";
}
