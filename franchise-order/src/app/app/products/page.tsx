import Link from "next/link";
import { requireFranchise } from "@/lib/auth";
import { getCatalog, getCartLines, frequentIds } from "@/lib/franchise-data";
import { Catalog } from "@/components/franchise/catalog";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function ProductsPage({ searchParams }: { searchParams: Promise<{ filter?: string; tab?: string }> }) {
  const profile = await requireFranchise();
  const { filter, tab } = await searchParams;
  const [{ tradeItems, generalItems, all, showPrice }, cartLines] = await Promise.all([
    getCatalog(profile.store_id),
    getCartLines(profile.store_id, profile.id),
  ]);
  // 범용 상품 탭은 본사가 허용한 매장에만 있다 (허용 안 된 매장은 주소로 들어와도 거래 품목만)
  const hasGeneral = generalItems.length > 0;
  const isGeneral = hasGeneral && tab === "general";
  const tabClass = (on: boolean) => cn("flex-1 rounded-lg py-2 text-center text-sm font-semibold", on ? "bg-surface text-primary shadow-sm" : "text-gray-500");

  return (
    <main>
      <header className="px-4 pt-2 lg:flex lg:items-center lg:gap-6 lg:pt-4">
        <h1 className="text-lg font-bold lg:text-2xl">상품</h1>
        {hasGeneral && (
          <div className="mt-2.5 flex rounded-xl bg-gray-100 p-1 lg:mt-0 lg:w-96">
            <Link href="/app/products" className={tabClass(!isGeneral)}>거래 품목 ({tradeItems.length})</Link>
            <Link href="/app/products?tab=general" className={tabClass(isGeneral)}>범용 상품 ({generalItems.length})</Link>
          </div>
        )}
        <p className="mt-2 text-xs text-muted lg:mt-0">
          {isGeneral ? "본사가 우리 매장에 열어 준 공용 상품이에요. 분류를 골라 찾아보세요." : "그동안 거래한 품목이에요. 자주 시킨 순서로 보여드려요."}
        </p>
      </header>
      <Catalog
        key={isGeneral ? "general" : "store"}
        items={isGeneral ? generalItems : tradeItems}
        allItems={all}
        cartLines={cartLines}
        frequentIds={frequentIds(tradeItems)}
        initialFilter={!isGeneral && filter === "FREQUENT" ? "FREQUENT" : "ALL"}
        showPrice={showPrice}
        general={isGeneral}
      />
    </main>
  );
}
