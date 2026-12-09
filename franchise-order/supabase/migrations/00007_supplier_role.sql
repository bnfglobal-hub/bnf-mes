-- 협력사(공급사) 역할 추가 — enum 값은 사용하는 마이그레이션과 분리해야 한다.
alter type user_role add value if not exists 'supplier';
