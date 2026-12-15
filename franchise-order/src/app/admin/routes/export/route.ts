import { NextResponse } from "next/server";
import { getSessionProfile, STAFF_ROLES } from "@/lib/auth";
import { loadRoutes } from "@/lib/domain/routes-data";
import { csvResponse } from "@/lib/csv";

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile || profile.must_change_password || !STAFF_ROLES.includes(profile.role)) {
    return NextResponse.json({ error: "권한이 없습니다." }, { status: 403 });
  }
  const date = new URL(request.url).searchParams.get("date") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json({ error: "date=YYYY-MM-DD" }, { status: 400 });
  const routes = await loadRoutes(date);
  const rows: unknown[][] = [];
  for (const r of routes) {
    r.stops.forEach((s, i) => {
      for (const it of s.items) {
        rows.push([date, r.zone, i + 1, s.storeName, s.orderNo, s.address, s.door ?? "", s.phone, it.name, it.qty, it.unit, s.memo ?? ""]);
      }
    });
  }
  return csvResponse(`routes-${date}.csv`, ["출고일", "권역", "순번", "가맹점", "주문번호", "주소", "출입문 비밀번호", "연락처", "품목", "수량", "단위", "요청사항"], rows);
}
