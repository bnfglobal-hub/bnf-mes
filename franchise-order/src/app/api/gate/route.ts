import { NextResponse } from "next/server";
import { GATE_COOKIE, gateEnabled, gateToken, safeEqual } from "@/lib/site-gate";
import { rateLimit } from "@/lib/rate-limit";

function origin(request: Request): string {
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const proto = request.headers.get("x-forwarded-proto") ?? new URL(request.url).protocol.replace(":", "");
  return host ? `${proto}://${host}` : new URL(request.url).origin;
}

export async function POST(request: Request) {
  const base = origin(request);
  if (!gateEnabled()) return NextResponse.redirect(`${base}/`, { status: 303 });
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const form = await request.formData();
  const next = String(form.get("next") ?? "/");
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/";
  const rl = rateLimit(`gate:${ip}`, 10, 60_000);
  if (!rl.ok) return NextResponse.redirect(`${base}/gate?e=wait&next=${encodeURIComponent(safeNext)}`, { status: 303 });

  const input = String(form.get("password") ?? "");
  const ok = safeEqual(await gateToken(input), await gateToken(process.env.SITE_PASSWORD!));
  if (!ok) return NextResponse.redirect(`${base}/gate?e=1&next=${encodeURIComponent(safeNext)}`, { status: 303 });

  const res = NextResponse.redirect(`${base}${safeNext}`, { status: 303 });
  res.cookies.set(GATE_COOKIE, await gateToken(process.env.SITE_PASSWORD!), {
    httpOnly: true, sameSite: "lax", secure: base.startsWith("https"), path: "/", maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}
