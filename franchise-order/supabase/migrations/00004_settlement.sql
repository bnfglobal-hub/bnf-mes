-- =============================================================
-- 정산·미수금: 가맹점 입금 내역
-- - 청구액 = 출고(SHIPPED/PARTIALLY_SHIPPED/DELIVERED)된 주문의 total_amount (출고예정일 기준 월)
-- - 미수금 = 누적 청구액 − 누적 입금액
-- 실행: Supabase SQL Editor에 붙여넣기
-- =============================================================

create table if not exists store_payments (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references stores(id),
  paid_on date not null default current_date,
  amount numeric(14,0) not null check (amount <> 0),   -- 음수 = 환불/차감 조정
  method text not null default '계좌이체',              -- 계좌이체/현금/카드/상계 등
  memo text,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create index if not exists idx_store_payments_store on store_payments(store_id, paid_on);

alter table store_payments enable row level security;
drop policy if exists staff_all_store_payments on store_payments;
create policy staff_all_store_payments on store_payments for all using (is_staff()) with check (is_staff());
drop policy if exists fr_store_payments_select on store_payments;
create policy fr_store_payments_select on store_payments for select using (store_id = auth_store_id());
