import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { GATE_COOKIE, gateEnabled, gateToken, isGateExempt, safeEqual } from "@/lib/site-gate";

/**
 * Next.js 16 Proxy (구 middleware) — Supabase 세션 갱신 + 낙관적 라우트 가드.
 * 실제 권한 검증은 각 서버 컴포넌트/액션에서 requireRole 로 다시 수행한다.
 */
export async function proxy(request: NextRequest) {
  // 테스트 배포: 공용 접속 비밀번호 (SITE_PASSWORD 설정 시)
  if (gateEnabled() && !isGateExempt(request.nextUrl.pathname)) {
    const cookie = request.cookies.get(GATE_COOKIE)?.value ?? "";
    if (!safeEqual(cookie, await gateToken(process.env.SITE_PASSWORD!))) {
      const url = request.nextUrl.clone();
      url.pathname = "/gate";
      url.search = `?next=${encodeURIComponent(request.nextUrl.pathname + request.nextUrl.search)}`;
      return NextResponse.redirect(url);
    }
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    }
  );

  const { data: { user } } = await supabase.auth.getUser();
  const path = request.nextUrl.pathname;
  const isProtected = path.startsWith("/app") || path.startsWith("/admin") || path.startsWith("/hq") || path.startsWith("/supplier");

  if (!user && isProtected) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", path);
    return NextResponse.redirect(url);
  }

  // 테스트 모드에선 로그인 상태에서도 로그인 화면(포털 바로가기)을 열 수 있게 둔다
  if (user && path === "/login" && process.env.DEMO_LOGIN_ENABLED !== "true") {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|manifest|icons|sw.js|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
