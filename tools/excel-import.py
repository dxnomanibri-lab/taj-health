#!/usr/bin/env python3
"""
تحويل ملفات Excel القديمة (نظام المحل السابق) إلى ملف «بيانات أولية» يستورد في النظام الجديد.

الاستخدام:
    python3 tools/excel-import.py "مجلد ملفات الإكسل" -o initial-data.json

يتعرف تلقائياً على الملفات حسب أسماء الأوراق:
  - قائمة جرد المبالغ اليومية      ← جرد المبالغ اليومية (DXN)
  - نظام الموظف (جرد الحجامة، جرد محل الأعشاب، المصروفات، السحب من الصندوق)
  - نظام محل الأعشاب (قائمة المنتجات، المبيعات، حالات الحجامة، المنتهية، الحضور)
  - تفريغ فواتير الشراء (Q1..Q4)
ثم من النظام: الإعدادات ← النسخ الاحتياطي ← «استعادة / استيراد ملف».

ملاحظة خصوصية: الملف الناتج يحتوي بيانات حقيقية — لا ترفعه إلى GitHub.
"""
import argparse, datetime as dt, json, os, re, sys, time, uuid, warnings

warnings.filterwarnings('ignore')
try:
    import openpyxl
except ImportError:
    sys.exit('ثبّت المكتبة أولاً:  pip install openpyxl')

SHIFTS = {'s1': (9 * 60, 13 * 60), 's2': (16 * 60, 21 * 60 + 30)}
NOW_MS = int(time.time() * 1000)
report = []


def uid(prefix):
    return prefix + ':' + uuid.uuid4().hex[:16]


def num(v):
    if v is None or v == '':
        return None
    if isinstance(v, (int, float)):
        return round(float(v), 3) if isinstance(v, float) else v
    s = str(v).strip().translate(str.maketrans('٠١٢٣٤٥٦٧٨٩٫', '0123456789.'))
    try:
        return round(float(s), 3)
    except ValueError:
        return None


def text(v):
    if v is None:
        return None
    s = re.sub(r'\s+', ' ', str(v)).strip()
    return s or None


def as_date(v):
    if isinstance(v, dt.datetime):
        return v.date().isoformat()
    if isinstance(v, dt.date):
        return v.isoformat()
    return None


