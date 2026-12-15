-- =============================================================
-- 00009: 이카운트 3개월 판매이력 · 사업자번호 로그인 · 기존 거래품목만 노출
--        발주→이카운트 판매 자동입력(이중전표) · 시간별 거래명세서 일괄출력 · 출입문 비밀번호
-- 추가형(add) 마이그레이션 — 기존 테이블/컬럼/정책을 삭제하거나 바꾸지 않는다.
-- =============================================================

-- ---------- 1) 이카운트 판매 이력(전표 줄 단위) ----------
create table if not exists ecount_sales_history (
  id uuid primary key default gen_random_uuid(),
  slip_date date not null,
  slip_no text not null,                       -- 일자-번호 (예: 2026-12-10-31)
  line_no int not null,
  customer_code text,                          -- 이카운트 거래처코드(대부분 사업자번호)
  customer_name text not null,
  biz_no text,                                 -- 숫자 10자리
  store_id uuid references stores(id) on delete set null,
  item_name text not null,                     -- 이카운트 표기 그대로 "품목명 [규격]"
  item_code text,
  product_id uuid references products(id) on delete set null,
  qty numeric(14,3),
  unit_price numeric(14,2),                    -- 공급가 기준 단가(부가세 별도)
  supply_amount numeric(14,0),
  vat_amount numeric(14,0),
  imported_at timestamptz not null default now(),
  unique (slip_no, line_no)
);
create index if not exists idx_esh_store_product on ecount_sales_history(store_id, product_id, slip_date desc);
create index if not exists idx_esh_biz on ecount_sales_history(biz_no);
create index if not exists idx_esh_date on ecount_sales_history(slip_date);
alter table ecount_sales_history enable row level security;
create policy staff_all_ecount_sales_history on ecount_sales_history for all using (is_staff()) with check (is_staff());

-- ---------- 2) 로그인 ----------
alter table profiles add column if not exists must_change_password boolean not null default false;
update profiles p set must_change_password = true
  from auth.users u
 where u.id = p.id and (u.raw_user_meta_data->>'must_change_password') = 'true' and not p.must_change_password;

-- 본인 행 수정 정책(profiles_self_update)은 role 만 막고 있어, 로그인한 사람이 API 로 자기 store_id 를
-- 다른 매장으로 바꾸거나 비밀번호 변경 강제를 끌 수 있었다 → 관리자·서버가 아니면 권한 관련 칸을 못 바꾸게 한다.
create or replace function profiles_guard_scope() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not is_admin() then
    if new.role is distinct from old.role or new.store_id is distinct from old.store_id
       or new.brand_id is distinct from old.brand_id or new.supplier_id is distinct from old.supplier_id
       or new.is_active is distinct from old.is_active or new.username is distinct from old.username
       or new.must_change_password is distinct from old.must_change_password then
      raise exception '권한 관련 정보는 본인이 바꿀 수 없습니다.';
    end if;
  end if;
  return new;
end $$;
create trigger trg_profiles_guard_scope before update on profiles
  for each row execute function profiles_guard_scope();

-- 로그인 실패 제한 (서버 전용)
create table if not exists login_attempts (
  key text primary key,                        -- user:<아이디> / ip:<주소>
  fail_count int not null default 0,
  window_started_at timestamptz not null default now(),
  locked_until timestamptz
);
alter table login_attempts enable row level security;   -- 정책 없음 = 서버(service_role)만

create or replace function login_locked_until(p_keys text[]) returns timestamptz
language sql stable security definer set search_path = public as $$
  select max(locked_until) from login_attempts where key = any(p_keys) and locked_until > now()
$$;

create or replace function login_register_failure(p_key text, p_limit int, p_window_min int, p_lock_min int)
returns int language plpgsql security definer set search_path = public as $$
declare v_count int;
begin
  insert into login_attempts as a (key, fail_count, window_started_at) values (p_key, 1, now())
  on conflict (key) do update set
    fail_count = case when a.window_started_at < now() - make_interval(mins => p_window_min)
                        or (a.locked_until is not null and a.locked_until <= now())
                      then 1 else a.fail_count + 1 end,
    window_started_at = case when a.window_started_at < now() - make_interval(mins => p_window_min)
                               or (a.locked_until is not null and a.locked_until <= now())
                             then now() else a.window_started_at end,
    locked_until = case when a.locked_until is not null and a.locked_until <= now() then null else a.locked_until end
  returning fail_count into v_count;
  if v_count >= p_limit then
    update login_attempts set locked_until = now() + make_interval(mins => p_lock_min)
     where key = p_key and locked_until is null;
  end if;
  return v_count;
