// 공산품(범용 상품)을 품목명·규격을 보고 나눈 카테고리를 DB에 반영한다.
// 실행: node scripts/categorize-general-products.mjs [--dry]
// - 카테고리는 '공산품' 분류의 하위 분류(product_categories.parent_id)로 만든다.
// - 이미 하위 분류로 옮겨진 품목(관리자가 고친 것 포함)은 건드리지 않는다. 다시 실행해도 안전하다.
// - 결과표: docs/GENERAL_PRODUCT_CATEGORIES.md
import fs from 'node:fs';
import { createClient } from '@supabase/supabase-js';
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split(/\r?\n/).filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^"|"$/g, '')]; }));
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const dry = process.argv.includes('--dry');
const ETC = '기타 공산품';
const MAP = {
  '식용유·기름': '00494 00164 1309 2040',
  '소스·장류': '00781 00736 1172 00691 00740 1771 2082 00617',
  '식초·맛술·조리술': '00303 01225 1478 1400 00147 00304 00046 2149 1350',
  '조미료·향신료·육수': '00189 1136 00513 00307 00004 00269 1519 1508 00170 1135 0330',
  '설탕·소금·물엿': '0304 00163 00176 00049 01226 1637 2115 00001 00875 1487 01090 0970 00175',
  '쌀·밀가루': '00108 0255',
  '면·떡·라이스페이퍼': '00072 1278 00110 00829 1270 00808 00807 00772 2103 00590',
  '냉동·간편식': '00421 1308 00112 1656 1554 2154 00117 00616 00618',
  '김치·채소·반찬': '0191 1366 0061 00071 1434',
  '음료·커피': '1280 00357 00404 1593 0445 00358',
  '일회용품·포장재': '00064 G-BAG 00193 G-WRAP 00172 0410 00173 G-CONTAINER 1511 1948',
  '휴지·타월·냅킨': '1349 G-TOWEL 1361 1436 00099',
  '세제·청소용품': '00178 1185 1155 1479 1463 0254 1484 1490 00730 00366',
  '장갑': 'G-GLOVE 2134 1841 1863 1821 2020',
  [ETC]: '00270 00624',
};
const must = ({ data, error }) => { if (error) throw error; return data; };
const byCode = new Map(Object.entries(MAP).flatMap(([cat, codes]) => codes.split(' ').map((c) => [c, cat])));

const products = must(await sb.from('products').select('id, ecount_item_code, name, spec, category_id, product_categories(name, parent_id)').eq('is_general', true).order('name'));
let parent = must(await sb.from('product_categories').select('id').eq('name', '공산품').limit(1))[0];
if (!parent && !dry) parent = must(await sb.from('product_categories').insert({ name: '공산품' }).select('id').single());
const kids = new Map(must(await sb.from('product_categories').select('id, name').eq('parent_id', parent.id)).map((c) => [c.name, c.id]));
for (const [i, name] of Object.keys(MAP).entries()) {
  if (kids.has(name) || dry) continue;
  kids.set(name, must(await sb.from('product_categories').insert({ name, parent_id: parent.id, sort_order: name === ETC ? 999 : (i + 1) * 10 }).select('id').single()).id);
}
const result = [];
for (const p of products) {
  if (p.product_categories?.parent_id === parent.id) { result.push({ ...p, cat: p.product_categories.name }); continue; }
  const cat = byCode.get(p.ecount_item_code) ?? ETC;
  if (!dry) must(await sb.from('products').update({ category_id: kids.get(cat) }).eq('id', p.id).select('id'));
  result.push({ ...p, cat, moved: true });
}
const order = Object.keys(MAP);
const groups = new Map();
for (const r of result) groups.set(r.cat, [...(groups.get(r.cat) ?? []), r]);
const cats = [...groups.keys()].sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
const esc = (s) => String(s ?? '').replace(/\|/g, '\\|');
const md = `# 공산품(범용 상품) 카테고리 분류표

품목명·규격을 보고 나눈 결과입니다(총 ${result.length}개). 관리자 화면 **상품관리 → 범용 상품**에서 품목을 골라 카테고리를 한꺼번에 바꾸거나, 상품 수정 화면에서 하나씩 바꿀 수 있습니다.
\`node scripts/categorize-general-products.mjs\` 를 다시 실행해도 이미 분류된 품목은 바꾸지 않습니다.

| 카테고리 | 품목 수 |
|---|---:|
${cats.map((c) => `| ${c} | ${groups.get(c).length} |`).join('\n')}

> 판단이 애매해 **${ETC}** 로 둔 품목: ${(groups.get(ETC) ?? []).map((r) => `${r.name}(${r.ecount_item_code})`).join(', ') || '없음'}

${cats.map((c) => `## ${c}\n\n| 품목코드 | 품목명 | 규격 |\n|---|---|---|\n${groups.get(c).map((r) => `| ${r.ecount_item_code ?? ''} | ${esc(r.name)} | ${esc(r.spec)} |`).join('\n')}`).join('\n\n')}
`;
if (!dry) fs.writeFileSync('docs/GENERAL_PRODUCT_CATEGORIES.md', md);
console.log(dry ? 'DRY' : '반영', '바뀐 품목', result.filter((r) => r.moved).length, '/', result.length);
for (const c of cats) console.log(c, groups.get(c).length);
console.log('목록에 없던 코드:', result.filter((r) => !byCode.has(r.ecount_item_code)).map((r) => r.name));
console.log('품목에 없는 코드:', [...byCode.keys()].filter((c) => !products.some((p) => p.ecount_item_code === c)));
