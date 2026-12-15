import { requireRole, STAFF_ROLES } from "@/lib/auth";
import { ROLE_LABEL } from "@/lib/constants";
import { AdminTicker } from "@/components/admin/admin-ticker";
import { AdminSidebar, type NavItem } from "@/components/admin/sidebar";

const ALL_NAV: (NavItem & { roles?: string[] })[] = [
  { href: "/admin", label: "대시보드", icon: "dashboard", roles: ["super_admin", "hq_admin"] },
  { href: "/admin/insights", label: "경영 지표", icon: "insights", roles: ["super_admin", "hq_admin"] },
  { href: "/admin/orders", label: "주문관리", icon: "orders" },
  { href: "/admin/picking", label: "피킹관리", icon: "picking" },
  { href: "/admin/shipping", label: "출고·배송", icon: "shipping" },
  { href: "/admin/routes", label: "코스별 배송리스트", icon: "routes" },
  { href: "/admin/statements", label: "거래명세서", icon: "statements" },
  { href: "/admin/stores", label: "가맹점관리", icon: "stores", roles: ["super_admin", "hq_admin"] },
  { href: "/admin/products", label: "상품관리", icon: "products", roles: ["super_admin", "hq_admin"] },
  { href: "/admin/price-grades", label: "단가 등급", icon: "grades", roles: ["super_admin", "hq_admin"] },
  { href: "/admin/suppliers", label: "협력사", icon: "suppliers", roles: ["super_admin", "hq_admin"] },
  { href: "/admin/brands", label: "브랜드·본사", icon: "brands", roles: ["super_admin", "hq_admin"] },
  { href: "/admin/trade-import", label: "거래품목 가져오기", icon: "customers", roles: ["super_admin", "hq_admin"] },
  { href: "/admin/inventory", label: "재고현황", icon: "inventory" },
  { href: "/admin/settlement", label: "정산·미수금", icon: "settlement", roles: ["super_admin", "hq_admin"] },
  { href: "/admin/announcements", label: "공지사항", icon: "announcements", roles: ["super_admin", "hq_admin"] },
  { href: "/admin/claims", label: "클레임관리", icon: "claims", roles: ["super_admin", "hq_admin"] },
  { href: "/admin/ecount", label: "이카운트 연동", icon: "ecount", roles: ["super_admin", "hq_admin"] },
  { href: "/admin/users", label: "사용자·권한", icon: "users", roles: ["super_admin", "hq_admin"] },
  { href: "/admin/settings", label: "시스템 설정", icon: "settings", roles: ["super_admin", "hq_admin"] },
  { href: "/admin/audit", label: "감사로그", icon: "audit", roles: ["super_admin"] },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireRole(STAFF_ROLES);
  const items = ALL_NAV.filter((n) => !n.roles || n.roles.includes(profile.role)).map(({ href, label, icon }) => ({ href, label, icon }));

  return (
    <div className="min-h-dvh bg-background">
      <AdminSidebar items={items} userName={profile.full_name} roleLabel={ROLE_LABEL[profile.role]} />
      <main className="px-4 py-5 lg:ml-60 lg:px-10 lg:py-8 print:m-0 print:p-0">{children}</main>
      <AdminTicker />
    </div>
  );
}
