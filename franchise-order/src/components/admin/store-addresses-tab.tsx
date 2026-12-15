import { revalidatePath } from "next/cache";
import { requireRole, ADMIN_ROLES } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { auditLog } from "@/lib/audit";
import { removeAddress, saveAddress, setDefaultAddress } from "@/lib/domain/address-data";
import { AddressFields } from "@/components/address-fields";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

async function addressAction(formData: FormData) {
  "use server";
  const profile = await requireRole(ADMIN_ROLES);
  const storeId = String(formData.get("store_id"));
  const id = String(formData.get("id") ?? "");
  const op = String(formData.get("op"));
  if (op === "remove") await removeAddress(storeId, id);
  else if (op === "default") await setDefaultAddress(storeId, id);
  else await saveAddress(storeId, formData);
  await auditLog({ actorId: profile.id, actorName: profile.full_name, action: `ADDRESS_${op.toUpperCase()}`, entity: "addresses", entityId: id || storeId });
  revalidatePath(`/admin/stores/${storeId}`);
}

/** 매장 상세 > 배송지 (가맹점의 '배송지 관리'와 같은 내용) */
export async function StoreAddressesTab({ storeId }: { storeId: string }) {
  const { data: addresses } = await createAdminClient().from("addresses").select("*").eq("store_id", storeId).eq("is_active", true).order("is_default", { ascending: false }).order("created_at");
  return (
    <div className="mt-4 grid gap-4 lg:grid-cols-2">
      {(addresses ?? []).map((a) => (
        <Card key={a.id}>
          <CardHeader><CardTitle>{a.label}{a.is_default && <span className="ml-1.5 text-xs text-primary">기본</span>}</CardTitle></CardHeader>
          <CardContent>
            <form key={a.updated_at} action={addressAction}>
              <input type="hidden" name="store_id" value={storeId} /><input type="hidden" name="id" value={a.id} />
              <AddressFields a={a} />
              <div className="mt-4 flex gap-2">
                <Button type="submit" name="op" value="save">저장</Button>
                {!a.is_default && <Button type="submit" name="op" value="default" variant="outline" formNoValidate>기본으로</Button>}
                <Button type="submit" name="op" value="remove" variant="outline" formNoValidate>삭제</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ))}
      <Card>
        <CardHeader><CardTitle>새 배송지 추가</CardTitle></CardHeader>
        <CardContent>
          <form key={(addresses ?? []).length} action={addressAction}>
            <input type="hidden" name="store_id" value={storeId} />
            <AddressFields />
            <Button type="submit" name="op" value="save" className="mt-4">추가</Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
