# -*- coding: utf-8 -*-
"""
이카운트 본사(171542) 판매현황 '라인별' 내역을 기간 조각으로 읽어 JSON으로 저장한다. (조회 전용 - 전표 입력·수정 없음)

이카운트 Open API에는 판매 조회가 없어(입력만 제공) 웹 화면을 읽는다. 로그인·화면 조작 함수는
문서/bnf-ecount-web 의 기존 수집기 것을 빌려 쓴다(로그인 정보도 그 폴더의 config-hq.json, 이 저장소에는 없음).

실행: python scripts/ecount_sales_collect.py [시작일 YYYY-MM-DD] [끝일 YYYY-MM-DD] [--force]
      날짜를 생략하면 오늘까지 최근 3개월. 이미 받은 조각은 건너뛴다(최근 7일이 걸친 조각은 항상 다시 받음).
결과: data/ecount-sales/<시작>_<끝>.json  (거래처 정보가 있어 커밋 금지 폴더)
다음 단계: npm run ecount:sales:import
"""
import datetime, json, os, re, sys

TOOLS = os.environ.get('BNF_ECOUNT_WEB_DIR') or os.path.join(os.path.expanduser('~'), 'Documents', 'bnf-ecount-web')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'data', 'ecount-sales')
ARGV, FORCE = [a for a in sys.argv[1:] if not a.startswith('--')], '--force' in sys.argv
sys.argv = [sys.argv[0]]                       # 빌려 쓰는 모듈이 명령행 인자를 해석하지 않게
sys.path.insert(0, TOOLS)
from ec_hq_customer_items import PROFILE, grab_all, login, num       # noqa: E402
from ec_hq_sync import open_menu_fresh                                # noqa: E402
from ec_slips import _wait_form                                       # noqa: E402
from ec_sync import set_year_direct, set_month, set_day, click_search, get_main  # noqa: E402
from playwright.sync_api import sync_playwright                       # noqa: E402

STEP_DAYS = 4
WANT = {'date': r'^일자', 'item': r'^품목명', 'qty': r'^수량', 'priceVat': r'^단가', 'supply': r'^공급가액', 'vat': r'^부가세', 'total': r'^합계', 'cust': r'^거래처명'}


def months_ago(d, n):
    y, m = d.year, d.month - n
    while m < 1:
        y, m = y - 1, m + 12
    for day in range(d.day, 0, -1):
        try:
            return datetime.date(y, m, day)
        except ValueError:
            continue


