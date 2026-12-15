import { cn } from "@/lib/utils";

/** BNF ORDER 로고: 박스(물류) 모양 마크 + 워드마크 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-400 via-brand-500 to-brand-700 text-white shadow-md shadow-brand-500/30", className)}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-[55%] w-[55%]" aria-hidden>
        <path d="M21 8 12 3 3 8v8l9 5 9-5V8Z" />
        <path d="m3 8 9 5 9-5M12 13v8" />
      </svg>
    </span>
  );
}

export function Logo({ sub, className }: { sub?: string; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark />
      <span className="leading-tight">
        <span className="block text-[15px] font-extrabold tracking-tight">BNF <span className="text-primary">ORDER</span></span>
        {sub && <span className="block text-[11px] font-medium text-muted">{sub}</span>}
      </span>
    </span>
  );
}

/** ㈜비엔에프글로벌 회사 로고 (가로형). 다크 모드·어두운 바탕에서는 흰 글자 로고로 바뀐다. */
export function CompanyLogo({ className }: { className?: string }) {
  return (
    <picture className="inline-flex">
      <source srcSet="/brand/bnf-logo-white.png" media="screen and (prefers-color-scheme: dark)" />
      <img src="/brand/bnf-logo.png" alt="B&F GLOBAL 비엔에프글로벌" width={338} height={101} className={cn("h-9 w-auto", className)} />
    </picture>
  );
}
