"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { Search, Star, Minus, Plus, ShoppingCart, PackageOpen, X } from "lucide-react";
import { cn, formatNumber, matchesSearch } from "@/lib/utils";
import { STORAGE_LABEL, STORAGE_COLOR } from "@/lib/constants";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { setCartItemAction } from "@/app/app/actions";
import type { CatalogItem } from "@/lib/franchise-data";
import { EmptyIllustration } from "@/components/ui/empty-illustration";

const FAV_KEY = "bnf-favorites";

function loadFavs(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try { return new Set(JSON.parse(localStorage.getItem(FAV_KEY) ?? "[]")); } catch { return new Set(); }
}

type Filter = "ALL" | "ROOM" | "CHILLED" | "FROZEN" | "FAV" | "NEW" | "RECOMMENDED" | "FREQUENT";

export function Catalog({
  items,
  allItems,
  cartLines,
  frequentIds,
  initialFilter = "ALL",
  showPrice,
  general = false,
}: {
  items: CatalogItem[];
  /** 장바구니 금액 계산용 전체 카탈로그 (거래품목+공산품). 미지정 시 items 사용 */
  allItems?: CatalogItem[];
  cartLines: { productId: string; qty: number }[];
  frequentIds: string[];
  initialFilter?: Filter;
  /** false면 단가를 받지 않는 매장(수량만) — 금액 자리를 아예 만들지 않는다 */
  showPrice: boolean;
  /** 범용 상품 탭 */
  general?: boolean;
}) {
  const priceCatalog = allItems ?? items;
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>(initialFilter);
  const [category, setCategory] = useState<string | null>(null);
  const [favs, setFavs] = useState<Set<string>>(loadFavs);
  const [cart, setCart] = useState<Map<string, number>>(new Map(cartLines.map((l) => [l.productId, l.qty])));
  const [, startTransition] = useTransition();
  const frequentSet = useMemo(() => new Set(frequentIds), [frequentIds]);

  const categories = useMemo(() => {
    const map = new Map<string, { name: string; order: number; count: number }>();
    for (const it of items) {
      if (!it.categoryId || !it.categoryName) continue;
      const c = map.get(it.categoryId);
      if (c) c.count++; else map.set(it.categoryId, { name: it.categoryName, order: it.categoryOrder, count: 1 });
    }
    return [...map.entries()].sort(([, a], [, b]) => a.order - b.order || a.name.localeCompare(b.name, "ko"));
  }, [items]);

  const filtered = useMemo(() => {
    return items.filter((it) => {
      if (query && !matchesSearch(it.name + " " + (it.ecountItemCode ?? ""), query)) return false;
      if (category && it.categoryId !== category) return false;
      switch (filter) {
        case "ROOM": case "CHILLED": case "FROZEN": return it.storageType === filter;
        case "FAV": return favs.has(it.productId);
        case "NEW": return it.isNew;
        case "RECOMMENDED": return it.isRecommended;
        case "FREQUENT": return frequentSet.has(it.productId);
        default: return true;
      }
    });
  }, [items, query, filter, category, favs, frequentSet]);

  const toggleFav = (id: string) => {
    setFavs((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      localStorage.setItem(FAV_KEY, JSON.stringify([...next]));
      return next;
    });
  };

  const setQty = (item: CatalogItem, qty: number) => {
    const clamped = Math.max(0, Math.min(qty, item.maxQty ?? 9999));
    setCart((prev) => {
      const next = new Map(prev);
      if (clamped === 0) next.delete(item.productId); else next.set(item.productId, clamped);
      return next;
    });
    startTransition(async () => {
      await setCartItemAction(item.productId, clamped);
    });
  };

  const cartTotal = useMemo(() => {
    let sum = 0;
    for (const [pid, qty] of cart) {
      const it = priceCatalog.find((i) => i.productId === pid);
      if (it) sum += it.unitPrice * qty;
    }
    return sum;
  }, [cart, priceCatalog]);

  const FILTERS = ([
    { key: "ALL", label: "전체" },
    { key: "FAV", label: "즐겨찾기" },
    { key: "FREQUENT", label: "자주 주문" },
    { key: "NEW", label: "신상품" },
    { key: "RECOMMENDED", label: "추천" },
    { key: "ROOM", label: "상온" },
    { key: "CHILLED", label: "냉장" },
    { key: "FROZEN", label: "냉동" },
  ] as { key: Filter; label: string }[]).filter(({ key }) => {
    // 눌러도 아무것도 안 나오거나 전체와 똑같은 칩은 숨긴다
    if (key === filter || key === "ALL" || key === "FAV") return true;
    if (key === "FREQUENT") return items.some((i) => frequentSet.has(i.productId));
    if (key === "NEW") return items.some((i) => i.isNew);
    if (key === "RECOMMENDED") return items.some((i) => i.isRecommended);
    return items.some((i) => i.storageType === key) && items.some((i) => i.storageType !== key);
  });
  const cartEntries = [...cart].flatMap(([id, qty]) => {
    const item = priceCatalog.find((i) => i.productId === id);
    return item ? [{ item, qty }] : [];
  });

  return (
    <div className="lg:mt-3 lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start lg:gap-6 lg:px-4">
      <div className="min-w-0">
      {/* 검색 */}
      <div className="sticky top-0 z-30 mt-2 border-b border-border bg-surface px-4 pb-2 pt-3 lg:top-16 lg:mt-0 lg:rounded-2xl lg:border">
        <div className="relative">
          <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="상품명·품목코드·초성 검색 (예: ㄴㅁ)"
            className="h-11 w-full rounded-xl border border-border bg-gray-50 pl-10 pr-3 text-[15px] outline-none focus:border-primary focus:bg-surface"
          />
        </div>
        <div className="scrollbar-none -mx-1 mt-2 flex gap-1.5 overflow-x-auto px-1 pb-1 lg:flex-wrap">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              onClick={() => setFilter(f.key)}
              className={cn(
                "shrink-0 rounded-full px-3 py-1.5 text-[13px] font-semibold transition-colors",
                filter === f.key ? "bg-primary text-white" : "bg-gray-100 text-gray-600"
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
        {categories.length > (general ? 0 : 1) && (
          <div className="scrollbar-none -mx-1 mt-1 flex gap-1.5 overflow-x-auto px-1 pb-1 lg:flex-wrap">
            <button
              onClick={() => setCategory(null)}
              className={cn("shrink-0 rounded-full px-3 py-1 text-xs font-medium", !category ? "bg-brand-100 text-primary" : "bg-gray-50 text-gray-500")}
            >
              전체 분류
            </button>
            {categories.map(([id, c]) => (
              <button
                key={id}
                onClick={() => setCategory(category === id ? null : id)}
                className={cn("shrink-0 rounded-full px-3 py-1 text-xs font-medium", category === id ? "bg-brand-100 text-primary" : "bg-gray-50 text-gray-500")}
              >
                {c.name} {c.count}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 목록 */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center py-20 text-gray-400">
          <EmptyIllustration kind="search" />
          <p className="mt-3 text-sm">조건에 맞는 상품이 없습니다.</p>
        </div>
      ) : (
        <ul className="divide-y divide-gray-50 px-4 lg:mt-4 lg:grid lg:grid-cols-2 lg:gap-3 lg:divide-y-0 lg:px-0 xl:grid-cols-3">
          {filtered.map((item) => {
            const qty = cart.get(item.productId) ?? 0;
            return (
              <li key={item.productId} className="py-3.5 lg:rounded-2xl lg:border lg:border-border lg:bg-surface lg:p-3.5">
                <div className="flex gap-3">
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gray-50">
                    {item.thumbnailUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={item.thumbnailUrl} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <PackageOpen size={24} className="text-gray-300" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1">
                          <Badge className={STORAGE_COLOR[item.storageType]}>{STORAGE_LABEL[item.storageType]}</Badge>
                          {item.isNew && <Badge className="bg-brand-50 text-primary">NEW</Badge>}
                          {item.isMarketPrice && <Badge className="bg-amber-50 text-amber-700">시가</Badge>}
                          {item.isSet && <Badge className="bg-sky-50 text-sky-700">세트</Badge>}
                          {item.stockLabel && (
                            <Badge className={item.stockLabel === "품절" ? "bg-red-50 text-danger" : item.stockLabel === "재고 부족" ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-600"}>
                              {item.stockLabel}
                            </Badge>
                          )}
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-[15px] font-semibold leading-snug">{item.name}</p>
                        <p className="text-xs text-muted">
                          {[item.spec, item.boxQty ? `${item.boxQty}입/박스` : null, item.orderUnit].filter(Boolean).join(" · ")}
                        </p>
                        {item.lastDealt && <p className="text-[11px] text-gray-400">최근 {item.lastDealt.slice(5).replace("-", "/")} · {item.dealCount}번 거래</p>}
                      </div>
                      <button onClick={() => toggleFav(item.productId)} className="p-1" aria-label="즐겨찾기">
                        <Star size={20} className={favs.has(item.productId) ? "fill-amber-400 text-amber-400" : "text-gray-300"} />
                      </button>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-y-1.5">
                      {!showPrice ? <span /> : item.unitPrice <= 0 ? <p className="text-[13px] font-semibold text-amber-700">출고할 때 단가 확정</p> : <p className="whitespace-nowrap text-[15px] font-bold">
                        {item.isMarketPrice && <span className="mr-1 text-[11px] font-semibold text-amber-700">예상</span>}
                        {formatNumber(item.unitPrice)}원
                        <span className="ml-1 text-[11px] font-normal text-muted">{item.taxType === "TAXABLE" ? "VAT 별도" : "면세"}</span>
                      </p>}
                      {item.isSoldout ? (
                        <span className="text-sm font-semibold text-gray-400">품절</span>
                      ) : qty === 0 ? (
                        <Button size="sm" variant="secondary" className="ml-auto whitespace-nowrap" onClick={() => setQty(item, item.minQty)}>
                          <ShoppingCart size={15} /> 담기
                        </Button>
                      ) : (
                        <div className="ml-auto flex items-center gap-0.5 rounded-xl border border-border">
                          <button
                            className="flex h-10 w-10 items-center justify-center text-gray-600 active:bg-gray-50"
                            onClick={() => setQty(item, qty - item.qtyStep < item.minQty ? 0 : qty - item.qtyStep)}
                            aria-label="수량 감소"
                          >
                            <Minus size={16} />
                          </button>
                          <input
                            type="number"
                            inputMode="numeric"
                            value={qty}
                            onChange={(e) => {
                              const v = parseInt(e.target.value || "0", 10);
                              if (!Number.isNaN(v)) setQty(item, v);
                            }}
                            aria-label={`${item.name} 수량`}
                            className="w-11 border-0 bg-transparent text-center text-[15px] font-bold outline-none"
                          />
                          <button
                            className="flex h-10 w-10 items-center justify-center text-primary active:bg-brand-50"
                            onClick={() => setQty(item, qty + item.qtyStep)}
                            aria-label="수량 증가"
                          >
                            <Plus size={16} />
                          </button>
                        </div>
                      )}
                    </div>
                    {item.allowBoxOrder && item.boxQty && !item.isSoldout && (
                      <div className="mt-1.5 flex items-center justify-end gap-1.5 text-xs">
                        <span className="text-muted">
                          {qty > 0 ? `${Math.floor(qty / item.boxQty)}박스 ${qty % item.boxQty ? `+ ${qty % item.boxQty}${item.orderUnit}` : ""}` : "박스로 담기"}
                        </span>
                        {qty >= item.boxQty && (
                          <button className="rounded-lg border border-border px-2 py-1 font-semibold text-gray-600 active:scale-[0.97]" onClick={() => setQty(item, qty - item.boxQty!)}>
                            −1박스
                          </button>
                        )}
                        <button className="rounded-lg border border-border px-2 py-1 font-semibold text-primary active:scale-[0.97]" onClick={() => setQty(item, qty + item.boxQty!)}>
                          +1박스 ({item.boxQty}{item.orderUnit})
                        </button>
                      </div>
                    )}
                    {item.isMarketPrice && (
                      <p className="mt-1 text-right text-[11px] text-muted">시가 품목은 출고할 때 실제 단가로 정산돼요.</p>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      </div>

      {/* PC: 오른쪽에 붙어 있는 장바구니 */}
      <aside aria-label="장바구니" className="sticky top-20 hidden max-h-[calc(100dvh-6rem)] flex-col rounded-2xl border border-border bg-surface p-4 lg:flex">
        <h2 className="text-[15px] font-bold">장바구니 {cartEntries.length > 0 && <span className="text-primary">{cartEntries.length}</span>}</h2>
        {cartEntries.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted">담은 상품이 없습니다.</p>
        ) : (
          <>
            <ul className="mt-2 min-h-0 flex-1 divide-y divide-gray-50 overflow-y-auto">
              {cartEntries.map(({ item, qty }) => (
                <li key={item.productId} className="flex items-center gap-2 py-2.5 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{item.name}</p>
                    <p className="text-xs text-muted">{qty}{item.orderUnit}{showPrice && item.unitPrice > 0 ? ` · ${formatNumber(item.unitPrice * qty)}원` : ""}</p>
                  </div>
                  <button onClick={() => setQty(item, 0)} aria-label={`${item.name} 빼기`} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-50"><X size={15} /></button>
                </li>
              ))}
            </ul>
            {showPrice && <p className="mt-2 flex justify-between border-t border-border pt-3 text-sm"><span className="text-muted">공급가 합계</span><b className="text-base tabular-nums">{formatNumber(cartTotal)}원</b></p>}
            <Link href="/app/cart" className="mt-3 rounded-xl bg-primary py-3 text-center text-[15px] font-bold text-white hover:bg-primary-hover">발주하러 가기</Link>
          </>
        )}
      </aside>

      {/* 휴대폰: 하단 고정 장바구니 바 */}
      {cartEntries.length > 0 && (
        <div className="fixed inset-x-0 bottom-[56px] z-30 mx-auto max-w-lg px-4 pb-2 lg:hidden">
          <Link
            href="/app/cart"
            className="flex h-13 items-center justify-between rounded-2xl bg-primary px-5 py-3.5 text-white shadow-lg shadow-brand-200 active:bg-primary-hover"
          >
            <span className="text-sm font-medium">{cartEntries.length}개 상품</span>
            <span className="text-base font-bold">{showPrice ? `${formatNumber(cartTotal)}원 · ` : ""}장바구니 보기</span>
          </Link>
        </div>
      )}
    </div>
  );
}
