/* الإعدادات الافتراضية للنظام — مبنية على ملفات Excel الأصلية للمحل.
 * كل شيء هنا قابل للتخصيص من واجهة المدير (الإعدادات ← التخصيص)،
 * والتعديلات تحفظ وتُزامن مع كل الأجهزة.
 */
(function () {
  'use strict';
  const T = (window.T = window.T || {});

  const EMP = ['view', 'add', 'edit'];
  const SUP = ['view', 'add', 'edit', 'delete'];

  const general = {
    orgName: 'تاج الصحة',
    orgSubtitle: 'Health Crown — عبري',
    currency: 'ر.ع',
    decimals: 3,
    fixedDecimals: false,
    arabicDigits: false,
    timeFormat: '12',
    theme: 'light',
    primary: '#5b7f1f',
    fontScale: 100,
    welcome: 'مرحباً بك في نظام تاج الصحة',
    loginNote: '',
    autoLockMin: 15,
    syncSeconds: 15,
    expiryAlertDays: 60,
    lowStock: 3,
    lockDays: 3,
    weekStart: 0,
    printFooter: 'نظام تاج الصحة — عبري',
    printLogo: true,
    // فاتورة الزبائن (1.3.2)
    invPhone: '',
    invAddress: '',
    invSocial: '',
    invCR: '',
    invVat: '',
    invVatRate: 0,
    invPaper: 'a4',
    invFooter: 'شكراً لزيارتكم — نتمنى لكم دوام الصحة والعافية',
    invTerms: '',
    invEnglish: true,
    phoneClock: true,
    phoneEditHours: true,
    shifts: [
      { key: 's1', name: 'الفترة الصباحية', start: '09:00', end: '13:00' },
      { key: 's2', name: 'الفترة المسائية', start: '16:00', end: '21:30' },
    ],
    roles: {
      admin: 'المدير العام',
      supervisor: 'مشرف',
      employee: 'موظف',
    },
  };

  const workspaces = [
    {
      key: 'dxn', name: 'محل DXN', icon: '🏪', color: '#b4232b',
      desc: 'جهاز المحل — جرد المبالغ والمصروفات والسحب والحضور',
      items: ['dxn.cash', 'dxn.expenses', 'dxn.withdrawals', 'att.days', 'page.archive'],
    },
    {
      key: 'herbs', name: 'محل الأعشاب', icon: '🌿', color: '#3f7d20',
      desc: 'المبيعات وجدول الحجامة والمنتجات والمنتهي الصلاحية',
      items: ['herbs.sales', 'herbs.cupping', 'herbs.products', 'herbs.expired', 'att.days', 'page.archive'],
    },
    {
      key: 'mgr', name: 'المدير', icon: '👔', color: '#334155',
      desc: 'لوحة المعلومات والتقارير والفواتير والإعدادات',
      items: ['page.dashboard', 'page.reports', 'page.archive', 'mgr.invoices', 'page.hours', 'page.notes', 'page.users', 'page.activity', 'page.settings'],
    },
  ];

  const M = {};
  const add = (m) => { M[m.key] = Object.assign({ builtin: true, enabled: true, period: 'month', groupBy: null, lockDays: null, perms: { employee: EMP.slice(), supervisor: SUP.slice() }, constants: {}, constLabels: {}, desc: '' }, m); };

  // ===================== محل DXN =====================
  add({
    key: 'dxn.cash', scope: 'dxn', name: 'جرد المبالغ اليومية', short: 'الجرد', icon: '💰', color: '#b4232b', layout: 'daily',
    desc: 'الكاش قبل وبعد، الفيزا، التحويل — يحسب المجموع تلقائياً',
    fields: [
      { key: 'cash_before', label: 'الكاش قبل', type: 'money', prevFrom: 'cash_after', help: 'يُملأ تلقائياً من «الكاش بعد» لليوم السابق' },
      { key: 'cash_after', label: 'الكاش بعد', type: 'money' },
      { key: 'visa', label: 'VISA', type: 'money', total: true },
      { key: 'transfer', label: 'التحويل', type: 'money', total: true },
      { key: 'expenses', label: 'مصروفات اليوم', type: 'agg', agg: { module: 'dxn.expenses', field: 'amount', op: 'sum' }, total: true, help: 'تلقائي من صفحة المصروفات' },
      { key: 'withdrawals', label: 'السحب', type: 'agg', agg: { module: 'dxn.withdrawals', field: 'amount', op: 'sum' }, total: true, help: 'تلقائي من صفحة السحب من الصندوق' },
      { key: 'total', label: 'المجموع', type: 'formula', formula: 'cash_after - cash_before + expenses + withdrawals + visa + transfer', total: true, help: 'دخل اليوم = (الكاش بعد − الكاش قبل) + المصروفات + السحب + الفيزا + التحويل' },
      { key: 'note', label: 'ملاحظة', type: 'text', width: 200 },
    ],
  });
  add({
    key: 'dxn.cupping', scope: 'dxn', name: 'جرد الحجامة — DXN (سجل قديم)', icon: '🩸', color: '#9f1239', layout: 'daily', legacy: true,
    desc: 'صفحة قديمة أُلغيت من واجهة محل DXN — بياناتها السابقة محفوظة للأرشيف والتقارير',
    fields: [
      { key: 'cases', label: 'عدد الحالات', type: 'int', total: true },
      { key: 'amount', label: 'إجمالي المبلغ', type: 'money', total: true },
      { key: 'note', label: 'ملاحظات', type: 'text', width: 220 },
    ],
  });
  add({
    key: 'dxn.herbs', scope: 'dxn', name: 'جرد محل الأعشاب — DXN (سجل قديم)', icon: '🌿', color: '#3f7d20', layout: 'daily', legacy: true,
    desc: 'صفحة قديمة أُلغيت من واجهة محل DXN — بياناتها السابقة محفوظة للأرشيف والتقارير',
    fields: [
      { key: 'amount', label: 'المبلغ الإجمالي', type: 'money', total: true },
      { key: 'sales_ref', label: 'مبيعات محل الأعشاب (تلقائي)', type: 'agg', agg: { module: 'herbs.sales', field: 'amount', op: 'sum' }, total: true, help: 'مجموع المبيعات المسجلة في جهاز محل الأعشاب لنفس اليوم' },
      { key: 'diff', label: 'الفرق', type: 'formula', formula: 'amount - sales_ref', total: true, highlight: 'nonzero' },
      { key: 'note', label: 'ملاحظات', type: 'text', width: 200 },
    ],
  });
  add({
    key: 'dxn.expenses', scope: 'dxn', name: 'المصروفات', short: 'المصروفات', icon: '🧾', color: '#c2410c', layout: 'list',
    fields: [
      { key: 'date', label: 'التاريخ', type: 'date', required: true },
      { key: 'amount', label: 'المبلغ', type: 'money', required: true, total: true },
      { key: 'note', label: 'البيان / ملاحظات', type: 'text', width: 240, required: true },
      { key: 'importance', label: 'أهميته', type: 'select', options: ['ضروري', 'مهم', 'عادي'] },
    ],
  });
  add({
    key: 'dxn.withdrawals', scope: 'dxn', name: 'السحب من الصندوق', short: 'السحب', icon: '📤', color: '#7c3aed', layout: 'list',
    fields: [
      { key: 'date', label: 'التاريخ', type: 'date', required: true },
      { key: 'amount', label: 'المبلغ', type: 'money', required: true, total: true },
      { key: 'person', label: 'المستلم', type: 'staff', allowText: true },
      { key: 'note', label: 'ملاحظات', type: 'text', width: 220 },
    ],
  });

  // ===================== الحضور (مشترك) =====================
  add({
    key: 'att.days', scope: 'att', name: 'الحضور وساعات العمل', short: 'الحضور', icon: '🕘', color: '#0e7490', layout: 'attendance',
    desc: 'تسجيل الحضور والانصراف للفترات، وحساب الساعات تلقائياً',
    fields: [{ key: 'note', label: 'ملاحظة', type: 'text' }],
  });

  // ===================== محل الأعشاب =====================
  add({
    key: 'herbs.products', scope: 'herbs', name: 'المنتجات والباركود', short: 'المنتجات', icon: '📦', color: '#3f7d20', layout: 'catalog',
    desc: 'أضف المنتجات — لكل منتج باركود مرتب تلقائياً أو باركود المصنع، واطبع ملصقاته',
    stock: { qtyField: 'qty', salesModule: 'herbs.sales', expiredModule: 'herbs.expired' },
    fields: [
      { key: 'name', label: 'اسم المنتج', type: 'text', required: true, width: 220 },
      { key: 'barcode', label: 'الباركود', type: 'text', width: 130 },
      { key: 'qty', label: 'العدد / الكمية', type: 'number', total: true, help: 'الكمية الحالية تحسب تلقائياً بعد كل بيع' },
      { key: 'price', label: 'السعر', type: 'money' },
      { key: 'expiry', label: 'تاريخ الانتهاء', type: 'month' },
      { key: 'total', label: 'المجموع', type: 'formula', formula: 'qty * price', total: true },
      { key: 'buy_price', label: 'سعر الشراء', type: 'money' },
      { key: 'category', label: 'التصنيف', type: 'select', options: ['زيوت', 'أعشاب', 'شاي ومشروبات', 'عسل', 'شامبو وصابون', 'كريمات', 'أخرى'], hidden: true },
    ],
  });
  add({
    key: 'herbs.sales', scope: 'herbs', name: 'مبيعات محل الأعشاب', short: 'المبيعات', icon: '🛒', color: '#15803d', layout: 'sales',
    desc: 'شاشة بيع سريعة — امسح الباركود بالجهاز أو اختر المنتجات، أو اكتب العدد والمبلغ مباشرة، وينقص المخزون تلقائياً',
    fields: [
      { key: 'date', label: 'التاريخ', type: 'date', required: true },
      { key: 'items', label: 'الصنف', type: 'items' },
      { key: 'count', label: 'عدد المنتجات', type: 'formula', formula: 'items_count', total: true },
      { key: 'amount', label: 'المبلغ', type: 'money', total: true, required: true },
      { key: 'pay', label: 'طريقة الدفع', type: 'select', options: ['كاش', 'فيزا', 'تحويل'], default: 'كاش' },
      { key: 'note', label: 'ملاحظات', type: 'text' },
    ],
  });
  // جدول الحجامة: كل حالة في سطر (مثل الورقة) — التاريخ واليوم تلقائيان والباقي يدوي
  add({
    key: 'herbs.cupping', scope: 'herbs', name: 'جدول الحجامة', short: 'الحجامة', icon: '🩸', color: '#9f1239', layout: 'list', inline: true, v: 2,
    printTitle: 'قائمة مواعيد الحجامة', countLabel: 'حالة',
    desc: 'كل حالة في سطر — التاريخ واليوم يُسجّلان تلقائياً ويمكن تعديلهما، والباقي يدوي',
    fields: [
      { key: 'date', label: 'التاريخ', type: 'date', required: true },
      { key: 'patient', label: 'اسم المريض', type: 'text', required: true, width: 140, autofill: ['phone', 'age', 'residence', 'condition'], help: 'إذا كان المريض مسجلاً سابقاً تُملأ بياناته تلقائياً' },
      { key: 'phone', label: 'رقم الهاتف', type: 'phone', width: 100 },
      { key: 'age', label: 'العمر', type: 'int', width: 50 },
      { key: 'residence', label: 'مكان الإقامة', type: 'text', suggest: true, width: 95 },
      { key: 'reason', label: 'سبب الحجامة', type: 'text', suggest: true, options: ['وقائية', 'علاجية', 'الإجهاد والإرهاق', 'آلام الظهر', 'آلام الرقبة والكتف', 'الصداع', 'أعصاب'], width: 110 },
      { key: 'condition', label: 'الحالة المرضية', type: 'text', suggest: true, options: ['لا يوجد', 'السكري', 'الضغط', 'القلب', 'سيولة الدم'], width: 100 },
      { key: 'cups', label: 'عدد الأكواب', type: 'int', total: true, width: 60 },
      { key: 'amount', label: 'المبلغ', type: 'money', total: true, width: 70 },
      { key: 'note', label: 'ملاحظات', type: 'text', hidden: true },
      { key: 'cases', label: 'عدد الحالات (سجل يومي قديم)', type: 'int', hidden: true },
    ],
  });
  add({
    key: 'herbs.expired', scope: 'herbs', name: 'المنتجات المنتهية الصلاحية', short: 'المنتهية', icon: '⏳', color: '#a16207', layout: 'list',
    fields: [
      { key: 'date', label: 'التاريخ', type: 'date', required: true },
      { key: 'product', label: 'المنتج', type: 'product', required: true, width: 200 },
      { key: 'qty', label: 'الكمية', type: 'number', default: 1, total: true },
      { key: 'price', label: 'سعره', type: 'money' },
      { key: 'loss', label: 'قيمة الخسارة', type: 'formula', formula: 'qty * price', total: true },
      { key: 'note', label: 'ملاحظات', type: 'text' },
    ],
  });

  // ===================== المدير =====================
  add({
    key: 'mgr.invoices', scope: 'mgr', name: 'تفريغ فواتير الشراء', short: 'الفواتير', icon: '📑', color: '#334155', layout: 'list',
    period: 'year', groupBy: 'quarter',
    desc: 'فواتير شراء DXN مقسمة على الأرباع (Q1–Q4) مع الحسابات التلقائية',
    perms: { employee: [], supervisor: ['view'] },
    constants: { rate: 3.67, pct: 0.18, div: 9.5, vat: 0.05 },
    constLabels: { rate: 'سعر الصرف', pct: 'نسبة الخصم (18%)', div: 'القاسم', vat: 'الضريبة (5%)' },
    fields: [
      { key: 'date', label: 'Date', type: 'date', required: true },
      { key: 'sv', label: 'SV', type: 'number', total: true },
      { key: 'net', label: 'Net Total', type: 'money', total: true },
      { key: 'd18', label: '18%', type: 'formula', formula: 'sv * rate * pct / div', total: true },
      { key: 'total', label: 'Total', type: 'formula', formula: 'net - d18', total: true },
      { key: 'vat5', label: '5%', type: 'formula', formula: 'total * vat', total: true },
      { key: 'buy', label: 'Buy', type: 'formula', formula: 'total + vat5', total: true },
      { key: 'amount', label: 'Amount', type: 'money', total: true },
      { key: 'ab', label: 'A - B', type: 'formula', formula: 'amount - buy', total: true, highlight: 'sign' },
      { key: 'note', label: 'ملاحظات', type: 'text', hidden: true },
    ],
  });

  const dashboard = {
    kpis: [
      { id: 'k1', label: 'دخل محل DXN', icon: '🏪', color: '#b4232b', period: 'month', sources: [{ m: 'dxn.cash', f: 'total' }] },
      { id: 'k2', label: 'مبيعات محل الأعشاب', icon: '🌿', color: '#3f7d20', period: 'month', sources: [{ m: 'herbs.sales', f: 'amount' }], extra: { sources: [{ m: 'herbs.sales', f: 'count' }], suffix: ' منتج' } },
      { id: 'k3', label: 'الحجامة', icon: '🩸', color: '#9f1239', period: 'month', sources: [{ m: 'herbs.cupping', f: 'amount' }, { m: 'dxn.cupping', f: 'amount' }], extra: { sources: [{ m: 'herbs.cupping', f: '__count' }, { m: 'dxn.cupping', f: 'cases' }], suffix: ' حالة' } },
      { id: 'k4', label: 'المصروفات', icon: '🧾', color: '#c2410c', period: 'month', sources: [{ m: 'dxn.expenses', f: 'amount' }] },
      { id: 'k5', label: 'السحب من الصندوق', icon: '📤', color: '#7c3aed', period: 'month', sources: [{ m: 'dxn.withdrawals', f: 'amount' }] },
      { id: 'k6', label: 'مبيعات VISA', icon: '💳', color: '#1d4ed8', period: 'month', sources: [{ m: 'dxn.cash', f: 'visa' }] },
      { id: 'k7', label: 'ساعات عمل الموظفين', icon: '🕘', color: '#0e7490', period: 'month', sources: [{ m: 'att.days', f: '__hours' }], unit: 'hours' },
      { id: 'k8', label: 'مشتريات DXN (السنة)', icon: '📑', color: '#334155', period: 'year', sources: [{ m: 'mgr.invoices', f: 'amount' }] },
    ],
    chart: [
      { label: 'محل DXN', m: 'dxn.cash', f: 'total', color: '#257de0' },
      { label: 'محل الأعشاب', m: 'herbs.sales', f: 'amount', color: '#f47230' },
    ],
  };

  T.DEFAULTS = { general, workspaces, modules: M, dashboard };
  T.ICONS = ['💰', '🩸', '🌿', '🧾', '📤', '🕘', '📦', '🛒', '⏳', '📑', '📊', '📈', '👔', '🏪', '💳', '🧮', '📋', '🗂️', '📝', '🧴', '🍯', '🍵', '🧪', '🚚', '🔧', '⭐', '📅', '👥', '🏷️', '💵', '🧾', '📞', '🔔', '✅', '🎯', '🏦'];
  T.FIELD_TYPES = {
    text: 'نص', longtext: 'نص طويل', number: 'رقم', int: 'عدد صحيح', money: 'مبلغ مالي', date: 'تاريخ', month: 'شهر/سنة', time: 'وقت',
    select: 'قائمة اختيار', check: 'نعم/لا', staff: 'موظف', product: 'منتج', phone: 'رقم هاتف', formula: 'حقل محسوب (معادلة)', agg: 'مجموع من صفحة أخرى',
  };
  T.LAYOUTS = { daily: 'جدول يومي (سطر لكل يوم)', list: 'سجل قيود (عدة قيود في اليوم)', catalog: 'قائمة ثابتة (بدون تاريخ)' };
  T.PAGES = {
    'page.dashboard': { name: 'لوحة المعلومات', short: 'اللوحة', icon: '📊', color: '#0f766e', admin: false, mgr: true },
    'page.reports': { name: 'التقارير وتقرير نهاية الشهر', short: 'التقارير', icon: '📈', color: '#1d4ed8', mgr: true },
    'page.archive': { name: 'أرشيف الأشهر', short: 'الأرشيف', icon: '🗄️', color: '#57534e' },
    'page.hours': { name: 'ساعات عمل الموظفين', short: 'الساعات', icon: '👥', color: '#0e7490', mgr: true },
    'page.notes': { name: 'التعليمات والإعلانات', short: 'التعليمات', icon: '📢', color: '#a16207' },
    'page.users': { name: 'المستخدمون والصلاحيات', short: 'المستخدمون', icon: '🔐', color: '#475569', admin: true },
    'page.activity': { name: 'سجل التعديلات', short: 'السجل', icon: '🕓', color: '#64748b', mgr: true },
    'page.settings': { name: 'الإعدادات والتخصيص', short: 'الإعدادات', icon: '⚙️', color: '#334155', admin: true },
  };
})();
