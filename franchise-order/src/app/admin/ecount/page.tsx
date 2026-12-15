import Link from "next/link";
import { requireRole, ADMIN_ROLES } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAutoSaleEnabled, loadSaleSettings } from "@/lib/ecount/service";
import { VOUCHER_LABEL, type VoucherKind } from "@/lib/ecount/vouchers";
import { formatDateTime, formatNumber } from "@/lib/utils";
import { ERP_STATUS_LABEL, ERP_STATUS_COLOR } from "@/lib/constants";
import { saveSaleSettingsAction } from "@/app/admin/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Field } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EcountControls, RematchSalesButton, SyncJobActions } from "@/components/admin/ecount-controls";
import { VoucherPreview } from "@/components/admin/voucher-preview";

export const dynamic = "force-dynamic";

export default async function EcountPage() {
  await requireRole(ADMIN_ROLES);
  const admin = createAdminClient();

  const real = process.env.ECOUNT_SYNC_ENABLED === "true" && process.env.ECOUNT_MODE === "REAL";
  const autoSale = isAutoSaleEnabled();
  const head = { count: "exact" as const, head: true };
  const [settings, { data: jobs }, { data: logs }, { count: salesCount }, { count: noStore }, { count: noProduct }, { data: first }, { data: last }] = await Promise.all([
    loadSaleSettings(),
    admin.from("ecount_sync_jobs").select("*, orders(id, order_no, stores(name))").order("created_at", { ascending: false }).limit(50),
    admin.from("ecount_sync_logs").select("*").order("created_at", { ascending: false }).limit(30),
    admin.from("ecount_sales_history").select("id", head),
    admin.from("ecount_sales_history").select("id", head).is("store_id", null),
    admin.from("ecount_sales_history").select("id", head).is("product_id", null),
    admin.from("ecount_sales_history").select("slip_date").order("slip_date").limit(1),
    admin.from("ecount_sales_history").select("slip_date").order("slip_date", { ascending: false }).limit(1),
  ]);

  return (
    <div>
      <h1 className="text-xl font-bold">이카운트 연동</h1>

      <Card className="mt-4">
        <CardHeader><CardTitle>발주 → 이카운트 판매 자동입력</CardTitle></CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-center gap-2">
            <Badge className={autoSale ? "bg-emerald-50 text-emerald-600" : "bg-amber-50 text-amber-700"}>{autoSale ? "자동입력 켜짐" : "자동입력 꺼짐"}</Badge>
            <Badge className={real ? "bg-emerald-50 text-emerald-600" : "bg-gray-100 text-gray-600"}>{real ? "실제 이카운트" : "연습 모드 (이카운트에 기록 안 됨)"}</Badge>
          </div>
          <p className="mt-2 text-sm text-muted">
            {autoSale
              ? "발주가 들어오면 10초에 1건씩 판매전표를 보냅니다."
              : "발주가 들어오면 보낼 전표 내용만 아래에 만들어 둡니다. 실제로 보내려면 서버 설정에서 자동입력을 켜야 합니다(docs/ECOUNT_ORDER_AUTOMATION.md)."}
          </p>
          <div className="mt-3"><EcountControls autoSale={autoSale} /></div>
          <form action={saveSaleSettingsAction} className="mt-4 grid max-w-2xl items-end gap-3 border-t border-border pt-4 sm:grid-cols-[1fr_1fr_auto]">
            <Field label="배송비 품목코드"><Input name="delivery_item_code" defaultValue={settings.deliveryItemCode ?? ""} placeholder="배송비를 받을 때 필요" /></Field>
            <Field label="수량 전표 창고코드 (이중전표)"><Input name="store_qty_warehouse" defaultValue={settings.storeQtyWarehouseCode ?? ""} placeholder="비우면 기본 창고" /></Field>
            <Button type="submit" variant="outline">저장</Button>
          </form>
          <p className="mt-2 text-xs text-muted">이중전표는 같은 물건이 전표 두 장에 들어가므로, 기본 창고를 같이 쓰면 이카운트 재고가 두 번 빠집니다. 수량 전표용 창고(예: 증빙용)를 따로 만들어 적는 것을 권합니다.</p>
        </CardContent>
      </Card>

      <Card className="mt-4">
        <CardHeader><CardTitle>판매 이력 (매장별 거래품목 기준)</CardTitle></CardHeader>
        <CardContent>
          <p className="text-sm">
            {first?.[0] ? <>{first[0].slip_date} ~ {last?.[0]?.slip_date} · <b>{formatNumber(salesCount ?? 0)}줄</b> · 매장 연결 안 됨 {formatNumber(noStore ?? 0)}줄 · 상품 연결 안 됨 {formatNumber(noProduct ?? 0)}줄</> : "아직 가져온 판매 이력이 없습니다."}
          </p>
          <div className="mt-3"><RematchSalesButton /></div>
          <p className="mt-2 text-xs text-muted">이카운트는 판매 조회 API를 주지 않아, 새 이력은 사무실 PC에서 <code className="rounded bg-gray-100 px-1">npm run ecount:sales</code>로 가져옵니다.</p>
        </CardContent>
      </Card>

      <Card className="mt-4">
        <CardHeader><CardTitle>전표 대기열 (최근 50건)</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-sm">
            <thead><tr className="border-b border-border text-left text-xs text-muted">
              <th className="py-2 pr-3">주문</th><th className="py-2 pr-3">가맹점</th><th className="py-2 pr-3">전표</th>
              <th className="py-2 pr-3">상태</th><th className="py-2 pr-3">전표번호</th><th className="py-2 pr-3">안내</th><th className="py-2"></th>
            </tr></thead>
            <tbody>
              {(jobs ?? []).length === 0 && <tr><td colSpan={7} className="py-10 text-center text-muted">아직 들어온 발주가 없습니다.</td></tr>}
              {(jobs ?? []).map((j) => {
                const o = j.orders as { id?: string; order_no?: string; stores?: { name?: string } | null } | null;
                return (
                  <tr key={j.id} className="border-b border-gray-50 align-top">
                    <td className="py-2 pr-3 font-semibold">{o?.id ? <Link href={`/admin/orders/${o.id}`} className="text-primary hover:underline">{o.order_no}</Link> : "-"}</td>
                    <td className="py-2 pr-3">{o?.stores?.name ?? "-"}</td>
                    <td className="py-2 pr-3">
                      <p>{j.voucher_kind ? VOUCHER_LABEL[j.voucher_kind as VoucherKind] : "예전 방식"}</p>
                      <VoucherPreview payload={j.payload} />
                    </td>
                    <td className="py-2 pr-3"><Badge className={ERP_STATUS_COLOR[j.status]}>{ERP_STATUS_LABEL[j.status]}</Badge></td>
                    <td className="py-2 pr-3 text-xs">{j.ecount_doc_no ?? "-"}</td>
                    <td className={`max-w-[260px] py-2 pr-3 text-xs ${["FAILED", "MANUAL_REVIEW"].includes(j.status) ? "text-danger" : "text-muted"}`}>
                      {j.last_error_message ?? ""}
                      {j.status === "RETRYING" && j.next_retry_at && <p>다음 시도 {formatDateTime(j.next_retry_at)} ({j.attempts}/{j.max_attempts})</p>}
                    </td>
                    <td className="py-2">{j.job_type === "SALE_PUSH" && <SyncJobActions jobId={j.id} status={j.status} autoOff={!autoSale} />}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <Card className="mt-4">
        <CardHeader><CardTitle>주고받은 기록 (최근 30건)</CardTitle></CardHeader>
        <CardContent>
          <ul className="space-y-1 text-xs">
            {(logs ?? []).length === 0 && <li className="py-6 text-center text-sm text-muted">기록이 없습니다.</li>}
            {(logs ?? []).map((l) => (
              <li key={l.id} className="flex items-start gap-2 border-b border-gray-50 py-1.5">
                <span className={`shrink-0 rounded px-1.5 py-0.5 font-semibold ${l.direction === "REQUEST" ? "bg-blue-50 text-blue-600" : "bg-emerald-50 text-emerald-600"}`}>{l.direction === "REQUEST" ? "보냄" : "받음"}</span>
                <span className="min-w-0 flex-1 truncate text-gray-600" title={JSON.stringify(l.masked_payload)}>{l.summary}</span>
                <span className="shrink-0 text-gray-400">{formatDateTime(l.created_at)}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
