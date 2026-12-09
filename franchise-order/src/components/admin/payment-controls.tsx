"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addPaymentAction, deletePaymentAction } from "@/app/admin/settlement/actions";
import { Button } from "@/components/ui/button";

const field = "h-10 rounded-lg border border-border bg-surface px-2 text-sm";

export function PaymentForm({ stores, today }: { stores: { id: string; name: string }[]; today: string }) {
  const router = useRouter();
  const [storeId, setStoreId] = useState(stores[0]?.id ?? "");
  const [paidOn, setPaidOn] = useState(today);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("계좌이체");
  const [memo, setMemo] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <select className={field} value={storeId} onChange={(e) => setStoreId(e.target.value)}>
          {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <input type="date" className={field} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
        <input className={`${field} w-36 text-right`} inputMode="numeric" placeholder="금액 (환불은 -)" value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/[^\d-]/g, ""))} />
        <select className={field} value={method} onChange={(e) => setMethod(e.target.value)}>
          {["계좌이체", "현금", "카드", "상계", "기타"].map((m) => <option key={m}>{m}</option>)}
        </select>
        <input className={`${field} w-48`} placeholder="메모 (입금자명 등)" value={memo} onChange={(e) => setMemo(e.target.value)} />
        <Button size="sm" disabled={pending || !storeId || !Number(amount)}
          onClick={() => start(async () => {
            const r = await addPaymentAction({ storeId, paidOn, amount: Number(amount), method, memo });
            setMsg(r.ok ? "입금이 등록되었습니다." : r.error ?? "실패");
            if (r.ok) { setAmount(""); setMemo(""); router.refresh(); }
          })}>
          입금 등록
        </Button>
      </div>
      {msg && <p className="mt-2 text-sm text-emerald-700">{msg}</p>}
    </div>
  );
}

export function DeletePaymentButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button className="text-xs text-gray-400 underline hover:text-red-600" disabled={pending}
      onClick={() => { if (confirm("이 입금 내역을 삭제할까요?")) start(async () => { await deletePaymentAction(id); router.refresh(); }); }}>
      삭제
    </button>
  );
}
