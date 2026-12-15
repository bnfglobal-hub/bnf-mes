import Link from "next/link";
import { revalidatePath } from "next/cache";
import { ChevronLeft, KeyRound } from "lucide-react";
import { requireFranchise } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { removeAddress, saveAddress, saveStoreDoorPassword, setDefaultAddress } from "@/lib/domain/address-data";
import { AddressFields } from "@/components/address-fields";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

export const dynamic = "force-dynamic";

async function saveAction(formData: FormData) {
  "use server";
  const profile = await requireFranchise();
  await saveAddress(profile.store_id, formData);
  revalidatePath("/app/my/addresses");
}

async function removeAction(formData: FormData) {
  "use server";
  const profile = await requireFranchise();
  await removeAddress(profile.store_id, String(formData.get("id")));
  revalidatePath("/app/my/addresses");
}

async function defaultAction(formData: FormData) {
  "use server";
  const profile = await requireFranchise();
  await setDefaultAddress(profile.store_id, String(formData.get("id")));
  revalidatePath("/app/my/addresses");
}

async function storeDoorAction(formData: FormData) {
  "use server";
  const profile = await requireFranchise();
  await saveStoreDoorPassword(profile.store_id, String(formData.get("door_password") ?? ""));
  revalidatePath("/app/my/addresses");
}

export default async function AddressesPage() {
  const profile = await requireFranchise();
  const admin = createAdminClient();
  const [{ data: addresses }, { data: store }, { data: priv }] = await Promise.all([
    admin.from("addresses").select("*").eq("store_id", profile.store_id).eq("is_active", true).order("is_default", { ascending: false }).order("created_at"),
    admin.from("stores").select("address1, address2").eq("id", profile.store_id).single(),
    admin.from("store_private").select("door_password").eq("store_id", profile.store_id).maybeSingle(),
  ]);

  return (
    <main className="px-4 pb-8 pt-2 lg:mx-auto lg:max-w-3xl lg:pt-4">
      <div className="flex items-center gap-2">
        <Link href="/app/my" className="rounded-full p-1.5" aria-label="뒤로"><ChevronLeft size={22} /></Link>
        <h1 className="text-lg font-bold lg:text-2xl">배송지 관리</h1>
      </div>

      <ul className="mt-3 space-y-2">
        {store?.address1 && (
          <li className="rounded-2xl border border-border bg-surface p-4">
            <p className="text-sm font-bold">매장 주소 <span className="ml-1 text-xs font-normal text-muted">본사에 등록된 주소</span></p>
            <p className="mt-1 text-sm text-gray-700">{store.address1} {store.address2 ?? ""}</p>
            <form action={storeDoorAction} className="mt-3 flex items-end gap-2">
              <label className="min-w-0 flex-1"><Label>출입문 비밀번호</Label>
                <Input name="door_password" maxLength={50} autoComplete="off" defaultValue={priv?.door_password ?? ""} placeholder="예: *1234#" />
              </label>
              <Button type="submit" variant="outline">저장</Button>
            </form>
          </li>
        )}
        {(addresses ?? []).map((a) => (
          <li key={a.id} className={`rounded-2xl border p-4 ${a.is_default ? "border-primary bg-primary-light" : "border-border bg-surface"}`}>
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold">{a.label} {a.is_default && <span className="ml-1 text-xs font-semibold text-primary">기본</span>}</p>
              <div className="flex gap-3">
                {!a.is_default && (
                  <form action={defaultAction}><input type="hidden" name="id" value={a.id} />
                    <button className="py-1 text-xs text-primary underline">기본으로</button>
                  </form>
                )}
                <form action={removeAction}><input type="hidden" name="id" value={a.id} />
                  <button className="py-1 text-xs text-gray-400 underline">삭제</button>
                </form>
              </div>
            </div>
            <p className="mt-1 text-sm text-gray-700">{a.postal_code ? `[${a.postal_code}] ` : ""}{a.address1} {a.address2 ?? ""}</p>
            {a.door_password && <p className="mt-1 flex items-center gap-1.5 text-sm"><KeyRound size={14} className="text-primary" /> 출입문 <b>{a.door_password}</b></p>}
            {(a.receiver || a.phone) && <p className="mt-0.5 text-xs text-muted">{a.receiver ?? ""} {a.phone ?? ""}</p>}
            {a.delivery_note && <p className="mt-0.5 text-xs text-muted">요청: {a.delivery_note}</p>}
            <details className="mt-2">
              <summary className="cursor-pointer py-1 text-sm font-semibold text-primary">고치기</summary>
              <form key={a.updated_at} action={saveAction} className="mt-2 rounded-xl bg-surface p-3">
                <input type="hidden" name="id" value={a.id} />
                <AddressFields a={a} />
                <Button type="submit" className="mt-4 w-full">저장</Button>
              </form>
            </details>
          </li>
        ))}
      </ul>

      <form key={(addresses ?? []).length} action={saveAction} className="mt-5 rounded-2xl border border-border bg-surface p-4">
        <h2 className="mb-3 text-[15px] font-bold">새 배송지 추가</h2>
        <AddressFields />
        <Button type="submit" className="mt-4 w-full">추가</Button>
      </form>
    </main>
  );
}
