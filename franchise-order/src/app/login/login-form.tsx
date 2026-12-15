"use client";

import { useActionState } from "react";
import { loginAction, type LoginState } from "./actions";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { CompanyLogo } from "@/components/ui/logo";

export function LoginForm({ demo }: { demo?: React.ReactNode }) {
  const [state, formAction, pending] = useActionState<LoginState, FormData>(loginAction, {});

  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-background px-5">
      {/* 배경 그라데이션 */}
      <div aria-hidden className="blob-a pointer-events-none absolute -top-40 left-1/2 h-[480px] w-[880px] rounded-full bg-gradient-to-r from-brand-500/25 via-brand-300/25 to-amber-300/20 blur-3xl" />
      <div aria-hidden className="blob-b pointer-events-none absolute -bottom-48 -right-32 h-[420px] w-[520px] rounded-full bg-gradient-to-tr from-blue-600/10 via-brand-400/15 to-transparent blur-3xl" />
      <div className="stagger relative w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <CompanyLogo className="h-12" />
          <p className="mt-5 text-sm text-muted">가맹점 발주 · 출고 · 정산을 한 곳에서</p>
        </div>

        {demo}

        <form action={formAction} className="rounded-2xl border border-border bg-surface/90 p-6 shadow-xl shadow-brand-500/10 backdrop-blur">
          <h1 className="mb-5 text-lg font-bold">로그인</h1>
          <div className="mb-4">
            <Label htmlFor="username">아이디 (사업자등록번호)</Label>
            <Input
              id="username" name="username" inputMode="text" autoComplete="username" autoCapitalize="none"
              placeholder="예: 123-45-67890" required minLength={2} maxLength={30}
            />
            <p className="mt-1 text-xs text-gray-400">하이픈(-)은 있어도 없어도 됩니다. 처음 로그인은 비밀번호 1234예요.</p>
          </div>
          <div className="mb-5">
            <Label htmlFor="password">비밀번호</Label>
            <Input
              id="password" name="password" type="password" autoComplete="current-password"
              placeholder="비밀번호" required minLength={4} maxLength={100}
            />
          </div>
          {state.error && (
            <p className="mb-4 rounded-lg bg-red-50 px-3 py-2.5 text-sm text-danger">{state.error}</p>
          )}
          <Button type="submit" size="lg" className="w-full" disabled={pending}>
            {pending ? "로그인 중..." : "로그인"}
          </Button>
        </form>

        <p className="mt-6 text-center text-xs text-muted">
          계정이 없거나 비밀번호를 잊으셨다면 본사 담당자에게 문의해주세요.
        </p>
        <p className="mt-2 text-center text-[11px] text-gray-400">© ㈜비엔에프글로벌 · BNF ORDER</p>
      </div>
    </main>
  );
}
