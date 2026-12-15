"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Printer } from "lucide-react";
import { createBatchNowAction, markBatchPrintedAction } from "@/app/admin/statements/actions";
import { Button } from "@/components/ui/button";

export function BatchNowButton() {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <span className="flex flex-wrap items-center gap-2">
      {msg && <span role="status" className="text-xs text-muted">{msg}</span>}
      <Button size="sm" variant="outline" disabled={pending} onClick={() => start(async () => {
        const r = await createBatchNowAction();
        setMsg(r.ok ? "묶었습니다. 아래 목록에서 인쇄해 주세요." : r.error ?? "실패");
        router.refresh();
      })}>{pending ? "묶는 중..." : "지금까지 온 발주 바로 묶기"}</Button>
    </span>
  );
}

export function BatchRowActions({ id, status }: { id: string; status: "READY" | "PRINTED" | "EMPTY" }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  if (status === "EMPTY") return null;
  return (
    <span className="flex justify-end gap-1.5">
      <Button size="sm" variant={status === "READY" ? "primary" : "outline"} onClick={() => window.open(`/print/statements?batch=${id}&auto=1`, "_blank")}>
        <Printer size={14} /> {status === "READY" ? "인쇄" : "다시 인쇄"}
      </Button>
      {status === "READY" && (
        <Button size="sm" variant="outline" disabled={pending} onClick={() => start(async () => { await markBatchPrintedAction(id); router.refresh(); })}>출력 완료</Button>
      )}
    </span>
  );
}
