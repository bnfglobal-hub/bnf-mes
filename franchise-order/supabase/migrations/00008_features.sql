-- BNF ORDER 기능 확장 (2026-12-09)
-- 외상한도·선입금, 단가 등급, 시가·박스·세트·이력번호, 원가(경영지표), 협력사 포털, 브랜드 로고, 물류센터별 품목

-- ---------- 결제 방식 / 외상 한도 ----------
alter table stores add column if not exists payment_mode text not null default 'POSTPAID'
  check (payment_mode in ('POSTPAID','PREPAID'));
alter table stores add column if not exists credit_limit numeric(14,0);   -- 후불 외상 한도(null=무제한)

-- ---------- 단가 등급 ----------
create table if not exists price_grades (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  memo text,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create table if not exists price_grade_items (
  id uuid primary key default gen_random_uuid(),
  grade_id uuid not null references price_grades(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  price numeric(14,0) not null check (price >= 0),
  updated_at timestamptz not null default now(),
  unique (grade_id, product_id)
);
create index if not exists idx_pgi_product on price_grade_items(product_id);
alter table stores add column if not exists price_grade_id uuid references price_grades(id);

-- ---------- 협력사 ----------
create table if not exists suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  biz_no text,
  manager_name text,
  phone text,
  email text,
  memo text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table profiles add column if not exists supplier_id uuid references suppliers(id);
create index if not exists idx_profiles_supplier on profiles(supplier_id);
alter table profiles add constraint profiles_supplier_chk
  check ((role = 'supplier' and supplier_id is not null and store_id is null and brand_id is null)
      or (role <> 'supplier' and supplier_id is null)) not valid;
alter table profiles validate constraint profiles_supplier_chk;

-- ---------- 품목 확장 ----------
alter table products add column if not exists is_market_price boolean not null default false; -- 시가(출고 시 단가 확정)
alter table products add column if not exists cost_price numeric(14,0);                      -- 매입 원가(경영지표)
alter table products add column if not exists allow_box_order boolean not null default false;  -- 박스 단위 주문 허용(box_qty 필요)
alter table products add column if not exists is_set boolean not null default false;           -- 세트 품목
alter table products add column if not exists requires_trace_no boolean not null default false;-- 축산물 이력번호 필요
alter table products add column if not exists supplier_id uuid references suppliers(id);       -- 협력사 직송 품목
alter table products add column if not exists warehouse_id uuid references warehouses(id);     -- 담당 물류센터(3PL)
create index if not exists idx_products_supplier on products(supplier_id);

create table if not exists product_set_items (
  id uuid primary key default gen_random_uuid(),
  set_product_id uuid not null references products(id) on delete cascade,
  component_product_id uuid not null references products(id),
  qty int not null check (qty > 0),
  unique (set_product_id, component_product_id),
  check (set_product_id <> component_product_id)
);

-- ---------- 주문 품목 확장 ----------
alter table order_items add column if not exists trace_no text;                                  -- 축산물 이력번호
alter table order_items add column if not exists price_pending boolean not null default false;   -- 시가 단가 미확정
alter table order_items add column if not exists cost_price numeric(14,0);                       -- 주문 시점 원가 스냅샷
alter table order_items add column if not exists supplier_id uuid references suppliers(id);
alter table order_items add column if not exists supplier_shipped_at timestamptz;                -- 협력사 출고 확정
create index if not exists idx_order_items_supplier on order_items(supplier_id);

-- ---------- 브랜드 로고 ----------
alter table brands add column if not exists logo_url text;

-- ---------- RLS ----------
alter table price_grades enable row level security;
alter table price_grade_items enable row level security;
alter table suppliers enable row level security;
alter table product_set_items enable row level security;

create policy staff_all_price_grades on price_grades for all using (is_staff()) with check (is_staff());
create policy staff_all_price_grade_items on price_grade_items for all using (is_staff()) with check (is_staff());
create policy staff_all_suppliers on suppliers for all using (is_staff()) with check (is_staff());
create policy staff_all_product_set_items on product_set_items for all using (is_staff()) with check (is_staff());

create or replace function auth_supplier_id() returns uuid
language sql stable security definer set search_path = public as $$
  select supplier_id from profiles where id = auth.uid() and role = 'supplier' and is_active
$$;

-- 협력사는 자기 회사 정보만
create policy sup_suppliers_select on suppliers for select using (id = auth_supplier_id());

-- 협력사 주문 라인 — 자기 품목 라인만, 금액은 공급 단가/수량만 노출 (주문 합계·다른 품목은 안 보임)
create or replace function supplier_order_lines(p_from date, p_to date)
returns table (
  order_item_id uuid, order_id uuid, order_no text, ordered_at timestamptz, planned_ship_date date,
  order_status order_status, store_name text, ship_to jsonb,
  product_name text, spec text, qty int, shipped_qty int, unit_price numeric, supply_amount numeric,
  trace_no text, supplier_shipped_at timestamptz
)
language sql stable security definer set search_path = public as $$
  select oi.id, o.id, o.order_no, o.ordered_at, o.planned_ship_date, o.status, s.name, o.ship_to,
         oi.product_snapshot->>'name', oi.product_snapshot->>'spec', oi.qty, oi.shipped_qty, oi.unit_price, oi.supply_amount,
         oi.trace_no, oi.supplier_shipped_at
  from order_items oi
  join orders o on o.id = oi.order_id
  join stores s on s.id = o.store_id
  where auth_supplier_id() is not null
    and oi.supplier_id = auth_supplier_id()
    and o.status not in ('DRAFT','CANCELLED','REJECTED')
    and o.planned_ship_date between p_from and p_to
  order by o.planned_ship_date, o.order_no
$$;
revoke all on function supplier_order_lines(date, date) from public, anon;
grant execute on function supplier_order_lines(date, date) to authenticated;

-- 가맹점은 자기 브랜드 로고를 볼 수 있다(brands 는 기존 정책 유지, 로고 컬럼만 추가)
