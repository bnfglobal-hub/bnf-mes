import { Wallet } from "lucide-react";
import { formatNumber } from "@/lib/utils";
import type { CreditStatus } from "@/lib/domain/credit";

/** 가맹점 화면: 선입금 잔액 / 외상 한도 요약 */
export function CreditSummary({ status, compact = false }: { status: CreditStatus; compact?: boolean }) {
  const prepaid = status.mode === "PREPAID";
  if (!prepaid && status.creditLimit == null && status.outstanding <= 0) return null;
  const low = status.available != null && status.available <= 0;
  return (
    <section className={`flex items-center gap-3 rounded-2xl border border-border bg-surface ${compact ? "p-3" : "p-4"}`}>
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${low ? "bg-red-50 text-danger" : "bg-primary-light text-primary"}`}>
        <Wallet size={20} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs text-muted">{prepaid ? "선입금 잔액" : status.creditLimit != null ? "외상 한도 중 남은 금액" : "현재 미수금"}</p>
        <p className={`text-base font-bold ${low ? "text-danger" : ""}`}>
          {prepaid
            ? `${formatNumber(status.available ?? 0)}원`
            : status.creditLimit != null
              ? `${formatNumber(status.available ?? 0)}원 / ${formatNumber(status.creditLimit)}원`
              : `${formatNumber(status.outstanding)}원`}
        </p>
        {status.openAmount > 0 && (
          <p className="text-[11px] text-muted">출고 전 주문 {formatNumber(status.openAmount)}원 포함 계산</p>
        )}
      </div>
      {low && <span className="text-xs font-semibold text-danger">{prepaid ? "입금 필요" : "한도 초과"}</span>}
    </section>
  );
}