end $$;
revoke all on function login_locked_until(text[]) from public, anon, authenticated;
revoke all on function login_register_failure(text, int, int, int) from public, anon, authenticated;
grant execute on function login_locked_until(text[]) to service_role;
grant execute on function login_register_failure(text, int, int, int) to service_role;

-- ---------- 3) 매장·브랜드 설정 ----------
alter table stores add column if not exists statement_type text not null default 'PRICED'
  check (statement_type in ('PRICED','QTY_ONLY'));                 -- 단가 있음 / 단가 없음(수량만, 이중전표)
alter table stores add column if not exists allow_general_products boolean not null default false; -- 범용 상품 노출 허용
alter table brands add column if not exists ecount_hq_customer_code text;  -- 이중전표: 프랜차이즈 본사 이카운트 거래처코드
alter table brands add column if not exists hq_name text;
alter table brands add column if not exists hq_biz_no text;
alter table brands add column if not exists hq_ceo_name text;
alter table brands add column if not exists hq_address text;
alter table orders add column if not exists statement_type text check (statement_type in ('PRICED','QTY_ONLY')); -- 발주 시점 스냅샷

-- ---------- 4) 출입문 비밀번호 ----------
-- addresses 는 가맹점 본인·물류 직원만 볼 수 있다(프랜차이즈 본사 정책 없음).
alter table addresses add column if not exists door_password text;
alter table orders add column if not exists address_id uuid references addresses(id) on delete set null;
-- 매장 기본 배송지의 출입문 비밀번호: stores 는 프랜차이즈 본사도 조회할 수 있으므로 별도 테이블에 둔다.
create table if not exists store_private (
  store_id uuid primary key references stores(id) on delete cascade,
  door_password text,
  updated_at timestamptz not null default now()
);
alter table store_private enable row level security;
create policy staff_all_store_private on store_private for all using (is_staff()) with check (is_staff());
create policy fr_store_private_select on store_private for select using (store_id = auth_store_id());

-- ---------- 5) 이카운트 판매 자동입력 큐 ----------
alter table ecount_sync_jobs add column if not exists voucher_kind text
  check (voucher_kind in ('SINGLE','HQ_PRICED','STORE_QTY'));      -- 단일 / 이중전표①본사 단가 / ②가맹점 수량만
alter table ecount_sync_jobs add column if not exists customer_code text;
alter table ecount_sync_jobs add column if not exists claimed_at timestamptz;

-- 서버 인스턴스가 여러 개여도 로그인 10분 1회·전표 10초 1건을 지키기 위한 공용 상태 (서버 전용)
create table if not exists ecount_runtime (
  key text primary key,
  session_id text,
  zone_base text,
  session_issued_at timestamptz,
  last_login_at timestamptz,
  last_save_at timestamptz
);
alter table ecount_runtime enable row level security;   -- 정책 없음 = 서버만

-- 로그인 자리 잡기: 0 = 지금 로그인해도 됨(자리 확보), 양수 = 남은 초
create or replace function ecount_claim_login(p_key text, p_cooldown_sec int) returns int
language plpgsql security definer set search_path = public as $$
declare v_last timestamptz; v_left int;
begin
  insert into ecount_runtime(key) values (p_key) on conflict do nothing;
  select last_login_at into v_last from ecount_runtime where key = p_key for update;
  if v_last is not null then
    v_left := ceil(extract(epoch from (v_last + make_interval(secs => p_cooldown_sec) - clock_timestamp())));
    if v_left > 0 then return v_left; end if;
  end if;
  update ecount_runtime set last_login_at = clock_timestamp(), session_id = null where key = p_key;
  return 0;
