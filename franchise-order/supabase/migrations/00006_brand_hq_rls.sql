-- =============================================================
-- 3개 포털 분리 (2/2): 프랜차이즈 본사 계정의 DB 접근 규칙(RLS)
-- 모든 정책은 SELECT 전용. brand_hq는 어떤 테이블에도 쓰기 정책이 없다.
-- =============================================================

-- 계정 정합성: 본사 계정은 브랜드 필수·가맹점 없음, 가맹점 계정은 브랜드 없음
alter table profiles add constraint profiles_scope_chk check (
  (role = 'brand_hq' and brand_id is not null and store_id is null)
  or (role <> 'brand_hq' and brand_id is null)
);

-- 현재 사용자가 브랜드 본사 계정이면 그 브랜드 id, 아니면 null
create or replace function auth_brand_id() returns uuid
language sql stable security definer set search_path = public as $$
  select brand_id from profiles where id = auth.uid() and role = 'brand_hq' and is_active
$$;

-- 가맹점이 현재 본사 계정의 브랜드 소속인지 (RLS 재귀 방지용 security definer)
create or replace function is_my_brand_store(p_store_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth_brand_id() is not null
     and exists (select 1 from stores s where s.id = p_store_id and s.brand_id = auth_brand_id())
$$;

create or replace function is_my_brand_order(p_order_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth_brand_id() is not null
     and exists (select 1 from orders o join stores s on s.id = o.store_id
                 where o.id = p_order_id and s.brand_id = auth_brand_id())
$$;

create policy bhq_stores_select on stores for select using (is_my_brand_store(id));
create policy bhq_orders_select on orders for select using (is_my_brand_store(store_id));
create policy bhq_order_items_select on order_items for select using (is_my_brand_order(order_id));
create policy bhq_osh_select on order_status_histories for select using (is_my_brand_order(order_id));
create policy bhq_shipments_select on shipments for select using (is_my_brand_order(order_id));
create policy bhq_claims_select on claims for select using (is_my_brand_store(store_id));
