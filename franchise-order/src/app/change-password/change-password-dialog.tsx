"use client";

import { useActionState, useEffect, useRef } from "react";
import Link from "next/link";
import { KeyRound } from "lucide-react";
import { changePasswordAction, logoutAction, type ChangePasswordState } from "@/app/login/actions";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

export function ChangePasswordDialog({ forced }: { forced: boolean }) {
  const [state, formAction, pending] = useActionState<ChangePasswordState, FormData>(changePasswordAction, {});
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal(); // 키보드 초점도 팝업 안에만 머문다
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby="pw-title"
      onCancel={(e) => e.preventDefault()} // ESC 로 닫지 못하게
      onClose={() => ref.current?.showModal()} // 브라우저가 강제로 닫아도 다시 연다
      className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-3xl border border-border bg-surface p-6 text-foreground shadow-2xl backdrop:bg-black/45"
    >
      <div className="text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-primary-light text-primary"><KeyRound size={22} /></span>
        <h1 id="pw-title" className="mt-3 text-lg font-bold">새 비밀번호를 만들어 주세요</h1>
        <p className="mt-1.5 text-sm text-muted">
          {forced ? <>지금은 처음 받은 비밀번호예요.<br />바꾼 뒤에 이용할 수 있습니다.</> : "앞으로 로그인할 때 쓸 비밀번호입니다."}
        </p>
      </div>
      <form action={formAction} className="mt-5">
        <Label htmlFor="password">새 비밀번호 (8자 이상)</Label>
        <Input id="password" name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={72} autoFocus />
        <Label htmlFor="confirm" className="mt-3">한 번 더 입력</Label>
        <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required minLength={8} maxLength={72} />
        {state.error && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2.5 text-sm text-danger">{state.error}</p>}
        <Button type="submit" size="lg" className="mt-5 w-full" disabled={pending}>{pending ? "바꾸는 중..." : "비밀번호 바꾸고 시작하기"}</Button>
      </form>
      {forced
        ? <form action={logoutAction} className="mt-3 text-center"><button className="text-xs text-muted underline">다른 아이디로 로그인</button></form>
        : <p className="mt-3 text-center"><Link href="/" className="text-xs text-muted underline">다음에 하기</Link></p>}
    </dialog>
  );
}
