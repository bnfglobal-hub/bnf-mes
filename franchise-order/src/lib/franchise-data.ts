import "server-only";
import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveUnitPrice, calcAvailableStock, displayStock, type StockDisplayMode, type TaxType } from "@/lib/domain/pricing";
import { formatYmd } from "@/lib/domain/delivery-date";
import { nowKst, loadGradePrices } from "@/lib/domain/order-service";
import { loadVisibleProducts, loadStoreFlags } from "@/lib/domain/visibility-data";
import { byDealt } from "@/lib/domain/visibility";

export interface CatalogItem {
  productId: string;
  name: string;
  spec: string | null;
  ecountItemCode: string | null;
  storageType: "ROOM" | "CHILLED" | "FROZEN";
  taxType: TaxType;
  categoryId: string | null;
  categoryName: string | null;
  unitPrice: number;
  orderUnit: string;
  minQty: number;
  maxQty: number | null;
  qtyStep: number;
  boxQty: number | null;
  thumbnailUrl: string | null;
  isSoldout: boolean;
  isNew: boolean;
  isRecommended: boolean;
  stockLabel: string | null;
  categoryOrder: number;
  isMarketPrice: boolean;
  allowBoxOrder: boolean;
  isSet: boolean;
  /** 범용 상품(공산품)으로 허용돼 보이는 품목 */
  isGeneral: boolean;
  lastDealt: string | null;
  dealCount: number;
}

/**
 * 가맹점 카탈로그 (서버 전용) — store_visible_products 가 허용한 품목만, 매장 단가·재고 정책을 적용해 돌려준다.
 * - tradeItems: 기존 거래품목(판매이력·연결·과거 주문), 자주·최근 거래한 순
 * - generalItems: 범용 상품(공산품) — 관리자가 허용한 매장만 값이 있다
 * '단가 없음' 매장이면 단가를 0으로 지우고 showPrice=false — 브라우저로 금액이 내려가지 않는다.
 */
