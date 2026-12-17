/* التقارير: تقرير نهاية الشهر، أرشيف الأشهر، إقفال الشهر */
(function () {
  'use strict';
  const T = window.T;
  const U = T.U;
  const R = {};
  T.reports = R;

  R.SECTIONS = [
    { key: 'summary', label: 'ملخص الشهر (صفحة الغلاف)' },
    { key: 'dxn.cash', label: 'جرد المبالغ اليومية' },
    { key: 'herbs.cupping', label: 'جدول الحجامة (كل الحالات)' },
    { key: 'herbs.sales', label: 'مبيعات محل الأعشاب (ملخص يومي)' },
    { key: 'herbs.sales.list', label: 'مبيعات محل الأعشاب (تفصيلي)' },
    { key: 'dxn.expenses', label: 'المصروفات' },
    { key: 'dxn.withdrawals', label: 'السحب من الصندوق' },
    { key: 'herbs.expired', label: 'المنتجات المنتهية الصلاحية' },
    { key: 'hours', label: 'ساعات عمل كل الموظفين (ملخص + جدول لكل موظف)' },
    { key: 'dxn.cupping', label: 'جرد الحجامة في DXN (سجل قديم — إن وجد)', legacy: true },
    { key: 'dxn.herbs', label: 'جرد محل الأعشاب في DXN (سجل قديم — إن وجد)', legacy: true },
  ];
  R.DEFAULT_SECTIONS = ['summary', 'dxn.cash', 'herbs.cupping', 'herbs.sales', 'hours', 'dxn.cupping'];

  const visible = (mod) => (mod.fields || []).filter((f) => !f.hidden);

  /** ورقة لأي صفحة لشهر محدد */
  R.moduleSheet = function (modKey, ym) {
    const mod = T.mod(modKey);
    if (!mod) return null;
    if (mod.layout === 'daily') {
      const rows = T.calc.dailyRows(mod, ym);
      const fields = visible(mod);
      const t = T.calc.totals(mod, rows);
      return {
        title: mod.name, sheetName: mod.name, subtitle: 'الشهر: ' + U.monthLabel(ym),
        columns: [{ label: 'التاريخ', type: 'date' }, { label: 'اليوم' }].concat(fields.map((f) => ({ label: f.label, type: T.expType(f), width: f.width }))),
        rows: rows.map((r) => [r.date, r.day].concat(fields.map((f) => T.expVal(f, r.vals[f.key])))),
        totals: fields.some((f) => f.total) ? ['المجموع', ''].concat(fields.map((f) => (f.total ? t[f.key] : null))) : null,
      };
    }
    if (mod.layout === 'list') {
      const rows = U.sortBy(T.calc.listRows(mod, 'month', ym), (r) => (r.date || '') + String(r.rec.d._ts || 0).padStart(14, '0'));
      const fields = visible(mod).filter((f) => f.key !== 'date');
      const t = T.calc.totals(mod, rows);
      const n = mod.countLabel ? U.sum(rows, (r) => U.toNum(r.rec.d.cases) || 1) + ' ' + mod.countLabel : rows.length + ' قيد';
      const first = fields.find((f) => f.type === 'text');
      return {
        title: mod.printTitle || mod.name, sheetName: mod.name, subtitle: 'لشهر ' + U.monthLabel(ym),
        columns: [{ label: 'التاريخ', type: 'date' }, { label: 'اليوم' }].concat(fields.map((f) => ({ label: f.label, type: T.expType(f), width: f.width }))),
        rows: rows.map((r) => [r.date, U.dayName(r.date)].concat(fields.map((f) => (f === first && !r.rec.d[f.key] && r.rec.d.cases ? 'سجل يومي قديم — ' + r.rec.d.cases + ' ' + (mod.countLabel || '') : T.expVal(f, r.vals[f.key]))))),
        totals: fields.some((f) => f.total) ? ['المجموع', n].concat(fields.map((f) => (f.total ? t[f.key] : null))) : null,
      };
    }
    return null;
  };

  R.salesDaily = function (ym) {
    const mod = T.mod('herbs.sales');
    if (!mod) return null;
    const payF = mod.fields.find((f) => f.key === 'pay');
    const pays = (payF && payF.options) || ['كاش'];
    const map = new Map(U.monthDays(ym).map((d) => [d, { date: d, n: 0, items: 0, total: 0, by: {} }]));
    for (const r of T.calc.listRows(mod, 'month', ym)) {
      const x = map.get(r.date);
      if (!x) continue;
      const a = U.toNum(r.vals.amount) || 0;
      x.n++; x.items += r.vals.items_count || 0; x.total += a;
      const p = r.rec.d.pay || pays[0];
      x.by[p] = (x.by[p] || 0) + a;
    }
    const days = Array.from(map.values());
    return {
      title: mod.name + ' — الملخص اليومي', sheetName: 'مبيعات الأعشاب', subtitle: 'الشهر: ' + U.monthLabel(ym),
      columns: [{ label: 'التاريخ', type: 'date' }, { label: 'اليوم' }, { label: 'عدد العمليات', type: 'int' }, { label: 'عدد المنتجات', type: 'number' }].concat(pays.map((o) => ({ label: o, type: 'money' }))).concat([{ label: 'المجموع', type: 'money' }]),
      rows: days.map((d) => [d.date, U.dayName(d.date), d.n || null, d.items || null].concat(pays.map((o) => d.by[o] || null)).concat([d.total || null])),
      totals: ['المجموع', '', U.sum(days, (d) => d.n), U.sum(days, (d) => d.items)].concat(pays.map((o) => U.sum(days, (d) => d.by[o]))).concat([U.sum(days, (d) => d.total)]),
    };
  };

  R.salesList = function (ym) {
    const mod = T.mod('herbs.sales');
    if (!mod) return null;
    const rows = U.sortBy(T.calc.listRows(mod, 'month', ym), (r) => r.date + (r.rec.d._ts || 0));
    return {
      title: mod.name + ' — تفصيلي', sheetName: 'تفاصيل المبيعات', subtitle: 'الشهر: ' + U.monthLabel(ym),
      columns: [{ label: 'اليوم' }, { label: 'التاريخ', type: 'date' }, { label: 'الصنف', width: 320 }, { label: 'عدد المنتجات', type: 'number' }, { label: 'المبلغ', type: 'money' }, { label: 'الدفع' }, { label: 'ملاحظات' }],
      rows: rows.map((r) => [U.dayName(r.date), r.date, T.fmtVal({ type: 'items' }, r.rec.d.items) || 'بيع بالمبلغ', r.vals.items_count || null, r.vals.amount, r.rec.d.pay || '', r.rec.d.note || '']),
      totals: ['المجموع', '', rows.length + ' عملية', U.sum(rows, (r) => r.vals.items_count), U.sum(rows, (r) => U.toNum(r.vals.amount)), '', ''],
    };
  };

  R.hoursStaff = function (ym) {
    void T.db.ver['att.days'];
    return U.sortBy(T.auth.staff().map((s) => ({ s, total: T.att.total(s.username, 'month', ym), days: T.att.daysWorked(s.username, 'month', ym) })).filter((x) => x.total > 0 || (x.s.active !== false && x.s.role !== 'admin')), 'total', -1);
  };

  /** أرقام الملخص لشهر */
  R.summary = function (ym) {
    const s = (m, f) => T.calc.sumOf(m, f, 'month', ym);
    const has = (m) => !!T.mod(m);
    const lines = [];
    const add = (group, label, value, type) => lines.push({ group, label, value, type: type || 'money' });
    if (has('dxn.cash')) {
      add('محل DXN', 'إجمالي دخل المحل (المجموع)', s('dxn.cash', 'total'));
      add('محل DXN', 'مبيعات VISA', s('dxn.cash', 'visa'));
      add('محل DXN', 'التحويلات', s('dxn.cash', 'transfer'));
      add('محل DXN', 'أيام الجرد المسجلة', T.db.list('dxn.cash').filter((r) => (r.d.date || '').startsWith(ym)).length + ' من ' + U.daysInMonth(ym), 'text');
    }
    if (has('herbs.cupping')) {
      add('الحجامة', 'عدد الحالات', T.calc.countOf('herbs.cupping', 'month', ym), 'int');
      add('الحجامة', 'عدد الأكواب', s('herbs.cupping', 'cups'), 'int');
      add('الحجامة', 'مبلغ الحجامة', s('herbs.cupping', 'amount'));
    }
    if (has('dxn.cupping') && T.calc.hasData('dxn.cupping', 'month', ym)) { add('الحجامة', 'حالات مسجلة في DXN (سجل قديم)', s('dxn.cupping', 'cases'), 'int'); add('الحجامة', 'مبلغ الحجامة في DXN (سجل قديم)', s('dxn.cupping', 'amount')); }
    if (has('herbs.sales')) {
      add('محل الأعشاب', 'إجمالي المبيعات', s('herbs.sales', 'amount'));
      const sr = T.calc.listRows(T.mod('herbs.sales'), 'month', ym);
      add('محل الأعشاب', 'عدد المنتجات المباعة', U.sum(sr, (r) => r.vals.items_count || 0), 'int');
      add('محل الأعشاب', 'عدد عمليات البيع', sr.length, 'int');
    }
    if (has('dxn.herbs') && T.calc.hasData('dxn.herbs', 'month', ym)) add('محل الأعشاب', 'المبلغ المستلم في DXN (سجل قديم)', s('dxn.herbs', 'amount'));
    if (has('herbs.expired')) add('محل الأعشاب', 'قيمة المنتجات المنتهية', s('herbs.expired', 'loss'));
    if (has('dxn.expenses')) add('المصروفات والسحب', 'المصروفات', s('dxn.expenses', 'amount'));
    if (has('dxn.withdrawals')) add('المصروفات والسحب', 'السحب من الصندوق', s('dxn.withdrawals', 'amount'));
    const hs = R.hoursStaff(ym);
    add('الموظفون', 'إجمالي ساعات العمل', U.fmtHours(U.sum(hs, (x) => x.total)), 'text');
    for (const x of hs) add('الموظفون', x.s.name, U.fmtDuration(x.total) + ' ساعة — ' + x.days + ' يوم', 'text');
    return lines;
  };

  R.summarySheet = function (ym) {
    const lines = R.summary(ym);
    return {
      title: 'تقرير شهر ' + U.monthLabel(ym), sheetName: 'الملخص', subtitle: T.cfg.value.general.orgName + ' — تاريخ الإعداد ' + U.fmtDate(U.today()),
      columns: [{ label: 'القسم' }, { label: 'البند', width: 260 }, { label: 'القيمة', type: 'money', width: 200 }],
      rows: lines.map((l) => [l.group, l.label, l.type === 'text' ? l.value : l.type === 'int' ? U.fmtNum(l.value, 0) : l.value]),
      totals: null,
    };
  };

  /** تقرير نهاية الشهر الكامل */
  R.monthly = function (ym, sections) {
    sections = sections || T.cfg.value.general.monthlySections || R.DEFAULT_SECTIONS;
    const out = [];
    const can = (k) => { const m = T.mod(k); return m && m.enabled !== false && T.auth.can('view', m) && (!m.legacy || T.calc.hasData(k, 'month', ym)); };
    for (const k of sections) {
      if (k === 'summary') out.push(R.summarySheet(ym));
      else if (k === 'herbs.sales') { if (can('herbs.sales')) out.push(R.salesDaily(ym)); }
      else if (k === 'herbs.sales.list') { if (can('herbs.sales')) out.push(R.salesList(ym)); }
      else if (k === 'hours') {
        const hs = R.hoursStaff(ym);
        out.push({
          title: 'ملخص ساعات عمل الموظفين', sheetName: 'ملخص الساعات', subtitle: 'الشهر: ' + U.monthLabel(ym),
          columns: [{ label: 'الموظف' }, { label: 'أيام العمل', type: 'int' }, { label: 'إجمالي الساعات', type: 'duration' }, { label: 'الساعات (عشري)', type: 'number' }],
          rows: hs.map((x) => [x.s.name, x.days, x.total, U.round(x.total / 60, 2)]),
          totals: ['المجموع', U.sum(hs, (x) => x.days), U.sum(hs, (x) => x.total), U.round(U.sum(hs, (x) => x.total) / 60, 2)],
        });
        for (const x of hs) if (x.total > 0) out.push(T.hoursSheet(x.s.username, ym));
      } else if (can(k)) {
        const sh = R.moduleSheet(k, ym);
        if (sh) out.push(sh);
      }
    }
    return out.filter(Boolean);
  };

  R.fileName = (ym) => 'تقرير شهر ' + U.monthLabel(ym) + ' — ' + T.cfg.value.general.orgName;

  /** كل الأشهر التي فيها بيانات */
  R.months = function () {
    void T.db.ver.__all;
    const map = new Map();
    for (const c of T.db.collections()) {
      if (c.startsWith('sys.')) continue;
      const mod = T.mod(c);
      if (mod && mod.layout === 'catalog') continue;
      for (const r of T.db.list(c)) {
        const date = T.calc.dateOf(r);
        if (!date) continue;
        const ym = date.slice(0, 7);
        if (!map.has(ym)) map.set(ym, { ym, count: 0, mods: {} });
        const x = map.get(ym);
        x.count++;
        x.mods[c] = (x.mods[c] || 0) + 1;
      }
    }
    const cur = U.thisMonth();
    if (!map.has(cur)) map.set(cur, { ym: cur, count: 0, mods: {} });
    return Array.from(map.values()).sort((a, b) => (a.ym < b.ym ? 1 : -1));
  };

  // ---------------- إقفال الشهر ----------------
  R.closing = (ym) => T.db.get('sys.closings:' + ym);
  R.isClosed = (date) => !!(date && R.closing(String(date).slice(0, 7)));
  R.close = function (ym) {
    const snap = R.summary(ym).map((l) => ({ g: l.group, l: l.label, v: l.value, t: l.type }));
    T.db.put('sys.closings', 'sys.closings:' + ym, { ym, at: Date.now(), by: T.session.user.username, summary: snap }, T.session.user.username);
  };
  R.reopen = function (ym) { const r = R.closing(ym); if (r) T.db.remove(r.id, T.session.user.username); };

  // منع تعديل شهر مقفل لغير المدير العام
  const origCan = T.auth.can;
  T.auth.can = function (action, mod, rec) {
    const ok = origCan(action, mod, rec);
    if (!ok) return false;
    if ((action === 'edit' || action === 'delete' || action === 'add') && rec && !T.auth.isAdmin()) {
      const date = (rec.d && rec.d.date) || rec.date;
      if (date && R.isClosed(date)) return false;
    }
    return true;
  };

  // ---------------- حفظ تلقائي لتقرير الشهر السابق (برنامج الكمبيوتر) ----------------
  R.autoSave = async function () {
    if (!(window.desktop && window.desktop.saveReport) || !T.session.user) return;
    const prev = U.addMonths(U.thisMonth(), -1);
    const flag = 'taj_auto_report_' + prev;
    if (localStorage.getItem(flag)) return;
    const sheets = R.monthly(prev);
    if (!sheets.length) return;
    try {
      const html = T.exporter.printHtml(sheets, { fileName: R.fileName(prev) });
      const path = await window.desktop.saveReport(html, R.fileName(prev) + '.pdf', prev);
      localStorage.setItem(flag, String(Date.now()));
      if (path) T.toast('📄 تم حفظ تقرير ' + U.monthLabel(prev) + ' تلقائياً في مجلد التقارير', 'info', 6000);
    } catch (e) { console.warn('auto report failed', e); }
  };
})();
