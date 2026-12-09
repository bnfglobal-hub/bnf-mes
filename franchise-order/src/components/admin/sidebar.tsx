"use client";

import { useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard, ClipboardList, Truck, PackageCheck, Building2, Store, Package,
  Boxes, Warehouse, Megaphone, MessageSquareWarning, Plug, Users, Settings, ScrollText, Menu, X,
  Route, FileText, Wallet, LogOut, ChartColumn, Layers, Handshake, BadgeCheck,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/ui/logo";

export interface NavItem {
  href: string;
  label: string;
  icon: string;
}

const ICONS: Record<string, React.ComponentType<{ size?: number; strokeWidth?: number }>> = {
  dashboard: LayoutDashboard, orders: ClipboardList, shipping: Truck, picking: PackageCheck,
  customers: Building2, stores: Store, products: Package, inventory: Boxes, warehouses: Warehouse,
  announcements: Megaphone, claims: MessageSquareWarning, ecount: Plug, users: Users,
  settings: Settings, audit: ScrollText, routes: Route, statements: FileText, settlement: Wallet,
  insights: ChartColumn, grades: Layers, suppliers: Handshake, brands: BadgeCheck,
};

export function AdminSidebar({ items, userName, roleLabel }: { items: NavItem[]; userName: string; roleLabel: string }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  // 닫을 때도 짧게 빠지는 애니메이션을 보여준 뒤 언마운트
  const close = () => setClosing(true);

  const nav = <NavList items={items} pathname={pathname} onNavigate={() => open && close()} />;

  const user = (
    <div className="flex items-center gap-2.5 border-t border-border px-4 py-3">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gray-100 text-sm font-bold text-gray-700">{userName.slice(0, 1)}</span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{userName}</p>
        <p className="text-xs text-muted">{roleLabel}</p>
      </div>
      <form action="/api/logout" method="post">
        <button type="submit" className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-foreground" aria-label="로그아웃" title="로그아웃"><LogOut size={16} /></button>
      </form>
    </div>
  );

  return (
    <>
      {/* 모바일 헤더 */}
      <header className="sticky top-0 z-40 flex h-14 items-center gap-3 border-b border-border bg-surface/80 px-4 backdrop-blur-md print:hidden lg:hidden">
        <button onClick={() => { setClosing(false); setOpen(true); }} aria-label="메뉴" className="-m-1 rounded-lg p-1.5 transition-transform duration-150 ease-out hover:bg-gray-100 active:scale-[0.94]"><Menu size={22} /></button>
        <Logo />
      </header>

      {/* 모바일 드로어 */}
      {open && (
        <div className="fixed inset-0 z-50 print:hidden lg:hidden">
          <div
            className={cn("absolute inset-0 bg-black/40 backdrop-blur-sm", closing ? "animate-fade-out" : "animate-fade-in")}
            onClick={close}
          />
          <div
            className={cn(
              "absolute inset-y-0 left-0 flex w-72 flex-col bg-surface shadow-2xl will-change-transform",
              closing ? "animate-drawer-out" : "animate-drawer-in"
            )}
            onAnimationEnd={(e) => {
              if (closing && e.target === e.currentTarget) {
                setOpen(false);
                setClosing(false);
              }
            }}
          >
            <div className="flex h-16 items-center justify-between border-b border-border px-4">
              <Logo sub="관리자" />
              <button onClick={close} aria-label="닫기" className="-m-1 rounded-lg p-1.5 transition-transform duration-150 ease-out hover:bg-gray-100 active:scale-[0.94]"><X size={20} /></button>
            </div>
            {nav}
            {user}
          </div>
        </div>
      )}

      {/* 데스크톱 사이드바 */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-border bg-surface print:hidden lg:flex">
        <div className="flex h-16 items-center border-b border-border px-4">
          <Logo sub="본사·물류 관리자" />
        </div>
        {nav}
        {user}
      </aside>
    </>
  );
}

/** 메뉴 목록. 활성 표시(왼쪽 막대)가 메뉴를 옮길 때 미끄러지듯 이동한다. */
function NavList({ items, pathname, onNavigate }: { items: NavItem[]; pathname: string; onNavigate: () => void }) {
  const navRef = useRef<HTMLElement>(null);
  const barRef = useRef<HTMLSpanElement>(null);

  // DOM 위치만 읽어 막대를 옮긴다 (상태 없이 → 다시 그리기 없음)
  useLayoutEffect(() => {
    const nav = navRef.current, bar = barRef.current;
    if (!nav || !bar) return;
    const active = nav.querySelector<HTMLElement>("[data-active='true']");
    if (!active) { bar.style.opacity = "0"; return; }
    bar.style.opacity = "1";
    bar.style.height = `${active.offsetHeight - 12}px`;
    bar.style.transform = `translateY(${active.offsetTop + 6}px)`;
  }, [pathname]);

  return (
    <nav ref={navRef} className="relative flex-1 space-y-0.5 overflow-y-auto px-3 py-3">
      <span ref={barRef} aria-hidden className="nav-indicator pointer-events-none absolute left-3 top-0 z-10 w-[3px] rounded-full bg-primary opacity-0" />
      {items.map((item) => {
        const Icon = ICONS[item.icon] ?? LayoutDashboard;
        const active = item.href === "/admin" ? pathname === "/admin" : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            data-active={active}
            onClick={onNavigate}
            className={cn(
              "group relative flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13.5px] font-medium transition-[background-color,color,translate] duration-200 ease-out",
              active ? "bg-primary-light text-primary" : "text-gray-600 hover:translate-x-0.5 hover:bg-gray-100 hover:text-foreground"
            )}
          >
            <Icon size={17} strokeWidth={active ? 2.3 : 1.9} />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