def chunks(a, b):
    """고정된 기준일로 조각을 나눠 다시 실행해도 같은 조각이 되게 한다. 달을 넘기지 않는다."""
    out, cur = [], a
    while cur <= b:
        nxt = (cur.replace(day=1) + datetime.timedelta(days=32)).replace(day=1)
        block = cur.replace(day=((cur.day - 1) // STEP_DAYS) * STEP_DAYS + 1)
        end = min(block + datetime.timedelta(days=STEP_DAYS - 1), nxt - datetime.timedelta(days=1), b)
        out.append((cur, end))
        cur = end + datetime.timedelta(days=1)
    return out


def query(pg, a, b):
    if not open_menu_fresh(pg, '판매현황'):
        raise RuntimeError('판매현황 화면 열기 실패')
    fr = _wait_form(pg)
    for idx, d in ((1, a), (3, b)):
        if not set_year_direct(pg, fr, idx, d.year): raise RuntimeError('연도 설정 실패')
        if not set_month(pg, fr, idx + 1, '%02d' % d.month): raise RuntimeError('월 설정 실패')
        set_day(fr, 0 if idx == 1 else 1, '%02d' % d.day)
    pg.wait_for_timeout(500)
    if not click_search(fr):
        raise RuntimeError('검색 버튼 클릭 실패')
    exp = '%s~%s' % (a.strftime('%Y/%m/%d'), b.strftime('%Y/%m/%d'))
    head = rows = None
    for _ in range(4):
        pg.wait_for_timeout(5000)
        fr = get_main(pg)
        head, rows, period = grab_all(pg, fr)
        if period and period != exp:
            raise RuntimeError('조회기간 불일치: 화면=%s 기대=%s' % (period, exp))
        if rows and any(str(r[0]).replace(' ', '') == '총합계' for r in rows):
            break
    ix = {}
    for k, pat in WANT.items():
        hit = [i for i, h in enumerate(head or []) if re.search(pat, h.replace(' ', ''))]
        if not hit:
            if not rows:
                return []
            raise RuntimeError('머리글에 %s 열이 없음: %s' % (k, head))
        ix[k] = hit[0]
    lines, total, seq = [], None, {}
    for c in rows:
        first = str(c[0]).replace(' ', '')
        if first == '총합계':
            total = c
            continue
        m = re.match(r'^(20\d\d)/(\d\d)/(\d\d)-(\d+)$', first)
        if not m or len(c) < len(head):
            continue
        slip = '%s-%s-%s-%s' % m.groups()
        seq[slip] = seq.get(slip, 0) + 1
        lines.append({'date': slip[:10], 'slipNo': slip, 'line': seq[slip], 'cust': c[ix['cust']].strip(), 'item': c[ix['item']].strip(),
                      'qty': num(c[ix['qty']]), 'priceVat': num(c[ix['priceVat']]), 'supply': num(c[ix['supply']]), 'vat': num(c[ix['vat']])})
    # 화면 총합계와 대조 - 스크롤 누락을 저장하지 않기 위한 검사
    if lines and total is None:
        raise RuntimeError('총합계 줄을 찾지 못함')
    if total is not None:
        want_qty, want_supply = num(total[1]), num(total[3])
        got_qty, got_supply = sum(x['qty'] for x in lines), sum(x['supply'] for x in lines)
        if abs(want_qty - got_qty) > 0.5 or abs(want_supply - got_supply) > 1:
            raise RuntimeError('합계 불일치: 수량 %s/%s 공급가 %s/%s' % (got_qty, want_qty, got_supply, want_supply))
    return lines


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    today = datetime.date.today()
    b = datetime.date.fromisoformat(ARGV[1]) if len(ARGV) > 1 else today
    a = datetime.date.fromisoformat(ARGV[0]) if ARGV else months_ago(today, 3)
    os.makedirs(OUT, exist_ok=True)
    todo = []
    for s, e in chunks(a, b):
        path = os.path.join(OUT, '%s_%s.json' % (s, e))
        if FORCE or not os.path.exists(path) or e >= today - datetime.timedelta(days=7):
            todo.append((s, e, path))
    print('기간 %s ~ %s, 조회할 조각 %d개' % (a, b, len(todo)), flush=True)
    fails = []
    with sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(PROFILE, headless=True, ignore_https_errors=True,
                                                   viewport={'width': 1700, 'height': 950}, locale='ko-KR')
        try:
            pg = ctx.pages[0] if ctx.pages else ctx.new_page()
            pg.set_default_timeout(30000)
            pg.on('dialog', lambda d: d.accept())
            login(pg)
            for s, e, path in todo:
                for attempt in (1, 2, 3):
                    try:
                        lines = query(pg, s, e)
                        with open(path + '.tmp', 'w', encoding='utf-8') as f:
                            json.dump({'from': str(s), 'to': str(e), 'lines': lines}, f, ensure_ascii=False)
                        os.replace(path + '.tmp', path)
                        print('%s ~ %s: %d줄' % (s, e, len(lines)), flush=True)
                        break
                    except Exception as ex:
                        print('%s ~ %s 시도 %d 실패: %s' % (s, e, attempt, str(ex)[:200]), flush=True)
                else:
                    fails.append('%s~%s' % (s, e))
        finally:
            ctx.close()
    print('완료. 실패 조각: %s' % (', '.join(fails) or '없음'), flush=True)
    sys.exit(1 if fails else 0)


if __name__ == '__main__':
    main()
