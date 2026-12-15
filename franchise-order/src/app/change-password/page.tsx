import { redirect } from "next/navigation";
import { getSessionProfile } from "@/lib/auth";
import { CompanyLogo } from "@/components/ui/logo";
import { ChangePasswordDialog } from "./change-password-dialog";

export const dynamic = "force-dynamic";

/** 첫 로그인(비밀번호 1234) 직후 뜨는 팝업. 바꾸기 전에는 모든 화면이 여기로 돌아온다(requireRole). */
export default async function ChangePasswordPage() {
  const profile = await getSessionProfile();
  if (!profile) redirect("/login");

  return (
    <main className="relative min-h-dvh overflow-hidden bg-background">
      {/* 팝업 뒤 배경: 흐린 화면 모양만 (실제 데이터 없음) */}
      <div aria-hidden className="mx-auto max-w-5xl px-5 pt-5 opacity-60 blur-[3px]">
        <CompanyLogo />
        <div className="mt-6 h-24 rounded-2xl bg-primary-light" />
        <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => <div key={i} className="h-32 rounded-2xl border border-border bg-surface" />)}
        </div>
      </div>
      <ChangePasswordDialog forced={profile.must_change_password} />
    </main>
  );
}
