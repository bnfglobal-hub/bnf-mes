import { after, NextResponse } from "next/server";
import { getSessionProfile, STAFF_ROLES } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createDueBatches } from "@/lib/domain/statement-data";
import { processSyncQueue } from "@/lib/ecount/service";

export const maxDuration = 60;

/**
 * 관리자 화면이 열려 있는 동안 30초마다 불린다 (크론을 대신함).
 * - 시각이 지난 거래명세서 회차 만들기
 * - 이카운트 전표 대기열 1건씩 처리 (자동입력이 꺼져 있으면 아무것도 하지 않음)
 * body: { claim: 회차ID } 이면 자동 인쇄 차례를 잡는다(여러 PC가 켜져 있어도 한 대만 인쇄).
 */
export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile || profile.must_change_password || !STAFF_ROLES.includes(profile.role)) {
    return NextResponse.json({ error: "권한이 없습니다." }, { status: 403 });
  }
  const admin = createAdminClient();
  const body = (await request.json().catch(() => ({}))) as { claim?: unknown };

  if (typeof body.claim === "string") {
    const { data } = await admin.from("statement_batches").update({ print_claimed_at: new Date().toISOString() })
      .eq("id", body.claim).eq("status", "READY").is("print_claimed_at", null).select("id");
    return NextResponse.json({ claimed: !!data?.length });
  }

  await createDueBatches();
  after(() => processSyncQueue(1).then(() => undefined));
  const { data } = await admin.from("statement_batches").select("id, batch_date, slot_time, order_count")
    .eq("status", "READY").is("print_claimed_at", null).order("cutoff_at").limit(5);
  return NextResponse.json({
    batches: (data ?? []).map((b) => ({ id: b.id, label: `${String(b.batch_date).slice(5)} ${b.slot_time ? String(b.slot_time).slice(0, 5) : "바로 묶음"}`, count: b.order_count })),
  });
}
