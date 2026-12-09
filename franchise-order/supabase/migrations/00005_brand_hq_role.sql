-- =============================================================
-- 3개 포털 분리 (1/2): 프랜차이즈 본사(열람 전용) 역할 추가
--   - 가맹점(franchise_owner/staff): 자기 가맹점 데이터만
--   - 물류사(super_admin/hq_admin/warehouse): 전체 관리
--   - 프랜차이즈 본사(brand_hq): 자기 브랜드 가맹점의 거래내역 조회만 (쓰기 불가)
-- ENUM 값 추가는 같은 트랜잭션에서 바로 쓸 수 없어 00006과 분리한다.
-- =============================================================
alter type user_role add value if not exists 'brand_hq';
alter table profiles add column if not exists brand_id uuid references brands(id);
create index if not exists idx_profiles_brand on profiles(brand_id);