export const getCatalog = cache(async (storeId: string): Promise<{ tradeItems: CatalogItem[]; generalItems: CatalogItem[]; all: CatalogItem[]; showPrice: boolean }> => {
  const admin = createAdminClient();
  const today = formatYmd(nowKst());
  const [visible, flags, { data: setting }] = await Promise.all([
    loadVisibleProducts(storeId),
    loadStoreFlags(storeId),
    admin.from("system_settings").select("value").eq("key", "public.stock_display").maybeSingle(),
  ]);
  const showPrice = flags.statementType !== "QTY_ONLY";
  const ids = [...visible.keys()];
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += 150) chunks.push(ids.slice(i, i + 150));

  const defaultMode = ((setting?.value as string) ?? "LEVEL") as StockDisplayMode;
  const gradeMap = await loadGradePrices(flags.priceGradeId);
  const items = (await Promise.all(chunks.map(async (chunk) => {
    const [{ data: products, error }, { data: sps }, { data: prices }, { data: stocks }, { data: reservations }] = await Promise.all([
      admin.from("products").select("*, product_categories(id, name, sort_order)").in("id", chunk),
      admin.from("store_products").select("*").eq("store_id", storeId).in("product_id", chunk),
      admin.from("store_prices").select("product_id, price, valid_from, valid_to")
        .eq("store_id", storeId).in("product_id", chunk).lte("valid_from", today)
        .or(`valid_to.is.null,valid_to.gte.${today}`).order("valid_from", { ascending: false }),
      admin.from("inventory_snapshots").select("product_id, qty, safety_qty").in("product_id", chunk),
      admin.from("inventory_reservations").select("product_id, qty").eq("released", false).in("product_id", chunk),
    ]);
    if (error) throw new Error(error.message);
    const spMap = new Map((sps ?? []).map((sp) => [sp.product_id, sp]));
    const priceMap = new Map<string, number>();
    for (const p of prices ?? []) if (!priceMap.has(p.product_id)) priceMap.set(p.product_id, Number(p.price));
    const stockMap = new Map<string, { qty: number; safety: number }>();
    for (const s of stocks ?? []) {
      const cur = stockMap.get(s.product_id) ?? { qty: 0, safety: 0 };
      stockMap.set(s.product_id, { qty: cur.qty + Number(s.qty), safety: cur.safety + Number(s.safety_qty) });
    }
    const resvMap = new Map<string, number>();
    for (const r of reservations ?? []) resvMap.set(r.product_id, (resvMap.get(r.product_id) ?? 0) + Number(r.qty));

    return (products ?? []).flatMap((p): CatalogItem[] => {
      const v = visible.get(p.id);
      const sp = spMap.get(p.id);
      if (!v) return [];
      if (sp?.valid_from && sp.valid_from > today) return [];
      if (sp?.valid_to && sp.valid_to < today) return [];
      const mode = (p.stock_display as StockDisplayMode | null) ?? defaultMode;
      const st = stockMap.get(p.id);
      const available = st ? calcAvailableStock(st.qty, resvMap.get(p.id) ?? 0, st.safety) : 0;
      const soldout = !!(p.is_soldout || sp?.is_soldout);
      const unitPrice = resolveUnitPrice({
        basePrice: Number(p.base_price),
        customPrice: sp?.custom_price != null ? Number(sp.custom_price) : null,
        discountRate: sp?.discount_rate != null ? Number(sp.discount_rate) : null,
        periodPrice: priceMap.get(p.id) ?? null,
        gradePrice: gradeMap.get(p.id) ?? null,
      });
      return [{
        productId: p.id,
        name: p.name,
        spec: p.spec,
        ecountItemCode: p.ecount_item_code,
        storageType: p.storage_type,
        taxType: p.tax_type,
        categoryId: p.product_categories?.id ?? null,
        categoryName: p.product_categories?.name ?? null,
        categoryOrder: p.product_categories?.sort_order ?? 0,
        unitPrice: showPrice ? unitPrice : 0,
        orderUnit: p.order_unit,
        minQty: sp?.min_order_qty ?? p.min_order_qty,
        maxQty: sp?.max_order_qty ?? p.max_order_qty,
        qtyStep: sp?.qty_step ?? p.qty_step,
        boxQty: p.box_qty,
        thumbnailUrl: p.thumbnail_url,
        isSoldout: soldout,
        isNew: p.is_new,
        isRecommended: p.is_recommended,
        stockLabel: soldout ? "품절" : st ? displayStock(available, mode) : null,
        isMarketPrice: showPrice && (!!p.is_market_price || unitPrice <= 0),
        allowBoxOrder: !!p.allow_box_order && (p.box_qty ?? 0) > 1,
        isSet: !!p.is_set,
        isGeneral: v.source === "GENERAL",
        lastDealt: v.lastDealt,
        dealCount: v.dealCount,
      }];
    });
  }))).flat();

  const tradeItems = items.filter((i) => !i.isGeneral).sort(byDealt);
  const generalItems = items.filter((i) => i.isGeneral).sort((a, b) => a.categoryOrder - b.categoryOrder || a.name.localeCompare(b.name, "ko"));
  return { tradeItems, generalItems, all: [...tradeItems, ...generalItems], showPrice };
});

export interface CartLine {
  productId: string;
  qty: number;
}

export async function getCartLines(storeId: string, profileId: string): Promise<CartLine[]> {
  const admin = createAdminClient();
  const { data: cart } = await admin.from("carts").select("id, cart_items(product_id, qty)").eq("store_id", storeId).eq("profile_id", profileId).maybeSingle();
  return (cart?.cart_items ?? []).map((ci: { product_id: string; qty: number }) => ({ productId: ci.product_id, qty: ci.qty }));
}

/** 자주 주문한 품목: 3개월 판매이력 + 앱 주문에서 거래 횟수가 많은 순 */
export function frequentIds(tradeItems: CatalogItem[], limit = 8): string[] {
  return tradeItems.filter((i) => i.dealCount > 0).slice(0, limit).map((i) => i.productId);
}
