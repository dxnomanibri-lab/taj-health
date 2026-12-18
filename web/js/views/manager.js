/* واجهة المدير: لوحة المعلومات، التقارير، الأرشيف، التعليمات، سجل التعديلات، المستخدمون */
(function () {
  'use strict';
  const T = window.T;
  const U = T.U;
  const { ref, reactive, computed, onMounted, watch } = Vue;
  const C = T.components;
  const R = T.reports;

  // ---------------- شريط تقرير الشهر السابق ----------------
  C.MonthReportBanner = {
    template: `
      <div v-if="show" class="card" style="border-inline-start:5px solid #257de0;margin-bottom:1rem">
        <div class="row">
          <span style="font-size:1.6rem">📄</span>
          <div class="grow wide"><div class="bold">تقرير شهر {{ U.monthLabel(prev) }} جاهز للطباعة</div><div class="muted small">يشمل: {{ sectionsText }}</div></div>
          <button class="btn primary sm" @click="T.exporter.print(sheets())">🖨️ طباعة</button>
          <button class="btn sm" @click="T.exporter.pdf(sheets(), R.fileName(prev))">📄 PDF</button>
          <button class="btn sm" @click="T.exporter.xlsx(sheets(), R.fileName(prev))">📊 Excel</button>
          <button class="btn ghost sm" @click="hide" title="إخفاء">✕</button>
        </div>
      </div>`,
    setup() {
      const prev = U.addMonths(U.thisMonth(), -1);
      const key = 'taj_banner_' + prev;
      const hidden = ref(!!localStorage.getItem(key));
      const show = computed(() => !hidden.value && +U.today().slice(8) <= 10);
      const secs = computed(() => T.cfg.value.general.monthlySections || R.DEFAULT_SECTIONS);
      const sectionsText = computed(() => secs.value.map((k) => (R.SECTIONS.find((s) => s.key === k) || {}).label).filter(Boolean).join('، '));
      const sheets = () => R.monthly(prev);
      const hide = () => { localStorage.setItem(key, '1'); hidden.value = true; };
      return { prev, show, sectionsText, sheets, hide, T, U, R };
    },
  };

  // ---------------- التنبيهات (اللوحة ورئيسية المدير) ----------------
  T.mgrAlerts = function (ymv) {
    void T.db.ver.__all;
    const out = [];
    const cash = T.mod('dxn.cash');
    if (cash && ymv <= U.thisMonth()) {
      const missing = U.monthDays(ymv).filter((d) => d < U.today() && !T.db.get('dxn.cash:' + d));
      if (missing.length) out.push({ type: 'warn', title: 'أيام بدون جرد مبالغ: ' + missing.length, text: missing.slice(0, 8).map((d) => U.fmtDate(d)).join('، ') + (missing.length > 8 ? '…' : ''), href: '#/ws/dxn/m/dxn.cash?ym=' + ymv });
    }
    if (T.mod('herbs.products')) {
      const prods = T.db.list('herbs.products');
      const exp = prods.filter((p) => (T.stock.expiryState(p.d.expiry) || {}).state === 'expired');
      const soon = prods.filter((p) => (T.stock.expiryState(p.d.expiry) || {}).state === 'soon');
      const low = prods.filter((p) => T.stock.current(p) <= (+T.cfg.value.general.lowStock || 0));
      if (exp.length) out.push({ type: 'bad', title: 'منتجات منتهية الصلاحية في القائمة: ' + exp.length, text: exp.slice(0, 6).map((p) => p.d.name).join('، '), href: '#/ws/herbs/m/herbs.products' });
      if (soon.length) out.push({ type: 'warn', title: 'منتجات تنتهي خلال ' + T.cfg.value.general.expiryAlertDays + ' يوم: ' + soon.length, text: soon.slice(0, 6).map((p) => p.d.name).join('، '), href: '#/ws/herbs/m/herbs.products' });
      if (low.length) out.push({ type: 'info', title: 'منتجات مخزونها منخفض: ' + low.length, text: low.slice(0, 6).map((p) => p.d.name).join('، '), href: '#/ws/herbs/m/herbs.products' });
    }
    if (T.mod('dxn.herbs')) {
      const rows = T.calc.dailyRows(T.mod('dxn.herbs'), ymv).filter((r) => r.rec && r.vals.diff != null && Math.abs(r.vals.diff) > 0.0005);
      if (rows.length) out.push({ type: 'warn', title: 'فروقات بين مبلغ الأعشاب المستلم والمبيعات: ' + rows.length + ' يوم', text: rows.slice(0, 5).map((r) => U.fmtDate(r.date) + ' (' + U.fmtMoney(r.vals.diff) + ')').join('، '), href: '#/ws/mgr/m/dxn.herbs?ym=' + ymv });
    }
    if (T.pending.value) out.push({ type: 'info', title: 'تغييرات بانتظار المزامنة: ' + T.pending.value, text: T.sync.error || 'سترفع تلقائياً عند توفر الاتصال' });
    if (T.sync.status === 'error' || T.sync.status === 'auth') out.push({ type: 'bad', title: 'مشكلة في المزامنة', text: T.sync.error });
    const code = T.isRemote() ? T.serverCode() : 'ok';
    if (code === 'mixed') out.push({ type: 'bad', title: '⚠️ الدردشة لا تعمل: كود الخادم مختلط بكود قديم', text: 'يظهر الإصدار ' + T.sync.server.version + ' لكن جزءاً من الكود القديم ما زال في Apps Script. ' + T.SERVER_FIX });
    else if (code === 'old') out.push({ type: 'bad', title: '⚠️ الدردشة لا تعمل: كود الخادم قديم', text: T.SERVER_FIX });
    // المشاكل الحرجة أولاً
    const rank = { bad: 0, warn: 1, info: 2 };
    return out.map((a, i) => [a, i]).sort((x, y) => ((rank[x[0].type] ?? 1) - (rank[y[0].type] ?? 1)) || x[1] - y[1]).map((x) => x[0]);
  };

  // ---------------- لوحة المعلومات ----------------
  C.DashboardView = {
    template: `
      <div>
        <div class="page-head">
          <div class="title">📊 لوحة المعلومات</div>
          <PeriodNav v-model="ym"></PeriodNav>
          <span class="right row">
            <a v-if="T.auth.isAdmin()" class="btn sm ghost" href="#/ws/mgr/p/page.settings?tab=dash">⚙️ تخصيص اللوحة</a>
          </span>
        </div>
        <MonthReportBanner></MonthReportBanner>
        <div v-if="weak" class="card" style="border-inline-start:5px solid var(--bad);margin-bottom:1rem"><b>⚠️ تنبيه أمان:</b> ما زلت تستخدم كلمة المرور الافتراضية. <a href="#/account">غيّرها الآن</a>.</div>
        <div class="kpis">
          <div v-for="k in kpis" :key="k.id" class="kpi" :style="{'--c': k.color}">
            <div class="l">{{ k.icon }} {{ k.label }}</div>
            <div class="v num">{{ k.text }}</div>
            <div class="s"><span v-if="k.extraText" class="bold">{{ k.extraText }} • </span>{{ k.periodLabel }}
              <span v-if="k.delta != null" class="delta" :class="k.delta >= 0 ? 'up' : 'down'" :title="'مقارنة بالشهر السابق — ' + k.prevText">{{ k.delta >= 0 ? '▲' : '▼' }} {{ Math.abs(k.delta) }}%</span></div>
          </div>
        </div>
        <div class="card" style="margin-top:1rem">
          <div class="row"><h3 class="grow" style="margin:0">الدخل اليومي — {{ U.monthLabel(ym) }}</h3>
            <ExportButtons :build="buildDaily" :name="'الدخل اليومي ' + U.monthLabel(ym)"></ExportButtons></div>
          <BarChart :labels="chart.labels" :series="chart.series"></BarChart>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:1rem;margin-top:1rem">
          <div class="card">
            <h3>🔔 تنبيهات</h3>
            <div v-for="(a, i) in alerts" :key="i" class="alert-item">
              <span class="badge" :class="a.type">{{ a.type==='bad' ? '!' : a.type==='warn' ? '⚠' : 'ℹ' }}</span>
              <div class="grow"><div class="bold small">{{ a.title }}</div><div class="muted tiny">{{ a.text }}</div></div>
              <a v-if="a.href" class="btn sm ghost" :href="a.href">عرض</a>
            </div>
            <div v-if="!alerts.length" class="muted small">✅ لا توجد تنبيهات</div>
          </div>
          <div class="card">
            <h3>🟢 في الدوام الآن</h3>
            <div v-for="x in onShift" :key="x.staff.username" class="row" style="padding:.3rem 0"><Avatar :name="x.staff.name" :color="x.staff.color" sm></Avatar><span class="grow">{{ x.staff.name }}</span><span class="muted small">منذ {{ U.fmtTime(x.open.since) }}</span></div>
            <div v-if="!onShift.length" class="muted small">لا أحد في الدوام حالياً</div>
            <h3 style="margin-top:1rem">🕓 آخر التعديلات</h3>
            <div v-for="a in recent" :key="a.id" class="row small" style="padding:.2rem 0"><span class="grow">{{ a.text }}</span><span class="muted tiny">{{ U.relTime(a.u) }}</span></div>
            <a href="#/ws/mgr/p/page.activity" class="small">عرض الكل ←</a>
          </div>
        </div>
      </div>`,
    setup() {
      const ym = ref(T.route.query.ym || U.thisMonth());
      const weak = computed(() => !!T.session.mustChange);
      const periodKey = (p) => (p === 'year' ? ym.value.slice(0, 4) : p === 'today' ? U.today() : ym.value);
      const periodLabel = (p) => (p === 'year' ? 'سنة ' + ym.value.slice(0, 4) : p === 'today' ? 'اليوم' : U.monthLabel(ym.value));
      const kpis = computed(() => {
        void T.db.ver.__all;
        return (T.cfg.value.dashboard.kpis || []).filter((k) => k.show !== false).map((k) => {
          const per = k.period || 'month';
          const pk = per === 'today' ? 'day' : per;
          const val = U.sum(k.sources || [], (s) => T.calc.sumOf(s.m, s.f, pk, periodKey(per)));
          const fmt = (v) => (k.unit === 'hours' ? U.fmtDuration(v * 60) : k.unit === 'count' ? U.fmtNum(v, 0) : U.fmtMoney(v, true));
          // المقارنة بالشهر السابق: للشهر الحالي نقارن الأيام المكتملة فقط (1 حتى أمس) بنفس الأيام من الشهر السابق
          let delta = null, prevText = '';
          if (per === 'month') {
            const pm = U.addMonths(ym.value, -1);
            const sum = (p, key) => U.sum(k.sources || [], (s) => T.calc.sumOf(s.m, s.f, p, key));
            let cur = val, prev = null;
            if (ym.value === U.thisMonth()) {
              const d = +U.today().slice(8, 10) - 1;
              if (d >= 1) {
                const last = Math.min(d, U.monthDays(pm).length);
                cur = sum('range', ym.value + '-01..' + ym.value + '-' + String(d).padStart(2, '0'));
                prev = sum('range', pm + '-01..' + pm + '-' + String(last).padStart(2, '0'));
                prevText = 'الأيام 1–' + d + ' من هذا الشهر: ' + fmt(cur) + ' — نفس الأيام من ' + U.monthLabel(pm) + ': ' + fmt(prev);
              }
            } else {
              prev = sum('month', pm);
              prevText = U.monthLabel(pm) + ': ' + fmt(prev);
            }
            if (prev) delta = Math.round(((cur - prev) / Math.abs(prev)) * 100);
          }
          let extraText = '';
          if (k.extra && k.extra.sources) extraText = U.fmtNum(U.sum(k.extra.sources, (s) => T.calc.sumOf(s.m, s.f, pk, periodKey(per))), 0) + (k.extra.suffix || '');
          return Object.assign({}, k, { text: fmt(val), periodLabel: periodLabel(per), prevText, delta, extraText });
        });
      });
      const chart = computed(() => {
        void T.db.ver.__all;
        const days = U.monthDays(ym.value);
        const series = (T.cfg.value.dashboard.chart || []).map((c) => {
          const m = T.calc.byDay(c.m, c.f, ym.value);
          return { label: c.label, color: c.color, data: days.map((d) => m.get(d) || 0) };
        });
        return { labels: days.map((d) => String(+d.slice(8))), series };
      });
      const buildDaily = () => {
        const days = U.monthDays(ym.value);
        const s = chart.value.series;
        return {
          title: 'الدخل اليومي', subtitle: U.monthLabel(ym.value),
          columns: [{ label: 'التاريخ', type: 'date' }, { label: 'اليوم' }].concat(s.map((x) => ({ label: x.label, type: 'money' }))).concat([{ label: 'المجموع', type: 'money' }]),
          rows: days.map((d, i) => [d, U.dayName(d)].concat(s.map((x) => x.data[i] || null)).concat([U.sum(s, (x) => x.data[i]) || null])),
          totals: ['المجموع', ''].concat(s.map((x) => U.sum(x.data))).concat([U.sum(s, (x) => U.sum(x.data))]),
        };
      };
      const alerts = computed(() => T.mgrAlerts(ym.value));
      const onShift = computed(() => T.att.onShiftNow());
      const recent = computed(() => T.activity(8));
      return { ym, kpis, chart, alerts, onShift, recent, buildDaily, weak, U, T };
    },
  };

  // ---------------- سجل التعديلات ----------------
  T.activity = function (limit, filter) {
    void T.db.ver.__all;
    const all = T.db.all().filter((r) => !r.c.startsWith('sys.staff') && (!filter || filter(r)));
    all.sort((a, b) => b.u - a.u);
    return all.slice(0, limit || 200).map((r) => {
      const mod = T.mod(r.c);
      const modName = mod ? mod.name : r.c.startsWith('sys.') ? 'الإعدادات' : r.c;
      const act = r.del ? 'حذف' : r.d && r.d._ts && Math.abs(r.u - r.d._ts) < 3000 ? 'إضافة' : 'تعديل';
      const date = T.calc.dateOf(r);
      let what = '';
      if (r.c === 'att.days') what = T.auth.staffName(r.d.emp);
      else if (r.d && r.d.name) what = r.d.name;
      else if (r.d && r.d.amount != null) what = U.fmtMoney(r.d.amount, true);
      return { id: r.id, u: r.u, by: r.by, act, modName, date, what, dirty: r.dirty, text: T.auth.staffName(r.by) + ' — ' + act + ' ' + modName + (date ? ' (' + U.fmtDate(date) + ')' : '') + (what ? ' — ' + what : '') };
    });
  };

  C.ActivityView = {
    template: `
      <div>
        <div class="page-head"><div class="title">🕓 سجل التعديلات</div><div class="desc">من أضاف أو عدّل أو حذف، ومتى</div></div>
        <div class="toolbar">
          <select class="input" style="width:auto" v-model="who"><option value="">كل المستخدمين</option><option v-for="s in staff" :key="s.username" :value="U.normalizeUser(s.username)">{{ s.name }}</option></select>
          <select class="input" style="width:auto" v-model="mod"><option value="">كل الصفحات</option><option v-for="m in mods" :key="m.key" :value="m.key">{{ m.name }}</option></select>
          <span class="right"></span>
          <ExportButtons :build="build" name="سجل التعديلات"></ExportButtons>
        </div>
        <div v-if="T.isNarrow.value">
          <div v-for="a in rows.slice(0, 200)" :key="a.id" class="rec-card">
            <div class="row nowrap"><span class="badge" :class="a.act==='حذف' ? 'bad' : a.act==='إضافة' ? 'ok' : 'info'">{{ a.act }}</span><span class="bold grow ellipsis">{{ a.modName }}</span><span class="muted tiny nowrap">{{ U.relTime(a.u) }}</span></div>
            <div class="rec-meta"><span>{{ T.auth.staffName(a.by) }}</span><span v-if="a.date" class="num">{{ U.fmtDate(a.date) }}</span><span v-if="a.what">{{ a.what }}</span><span>{{ a.dirty ? '⏳ بانتظار المزامنة' : '' }}</span></div>
          </div>
        </div>
        <div v-else class="table-wrap">
          <table class="grid">
            <thead><tr><th>الوقت</th><th>المستخدم</th><th>العملية</th><th>الصفحة</th><th>تاريخ السجل</th><th>التفاصيل</th><th>المزامنة</th></tr></thead>
            <tbody><tr v-for="a in rows" :key="a.id">
              <td class="num small">{{ U.fmtDateTime(a.u) }}</td><td>{{ T.auth.staffName(a.by) }}</td>
              <td><span class="badge" :class="a.act==='حذف' ? 'bad' : a.act==='إضافة' ? 'ok' : 'info'">{{ a.act }}</span></td>
              <td>{{ a.modName }}</td><td class="num">{{ U.fmtDate(a.date) }}</td><td class="l small">{{ a.what }}</td>
              <td>{{ a.dirty ? '⏳' : '✓' }}</td>
            </tr></tbody>
          </table>
        </div>
      </div>`,
    setup() {
      const who = ref('');
      const mod = ref('');
      const staff = computed(() => T.auth.staff());
      const mods = computed(() => Object.values(T.cfg.value.modules));
      const rows = computed(() => T.activity(500, (r) => (!who.value || U.normalizeUser(r.by) === who.value) && (!mod.value || r.c === mod.value)));
      const build = () => ({
        title: 'سجل التعديلات', subtitle: 'حتى ' + U.fmtDate(U.today()),
        columns: [{ label: 'الوقت' }, { label: 'المستخدم' }, { label: 'العملية' }, { label: 'الصفحة' }, { label: 'تاريخ السجل', type: 'date' }, { label: 'التفاصيل' }],
        rows: rows.value.map((a) => [U.fmtDateTime(a.u), T.auth.staffName(a.by), a.act, a.modName, a.date, a.what]),
      });
      return { who, mod, staff, mods, rows, build, U, T };
    },
  };

  // ---------------- التقارير ----------------
  C.ReportsView = {
    template: `
      <div>
        <div class="page-head"><div class="title">📈 التقارير</div><div class="desc">تقرير نهاية الشهر، الملخص اليومي الموحد، وملخص السنة — كلها قابلة للطباعة PDF والتصدير Excel</div></div>
        <div class="tabs">
          <button :class="{active: tab==='month'}" @click="tab='month'">📄 تقرير نهاية الشهر</button>
          <button :class="{active: tab==='daily'}" @click="tab='daily'">📅 الملخص اليومي الموحد</button>
          <button :class="{active: tab==='year'}" @click="tab='year'">🗓️ ملخص السنة</button>
        </div>

        <div v-if="tab==='month'">
          <div class="toolbar">
            <PeriodNav v-model="ym"></PeriodNav>
            <span v-if="closed" class="badge ok">🔒 الشهر مقفل — {{ U.fmtDateTime(closed.d.at) }}</span>
            <span class="right"></span>
            <button class="btn primary" @click="T.exporter.print(sheets())">🖨️ طباعة التقرير</button>
            <button class="btn" @click="T.exporter.pdf(sheets(), R.fileName(ym))">📄 PDF</button>
            <button class="btn" @click="T.exporter.xlsx(sheets(), R.fileName(ym))">📊 Excel</button>
          </div>
          <div class="rep-grid">
            <div class="card">
              <h3>محتويات التقرير</h3>
              <label v-for="s in R.SECTIONS" :key="s.key" class="check" style="display:flex;margin:.35rem 0"><input type="checkbox" :value="s.key" v-model="sections"> {{ s.label }}</label>
              <button v-if="T.auth.isAdmin()" class="btn sm" style="margin-top:.6rem" @click="saveDefault">💾 اجعلها الافتراضية</button>
              <div v-if="T.auth.isAdmin()" style="margin-top:1rem;border-top:1px solid var(--border);padding-top:.8rem">
                <div class="bold small">إقفال الشهر</div>
                <p class="muted tiny">بعد الإقفال لا يستطيع الموظفون ولا المشرفون تعديل بيانات هذا الشهر، ويحفظ ملخص الأرقام كما هو.</p>
                <button v-if="!closed" class="btn sm" @click="closeMonth">🔒 إقفال {{ U.monthLabel(ym) }}</button>
                <button v-else class="btn sm" @click="reopen">🔓 إعادة فتح الشهر</button>
              </div>
            </div>
            <div class="card">
              <h3>ملخص {{ U.monthLabel(ym) }}</h3>
              <template v-for="g in groups" :key="g.name">
                <div class="section-title" style="margin:.8rem 0 .3rem">{{ g.name }}</div>
                <div v-for="l in g.lines" :key="l.label" class="row" style="padding:.25rem 0;border-bottom:1px dashed var(--border)">
                  <span class="grow">{{ l.label }}</span><span class="bold num">{{ l.type==='money' ? U.fmtMoney(l.value, true) : l.type==='int' ? U.fmtNum(l.value,0) : l.value }}</span>
                </div>
              </template>
            </div>
          </div>
        </div>

        <div v-if="tab==='daily'">
          <div class="toolbar"><PeriodNav v-model="ym"></PeriodNav><span class="right"></span><ExportButtons :build="buildDaily" :name="'الملخص اليومي الموحد ' + U.monthLabel(ym)"></ExportButtons></div>
          <div class="table-wrap">
            <table class="grid">
              <thead><tr><th>التاريخ</th><th>اليوم</th><th v-for="c in cols" :key="c.label">{{ c.label }}</th></tr></thead>
              <tbody><tr v-for="r in dailyRows" :key="r.date" :class="{today: r.date===U.today(), future: r.date > U.today()}">
                <td class="daycell num">{{ +r.date.slice(8) }}/{{ +r.date.slice(5,7) }}</td><td class="daycell">{{ U.dayName(r.date) }}</td>
                <td v-for="(c, i) in cols" :key="i" class="num">{{ fmtC(c, r.v[i]) }}</td>
              </tr></tbody>
              <tfoot><tr><td colspan="2">المجموع</td><td v-for="(c, i) in cols" :key="i" class="num">{{ fmtC(c, U.sum(dailyRows, r => r.v[i])) }}</td></tr></tfoot>
            </table>
          </div>
        </div>

        <div v-if="tab==='year'">
          <div class="toolbar"><PeriodNav v-model="year" period="year"></PeriodNav><span class="right"></span><ExportButtons :build="buildYear" :name="'ملخص سنة ' + year"></ExportButtons></div>
          <div class="table-wrap">
            <table class="grid">
              <thead><tr><th>الشهر</th><th v-for="c in cols" :key="c.label">{{ c.label }}</th></tr></thead>
              <tbody><tr v-for="r in yearRows" :key="r.ym" :class="{today: r.ym===U.thisMonth()}"><td class="daycell">{{ U.monthLabel(r.ym) }}</td><td v-for="(c, i) in cols" :key="i" class="num">{{ fmtC(c, r.v[i]) }}</td></tr></tbody>
              <tfoot><tr><td>المجموع</td><td v-for="(c, i) in cols" :key="i" class="num">{{ fmtC(c, U.sum(yearRows, r => r.v[i])) }}</td></tr></tfoot>
            </table>
          </div>
        </div>
      </div>`,
    setup() {
      const q = T.route.query || {};
      const tab = ref(q.tab || 'month');
      const ym = ref(q.ym || U.addMonths(U.thisMonth(), +U.today().slice(8) <= 10 ? -1 : 0));
      const year = ref(U.today().slice(0, 4));
      const sections = ref((T.cfg.value.general.monthlySections || R.DEFAULT_SECTIONS).slice());
      const sheets = () => R.monthly(ym.value, sections.value);
      const lines = computed(() => { void T.db.ver.__all; return R.summary(ym.value); });
      const groups = computed(() => {
        const m = new Map();
        for (const l of lines.value) { if (!m.has(l.group)) m.set(l.group, { name: l.group, lines: [] }); m.get(l.group).lines.push(l); }
        return Array.from(m.values());
      });
      const closed = computed(() => { void T.db.ver['sys.closings']; return R.closing(ym.value); });
      const saveDefault = () => {
        const g = (T.db.get('sys.settings:general') || { d: {} }).d;
        T.saveSetting('sys.settings:general', Object.assign({}, g, { monthlySections: sections.value.slice() }));
        T.toast('تم حفظ محتويات التقرير الافتراضية');
      };
      const closeMonth = async () => {
        if (!(await T.confirm('إقفال شهر ' + U.monthLabel(ym.value) + '؟\nلن يستطيع الموظفون تعديل بياناته بعد الإقفال.'))) return;
        R.close(ym.value); T.toast('تم إقفال الشهر 🔒');
      };
      const reopen = async () => { if (await T.confirm('إعادة فتح الشهر للتعديل؟')) { R.reopen(ym.value); T.toast('تم فتح الشهر'); } };

      const ALL_COLS = [
        { label: 'دخل DXN', m: 'dxn.cash', f: 'total' },
        { label: 'VISA', m: 'dxn.cash', f: 'visa' },
        { label: 'مبيعات الأعشاب', m: 'herbs.sales', f: 'amount' },
        { label: 'الحجامة', m: 'herbs.cupping', f: 'amount' },
        { label: 'حالات الحجامة', m: 'herbs.cupping', f: '__count', type: 'count' },
        { label: 'حجامة DXN (قديم)', m: 'dxn.cupping', f: 'amount', legacy: true },
        { label: 'المصروفات', m: 'dxn.expenses', f: 'amount' },
        { label: 'السحب', m: 'dxn.withdrawals', f: 'amount' },
        { label: 'ساعات العمل', m: 'att.days', f: '__hours', type: 'duration' },
      ];
      // الأعمدة القديمة تظهر فقط إذا كان فيها بيانات للسنة المعروضة
      const cols = computed(() => { void T.db.ver.__all; return ALL_COLS.filter((c) => T.mod(c.m) && (!c.legacy || T.calc.hasData(c.m, 'year', (tab.value === 'year' ? year.value : ym.value.slice(0, 4))))); });
      const fmtC = (c, v) => (!v ? '' : c.type === 'duration' ? U.fmtDuration(v) : c.type === 'count' ? U.fmtNum(v, 0) : U.fmtMoney(v));
      const dailyRows = computed(() => {
        void T.db.ver.__all;
        const maps = cols.value.map((c) => {
          if (c.f === '__count') {
            const m = new Map();
            for (const r of T.db.list(c.m)) { const dt = T.calc.dateOf(r); if (dt && dt.startsWith(ym.value)) m.set(dt, (m.get(dt) || 0) + (U.toNum(r.d.cases) || 1)); }
            return m;
          }
          if (c.f === '__hours') {
            const m = new Map();
            for (const r of T.db.list('att.days')) if ((r.d.date || '').startsWith(ym.value)) m.set(r.d.date, (m.get(r.d.date) || 0) + T.att.minutes(r.d));
            return m;
          }
          return T.calc.byDay(c.m, c.f, ym.value);
        });
        return U.monthDays(ym.value).map((date) => ({ date, v: maps.map((m) => m.get(date) || 0) }));
      });
      const yearRows = computed(() => {
        void T.db.ver.__all;
        const out = [];
        for (let m = 1; m <= 12; m++) {
          const k = year.value + '-' + U.pad(m);
          out.push({ ym: k, v: cols.value.map((c) => (c.f === '__hours' ? T.att.totalAll('month', k) : T.calc.sumOf(c.m, c.f, 'month', k))) });
        }
        return out;
      });
      const expCols = () => cols.value.map((c) => ({ label: c.label, type: c.type === 'duration' ? 'duration' : c.type === 'count' ? 'int' : 'money' }));
      const buildDaily = () => ({
        title: 'الملخص اليومي الموحد', subtitle: U.monthLabel(ym.value),
        columns: [{ label: 'التاريخ', type: 'date' }, { label: 'اليوم' }].concat(expCols()),
        rows: dailyRows.value.map((r) => [r.date, U.dayName(r.date)].concat(r.v.map((x) => x || null))),
        totals: ['المجموع', ''].concat(cols.value.map((c, i) => U.sum(dailyRows.value, (r) => r.v[i]))),
      });
      const buildYear = () => ({
        title: 'ملخص سنة ' + year.value, subtitle: T.cfg.value.general.orgName,
        columns: [{ label: 'الشهر' }].concat(expCols()),
        rows: yearRows.value.map((r) => [U.monthLabel(r.ym)].concat(r.v.map((x) => x || null))),
        totals: ['المجموع'].concat(cols.value.map((c, i) => U.sum(yearRows.value, (r) => r.v[i]))),
      });
      return { tab, ym, year, sections, sheets, groups, closed, saveDefault, closeMonth, reopen, cols, fmtC, dailyRows, yearRows, buildDaily, buildYear, R, U, T };
    },
  };

  // ---------------- أرشيف الأشهر ----------------
  C.ArchiveView = {
    props: { ws: Object },
    template: `
      <div>
        <div class="page-head"><div class="title">🗄️ أرشيف الأشهر</div><div class="desc">كل بيانات الأشهر الماضية محفوظة هنا — افتح أي شهر لعرض جداوله أو طباعة تقريره</div></div>
        <div v-for="y in years" :key="y.year" class="year-block">
          <div class="year-label">{{ y.year }}</div>
          <div class="month-grid">
            <button v-for="m in y.months" :key="m.ym" type="button" class="month-chip" :class="{sel: m.ym === sel, empty: !m.count}" @click="sel = m.ym">
              <span class="mn">{{ U.monthLabel(m.ym).split(' ')[0] }}</span>
              <span class="mc">{{ m.count ? m.count + ' سجل' : '—' }}</span>
              <span v-if="m.ym===U.thisMonth()" class="badge info">الحالي</span>
              <span v-else-if="R.closing(m.ym)" class="badge ok">🔒</span>
            </button>
          </div>
        </div>
        <div v-if="sel" class="card" style="margin-top:1rem">
          <div class="row" style="margin-bottom:.8rem">
            <h3 class="grow" style="margin:0">📂 {{ U.monthLabel(sel) }}</h3>
            <button class="btn primary sm" @click="T.exporter.print(R.monthly(sel))">🖨️ تقرير الشهر</button>
            <button class="btn sm" @click="T.exporter.pdf(R.monthly(sel), R.fileName(sel))">📄 PDF</button>
            <button class="btn sm" @click="T.exporter.xlsx(R.monthly(sel), R.fileName(sel))">📊 Excel</button>
            <button class="btn sm" @click="allExcel">📚 كل جداول الشهر (Excel)</button>
          </div>
          <div class="tiles">
            <a v-for="t in tiles" :key="t.key" class="tile" :style="{'--c': t.color, minHeight:'100px'}" :href="t.href">
              <span class="ic">{{ t.icon }}</span><span><span class="nm">{{ t.name }}</span><br><span class="sub">{{ t.sub }}</span></span>
            </a>
          </div>
        </div>
      </div>`,
    setup(p) {
      const months = computed(() => R.months());
      const sel = ref(T.route.query.ym || (months.value[1] || months.value[0] || {}).ym);
      // كل أشهر السنة مرتبة (حتى الفارغة) ليسهل الوصول لأي شهر
      const years = computed(() => {
        const by = new Map(months.value.map((m) => [m.ym, m]));
        const ys = Array.from(new Set(months.value.map((m) => m.ym.slice(0, 4)))).sort().reverse();
        return ys.map((y) => ({ year: y, months: Array.from({ length: 12 }, (_, i) => y + '-' + U.pad(i + 1)).filter((k) => k <= U.thisMonth() || by.has(k)).reverse().map((k) => by.get(k) || { ym: k, count: 0, mods: {} }) }));
      });
      const wsKey = computed(() => (p.ws && p.ws.key) || 'mgr');
      const tiles = computed(() => {
        const m = months.value.find((x) => x.ym === sel.value) || { mods: {} };
        const out = [];
        const allMods = Object.values(T.cfg.value.modules).filter((x) => x.layout !== 'catalog' && x.enabled !== false && T.auth.can('view', x));
        for (const mod of allMods) {
          if (mod.legacy && !m.mods[mod.key]) continue; // صفحات قديمة: تظهر فقط في الأشهر التي فيها بيانات
          const ws = T.cfg.value.workspaces.find((w) => (w.items || []).includes(mod.key) && T.auth.hasWs(w.key)) || T.ws(wsKey.value);
          if (!ws) continue;
          if (wsKey.value !== 'mgr' && !mod.legacy && !(T.ws(wsKey.value).items || []).includes(mod.key)) continue;
          out.push({ key: mod.key, name: mod.name, icon: mod.icon, color: mod.color, legacy: !!mod.legacy, sub: (m.mods[mod.key] || 0) + ' سجل', href: '#/ws/' + ws.key + '/m/' + mod.key + '?ym=' + sel.value });
        }
        return out.sort((a, b) => (a.legacy ? 1 : 0) - (b.legacy ? 1 : 0)); // السجلات القديمة في الآخر
      });
      const allExcel = () => {
        const sheets = [];
        for (const t of tiles.value) {
          if (t.key === 'att.days') { for (const x of R.hoursStaff(sel.value)) if (x.total) sheets.push(T.hoursSheet(x.s.username, sel.value)); continue; }
          if (t.key === 'herbs.sales') { sheets.push(R.salesList(sel.value)); continue; }
          const s = R.moduleSheet(t.key, sel.value);
          if (s) sheets.push(s);
        }
        T.exporter.xlsx(sheets, 'كل جداول ' + U.monthLabel(sel.value));
      };
      return { months, years, sel, tiles, allExcel, R, U, T };
    },
  };

  // ---------------- التعليمات والإعلانات ----------------
  C.NotesView = {
    template: `
      <div style="max-width:900px">
        <div class="page-head"><div class="title">📢 التعليمات والإعلانات</div><div class="desc">تظهر للموظفين في صفحتهم على الهاتف وفي واجهة المحل</div>
          <button v-if="canEdit" class="btn primary right" @click="edit({})">➕ إعلان جديد</button></div>
        <div v-if="!notes.length" class="card empty"><div class="big">📢</div>لا توجد إعلانات</div>
        <div v-for="n in notes" :key="n.id" class="card note-card" :style="{'--c': n.d.color || '#a16207'}">
          <div class="row"><span class="bold grow">{{ n.d.pinned ? '📌 ' : '' }}{{ n.d.title }}</span>
            <span class="meta">{{ U.fmtDateTime(n.d.at) }} — {{ T.auth.staffName(n.by) }}</span>
            <button v-if="canEdit" class="btn sm ghost" @click="edit(n)">✏️</button></div>
          <div class="body">{{ n.d.body }}</div>
          <div class="tiny muted" v-if="n.d.to && n.d.to.length">موجه إلى: {{ n.d.to.map(T.auth.staffName).join('، ') }}</div>
        </div>
        <Modal v-if="form" :title="form.id ? 'تعديل إعلان' : 'إعلان جديد'" @close="form=null">
          <div class="form-grid">
            <label class="field full">العنوان<input class="input" v-model="form.title"></label>
            <label class="field full">النص<textarea class="input" v-model="form.body" rows="6"></textarea></label>
            <label class="field">اللون<input type="color" class="input" v-model="form.color"></label>
            <label class="field">يظهر في الصفحة الرئيسية لـ<select class="input" v-model="form.ws"><option value="">لا يظهر</option><option value="all">كل الواجهات</option><option v-for="w in T.cfg.value.workspaces" :key="w.key" :value="w.key">{{ w.name }}</option></select></label>
            <label class="check"><input type="checkbox" v-model="form.pinned"> 📌 تثبيت في الأعلى</label>
            <div class="full"><div class="bold small">موجه إلى (اتركه فارغاً للجميع):</div>
              <label v-for="s in staff" :key="s.username" class="check" style="margin-inline-end:1rem"><input type="checkbox" :value="U.normalizeUser(s.username)" v-model="form.to"> {{ s.name }}</label></div>
          </div>
          <template #foot>
            <button class="btn primary" @click="save">💾 حفظ</button><button class="btn" @click="form=null">إلغاء</button>
            <button v-if="form.id" class="btn danger right" @click="del">🗑️ حذف</button>
          </template>
        </Modal>
      </div>`,
    setup() {
      const form = ref(null);
      const canEdit = computed(() => T.auth.isSup());
      const staff = computed(() => T.auth.staff().filter((s) => s.active !== false));
      const notes = computed(() => U.sortBy(T.db.list('sys.notes'), (n) => (n.d.pinned ? 0 : 1) + '-' + (1e13 - (n.d.at || 0))));
      const edit = (n) => (form.value = n.id ? Object.assign({ id: n.id, to: [] }, U.clone(n.d)) : { title: '', body: '', color: '#a16207', pinned: false, ws: 'all', to: [] });
      const save = () => {
        if (!form.value.title) return T.toast('أدخل العنوان', 'warn');
        const id = form.value.id || 'sys.notes:' + U.uid();
        const d = U.clone(form.value); delete d.id;
        d.at = d.at || Date.now();
        T.db.put('sys.notes', id, d, T.session.user.username);
        form.value = null; T.toast('تم الحفظ');
      };
      const del = async () => { if (await T.confirm('حذف الإعلان؟', { danger: true })) { T.db.remove(form.value.id, T.session.user.username); form.value = null; } };
      return { form, canEdit, staff, notes, edit, save, del, U, T };
    },
  };

  // ---------------- المستخدمون ----------------
  C.UsersView = {
    template: `
      <div>
        <div class="page-head"><div class="title">🔐 المستخدمون والصلاحيات</div>
          <div class="desc">{{ remote ? 'الحسابات محفوظة على الخادم وتعمل على كل الأجهزة' : 'وضع محلي: الحسابات على هذا الجهاز فقط — اربط الخادم ليعمل الحساب على كل الأجهزة' }}</div>
          <span class="right row"><button class="btn" @click="load">🔄</button><button class="btn primary" @click="edit(null)">➕ مستخدم جديد</button></span></div>
        <div v-if="err" class="card bad">{{ err }}</div>
        <div v-if="T.isNarrow.value" class="user-cards">
          <div v-for="u in users" :key="u.username" class="rec-card" @click="edit(u)">
            <div class="row nowrap"><Avatar :name="u.name" :color="u.color" sm></Avatar><span class="bold grow ellipsis">{{ u.name }}</span>
              <span class="badge" :class="u.active===false ? 'bad' : 'ok'">{{ u.active===false ? 'موقوف' : 'فعال' }}</span></div>
            <div class="rec-meta"><span><span class="muted">الدخول:</span> <b class="code">{{ u.username }}</b></span><span><span class="muted">الدور:</span> <b>{{ roles[u.role] || u.role }}</b></span>
              <span><span class="muted">الواجهات:</span> <b>{{ u.role==='admin' ? 'الكل' : (u.ws||[]).map(k => (T.ws(k)||{}).name || k).join('، ') || 'صفحته فقط' }}</b></span></div>
          </div>
        </div>
        <div v-else class="table-wrap auto-h">
          <table class="grid">
            <thead><tr><th>الاسم</th><th>اسم المستخدم</th><th>الدور</th><th>الواجهات</th><th>محل الحضور</th><th>الهاتف</th><th>الحالة</th><th></th></tr></thead>
            <tbody>
              <tr v-for="u in users" :key="u.username" class="clickable" @click="edit(u)">
                <td class="l"><span class="row nowrap"><Avatar :name="u.name" :color="u.color" sm></Avatar>{{ u.name }}</span></td>
                <td class="code">{{ u.username }}</td>
                <td><span class="badge" :class="u.role==='admin' ? 'bad' : u.role==='supervisor' ? 'warn' : 'info'">{{ roles[u.role] || u.role }}</span></td>
                <td class="small">{{ u.role==='admin' ? 'الكل' : (u.ws||[]).map(k => (T.ws(k)||{}).name || k).join('، ') || 'صفحته فقط' }}</td>
                <td class="small">{{ (T.ws(u.shop)||{}).name || '—' }}</td>
                <td class="num small">{{ u.phone || '' }}</td>
                <td><span class="badge" :class="u.active===false ? 'bad' : 'ok'">{{ u.active===false ? 'موقوف' : 'فعال' }}</span></td>
                <td>✏️</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="card" style="margin-top:1rem">
          <h3>💡 كيف تعمل الصلاحيات؟</h3>
          <ul class="small" style="margin:0">
            <li><b>المدير العام</b>: يرى ويعدل كل شيء، ويدير المستخدمين والإعدادات.</li>
            <li><b>المشرف</b>: يعمل في الواجهات المحددة له، ويعدل البيانات القديمة، ويرى ساعات الجميع.</li>
            <li><b>الموظف</b>: يعمل في الواجهات المحددة له، ويعدل خلال {{ T.cfg.value.general.lockDays }} أيام فقط، وساعات عمله فقط.</li>
            <li>كل موظف يدخل من هاتفه بنفس الحساب ليرى ساعاته ويسجل حضوره.</li>
            <li>تفاصيل كل صفحة (عرض/إضافة/تعديل/حذف) تضبط من «الإعدادات ← الصفحات والحقول».</li>
          </ul>
        </div>
        <Modal v-if="form" :title="isNew ? 'مستخدم جديد' : 'تعديل: ' + form.name" wide @close="form=null">
          <div class="form-grid">
            <label class="field">الاسم الكامل *<input class="input" v-model="form.name"></label>
            <label class="field">اسم المستخدم (للدخول) *<input class="input code" v-model.trim="form.username" :disabled="!isNew" autocapitalize="off"></label>
            <label class="field">{{ isNew ? 'كلمة المرور *' : 'كلمة مرور جديدة (اتركها فارغة لعدم التغيير)' }}<input class="input code" v-model="password" type="text" autocomplete="new-password"></label>
            <label class="field">الدور<select class="input" v-model="form.role"><option v-for="(n, k) in roles" :key="k" :value="k">{{ n }}</option></select></label>
            <label class="field">محل الحضور (أين يسجل ساعاته)<select class="input" v-model="form.shop"><option value="">—</option><option v-for="w in shopWs" :key="w.key" :value="w.key">{{ w.name }}</option></select></label>
            <label class="field">الوظيفة<input class="input" v-model="form.job" placeholder="مثال: بائع"></label>
            <label class="field">الهاتف<input class="input num" v-model="form.phone" inputmode="tel"></label>
            <label class="field">أجر الساعة (اختياري)<input class="input num" v-model.number="form.rate" inputmode="decimal"></label>
            <label class="field">اللون<input type="color" class="input" v-model="form.color"></label>
            <div class="full" v-if="form.role!=='admin'">
              <div class="bold small">الواجهات المسموحة:</div>
              <label v-for="w in T.cfg.value.workspaces" :key="w.key" class="check" style="margin-inline-end:1.2rem"><input type="checkbox" :value="w.key" v-model="form.ws"> {{ w.icon }} {{ w.name }}</label>
              <div class="hint muted tiny">بدون أي واجهة = يرى صفحته الشخصية فقط (ساعاته والتعليمات)</div>
            </div>
            <div class="full">
              <div class="bold small">جدول الدوام الأسبوعي (يظهر للموظف — اختياري)</div>
              <div class="form-grid" style="grid-template-columns:repeat(auto-fill,minmax(120px,1fr))">
                <label v-for="(d, i) in U.DAY_NAMES" :key="i" class="field small">{{ d }}<input class="input" v-model="form.schedule[i]" placeholder="مثال: مسائي"></label>
              </div>
            </div>
            <label class="check"><input type="checkbox" v-model="form.active"> الحساب فعال</label>
          </div>
          <template #foot>
            <button class="btn primary" :disabled="busy" @click="save">💾 حفظ</button>
            <button class="btn" @click="form=null">إلغاء</button>
            <button v-if="!isNew" class="btn danger right" @click="del">🗑️ حذف المستخدم</button>
          </template>
        </Modal>
      </div>`,
    setup() {
      const users = ref([]);
      const err = ref('');
      const form = ref(null);
      const isNew = ref(false);
      const password = ref('');
      const busy = ref(false);
      const remote = computed(() => T.isRemote());
      const roles = computed(() => T.cfg.value.general.roles);
      const shopWs = computed(() => T.cfg.value.workspaces.filter((w) => w.key !== 'mgr'));
      const token = () => T.auth.tokenFor(T.session.user.username);
      const load = async () => {
        err.value = '';
        try { users.value = U.sortBy(await T.backend().listUsers(token()), (u) => (u.role === 'admin' ? 0 : 1) + U.normAr(u.name || '')); }
        catch (e) {
          err.value = e.code === 'network' ? 'لا يوجد اتصال بالخادم — قائمة المستخدمين تحتاج اتصالاً' : e.message;
          users.value = T.auth.staff();
        }
      };
      onMounted(load);
      const edit = (u) => {
        isNew.value = !u;
        password.value = '';
        form.value = Object.assign({ username: '', name: '', role: 'employee', ws: ['dxn'], shop: 'dxn', active: true, phone: '', job: '', color: T.colorFor(String(Math.random())), rate: null, schedule: {} }, U.clone(u || {}));
        if (!form.value.schedule) form.value.schedule = {};
        if (!form.value.ws) form.value.ws = [];
      };
      // مستخدم جديد: تغيير «محل الحضور» يغير الواجهة المسموحة تلقائياً (ما لم يعدلها المدير يدوياً)
      watch(() => form.value && form.value.shop, (nv, ov) => {
        const f = form.value;
        if (!f || !isNew.value || nv === ov) return;
        if (f.ws.length === 0 || (f.ws.length === 1 && f.ws[0] === ov)) f.ws = nv ? [nv] : [];
      });
      const save = async () => {
        const f = form.value;
        if (!f.name || !f.username) return T.toast('أدخل الاسم واسم المستخدم', 'warn');
        if (isNew.value && !password.value) return T.toast('أدخل كلمة المرور', 'warn');
        busy.value = true;
        try {
          const clean = U.clone(f);
          for (const k of Object.keys(clean.schedule || {})) if (!clean.schedule[k]) delete clean.schedule[k];
          if (clean.rate === '' || clean.rate == null) delete clean.rate;
          await T.backend().saveUser(token(), clean, password.value || undefined);
          T.toast('تم حفظ المستخدم ✓' + (password.value ? ' — كلمة المرور: ' + password.value : ''), 'ok', 5000);
          form.value = null;
          await load();
          T.sync.now('users');
        } catch (e) { T.toast(e.message, 'bad', 5000); }
        busy.value = false;
      };
      const del = async () => {
        if (!(await T.confirm('حذف المستخدم «' + form.value.name + '»؟\nتبقى بياناته وساعات عمله السابقة محفوظة. يمكنك بدلاً من ذلك إيقاف الحساب.', { danger: true, okText: 'حذف' }))) return;
        try { await T.backend().deleteUser(token(), form.value.username); form.value = null; await load(); T.toast('تم الحذف'); T.sync.now('users'); }
        catch (e) { T.toast(e.message, 'bad', 5000); }
      };
      return { users, err, form, isNew, password, busy, remote, roles, shopWs, load, edit, save, del, U, T };
    },
  };
})();
