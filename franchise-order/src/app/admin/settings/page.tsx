import { requireRole, ADMIN_ROLES } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { saveHeadquartersAction } from "@/app/admin/actions";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DeliveryRuleForm, HolidayManager, StockDisplayForm } from "@/components/admin/settings-forms";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  await requireRole(ADMIN_ROLES);
  const admin = createAdminClient();

  const [{ data: rule }, { data: holidays }, { data: stockSetting }, { data: hq }] = await Promise.all([
    admin.from("delivery_rules").select("*").order("created_at").limit(1).single(),
    // eslint-disable-next-line react-hooks/purity -- 요청 시점 기준 30일 전 날짜
    admin.from("holidays").select("*").gte("holiday_date", new Date(Date.now() - 30 * 86400_000).toISOString().slice(0, 10)).order("holiday_date"),
    admin.from("system_settings").select("value").eq("key", "public.stock_display").maybeSingle(),
    admin.from("headquarters").select("name, biz_no, phone, address").order("created_at").limit(1).maybeSingle(),
  ]);

  return (
    <div className="max-w-3xl">
      <h1 className="text-xl font-bold">시스템 설정</h1>

      <Card className="mt-4">
        <CardHeader><CardTitle>우리 회사 정보 (거래명세서 공급자란)</CardTitle></CardHeader>
        <CardContent>
          <form action={saveHeadquartersAction} className="grid gap-3 sm:grid-cols-2">
            <Field label="상호 *"><Input name="name" required maxLength={100} defaultValue={hq?.name ?? ""} /></Field>
            <Field label="사업자등록번호"><Input name="biz_no" maxLength={20} defaultValue={hq?.biz_no ?? ""} /></Field>
            <Field label="전화번호"><Input name="phone" maxLength={30} defaultValue={hq?.phone ?? ""} /></Field>
            <Field label="주소"><Input name="address" maxLength={200} defaultValue={hq?.address ?? ""} /></Field>
            <Button type="submit" className="justify-self-start">저장</Button>
          </form>
        </CardContent>
      </Card>

      <Card className="mt-4">
        <CardHeader><CardTitle>주문 마감·출고 규칙</CardTitle></CardHeader>
        <CardContent>
          <DeliveryRuleForm
            initial={{
              weekdayCutoff: String(rule?.weekday_cutoff ?? "15:00").slice(0, 5),
              allowSaturdayOrder: rule?.allow_saturday_order ?? true,
              allowHolidayOrder: rule?.allow_holiday_order ?? false,
              minLeadDays: rule?.min_lead_days ?? 1,
              allowSameDay: rule?.allow_same_day ?? false,
              shipDays: rule?.ship_days ?? [1, 2, 3, 4, 5],
            }}
          />
        </CardContent>
      </Card>

      <Card className="mt-4">
        <CardHeader><CardTitle>휴무일·임시 출고중단일</CardTitle></CardHeader>
        <CardContent>
          <HolidayManager holidays={(holidays ?? []).map((h) => ({ id: h.id, date: h.holiday_date, name: h.name }))} />
        </CardContent>
      </Card>

      <Card className="mt-4">
        <CardHeader><CardTitle>재고 노출 방식 (가맹점 앱)</CardTitle></CardHeader>
        <CardContent>
          <StockDisplayForm current={(stockSetting?.value as string) ?? "LEVEL"} />
        </CardContent>
      </Card>
    </div>
  );
}
