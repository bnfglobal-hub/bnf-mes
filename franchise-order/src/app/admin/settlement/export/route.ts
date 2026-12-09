import { NextResponse } from "next/server";
import { getSessionProfile, ADMIN_ROLES } from "@/lib/auth";
import { loadSettlement } from "@/lib/domain/settlement-data";
import { csvResponse } from "@/lib/csv";

export async function GET(request: Request) {
  const profile = await getSessionProfile();
  if (!profile || !ADMIN_ROLES.includes(profile.role)) {
    return NextResponse.json({ error: "권한이 없습니다." }, { status: 403 });
  }
  const month = new URL(request.url).searchParams.get("month") ?? new Date().toISOString().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(month)) return NextResponse.json({ error: "month=YYYY-MM" }, { status: 400 });
  const { rows } = await loadSettlement(month);
  return csvResponse(`settlement-${month}.csv`,
    ["가맹점", "고객코드", "이카운트 거래처코드", "결제조건", "전월 이월", "당월 청구", "당월 입금", "미수금"],
    rows.map((r) => [r.storeName, r.storeCode, r.ecountCode ?? "", r.paymentTerms ?? "", r.carriedOver, r.billed, r.paid, r.outstanding]));
}
