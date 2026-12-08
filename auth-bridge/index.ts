// Supabase Edge Function (auth-bridge) v3 — MES 서버 인증 전용 (2026-12-08 보안 강화)
// 액션:
//  1) {action:'resolve', key}            : 이메일/사번 → Auth 로그인 이메일 (로그인 전, 직원 표를 열지 않기 위함)
//  2) {action:'migrate', key, pw}        : Auth 계정이 아직 없는 직원만, 서버에서 기존 비번 확인 후 계정 1회 생성
//  3) {action:'reset_pw', targetEmpId, newPw} : 관리자(로그인 세션 JWT로 확인)가 직원 비번 설정/신규 계정 생성
// - 관리자 확인은 Authorization 헤더의 사용자 JWT로만 한다(비밀번호를 주고받지 않음).
// - 비밀번호는 emp 표에 저장하지 않는다(설정 시 emp.password 를 비운다).
// - service_role 키는 함수 환경변수에만 있고 클라이언트로 나가지 않는다.
import { createClient } from "npm:@supabase/supabase-js@2";

const URL = Deno.env.get("SUPABASE_URL")!;
const SRK = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(URL, SRK, { auth: { persistSession: false } });

const ORIGINS = ["https://bnfglobal-hub.github.io", "http://localhost", "http://127.0.0.1"];
const corsFor = (req: Request) => {
  const o = req.headers.get("origin") || "";
  const ok = ORIGINS.some((x) => o === x || o.startsWith(x + ":"));
  return {
    "Access-Control-Allow-Origin": ok ? o : ORIGINS[0],
    "Vary": "Origin",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
};

const authEmailOf = (e: { email?: string; emp_no?: string; id: string }) => {
  const em = String(e.email || "").trim().toLowerCase();
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em) && !/\.local$/.test(em)) return em;
  const no = String(e.emp_no || "").trim().toLowerCase() || ("emp-" + e.id.slice(0, 8));
  return no.replace(/[^a-z0-9._-]/g, "") + "@bnf-mes.app";
};

async function findEmp(key: string) {
  const k = String(key || "").trim();
  if (!k || k.length > 120 || /[%,()*]/.test(k)) return null;
  let { data } = await admin.from("emp").select("*").ilike("email", k).limit(2);
  if (data && data.length === 1) return data[0];
  ({ data } = await admin.from("emp").select("*").ilike("emp_no", k).limit(2));
  return (data && data.length === 1) ? data[0] : null;
}

async function findAuthUser(email: string) {
  for (let page = 1; page < 20; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error || !data || !data.users.length) return null;
    const u = data.users.find((x) => (x.email || "").toLowerCase() === email);
    if (u) return u;
    if (data.users.length < 200) return null;
  }
  return null;
}

// 간단한 시도 횟수 제한 (10분에 키당 15회, IP당 40회)
async function throttle(bucket: string, limit: number): Promise<boolean> {
  const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const { count } = await admin.from("auth_throttle").select("id", { count: "exact", head: true })
    .eq("bucket", bucket).gte("at", since);
  await admin.from("auth_throttle").insert({ bucket });
  return (count || 0) < limit;
}

async function callerEmp(req: Request) {
  const tok = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!tok || tok.startsWith("sb_")) return null;
  const { data, error } = await admin.auth.getUser(tok);
  if (error || !data?.user?.email) return null;
  const em = data.user.email.toLowerCase();
  const { data: emps } = await admin.from("emp").select("*").eq("status", "active");
  return (emps || []).find((e) => authEmailOf(e) === em) || null;
}

const pwOk = (pw: string) => pw.length >= 8 && /[A-Za-z]/.test(pw) && /[0-9]/.test(pw);

Deno.serve(async (req) => {
  const cors = corsFor(req);
  const J = (obj: unknown, status = 200) =>
    new Response(JSON.stringify(obj), { status, headers: { ...cors, "content-type": "application/json" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return J({ error: "method" }, 405);
  try {
    const body = await req.json();
    const action = String(body.action || "");
    const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "?";

    if (action === "resolve" || action === "migrate") {
      const key = String(body.key || "").trim().toLowerCase();
      if (!(await throttle("ip:" + ip, 40)) || !(await throttle(action + ":" + key, 15)))
        return J({ error: "로그인 시도가 너무 많습니다. 10분 뒤 다시 시도해 주세요." }, 429);
      const emp = await findEmp(key);
      if (!emp || emp.status === "inactive") return J({ error: "not_found" }, 404);
      const email = authEmailOf(emp);
      if (action === "resolve") return J({ email });

      // migrate: Auth 계정이 없을 때만, 서버에 남은 기존 비번과 같으면 계정 생성
      const pw = String(body.pw || "");
      if (await findAuthUser(email)) return J({ error: "already" }, 409);
      if (!emp.password || emp.password !== pw || pw.length < 6) return J({ error: "bad" }, 401);
      const { error: ce } = await admin.auth.admin.createUser({
        email, password: pw, email_confirm: true,
        app_metadata: { emp_id: emp.id },
        user_metadata: { emp_id: emp.id, name: emp.name, emp_no: emp.emp_no },
      });
      if (ce) return J({ error: ce.message }, 500);
      await admin.from("emp").update({ password: null }).eq("id", emp.id);
      return J({ email });
    }

    if (action === "reset_pw") {
      const me = await callerEmp(req);
      if (!me || !["superadmin", "admin"].includes(me.role)) return J({ error: "관리자만 할 수 있습니다" }, 403);
      const newPw = String(body.newPw || "");
      if (!pwOk(newPw)) return J({ error: "비밀번호는 8자 이상, 영문과 숫자를 섞어 주세요" }, 400);
      const { data: te } = await admin.from("emp").select("*").eq("id", String(body.targetEmpId || "")).maybeSingle();
      if (!te) return J({ error: "대상 직원 없음" }, 404);
      const email = authEmailOf(te);
      const u = await findAuthUser(email);
      const meta = { emp_id: te.id, name: te.name, emp_no: te.emp_no };
      if (u) {
        const { error } = await admin.auth.admin.updateUserById(u.id, { password: newPw, app_metadata: { emp_id: te.id }, user_metadata: meta });
        if (error) return J({ error: error.message }, 500);
      } else {
        const { error } = await admin.auth.admin.createUser({ email, password: newPw, email_confirm: true, app_metadata: { emp_id: te.id }, user_metadata: meta });
        if (error) return J({ error: error.message }, 500);
      }
      await admin.from("emp").update({ password: null, password_updated_at: new Date().toISOString() }).eq("id", te.id);
      return J({ ok: true });
    }

    return J({ error: "unknown action" }, 400);
  } catch (e) {
    return J({ error: String((e as Error)?.message || e) }, 500);
  }
});