end $$;

-- 전표 저장 자리 잡기: 기다려야 하는 밀리초를 돌려주고 그 시각을 예약한다
create or replace function ecount_claim_save(p_key text, p_interval_ms int) returns int
language plpgsql security definer set search_path = public as $$
declare v_last timestamptz; v_at timestamptz;
begin
  insert into ecount_runtime(key) values (p_key) on conflict do nothing;
  select last_save_at into v_last from ecount_runtime where key = p_key for update;
  v_at := greatest(clock_timestamp(), coalesce(v_last + make_interval(secs => p_interval_ms / 1000.0), clock_timestamp()));
  update ecount_runtime set last_save_at = v_at where key = p_key;
  return greatest(0, ceil(extract(epoch from (v_at - clock_timestamp())) * 1000))::int;
end $$;
revoke all on function ecount_claim_login(text, int) from public, anon, authenticated;
revoke all on function ecount_claim_save(text, int) from public, anon, authenticated;
grant execute on function ecount_claim_login(text, int) to service_role;
grant execute on function ecount_claim_save(text, int) to service_role;

-- ---------- 6) 시간별 거래명세서 일괄 출력 ----------
create table if not exists statement_print_times (
  id uuid primary key default gen_random_uuid(),
  print_time time not null unique,             -- 한국시간
  is_active boolean not null default true,
  active_from timestamptz not null default now(),  -- 켠 시각 이후의 회차부터 만든다
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create table if not exists statement_batches (
  id uuid primary key default gen_random_uuid(),
  batch_date date not null,
  slot_time time,                              -- null = 관리자가 바로 묶은 회차
  cutoff_at timestamptz not null,
  status text not null default 'READY' check (status in ('READY','PRINTED','EMPTY')),
  order_count int not null default 0,
  print_claimed_at timestamptz,
  printed_at timestamptz,
  printed_by uuid references profiles(id),
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create unique index if not exists idx_statement_batch_slot on statement_batches(batch_date, slot_time) where slot_time is not null;
create index if not exists idx_statement_batch_status on statement_batches(status, cutoff_at);
create table if not exists statement_batch_orders (
  order_id uuid primary key references orders(id) on delete cascade,   -- 주문은 한 회차에만
  batch_id uuid not null references statement_batches(id) on delete cascade
);
create index if not exists idx_sbo_batch on statement_batch_orders(batch_id);
alter table statement_print_times enable row level security;
alter table statement_batches enable row level security;
alter table statement_batch_orders enable row level security;
create policy staff_all_statement_print_times on statement_print_times for all using (is_staff()) with check (is_staff());
create policy staff_all_statement_batches on statement_batches for all using (is_staff()) with check (is_staff());
create policy staff_all_statement_batch_orders on statement_batch_orders for all using (is_staff()) with check (is_staff());

-- 회차 만들기(중복 실행 안전): 마감 시각까지 들어왔고 아직 묶이지 않은 발주를 한 회차로 묶는다
create or replace function create_statement_batch(p_date date, p_slot time, p_cutoff timestamptz, p_actor uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_count int;
begin
  perform pg_advisory_xact_lock(hashtext('statement_batch'));
  insert into statement_batches(batch_date, slot_time, cutoff_at, created_by) values (p_date, p_slot, p_cutoff, p_actor)
  on conflict (batch_date, slot_time) where slot_time is not null do nothing
  returning id into v_id;
  if v_id is null then return null; end if;
  insert into statement_batch_orders(order_id, batch_id)
  select o.id, v_id from orders o
   where o.ordered_at <= p_cutoff and o.ordered_at > p_cutoff - interval '14 days'
     and o.status not in ('DRAFT','CANCELLED','REJECTED','CANCEL_REQUESTED')
     and not exists (select 1 from statement_batch_orders b where b.order_id = o.id);
  get diagnostics v_count = row_count;
  if v_count = 0 and p_slot is null then
    delete from statement_batches where id = v_id;   -- 바로 묶기인데 대상이 없으면 회차를 남기지 않는다
    return null;
  end if;
  update statement_batches set order_count = v_count, status = case when v_count = 0 then 'EMPTY' else 'READY' end where id = v_id;
  return v_id;
end $$;
revoke all on function create_statement_batch(date, time, timestamptz, uuid) from public, anon, authenticated;
grant execute on function create_statement_batch(date, time, timestamptz, uuid) to service_role;

-- ---------- 7) 노출 규칙: 기존 거래품목만 ----------
-- 노출 = (매장 연결 품목 ∪ 이카운트 판매이력 ∪ 앱 과거 주문 ∪ [매장이 허용된 경우] 범용 상품)
--        − 관리자가 숨긴 품목 − 다른 브랜드 전용 품목
create or replace function store_visible_products(p_store uuid)
returns table (product_id uuid, source text, last_dealt date, deal_count int)
language sql stable security definer set search_path = public as $$
  with st as (select id, brand_id, allow_general_products from stores where id = p_store),
  hist as (
    select h.product_id, max(h.slip_date) as last_dealt, count(distinct h.slip_no)::int as n
      from ecount_sales_history h where h.store_id = p_store and h.product_id is not null and coalesce(h.qty, 0) > 0
     group by h.product_id
  ),
  past as (
    select oi.product_id, max((o.ordered_at at time zone 'Asia/Seoul')::date) as last_dealt, count(distinct o.id)::int as n
      from orders o join order_items oi on oi.order_id = o.id
     where o.store_id = p_store and o.status not in ('DRAFT','CANCELLED','REJECTED','CANCEL_REQUESTED')
     group by oi.product_id
  )
  select p.id,
         case when h.product_id is not null or pa.product_id is not null then 'HISTORY'
              when sp.id is not null then 'LINKED' else 'GENERAL' end,
         greatest(h.last_dealt, pa.last_dealt),
         coalesce(h.n, 0) + coalesce(pa.n, 0)
    from st
    join products p on p.is_active and not p.is_discontinued
                   and (p.brand_id is null or p.brand_id = st.brand_id)
    left join store_products sp on sp.store_id = st.id and sp.product_id = p.id
    left join hist h on h.product_id = p.id
    left join past pa on pa.product_id = p.id
   where coalesce(sp.is_visible, true)
     and (sp.id is not null or h.product_id is not null or pa.product_id is not null
          or (st.allow_general_products and p.is_general))
$$;
revoke all on function store_visible_products(uuid) from public, anon, authenticated;
grant execute on function store_visible_products(uuid) to service_role;

create or replace function auth_can_see_product(p_product uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from store_visible_products(auth_store_id()) v where v.product_id = p_product)
$$;

create or replace function auth_store_qty_only() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select s.statement_type = 'QTY_ONLY' from stores s where s.id = auth_store_id()), false)
$$;

