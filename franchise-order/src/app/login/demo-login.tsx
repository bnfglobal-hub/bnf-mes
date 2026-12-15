"use client";

import { useActionState, useState } from "react";
import { demoLoginAction, type DemoLoginState } from "./demo-actions";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { DEMO_PORTALS, type DemoPortal } from "@/lib/demo";

const ICONS: Record<DemoPortal, string> = { store: "🏪", logistics: "🚚", brand: "🏢", supplier: "🤝" };

/** 테스트 버전 — 화면을 고른 뒤 테스트 비밀번호를 넣어야 들어간다(확인은 서버에서). */
export function DemoLogin() {
  const [portal, setPortal] = useState<DemoPortal | null>(null);
  const [state, formAction, pending] = useActionState<DemoLoginState, FormData>(demoLoginAction, {});

  return (
    <section className="mb-5 rounded-2xl border border-amber-300/60 bg-amber-50/80 p-4 dark:bg-amber-400/10">
      <p className="mb-3 text-center text-xs font-semibold text-amber-700 dark:text-amber-300">
        테스트 버전 · 화면을 고르고 테스트 비밀번호를 입력하세요
      </p>
      <div className="stagger grid grid-cols-2 gap-2">
        {(Object.keys(DEMO_PORTALS) as DemoPortal[]).map((key) => (
          <button
            key={key} type="button" onClick={() => setPortal(key)} aria-pressed={portal === key}
            className={`flex h-full w-full flex-col items-center gap-1 rounded-xl border bg-surface px-2 py-3 text-center shadow-sm lift hover:border-brand-300 active:scale-[0.97] ${portal === key ? "border-primary ring-2 ring-primary/30" : "border-border"}`}
          >
            <span className="text-2xl" aria-hidden>{ICONS[key]}</span>
            <span className="text-sm font-bold">{DEMO_PORTALS[key].label}</span>
            <span className="text-[11px] leading-tight text-muted">{DEMO_PORTALS[key].desc}</span>
          </button>
        ))}
      </div>
      {portal && (
        <form key={portal} action={formAction} className="mt-3">
          <input type="hidden" name="portal" value={portal} />
          <Label htmlFor="demo-password">{DEMO_PORTALS[portal].label} 테스트 비밀번호</Label>
          <div className="flex gap-2">
            <Input id="demo-password" name="demo_password" type="password" autoComplete="off" required maxLength={100} autoFocus className="min-w-0 flex-1" />
            <Button type="submit" disabled={pending}>{pending ? "확인 중..." : "들어가기"}</Button>
          </div>
          {state.error && <p role="alert" className="mt-2 text-sm text-danger">{state.error}</p>}
        </form>
      )}
    </section>
  );
}
