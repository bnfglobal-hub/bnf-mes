import { Input, Label } from "@/components/ui/input";

export interface AddressValue {
  label?: string | null; postal_code?: string | null; address1?: string | null; address2?: string | null; door_password?: string | null;
  receiver?: string | null; phone?: string | null; delivery_note?: string | null;
}

/** 배송지 입력칸 (가맹점 화면·관리자 화면 공용) */
export function AddressFields({ a = {} }: { a?: AddressValue }) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <label className="block"><Label>이름</Label><Input name="label" placeholder="예: 매장" maxLength={30} defaultValue={a.label ?? ""} /></label>
        <label className="block"><Label>우편번호</Label><Input name="postal_code" inputMode="numeric" maxLength={10} defaultValue={a.postal_code ?? ""} /></label>
      </div>
      <label className="block"><Label>주소</Label><Input name="address1" required maxLength={200} placeholder="기본 주소" defaultValue={a.address1 ?? ""} /></label>
      <label className="block"><Label>상세 주소 (정확한 적재 장소 기입)</Label><Input name="address2" maxLength={200} placeholder="예: 1층 후문 안쪽 냉동고 앞" defaultValue={a.address2 ?? ""} /></label>
      <label className="block">
        <Label>출입문 비밀번호</Label>
        <Input name="door_password" maxLength={50} autoComplete="off" placeholder="예: *1234# (없으면 비워 두세요)" defaultValue={a.door_password ?? ""} />
        <span className="mt-1 block text-xs text-muted">배송 기사와 우리 물류 담당자만 봅니다. 프랜차이즈 본사에는 보이지 않아요.</span>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block"><Label>수령인</Label><Input name="receiver" maxLength={30} defaultValue={a.receiver ?? ""} /></label>
        <label className="block"><Label>연락처</Label><Input name="phone" inputMode="tel" maxLength={20} defaultValue={a.phone ?? ""} /></label>
      </div>
      <label className="block"><Label>배송 요청사항</Label><Input name="delivery_note" maxLength={200} placeholder="예: 도착 10분 전에 전화 주세요" defaultValue={a.delivery_note ?? ""} /></label>
    </div>
  );
}