-- 가맹점 화면은 서버(service_role)가 위 규칙으로 걸러 내려준다.
-- 로그인 토큰으로 DB API 를 직접 불러도 다른 품목·단가가 나오지 않게 제한 정책을 덧붙인다(기존 정책과 AND).
create policy lock_products_select on products as restrictive for select
  using (is_staff() or (auth_can_see_product(id) and not auth_store_qty_only()));
create policy lock_store_products_select on store_products as restrictive for select
  using (is_staff() or not auth_store_qty_only());
create policy lock_store_prices_select on store_prices as restrictive for select
  using (is_staff() or not auth_store_qty_only());
create policy lock_inventory_select on inventory_snapshots as restrictive for select
  using (is_staff() or auth_can_see_product(product_id));
create policy lock_cart_items_insert on cart_items as restrictive for insert
  with check (is_staff() or auth_can_see_product(product_id));
create policy lock_cart_items_update on cart_items as restrictive for update
  using (true) with check (is_staff() or auth_can_see_product(product_id));
-- 수량만 거래하는 매장은 주문 금액도 DB API 로 볼 수 없다 (프랜차이즈 본사·물류 직원은 그대로)
create policy lock_orders_select on orders as restrictive for select
  using (is_staff() or auth_brand_id() is not null or not auth_store_qty_only());
create policy lock_order_items_select on order_items as restrictive for select
  using (is_staff() or auth_brand_id() is not null or not auth_store_qty_only());