def as_time(v, shift, edge):
    """يحول وقت 12 ساعة بدون ص/م إلى 24 ساعة حسب الفترة (الصباحية/المسائية)."""
    if v is None or v == '':
        return None
    if isinstance(v, dt.datetime):
        v = v.time()
    if isinstance(v, dt.timedelta):
        m = int(v.total_seconds() // 60) % (24 * 60)
    elif isinstance(v, dt.time):
        m = v.hour * 60 + v.minute
    elif isinstance(v, (int, float)):
        m = int(round((float(v) % 1) * 24 * 60))
    else:
        mm = re.match(r'(\d{1,2})[:.](\d{2})', str(v))
        if not mm:
            return None
        m = int(mm.group(1)) * 60 + int(mm.group(2))
    start, end = SHIFTS[shift]
    target = start if edge == 'in' else end
    # نختار بين الصباح والمساء الأقرب لوقت الفترة
    cands = [m % (12 * 60), m % (12 * 60) + 12 * 60]
    m = min(cands, key=lambda x: abs(x - target))
    return '%02d:%02d' % (m // 60, m % 60)


def rec(c, id_, d):
    d = {k: v for k, v in d.items() if v is not None and v != ''}
    return {'id': id_, 'c': c, 'd': d}


def sheet_rows(ws):
    return [list(r) for r in ws.iter_rows(values_only=True)]


def find_header(rows, *labels):
    """يبحث عن صف العناوين ويعيد (رقم الصف، {العنوان: رقم العمود})"""
    for i, r in enumerate(rows):
        cells = {text(v): j for j, v in enumerate(r) if text(v)}
        if all(any(l in k for k in cells) for l in labels):
            return i, {k: j for k, j in cells.items()}
    return None, {}


def col(hdr, label):
    for k, j in hdr.items():
        if label in k:
            return j
    return None


def get(r, j):
    return r[j] if j is not None and j < len(r) else None


# ---------------------------------------------------------------- محولات
def cash_sheet(ws, year, month):
    rows = sheet_rows(ws)
    out = []
    i, hdr = find_header(rows, 'التاريخ', 'الكاش')
    if i is None:
        return out
    cd = col(hdr, 'التاريخ')
    cv = col(hdr, 'VISA')
    ct = col(hdr, 'التحويل')
    cn = col(hdr, 'ملاحظة')
    cash_col = col(hdr, 'الكاش')
    for r in rows[i + 2:]:
        day = num(get(r, cd))
        if not day or not (1 <= day <= 31):
            continue
        date = '%04d-%02d-%02d' % (year, month, int(day))
        d = {'date': date, 'cash_before': num(get(r, cash_col)), 'cash_after': num(get(r, cash_col + 1)), 'visa': num(get(r, cv)), 'transfer': num(get(r, ct)), 'note': text(get(r, cn))}
        if any(d[k] is not None for k in ('cash_before', 'cash_after', 'visa', 'transfer', 'note')):
            out.append(rec('dxn.cash', 'dxn.cash:' + date, d))
    report.append('جرد المبالغ اليومية: %d يوم' % len(out))
    return out


def daily_sheet(ws, mod, fields):
    """جدول يومي: fields = {key: عنوان العمود}"""
    rows = sheet_rows(ws)
    i, hdr = find_header(rows, 'التاريخ')
    if i is None:
        return []
    cd = col(hdr, 'التاريخ')
    out = []
    seen = set()
    for r in rows[i + 1:]:
        date = as_date(get(r, cd))
        if not date or date in seen:
            continue
        d = {'date': date}
        for k, (label, kind) in fields.items():
            v = get(r, col(hdr, label))
            d[k] = text(v) if kind == 'text' else num(v)
        if any(d[k] is not None for k in fields):
            seen.add(date)
            out.append(rec(mod, mod + ':' + date, d))
    report.append('%s: %d يوم' % (mod, len(out)))
    return out


def list_sheet(ws, mod, fields):
    rows = sheet_rows(ws)
    i, hdr = find_header(rows, 'التاريخ')
    if i is None:
        return []
    cd = col(hdr, 'التاريخ')
    out = []
    for r in rows[i + 1:]:
        date = as_date(get(r, cd))
        if not date:
            continue
        d = {'date': date, '_ts': NOW_MS}
        for k, (label, kind) in fields.items():
            v = get(r, col(hdr, label))
            d[k] = text(v) if kind == 'text' else num(v)
        if d.get('amount'):
            out.append(rec(mod, uid(mod), d))
    report.append('%s: %d قيد' % (mod, len(out)))
    return out


def products_sheet(ws):
    rows = sheet_rows(ws)
    i, hdr = find_header(rows, 'اسم المنتج')
    if i is None:
        return []
    cn, cq, cp, ce, cb = col(hdr, 'اسم المنتج'), col(hdr, 'العدد'), col(hdr, 'السعر'), col(hdr, 'الانتهاء'), col(hdr, 'سعر الشراء')
    out = []
    for r in rows[i + 1:]:
        name = text(get(r, cn))
        if not name:
            continue
        exp = get(r, ce)
        expiry, note = None, None
        if isinstance(exp, (dt.datetime, dt.date)):
            expiry = '%04d-%02d' % (exp.year, exp.month)
        elif text(exp):
            m = re.match(r'^(\d{1,2})\s*/\s*(\d{4})$', text(exp))
            if m and 1 <= int(m.group(1)) <= 12 and 2000 <= int(m.group(2)) <= 2100:
                expiry = '%s-%02d' % (m.group(2), int(m.group(1)))
            else:
                note = 'تاريخ الانتهاء في ملف الإكسل غير صحيح: ' + text(exp)
        d = {'name': name, 'qty': num(get(r, cq)) or 0, 'price': num(get(r, cp)), 'expiry': expiry, 'buy_price': num(get(r, cb)), 'qtyAt': NOW_MS, 'note': note}
        out.append(rec('herbs.products', uid('herbs.products'), d))
        if note:
            report.append('  ⚠️ ' + name + ': ' + note)
    report.append('قائمة المنتجات: %d منتج' % len(out))
    return out


def sales_sheet(ws):
    rows = sheet_rows(ws)
    i, hdr = find_header(rows, 'التاريخ', 'الصنف')
    if i is None:
        return []
    cd, ci, cq, ca, cn = col(hdr, 'التاريخ'), col(hdr, 'الصنف'), col(hdr, 'العدد'), col(hdr, 'المبلغ'), col(hdr, 'ملاحظات')
    out = []
    last = None
    for r in rows[i + 1:]:
        date = as_date(get(r, cd))
        names = [x.strip() for x in re.split(r'[,،]', text(get(r, ci)) or '') if x.strip()]
        qraw = text(get(r, cq)) or ''
        qs = [num(x) for x in re.split(r'[,،]', qraw) if x.strip()]
        if len(qs) < len(names) and re.fullmatch(r'[\d\s.,،]+', qraw):
            qs = [num(x) for x in re.split(r'[,،.]', qraw) if x.strip()]  # «3.1» تعني 3 و 1
        items = [{'name': n, 'qty': (qs[k] if k < len(qs) and qs[k] else 1)} for k, n in enumerate(names)]
        if not date:
            if last and items and not text(get(r, cd)):  # تكملة أصناف اليوم السابق
                last['d']['items'] = last['d'].get('items', []) + items
            continue
        amount = num(get(r, ca))
        if not amount and not items:
            continue
        d = {'date': date, 'items': items or None, 'amount': amount, 'note': text(get(r, cn)), '_ts': NOW_MS, 'src': 'excel'}
        last = rec('herbs.sales', uid('herbs.sales'), d)
        out.append(last)
    report.append('مبيعات الأعشاب: %d يوم بيع (المجموع %.3f ر.ع)' % (len(out), sum(x['d'].get('amount') or 0 for x in out)))
    return out


def attendance_sheet(ws, emp, shop):
    rows = sheet_rows(ws)
    i, hdr = find_header(rows, 'التاريخ', 'من')
    if i is None:
        return []
    cd = col(hdr, 'التاريخ')
    out = []
    for r in rows[i + 1:]:
        date = as_date(get(r, cd))
        if not date:
            continue
        v = [get(r, cd + k) for k in (1, 2, 3, 4)]
        d = {'emp': emp, 'date': date, 'shop': shop,
             's1_in': as_time(v[0], 's1', 'in'), 's1_out': as_time(v[1], 's1', 'out'),
             's2_in': as_time(v[2], 's2', 'in'), 's2_out': as_time(v[3], 's2', 'out')}
        if any(d[k] for k in ('s1_in', 's1_out', 's2_in', 's2_out')):
            out.append(rec('att.days', 'att.days:%s:%s' % (emp, date), d))
    report.append('حضور %s: %d يوم' % (emp, len(out)))
    return out


def hours_sheet(ws, emp, year, month):
    rows = sheet_rows(ws)
    out = []
    for r in rows[2:]:
        day = num(get(r, 0))
        if not day or not (1 <= day <= 31):
            continue
        date = '%04d-%02d-%02d' % (year, month, int(day))
        d = {'emp': emp, 'date': date, 'shop': 'dxn',
             's1_in': as_time(get(r, 2), 's1', 'in'), 's1_out': as_time(get(r, 3), 's1', 'out'),
             's2_in': as_time(get(r, 4), 's2', 'in'), 's2_out': as_time(get(r, 5), 's2', 'out')}
        if any(d[k] for k in ('s1_in', 's1_out', 's2_in', 's2_out')):
            out.append(rec('att.days', 'att.days:%s:%s' % (emp, date), d))
    return out


def invoices(wb):
    out = []
    for ws in wb.worksheets:
        rows = sheet_rows(ws)
        i, hdr = find_header(rows, 'Date', 'SV')
        if i is None:
            continue
        cd, cs, cn, ca = col(hdr, 'Date'), col(hdr, 'SV'), col(hdr, 'Net'), col(hdr, 'Amount')
        n = 0
        for r in rows[i + 1:]:
            date = as_date(get(r, cd))
            if not date:
                continue
            d = {'date': date, 'sv': num(get(r, cs)), 'net': num(get(r, cn)), 'amount': num(get(r, ca)), '_ts': NOW_MS}
            out.append(rec('mgr.invoices', uid('mgr.invoices'), d))
            n += 1
        report.append('فواتير الشراء %s: %d فاتورة' % (ws.title, n))
    return out


# ---------------------------------------------------------------- التشغيل
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('folder')
    ap.add_argument('-o', '--out', default='initial-data.json')
    ap.add_argument('--year', type=int, default=None)
    ap.add_argument('--month', type=int, default=None)
    ap.add_argument('--users', default='', help='ملف JSON: {"اسم مجلد/موظف": {"username":..., "name":..., "ws":[...], "shop":...}}')
    a = ap.parse_args()

    files = []
    for root, _, names in os.walk(a.folder):
        for n in names:
            if n.lower().endswith('.xlsx') and not n.startswith('~$'):
                files.append(os.path.join(root, n))
    records, users, hours = [], [], []
    users_map = json.load(open(a.users, encoding='utf8')) if a.users else {}
    year, month = a.year, a.month
    for f in sorted(files):
        m = re.search(r'(20\d\d)-(\d{1,2})', os.path.basename(f))
        if m and not year:
            year, month = int(m.group(1)), int(m.group(2))
    for f in sorted(files):
        wb = openpyxl.load_workbook(f, read_only=True, data_only=True)
        titles = [ws.title.strip() for ws in wb.worksheets]
        base = os.path.basename(f)
        if any('Q1' == t or 'Q2' == t for t in titles):
            records += invoices(wb)
        elif 'قائمة المنتجات' in titles:
            for ws in wb.worksheets:
                t = ws.title.strip()
                if t == 'قائمة المنتجات':
                    records += products_sheet(ws)
                elif t.startswith('مبيعات'):
                    records += sales_sheet(ws)
                elif t == 'حالات الحجامة':
                    records += daily_sheet(ws, 'herbs.cupping', {'cases': ('عدد الحالات', 'n'), 'amount': ('المبلغ', 'n'), 'note': ('الملاحظات', 'text')})
                elif t.startswith('المنتجات المنتهية'):
                    rows = list_sheet(ws, 'herbs.expired', {'product': ('المنتج', 'text'), 'price': ('سعره', 'n'), 'note': ('ملاحظات', 'text')})
                    for x in rows:
                        x['d']['amount'] = None
                    records += rows
                elif t == 'الحضور':
                    u = users_map.get('herbs') or {'username': 'herbs1', 'name': 'موظف محل الأعشاب', 'ws': ['herbs'], 'shop': 'herbs'}
                    if not any(x['username'] == u['username'] for x in users):
                        users.append(dict(u, role='employee'))
                    records += attendance_sheet(ws, u['username'], 'herbs')
        elif 'جرد الحجامة' in titles:
            for ws in wb.worksheets:
                t = ws.title.strip()
                if t == 'جرد الحجامة':
                    records += daily_sheet(ws, 'dxn.cupping', {'cases': ('عدد الحالات', 'n'), 'amount': ('إجمالي المبلغ', 'n'), 'note': ('ملاحظات', 'text')})
                elif t == 'جرد محل الأعشاب':
                    records += daily_sheet(ws, 'dxn.herbs', {'amount': ('المبلغ', 'n'), 'note': ('ملاحظات', 'text')})
                elif t == 'المصروفات':
                    records += list_sheet(ws, 'dxn.expenses', {'amount': ('المبلغ', 'n'), 'note': ('ملاحظات', 'text'), 'importance': ('أهمي', 'text')})
                elif t.startswith('السحب'):
                    records += list_sheet(ws, 'dxn.withdrawals', {'amount': ('المبلغ', 'n'), 'note': ('ملاحظات', 'text')})
        elif any('جرد المبالغ' in str(c) for r in sheet_rows(wb.worksheets[0])[:3] for c in r if c):
            mm = re.search(r'شهر\s*(\d{1,2})', base)
            records += cash_sheet(wb.worksheets[0], year, int(mm.group(1)) if mm else month)
        elif 'ساعات العمل' in base or re.search(r'ساعات عمل', f):
            folder = os.path.basename(os.path.dirname(f))
            name = re.sub(r'^ساعات عمل\s*', '', folder).strip()
            u = users_map.get(name) or {'username': 'emp%d' % (len([x for x in users if x.get('shop') == 'dxn']) + 1), 'name': name, 'ws': ['dxn'], 'shop': 'dxn'}
            users.append(dict(u, role='employee'))
            mm = re.search(r'شهر\s*(\d{1,2})', base)
            hours.append((u['username'], name, hours_sheet(wb.worksheets[0], u['username'], year, int(mm.group(1)) if mm else month)))
        wb.close()

    # ملفات الساعات المتطابقة = قالب منسوخ، لا ننسبها لأي موظف
    sigs = {}
    for un, name, rs in hours:
        sigs.setdefault(json.dumps([(r['d']['date'], r['d'].get('s1_in'), r['d'].get('s1_out'), r['d'].get('s2_in'), r['d'].get('s2_out')) for r in rs]), []).append((un, name, rs))
    for group in sigs.values():
        if len(group) > 1:
            report.append('⚠️ ملفات ساعات متطابقة تماماً لـ %d موظفين (%s) — لم تستورد، أدخلها من النظام' % (len(group), '، '.join(g[1] for g in group)))
        else:
            records += group[0][2]
            report.append('ساعات %s: %d يوم' % (group[0][1], len(group[0][2])))

    data = {'app': 'taj-health', 'kind': 'initial-data', 'exportedAt': dt.datetime.now().isoformat(), 'records': records, 'users': users}
    with open(a.out, 'w', encoding='utf8') as fp:
        json.dump(data, fp, ensure_ascii=False, indent=1)
    print('\n'.join(report))
    print('\nالمجموع: %d سجل و %d مستخدم ← %s' % (len(records), len(users), a.out))


if __name__ == '__main__':
    main()
