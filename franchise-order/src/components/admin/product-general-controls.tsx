"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Download, Store } from "lucide-react";
import { setGeneralProductsAction, setProductsCategoryAction, importEcountItemsAction } from "@/app/admin/actions";
import { Button } from "@/components/ui/button";

/** 상품 목록을 감싸 체크박스 일괄 선택 → 구분·분류 변경를 처리한다. */
export function GeneralProductBulkBar({ children, categories }: { children: React.ReactNode; categories: { id: string; name: string }[] }) {
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [category, setCategory] = useState("");
  const [pending, startTransition] = useTransition();

  const selectedIds = () =>
    [...(ref.current?.querySelectorAll<HTMLInputElement>("input[data-product-id]:checked") ?? [])].map((el) => el.dataset.productId!);

  const apply = (isGeneral: boolean) => {
    const ids = selectedIds();
    if (ids.length === 0) { setMsg("상품을 먼저 선택하세요."); return; }
    startTransition(async () => {
      const r = await setGeneralProductsAction(ids, isGeneral);
      setMsg(r.ok ? `${r.count}개 상품을 ${isGeneral ? "범용 상품" : "프랜차이즈 전용상품"}으로 바꿨습니다.` : r.error ?? "실패");
      router.refresh();
    });
  };

  const applyCategory = () => {
    const ids = selectedIds();
    if (ids.length === 0) { setMsg("상품을 먼저 선택하세요."); return; }
    startTransition(async () => {
      const r = await setProductsCategoryAction(ids, category);
      setMsg(r.ok ? `${r.count}개 상품의 분류를 '${r.name}'(으)로 바꿨습니다.` : r.error ?? "실패");
      router.refresh();
    });
  };

  const toggleAll = (checked: boolean) => {
    ref.current?.querySelectorAll<HTMLInputElement>("input[data-product-id]").forEach((el) => { el.checked = checked; });
  };

  return (
    <div ref={ref}>
      <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2.5">
        <label className="flex items-center gap-1.5 text-sm text-gray-600">
          <input type="checkbox" className="h-4 w-4 accent-brand-600" onChange={(e) => toggleAll(e.target.checked)} />
          전체 선택
        </label>
        <span className="mx-1 h-4 w-px bg-border" />
        <Button size="sm" disabled={pending} onClick={() => apply(true)}>
          <Store size={15} /> 범용 상품으로
        </Button>
        <Button size="sm" variant="outline" disabled={pending} onClick={() => apply(false)}>
          프랜차이즈 전용상품으로
        </Button>
        <span className="mx-1 h-4 w-px bg-border" />
        <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="바꿀 분류" className="h-9 rounded-lg border border-border bg-surface px-2 text-sm">
          <option value="">분류 선택</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <Button size="sm" variant="outline" disabled={pending || !category} onClick={applyCategory}>분류 바꾸기</Button>
        <span className="w-full text-xs text-muted">범용 상품은 매장 설정에서 &lsquo;범용 상품 노출 허용&rsquo;을 켠 매장에만 보입니다. 전용상품은 거래한 적이 있거나 직접 추가한 매장에만 보입니다.</span>
        {msg && <span className="text-sm font-medium text-primary">{msg}</span>}
      </div>
      {children}
    </div>
  );
}

/** 이카운트 품목 마스터를 내부 상품으로 가져오기 */
export function ImportEcountItemsButton() {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex items-center gap-2">
      {msg && <span className="text-sm text-muted">{msg}</span>}
      <Button variant="outline" size="sm" className="h-10" disabled={pending}
        onClick={() => startTransition(async () => {
          setMsg("가져오는 중...");
          const r = await importEcountItemsAction();
          setMsg(r.ok ? `이카운트 ${r.total}개 품목 중 신규 ${r.added}개 등록, ${r.updated}개 품명 갱신` : ("error" in r ? r.error : null) ?? "실패");
          router.refresh();
        })}>
        <Download size={15} /> 이카운트 품목 가져오기
      </Button>
    </div>
  );
}
