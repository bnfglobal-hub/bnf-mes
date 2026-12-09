import { redirect } from "next/navigation";
import { getSessionProfile, homePathFor } from "@/lib/auth";

export default async function RootPage() {
  const profile = await getSessionProfile();
  if (!profile) redirect("/login");
  redirect(homePathFor(profile.role));
}
