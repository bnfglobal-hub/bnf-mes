import { Logo } from "@/components/ui/logo";

export const dynamic = "force-dynamic";

export default async function GatePage({ searchParams }: { searchParams: Promise<{ e?: string; next?: string }> }) {
  const { e, next = "/" } = await searchParams;
  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-5">
      <form action="/api/gate" method="post" className="w-full max-w-sm rounded-2xl border border-border bg-surface p-6 shadow-xl">
        <div className="mb-5 flex justify-center"><Logo /></div>
        <h1 className="text-center text-lg font-bold">직원 전용 테스트 사이트</h1>
        <p className="mt-1 text-center text-sm text-muted">공용 접속 비밀번호를 입력하세요.</p>
        <input type="hidden" name="next" value={next} />
        <input
          name="password" type="password" required autoFocus autoComplete="current-password" aria-label="접속 비밀번호"
          className="mt-5 h-12 w-full rounded-xl border border-border bg-surface px-4 text-base outline-none focus:border-primary"
        />
        {e && <p className="mt-2 text-sm text-danger">{e === "wait" ? "시도가 너무 많아요. 1분 뒤 다시 해 주세요." : "비밀번호가 맞지 않아요."}</p>}
        <button type="submit" className="mt-4 h-12 w-full rounded-xl bg-primary text-base font-semibold text-white">들어가기</button>
      </form>
    </main>
  );
}
