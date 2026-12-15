"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { markBatchPrintedAction } from "@/app/admin/statements/actions";
import { Button } from "@/components/ui/button";

interface Batch { id: string; label: string; count: number }
const KEY = "bnf-auto-print";
const EVENT = "bnf-auto-print-change";

/** 이 PC에서 자동 인쇄할지 (정하지 않았으면 마우스를 쓰는 넓은 화면만 켜짐 — 휴대폰에서는 안 뜬다) */
function readAutoPrint(): boolean {
  const v = localStorage.getItem(KEY);
  return v ? v === "on" : window.matchMedia("(min-width: 1024px) and (pointer: fine)").matches;
}
const subscribe = (cb: () => void) => { window.addEventListener(EVENT, cb); return () => window.removeEventListener(EVENT, cb); };

export function AutoPrintToggle() {
  const on = useSyncExternalStore(subscribe, readAutoPrint, () => false);
  return (
    <label className="flex items-center gap-1.5 text-sm">
      <input type="checkbox" checked={on} className="h-4 w-4 accent-brand-600"
        onChange={(e) => { localStorage.setItem(KEY, e.target.checked ? "on" : "off"); window.dispatchEvent(new Event(EVENT)); }} />
      이 PC에서 시간이 되면 인쇄 창 자동으로 띄우기
    </label>
  );
}

async function post(body: object): Promise<{ batches?: Batch[]; claimed?: boolean } | null> {
  const r = await fetch("/api/admin/tick", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return r.ok ? r.json() : null;
}

/** 관리자 화면이 열려 있는 동안 30초마다: 출력 회차 생성 + 이카운트 대기열 처리 + 자동 인쇄 */
export function AdminTicker() {
  const router = useRouter();
  const [printing, setPrinting] = useState<Batch | null>(null);
  const [asked, setAsked] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    const tick = async () => {
      if (busy.current) return;
      busy.current = true;
      try {
        const next = (await post({}))?.batches?.[0];
        if (next && readAutoPrint() && (await post({ claim: next.id }))?.claimed) {
          setAsked(false);
          setPrinting(next);
          return; // 출력 확인을 받을 때까지 다음 회차를 띄우지 않는다
        }
      } catch { /* 네트워크 끊김 — 다음 차례에 다시 */ }
      busy.current = false;
    };
    const first = setTimeout(tick, 2000);
    const timer = setInterval(tick, 30_000);
    return () => { clearTimeout(first); clearInterval(timer); };
  }, []);

  useEffect(() => {
    if (!printing) return;
    const onMsg = (e: MessageEvent) => { if (e.origin === window.location.origin && e.data?.type === "bnf-statements-printed") setAsked(true); };
    window.addEventListener("message", onMsg);
    const fallback = setTimeout(() => setAsked(true), 60_000); // 인쇄 창을 못 띄운 경우에도 묻는다
    return () => { window.removeEventListener("message", onMsg); clearTimeout(fallback); };
  }, [printing]);

  const finish = async (done: boolean) => {
    if (done && printing) await markBatchPrintedAction(printing.id);
    setPrinting(null);
    setAsked(false);
    busy.current = false;
    router.refresh();
  };

  if (!printing) return null;
  return (
    <>
      <iframe title="거래명세서 자동 인쇄" src={`/print/statements?batch=${printing.id}&auto=1`} aria-hidden tabIndex={-1}
        className="pointer-events-none fixed left-[-10000px] top-0 h-[1100px] w-[800px] border-0 print:hidden" />
      {asked && (
        <div role="alertdialog" aria-label="거래명세서 출력 확인" className="animate-spring-in fixed inset-x-4 bottom-4 z-50 rounded-2xl border border-border bg-surface p-4 shadow-2xl sm:left-auto sm:w-96 print:hidden">
          <p className="text-sm font-bold">{printing.label} 회차 명세서(발주 {printing.count}건)가 종이로 나왔나요?</p>
          <p className="mt-1 text-xs text-muted">아직이면 거래명세서 화면에 &lsquo;미출력&rsquo;으로 남아 다시 인쇄할 수 있어요.</p>
          <div className="mt-3 flex gap-2">
            <Button size="sm" className="flex-1" onClick={() => finish(true)}>출력 완료</Button>
            <Button size="sm" variant="outline" className="flex-1" onClick={() => finish(false)}>아직이에요</Button>
          </div>
        </div>
      )}
    </>
  );
}
