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
