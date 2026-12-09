"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut } from "lucide-react";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/ui/logo";

const TABS = [
  { href: "/hq", label: "요약" },
  { href: "/hq/orders", label: "거래내역" },
];

export function HqHeader({ brandName, userName, logoUrl }: { brandName: string; userName: string; logoUrl?: string | null }) {
  const pathname = usePathname();
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-surface/85 backdrop-blur-md print:hidden">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 lg:px-8">
        <Logo sub={`${brandName} 본사`} />
        {logoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logoUrl} alt={`${brandName} 로고`} className="h-9 w-9 rounded-lg border border-border bg-surface object-contain p-0.5" />
        )}
        <nav className="ml-4 flex gap-1">
          {TABS.map((t) => {
            const active = t.href === "/hq" ? pathname === "/hq" : pathname.startsWith(t.href);
            return (
              <Link key={t.href} href={t.href}
                className={cn("rounded-lg px-3 py-1.5 text-sm font-medium transition-colors duration-150 ease-out",
                  active ? "bg-primary-light text-primary" : "text-gray-600 hover:bg-gray-100")}>
                {t.label}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-2 text-sm">
          <span className="hidden text-muted sm:inline">{userName}</span>
          <form action="/api/logout" method="post">
            <button type="submit" className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-foreground" aria-label="로그아웃" title="로그아웃"><LogOut size={16} /></button>
          </form>
        </div>
      </div>
    </header>
  );
}
