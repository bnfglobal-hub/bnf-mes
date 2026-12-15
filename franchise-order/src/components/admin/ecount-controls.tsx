"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { testEcountConnectionAction, runSyncQueueAction, retrySyncJobAction, markSyncJobDoneAction, rematchSalesAction } from "@/app/admin/actions";
import { Button } from "@/components/ui/button";

export function EcountControls({ autoSale }: { autoSale: boolean }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" disabled={pending}
          onClick={() => startTransition(async () => {
            const r = await testEcountConnectionAction();
            setMsg(r.message);
          })}>
          연결 테스트
        </Button>
        <Button size="sm" disabled={pending || !autoSale}
          onClick={() => startTransition(async () => {
            const r = await runSyncQueueAction();
            setMsg(`대기열 처리 ${r.processed}건 (성공 ${r.success} / 실패 ${r.failed}) — 이카운트 규칙상 10초에 1건씩 보냅니다.`);
            router.refresh();
          })}>
          대기열 지금 보내기
        </Button>
      </div>
      {msg && <p role="status" className="mt-2 whitespace-pre-line rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-700">{msg}</p>}
    </div>
  );
}

/** 전표 작업 버튼. '수동 확인'은 이카운트에 전표가 이미 있을 수 있어 두 갈래로 나눈다. */
export function SyncJobActions({ jobId, status, autoOff }: { jobId: string; status: string; autoOff: boolean }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const run = (f: (id: string) => Promise<{ message: string }>) => startTransition(async () => { setMsg((await f(jobId)).message); router.refresh(); });

  if (["SUCCESS", "SYNCING"].includes(status)) return null;
  return (
    <div className="flex flex-col items-end gap-1">
      {status === "MANUAL_REVIEW" ? (
        <>
          <p className="text-xs text-muted">이카운트 판매현황을 먼저 확인하세요</p>
          <div className="flex gap-1.5">
            <Button size="sm" variant="outline" disabled={pending} onClick={() => run(markSyncJobDoneAction)}>전표 있음</Button>
            <Button size="sm" variant="outline" disabled={pending}
              onClick={() => { if (window.confirm("이카운트에 이 전표가 없는 것을 확인하셨나요?\n이미 있는데 다시 보내면 판매가 두 번 잡힙니다.")) run(retrySyncJobAction); }}>
              전표 없음 · 다시 보내기
            </Button>
          </div>
        </>
      ) : (
        <Button size="sm" variant="outline" disabled={pending} onClick={() => run(retrySyncJobAction)}>
          {pending ? "처리 중..." : autoOff ? "내용 다시 만들기" : status === "NOT_READY" ? "보내기" : "다시 보내기"}
        </Button>
      )}
      {msg && <p role="status" className="max-w-56 text-right text-xs text-muted">{msg}</p>}
    </div>
  );
}

export function RematchSalesButton() {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <span className="flex flex-wrap items-center gap-2">
      <Button size="sm" variant="outline" disabled={pending}
        onClick={() => startTransition(async () => { setMsg((await rematchSalesAction()).message); router.refresh(); })}>
        {pending ? "맞춰 보는 중..." : "매장·상품 다시 연결"}
      </Button>
      {msg && <span role="status" className="text-xs text-muted">{msg}</span>}
    </span>
  );
}
