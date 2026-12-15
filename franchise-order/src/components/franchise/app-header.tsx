"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeftRight, Bell } from "lucide-react";
import { CompanyLogo } from "@/components/ui/logo";
import { cn } from "@/lib/utils";
import { APP_TABS, isActiveTab } from "./bottom-nav";

/** 모든 발주 화면 맨 위: 회사 로고. PC(lg 이상)에서는 하단탭 대신 메뉴까지 여기에 둔다. */
export function AppHeader({ storeName, cartCount, unread, canSwitch }: { storeName: string; cartCount: number; unread: number; canSwitch: boolean }) {
  const pathname = usePathname();
  return (
    <header className="z-40 border-border bg-background lg:sticky lg:top-0 lg:border-b lg:bg-surface">
      <div className="mx-auto flex h-14 max-w-lg items-center justify-between gap-4 px-4 lg:h-16 lg:max-w-6xl xl:max-w-7xl lg:px-6">
        <Link href="/app" aria-label="홈으로" className="flex shrink-0 items-center"><CompanyLogo className="h-8 lg:h-9" /></Link>
        <nav aria-label="주 메뉴" className="hidden flex-1 items-center gap-1 pl-4 lg:flex">
          {APP_TABS.map((t) => {
            const active = isActiveTab(t, pathname);
            return (
              <Link
                key={t.href} href={t.href} aria-current={active ? "page" : undefined}
                className={cn("flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-[15px] font-semibold transition-colors", active ? "bg-primary-light text-primary" : "text-gray-600 hover:bg-gray-50")}
              >
                {t.label}
                {t.href === "/app/cart" && cartCount > 0 && <span className="rounded-full bg-primary px-1.5 text-xs font-bold tabular-nums text-white">{cartCount}</span>}
              </Link>
            );
          })}
        </nav>
        <div className="flex min-w-0 items-center gap-2">
          <span className="hidden min-w-0 truncate text-sm font-semibold lg:block">{storeName}</span>
          {canSwitch && (
            <Link href="/select-store" className="flex shrink-0 items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-semibold text-gray-700">
              <ArrowLeftRight size={13} /> 매장 바꾸기
            </Link>
          )}
          <Link href="/app/my/notifications" aria-label={unread > 0 ? `알림 ${unread}개` : "알림"} className="relative hidden rounded-full p-2 hover:bg-gray-50 lg:block">
            <Bell size={21} />
            {unread > 0 && <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-white">{unread}</span>}
          </Link>
        </div>
      </div>
    </header>
  );
}
