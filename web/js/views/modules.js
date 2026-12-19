/* واجهات الصفحات: الرئيسية لكل مساحة، الجدول اليومي، سجل القيود، القوائم */
(function () {
  'use strict';
  const T = window.T;
  const U = T.U;
  const { ref, computed, onMounted, nextTick, watch } = Vue;
  const C = T.components;

  const isNarrow = ref(window.innerWidth < 760);
  window.addEventListener('resize', () => (isNarrow.value = window.innerWidth < 760));
  T.isNarrow = isNarrow;

  const visibleFields = (mod) => (mod.fields || []).filter((f) => !f.hidden);
  const fmtVal = (f, v) => {
    if (v == null || v === '') return '';
    if (f.type === 'staff') return T.auth.staffName(v);
    if (f.type === 'money' || f.type === 'formula' || f.type === 'agg') return U.fmtMoney(U.toNum(v));
    if (f.type === 'number') return U.fmtNum(U.toNum(v), 3);
    if (f.type === 'int') return U.fmtNum(U.toNum(v), 0);
    if (f.type === 'date') return U.fmtDate(v);
    if (f.type === 'month') return v.split('-').reverse().map(Number).join('/');
    if (f.type === 'time') return U.fmtTime(v);
    if (f.type === 'check') return v ? '✓' : '';
    if (f.type === 'items') return (v || []).map((it) => it.name + (it.qty > 1 ? ' ×' + it.qty : '')).join('، ');
    return String(v);
  };
  T.fmtVal = fmtVal;
  const expType = (f) => (['money', 'formula', 'agg'].includes(f.type) ? 'money' : f.type === 'number' ? 'number' : f.type === 'int' ? 'int' : f.type === 'date' ? 'date' : f.type === 'time' ? 'time' : 'text');
  const expVal = (f, v) => (['money', 'formula', 'agg', 'number', 'int', 'date', 'time'].includes(f.type) ? v : fmtVal(f, v));
  T.expType = expType; T.expVal = expVal;
  const hlClass = (f, v) => {
    if (v == null) return '';
    if (f.highlight === 'sign') return v > 0.0005 ? 'hl-pos' : v < -0.0005 ? 'hl-neg' : '';
    if (f.highlight === 'nonzero') return Math.abs(v) > 0.0005 ? 'nonzero' : '';
    return '';
  };

  // ======================== الصفحة الرئيسية للمساحة ========================
  const greet = () => { const h = new Date().getHours(); return h < 12 ? 'صباح الخير' : 'مساء الخير'; };

  /** بطاقات الأقسام (تستخدم في رئيسية المحل والمدير) */
  function useTiles(wsRef) {
    return computed(() => {
      const ws = wsRef();
      const out = [];
      const today = U.today();
      for (const key of ws.items || []) {
        if (key.startsWith('page.')) {
          const pg = T.PAGES[key];
          if (!pg || !T.auth.canPage(key)) continue;
          out.push({ key, name: pg.name, icon: pg.icon, color: pg.color, href: '#/ws/' + ws.key + '/p/' + key, sub: '' });
          continue;
        }
        const m = T.mod(key);
        if (!m || m.enabled === false || !T.auth.can('view', m)) continue;
        let sub = '';
        if (m.layout === 'daily') {
          const r = T.db.get(m.key + ':' + today);
          sub = r ? 'اليوم: مسجّل ✓' : 'اليوم: لم يسجل بعد';
        } else if (m.layout === 'list' || m.layout === 'sales') {
          const rows = T.db.list(m.key).filter((r) => r.d.date === today);
          const tf = (m.fields || []).find((f) => f.total && ['money', 'formula'].includes(f.type));
          const n = m.layout === 'sales' ? U.sum(rows, (r) => T.calc.row(m, r.d).items_count || 0) : m.countLabel ? U.sum(rows, (r) => U.toNum(r.d.cases) || 1) : rows.length;
          const unit = m.layout === 'sales' ? 'منتج' : m.countLabel || 'قيد';
          sub = 'اليوم: ' + U.fmtNum(n) + ' ' + unit + (tf && rows.length ? ' — ' + U.fmtMoney(U.sum(rows, (r) => U.toNum(T.calc.row(m, r.d)[tf.key])), true) : '');
        } else if (m.layout === 'catalog') {
          sub = T.db.list(m.key).length + ' عنصر';
        } else if (m.layout === 'attendance') {
          const on = T.att.onShiftNow();
          sub = on.length ? 'في الدوام: ' + on.map((x) => x.staff.name.split(' ')[0]).join('، ') : 'لا أحد في الدوام الآن';
        }
        out.push({ key, name: m.name, icon: m.icon, color: m.color || ws.color, href: '#/ws/' + ws.key + '/m/' + m.key, sub });
      }
      return out;
    });
  }

  /** التعليمات والإعلانات (بطاقة في رئيسية كل واجهة) */
  C.NotesPanel = {
    props: { ws: Object },
    template: `
      <div class="card home-panel">
        <div class="panel-head"><h3>📢 التعليمات والإعلانات</h3>
          <a class="btn sm ghost right" :href="'#/ws/' + ws.key + '/p/page.notes'">{{ T.auth.isSup() ? '✏️ إدارة' : 'عرض الكل' }}</a></div>
        <div class="panel-body">
          <div v-if="!notes.length" class="empty small"><div class="big">📭</div>لا توجد تعليمات حالياً</div>
          <div v-for="n in notes" :key="n.id" class="note-item" :style="{'--c': n.d.color || ws.color}">
            <div class="row nowrap"><span class="bold grow">{{ n.d.pinned ? '📌 ' : '' }}{{ n.d.title }}</span><span class="muted tiny nowrap">{{ U.relTime(n.d.at) }}</span></div>
            <div class="body small">{{ n.d.body }}</div>
          </div>
        </div>
      </div>`,
    setup(p) {
      const notes = computed(() => {
        const me = T.session.user ? U.normalizeUser(T.session.user.username) : '';
        const list = T.db.list('sys.notes').filter((n) => (!n.d.ws || n.d.ws === 'all' || n.d.ws === p.ws.key) && (!n.d.to || !n.d.to.length || n.d.to.includes(me) || T.auth.isSup()));
        return U.sortBy(list, (n) => (n.d.pinned ? 0 : 1) + '-' + (1e13 - (n.d.at || 0))).slice(0, 6);
      });
      return { notes, U, T };
    },
  };

  C.WorkspaceHome = {
    props: { ws: Object },
    template: `
      <div class="home">
        <div class="home-hero" :style="{'--c': ws.color}">
          <div class="grow">
            <div class="hello">{{ greet }}، {{ firstName }} 👋</div>
            <div class="muted">{{ ws.icon }} {{ ws.name }} — {{ U.fmtDate(U.today(), true) }}</div>
          </div>
          <div v-if="isMgr" class="hero-actions">
            <a class="btn primary" href="#/ws/mgr/p/page.reports">📄 تقرير الشهر</a>
            <a v-if="T.auth.canPage('page.notes')" class="btn" href="#/ws/mgr/p/page.notes">📢 إعلان للموظفين</a>
            <a v-if="T.auth.isAdmin()" class="btn ghost hide-sm" :href="'#/ws/mgr/p/page.settings?tab=ws&key=' + ws.key" title="تخصيص الواجهة">⚙️</a>
          </div>
          <a v-else-if="T.auth.isAdmin()" class="btn sm ghost" :href="'#/ws/mgr/p/page.settings?tab=ws&key=' + ws.key">⚙️ تخصيص الواجهة</a>
        </div>
        <ManagerOverview v-if="isMgr" :ws="ws"></ManagerOverview>
        <ClockCard v-if="showClock" :shop="ws.key" compact style="margin-bottom:1rem"></ClockCard>
        <div v-if="isMgr" class="section-title">🗂️ الأقسام</div>
        <div :class="isMgr ? 'sections' : 'tiles'">
          <a v-for="t in tiles" :key="t.key" :class="isMgr ? 'section-card' : 'tile'" :style="{'--c': t.color}" :href="t.href">
            <span class="ic">{{ t.icon }}</span>
            <span class="txt"><span class="nm">{{ t.name }}</span><span v-if="t.sub" class="sub">{{ t.sub }}</span></span>
          </a>
        </div>
        <div v-if="!isMgr" class="home-bottom single">
          <NotesPanel :ws="ws"></NotesPanel>
        </div>
      </div>`,
    setup(p) {
      const tiles = useTiles(() => p.ws);
      const isMgr = computed(() => p.ws.key === 'mgr' || (p.ws.items || []).includes('page.dashboard'));
      const showClock = computed(() => (p.ws.items || []).includes('att.days') && T.session.user && T.session.user.role !== 'admin');
      const firstName = computed(() => String((T.session.user && T.session.user.name) || '').split(' ')[0]);
      return { tiles, isMgr, showClock, firstName, greet: greet(), U, T };
    },
  };

  /** نظرة عامة للمدير: أرقام اليوم والشهر، إجراءات سريعة، تنبيهات */
  C.ManagerOverview = {
    props: { ws: Object },
    template: `
      <div class="mgr-overview">
        <div class="section-title">📈 اليوم <a class="more" href="#/ws/mgr/p/page.dashboard">لوحة المعلومات ←</a></div>
        <div class="kpi-row">
          <div v-for="k in kpis" :key="k.label" class="kpi" :style="{'--c': k.color}">
            <div class="l">{{ k.icon }} {{ k.label }}</div>
            <div class="v num">{{ k.today }}</div>
            <div class="s">اليوم • الشهر: <b class="num">{{ k.month }}</b></div>
            <div v-if="k.todayX" class="s">📦 اليوم {{ k.todayX }} • الشهر {{ k.monthX }}</div>
          </div>
          <div class="kpi" style="--c:#0e7490">
            <div class="l">🟢 في الدوام الآن</div>
            <div class="v num">{{ onShift.length }}</div>
            <div class="s ellipsis">{{ onShift.length ? onShift.map(x => x.staff.name.split(' ')[0]).join('، ') : 'لا أحد حالياً' }}</div>
          </div>
        </div>
        <div class="mgr-split">
          <div class="card home-panel">
            <div class="panel-head"><h3>🔔 تنبيهات</h3><span v-if="alerts.length" class="badge">{{ alerts.length }}</span></div>
            <div class="panel-body alerts-body">
              <div v-if="!alerts.length" class="empty small"><div class="big">✅</div>لا توجد تنبيهات — كل شيء على ما يرام</div>
              <div v-for="(a, i) in alerts" :key="i" class="alert-item">
                <span class="badge" :class="a.type">{{ a.type==='bad' ? '!' : a.type==='warn' ? '⚠' : 'ℹ' }}</span>
                <div class="grow"><div class="bold small">{{ a.title }}</div><div class="muted tiny">{{ a.text }}</div></div>
                <a v-if="a.href" class="btn sm ghost" :href="a.href">عرض</a>
              </div>
            </div>
          </div>
          <NotesPanel :ws="ws"></NotesPanel>
        </div>
      </div>`,
    setup() {
      const today = U.today();
      const ym = U.thisMonth();
      const DEFS = [
        { label: 'دخل محل DXN', icon: '🏪', color: '#b4232b', m: 'dxn.cash', f: 'total' },
        { label: 'مبيعات الأعشاب', icon: '🌿', color: '#3f7d20', m: 'herbs.sales', f: 'amount', x: { f: 'count', suffix: ' منتج' } },
        { label: 'حالات الحجامة', icon: '🩸', color: '#9f1239', m: 'herbs.cupping', f: '__count', count: true },
      ];
      const kpis = computed(() => {
        void T.db.ver.__all;
        return DEFS.filter((d) => T.mod(d.m)).map((d) => {
          const fmt = (v) => (d.count ? U.fmtNum(v, 0) : U.fmtMoney(v, true));
          const x = (p, key) => (d.x ? U.fmtNum(T.calc.sumOf(d.m, d.x.f, p, key), 0) + d.x.suffix : '');
          return Object.assign({}, d, { today: fmt(T.calc.sumOf(d.m, d.f, 'day', today)), month: fmt(T.calc.sumOf(d.m, d.f, 'month', ym)), todayX: x('day', today), monthX: x('month', ym) });
        });
      });
      const onShift = computed(() => T.att.onShiftNow());
      const alerts = computed(() => T.mgrAlerts ? T.mgrAlerts(ym).slice(0, 4) : []);
      return { kpis, onShift, alerts, T };
    },
  };

  // ======================== موزع الصفحات ========================
  C.ModuleView = {
    props: { modKey: String, ws: Object },
    template: `
      <div v-if="!mod" class="empty"><div class="big">🤷</div>الصفحة غير موجودة</div>
      <div v-else-if="!T.auth.can('view', mod)" class="empty"><div class="big">🔒</div>ليست لديك صلاحية لعرض هذه الصفحة</div>
      <template v-else>
        <AttendanceView v-if="mod.layout==='attendance'" :mod="mod" :ws="ws"></AttendanceView>
        <SalesView v-else-if="mod.layout==='sales'" :mod="mod" :ws="ws"></SalesView>
        <ProductsView v-else-if="mod.layout==='catalog' && mod.key==='herbs.products'" :key="mod.key" :mod="mod" :ws="ws"></ProductsView>
        <CatalogView v-else-if="mod.layout==='catalog'" :mod="mod" :ws="ws"></CatalogView>
        <DailyView v-else-if="mod.layout==='daily'" :mod="mod" :ws="ws"></DailyView>
        <ListView v-else :mod="mod" :ws="ws"></ListView>
      </template>`,
    setup(p) {
      const mod = computed(() => T.mod(p.modKey));
      return { mod, T };
    },
  };

  C.ModHead = {
    props: { mod: Object },
    template: `
      <div class="page-head">
        <div class="title"><span>{{ mod.icon }}</span>{{ mod.name }}</div>
        <div class="desc" v-if="mod.desc">{{ mod.desc }}</div>
        <span class="right row">
          <slot></slot>
          <a v-if="T.auth.isAdmin() && mod.key" class="btn sm ghost no-print" :href="'#/ws/mgr/p/page.settings?tab=modules&key=' + mod.key" title="تخصيص الحقول والصلاحيات">⚙️ تخصيص</a>
        </span>
      </div>`,
    setup() { return { T }; },
  };

  // ======================== الجدول اليومي ========================
  C.DailyView = {
    props: { mod: Object, ws: Object },
    template: `
      <div>
        <ModHead :mod="mod"></ModHead>
        <div class="toolbar">
          <PeriodNav v-model="ym"></PeriodNav>
          <span class="muted small" v-if="!isNarrow">✏️ اكتب مباشرة في الجدول — يحفظ تلقائياً</span>
          <span class="right"></span>
          <ExportButtons :build="build" :name="mod.name + ' ' + U.monthLabel(ym)"></ExportButtons>
        </div>
        <div class="table-wrap">
          <table class="grid">
            <thead><tr>
              <th style="width:70px">التاريخ</th><th style="width:80px">اليوم</th>
              <th v-for="f in fields" :key="f.key" :title="f.help || f.formula || ''">{{ f.label }}<span v-if="f.type==='formula' || f.type==='agg'" class="h2">تلقائي</span></th>
            </tr></thead>
            <tbody>
              <tr v-for="r in rows" :key="r.date" :ref="el => { if (r.date === today) todayRow = el }" :class="{today: r.date === today, future: r.date > today, weekend: U.weekday(r.date) === 5, clickable: isNarrow}" @click="isNarrow && open(r)">
                <td class="daycell num">{{ +r.date.slice(8) }}/{{ +r.date.slice(5,7) }}</td>
                <td class="daycell">{{ r.day }}</td>
                <td v-for="f in fields" :key="f.key" :class="{calc: f.type==='formula' || f.type==='agg', total: f.key==='total'}">
                  <template v-if="f.type==='formula' || f.type==='agg' || isNarrow || f.type==='staff' || f.type==='product'">
                    <span :class="['num', hl(f, r.vals[f.key])]">{{ T.fmtVal(f, r.vals[f.key]) }}</span>
                  </template>
                  <CellInput v-else :type="f.type" :options="f.options" :model-value="r.rec ? r.rec.d[f.key] : null" :placeholder="ph(r, f)" :disabled="!canCell(r)" @commit="v => commit(r, f, v)"></CellInput>
                </td>
              </tr>
            </tbody>
            <tfoot v-if="hasTotals"><tr>
              <td colspan="2">المجموع</td>
              <td v-for="f in fields" :key="f.key" class="num">{{ f.total ? U.fmtMoney(totals[f.key]) : '' }}</td>
            </tr></tfoot>
          </table>
        </div>
        <p class="muted tiny" v-if="formulaNotes.length">{{ formulaNotes.join(' • ') }}</p>
        <RecordForm v-if="editing" :mod="mod" :rec="editing.rec" :date="editing.date" :initial="editing.initial" @close="editing=null"></RecordForm>
      </div>`,
    setup(p) {
      const ym = ref(T.route.query.ym || U.thisMonth());
      const today = U.today();
      const todayRow = ref(null);
      const editing = ref(null);
      const fields = computed(() => visibleFields(p.mod));
      const rows = computed(() => T.calc.dailyRows(p.mod, ym.value));
      const totals = computed(() => T.calc.totals(p.mod, rows.value));
      const hasTotals = computed(() => fields.value.some((f) => f.total));
      const user = () => T.session.user.username;
      const inputFields = computed(() => p.mod.fields.filter((f) => !['formula', 'agg'].includes(f.type)));
      const canCell = (r) => (r.rec ? T.auth.can('edit', p.mod, r.rec) : T.auth.can('add', p.mod) && T.auth.can('edit', p.mod, { d: { date: r.date } }));
      const ph = (r, f) => {
        if (r.rec || !f.prevFrom) return '';
        const pv = T.calc.prevValue(p.mod, r.date, f.prevFrom);
        return pv == null || r.date > today ? '' : pv;
      };
      const commit = (r, f, v) => {
        const cur = T.db.get(r.id); // السجل الحالي (وليس نسخة العرض) حتى لا تضيع إدخالات متتالية
        const d = cur ? Object.assign({}, cur.d) : { date: r.date };
        if (v == null || v === '') delete d[f.key]; else d[f.key] = v;
        if (!cur) {
          for (const pf of p.mod.fields) {
            if (pf.prevFrom && d[pf.key] == null) { const pv = T.calc.prevValue(p.mod, r.date, pf.prevFrom); if (pv != null) d[pf.key] = pv; }
          }
        }
        const has = inputFields.value.some((x) => d[x.key] != null && d[x.key] !== '');
        if (!has) { if (cur) T.db.remove(cur.id, user()); return; }
        d.date = r.date;
        T.db.put(p.mod.key, r.id, d, user());
      };
      const open = (r) => {
        if (!canCell(r) && !r.rec) return;
        const initial = { date: r.date };
        if (!r.rec) for (const pf of p.mod.fields) if (pf.prevFrom) { const pv = T.calc.prevValue(p.mod, r.date, pf.prevFrom); if (pv != null) initial[pf.key] = pv; }
        editing.value = { rec: r.rec, date: r.date, initial };
      };
      onMounted(() => nextTick(() => { if (todayRow.value && todayRow.value.scrollIntoView) todayRow.value.scrollIntoView({ block: 'center' }); }));
      const build = () => ({
        title: p.mod.name, subtitle: 'الشهر: ' + U.monthLabel(ym.value),
        columns: [{ label: 'التاريخ', type: 'date' }, { label: 'اليوم' }].concat(fields.value.map((f) => ({ label: f.label, type: expType(f), width: f.width }))),
        rows: rows.value.map((r) => [r.date, r.day].concat(fields.value.map((f) => expVal(f, r.vals[f.key])))),
        totals: hasTotals.value ? ['المجموع', ''].concat(fields.value.map((f) => (f.total ? totals.value[f.key] : null))) : null,
      });
      const formulaNotes = computed(() => fields.value.filter((f) => f.type === 'formula' && f.help).map((f) => f.help));
      return { ym, today, todayRow, rows, fields, totals, hasTotals, commit, canCell, ph, open, editing, build, isNarrow, hl: hlClass, formulaNotes, U, T };
    },
  };

  // ======================== سجل القيود ========================
  // ثلاثة أشكال: جدول تكتب فيه مباشرة (كمبيوتر)، بطاقات مجمعة حسب اليوم (هاتف)، أو جدول عادي
  const isCalcF = (f) => f.type === 'formula' || f.type === 'agg';
  const noInline = (f) => isCalcF(f) || ['staff', 'product', 'items', 'longtext', 'check', 'time', 'month'].includes(f.type);
  const emptyV = (v) => v == null || v === '';
  C.ListView = {
    props: { mod: Object, ws: Object },
    template: `
      <div>
        <ModHead :mod="mod"></ModHead>
        <div class="toolbar">
          <PeriodNav v-model="key" :period="period"></PeriodNav>
          <span class="search"><input class="input" v-model="q" placeholder="بحث…" style="width:170px"></span>
          <button v-if="canAdd" class="btn primary" @click="add">➕ {{ sheet ? 'إضافة بنموذج' : 'إضافة' }}</button>
          <span class="right"></span>
          <ExportButtons :build="build" :name="(mod.printTitle || mod.name) + ' ' + periodLabel"></ExportButtons>
        </div>
        <div class="stat-strip">
          <span class="stat"><b class="num">{{ count }}</b> {{ unit }}</span>
          <span v-for="f in totalCols" :key="f.key" class="stat"><span class="muted">{{ f.label }}:</span> <b class="num">{{ fmtTotal(f, totals[f.key]) }}</b></span>
          <span v-if="sheet" class="muted small hint-inline">✏️ اكتب مباشرة في الجدول — يحفظ تلقائياً، والسطر الأخير لإضافة {{ unit }} جديدة</span>
        </div>

        <!-- جدول للكتابة المباشرة (مثل الإكسل) -->
        <div v-if="sheet" class="table-wrap">
          <table class="grid sheet">
            <thead><tr>
              <th style="width:28px">#</th><th style="width:118px">التاريخ</th><th style="width:54px">اليوم</th>
              <th v-for="f in cols" :key="f.key" :style="f.width ? {minWidth: f.width + 'px'} : null" :title="f.help || f.formula || ''">{{ f.label }}<span v-if="f.required" class="req">*</span><span v-if="isCalc(f)" class="h2">تلقائي</span></th>
              <th class="no-print" :style="{width: inv ? '96px' : '64px'}"></th>
            </tr></thead>
            <tbody>
              <tr v-for="(r, i) in rows" :key="r.id" :class="{today: r.date === today, band: r.band}">
                <td class="muted tiny">{{ i + 1 }}</td>
                <td><CellInput type="date" :model-value="r.date" :disabled="!canEdit(r)" @commit="v => setDate(r, v)"></CellInput></td>
                <td class="daycell">{{ U.dayName(r.date) }}</td>
                <td v-for="f in cols" :key="f.key" :class="{calc: isCalc(f), missing: f.required && empty(r.vals[f.key]) && !r.rec.d.cases}">
                  <span v-if="noInline(f)" :class="['num', hl(f, r.vals[f.key])]">{{ T.fmtVal(f, r.vals[f.key]) }}</span>
                  <CellInput v-else :type="f.type" :options="f.options" :list="listId(f)" :model-value="r.rec.d[f.key]" :placeholder="legacyPh(r, f)" :disabled="!canEdit(r)" @commit="v => setField(r, f, v)"></CellInput>
                </td>
                <td class="no-print nowrap"><button v-if="inv" class="btn sm ghost icon" :title="'طباعة فاتورة' + (invCode(r) ? ' ' + invCode(r) : '')" @click="invoice(r)">🧾</button><button class="btn sm ghost icon" title="فتح بالنموذج" @click="edit(r)">✏️</button><button v-if="canDel(r)" class="btn sm ghost icon" title="حذف السطر" @click="del(r)">🗑️</button></td>
              </tr>
              <tr v-if="canAdd" ref="newRow" class="new-row no-print" @focusout="newOut">
                <td class="muted">＋</td>
                <td><CellInput type="date" :model-value="newDate" @commit="setNewDate"></CellInput></td>
                <td class="daycell">{{ U.dayName(newDate) }}</td>
                <td v-for="(f, j) in cols" :key="f.key">
                  <span v-if="noInline(f)" class="num muted">{{ draft ? T.fmtVal(f, draftVals[f.key]) : '' }}</span>
                  <CellInput v-else :type="f.type" :options="f.options" :list="listId(f)" :model-value="draft ? draft.d[f.key] : null" :placeholder="j === firstInput && !draft ? 'اكتب هنا لإضافة ' + unit + ' جديدة…' : ''" @commit="v => setNew(f, v)"></CellInput>
                </td>
                <td></td>
              </tr>
            </tbody>
            <tfoot v-if="hasTotals"><tr>
              <td colspan="3">المجموع ({{ count }} {{ unit }})</td>
              <td v-for="f in cols" :key="f.key" class="num">{{ f.total ? fmtTotal(f, totals[f.key]) : '' }}</td><td class="no-print"></td>
            </tr></tfoot>
          </table>
          <datalist v-for="f in sugFields" :key="f.key" :id="listId(f)"><option v-for="o in sugs(f)" :key="o" :value="o"></option></datalist>
        </div>

        <!-- بطاقات للهاتف -->
        <div v-else-if="cards">
          <div v-if="!rows.length" class="card empty"><div class="big">{{ mod.icon }}</div>لا توجد قيود في {{ periodLabel }}<br><button v-if="canAdd" class="btn primary" style="margin-top:.8rem" @click="add">➕ إضافة</button></div>
          <template v-for="g in dayGroups" :key="g.date">
            <div class="day-head"><span class="bold">{{ U.dayName(g.date) }} {{ U.fmtDate(g.date) }}</span><span class="muted small">{{ g.n }} {{ unit }}<template v-if="mainTotal"> • {{ U.fmtMoney(g.total, true) }}</template></span></div>
            <div v-for="r in g.rows" :key="r.id" class="rec-card" @click="edit(r)">
              <div class="row nowrap"><span class="bold grow ellipsis">{{ title(r) }}</span><span v-if="mainTotal && !empty(r.vals[mainTotal.key])" class="num bold">{{ T.fmtVal(mainTotal, r.vals[mainTotal.key]) }}</span><button v-if="inv" class="btn sm ghost icon" title="طباعة فاتورة" @click.stop="invoice(r)">🧾</button></div>
              <div class="rec-meta">
                <template v-for="f in metaCols" :key="f.key"><span v-if="!empty(r.vals[f.key])"><span class="muted">{{ f.label }}:</span>
                  <a v-if="f.type==='phone'" class="num" :href="'tel:' + r.vals[f.key]" @click.stop>{{ r.vals[f.key] }} 📞</a>
                  <b v-else :class="hl(f, r.vals[f.key])">{{ T.fmtVal(f, r.vals[f.key]) }}</b></span></template>
              </div>
            </div>
          </template>
          <button v-if="canAdd" class="fab" @click="add" :title="'إضافة ' + unit">＋</button>
        </div>

        <!-- جدول عادي -->
        <template v-else>
          <div v-if="!rows.length" class="card empty"><div class="big">{{ mod.icon }}</div>لا توجد قيود في {{ periodLabel }}<br><button v-if="canAdd" class="btn primary" style="margin-top:.8rem" @click="add">➕ إضافة أول قيد</button></div>
          <div v-else class="table-wrap">
            <table class="grid">
              <thead><tr>
                <th>التاريخ</th><th>اليوم</th>
                <th v-for="f in cols" :key="f.key" :title="f.formula || f.help || ''">{{ f.label }}</th>
                <th style="width:40px"></th>
              </tr></thead>
              <tbody>
                <template v-for="g in groups" :key="g.key">
                  <tr v-if="g.label" class="group-row"><td :colspan="cols.length + 3">{{ g.label }} <span class="muted small">({{ g.rows.length }})</span></td></tr>
                  <tr v-for="r in g.rows" :key="r.id" class="clickable" :class="{today: r.date === today}" @click="edit(r)">
                    <td class="daycell num">{{ U.fmtDate(r.date) }}</td>
                    <td class="daycell">{{ U.dayName(r.date) }}</td>
                    <td v-for="f in cols" :key="f.key" :class="{l: ['text', 'longtext', 'product'].includes(f.type), calc: f.type==='formula'}"><span :class="hl(f, r.vals[f.key])">{{ T.fmtVal(f, r.vals[f.key]) }}</span></td>
                    <td class="nowrap"><button v-if="inv" class="btn sm ghost icon" title="طباعة فاتورة" @click.stop="invoice(r)">🧾</button><span class="muted">✏️</span></td>
                  </tr>
                  <tr v-if="g.label && g.totals" class="sub-total">
                    <td colspan="2">مجموع {{ g.label }}</td>
                    <td v-for="f in cols" :key="f.key" class="num">{{ f.total ? fmtTotal(f, g.totals[f.key]) : '' }}</td><td></td>
                  </tr>
                </template>
              </tbody>
              <tfoot v-if="hasTotals"><tr>
                <td colspan="2">المجموع ({{ count }})</td>
                <td v-for="f in cols" :key="f.key" class="num">{{ f.total ? fmtTotal(f, totals[f.key]) : '' }}</td><td></td>
              </tr></tfoot>
            </table>
          </div>
        </template>
        <div v-if="consts.length && T.auth.isAdmin()" class="muted tiny" style="margin-top:.5rem">الثوابت المستخدمة: <span v-for="c in consts" :key="c.k" class="badge" style="margin-inline-end:.3rem">{{ c.label }} = {{ c.v }}</span></div>
        <RecordForm v-if="editing" :mod="mod" :rec="editing.rec" :date="editing.date" @close="editing=null"></RecordForm>
        <InvoicePrint v-if="invoicing" :key="invoicing.id" :mod="mod" :rec="invoicing" @close="invoicing=null"></InvoicePrint>
      </div>`,
    setup(p) {
      const period = computed(() => p.mod.period || 'month');
      // فاتورة الزبون (جدول الحجامة)
      const inv = computed(() => T.invoice.supports(p.mod));
      const invoicing = ref(null);
      const invoice = (r) => { const rec = T.db.get(r.rec ? r.rec.id : r.id); if (rec) invoicing.value = rec; };
      const invCode = (r) => T.invoice.codeOf(p.mod, r.rec);
      const qym = T.route.query.ym;
      const key = ref(period.value === 'year' ? (qym || U.today()).slice(0, 4) : qym || U.thisMonth());
      const q = ref('');
      const today = U.today();
      const editing = ref(null);
      const user = () => T.session.user.username;
      const cols = computed(() => visibleFields(p.mod).filter((f) => f.key !== 'date'));
      const sheet = computed(() => !!p.mod.inline && !isNarrow.value);
      const cards = computed(() => isNarrow.value);
      const unit = computed(() => p.mod.countLabel || 'قيد');
      const periodLabel = computed(() => (period.value === 'year' ? 'سنة ' + key.value : U.monthLabel(key.value)));
      const canAdd = computed(() => T.auth.can('add', p.mod));
      const canEdit = (r) => T.auth.can('edit', p.mod, r.rec);
      const canDel = (r) => T.auth.can('delete', p.mod, r.rec);

      // سطر الإدخال الجديد: يبقى «مسودة» في مكانه حتى يخرج المستخدم منه
      const draftId = ref(null);
      const draft = computed(() => (draftId.value ? T.db.get(draftId.value) || null : null));
      const draftVals = computed(() => (draft.value ? T.calc.row(p.mod, draft.value.d) : {}));
      const newDate = ref(period.value === 'month' && key.value !== U.thisMonth() ? key.value + '-01' : today);
      watch(key, (k) => { if (period.value === 'month') newDate.value = k === U.thisMonth() ? today : k + '-01'; });

      const rows = computed(() => {
        let r = T.calc.listRows(p.mod, period.value, key.value).filter((x) => x.id !== draftId.value);
        if (q.value) r = r.filter((x) => U.textMatch(cols.value.map((f) => fmtVal(f, x.vals[f.key])).join(' ') + (inv.value ? ' ' + invCode(x) : ''), q.value));
        r = U.sortBy(r, (x) => (x.date || '') + String(x.rec.d._ts || 0).padStart(14, '0'));
        let band = false, last = null;
        for (const x of r) { if (x.date !== last) { band = !band; last = x.date; } x.band = band; }
        return r;
      });
      const groups = computed(() => {
        const gb = p.mod.groupBy;
        if (!gb) return [{ key: 'all', rows: rows.value }];
        const map = new Map();
        for (const r of rows.value) {
          let k, label;
          if (gb === 'quarter') { k = 'Q' + U.quarterOf(r.date); label = 'الربع ' + k.slice(1) + ' (' + k + ')'; }
          else if (gb === 'month') { k = r.date.slice(0, 7); label = U.monthLabel(k); }
          else { k = r.date; label = U.fmtDate(k, true); }
          if (!map.has(k)) map.set(k, { key: k, label, rows: [] });
          map.get(k).rows.push(r);
        }
        const out = Array.from(map.values()).sort((a, b) => (a.key < b.key ? -1 : 1));
        out.forEach((g) => (g.totals = T.calc.totals(p.mod, g.rows)));
        return out;
      });
      const nOf = (r) => U.toNum(r.rec.d.cases) || 1;
      const count = computed(() => (p.mod.countLabel ? U.sum(rows.value, nOf) : rows.value.length));
      const totals = computed(() => T.calc.totals(p.mod, rows.value));
      const hasTotals = computed(() => cols.value.some((f) => f.total));
      const totalCols = computed(() => cols.value.filter((f) => f.total));
      const fmtTotal = (f, v) => (f.type === 'int' ? U.fmtNum(v || 0, 0) : f.type === 'number' ? U.fmtNum(v || 0, 3) : U.fmtMoney(v));
      const mainTotal = computed(() => cols.value.find((f) => f.total && ['money', 'formula'].includes(f.type)) || null);
      const titleField = computed(() => cols.value.find((f) => ['text', 'product', 'staff'].includes(f.type) && !f.hidden) || null);
      const metaCols = computed(() => cols.value.filter((f) => f !== mainTotal.value && f !== titleField.value));
      const title = (r) => {
        const f = titleField.value;
        const v = f ? fmtVal(f, r.vals[f.key]) : '';
        if (v) return v;
        if (r.rec.d.cases) return 'سجل يومي قديم — ' + r.rec.d.cases + ' ' + unit.value;
        return p.mod.name;
      };
      const dayGroups = computed(() => {
        const out = [];
        for (const r of rows.value.slice().reverse()) {
          let g = out[out.length - 1];
          if (!g || g.date !== r.date) out.push((g = { date: r.date, rows: [], n: 0, total: 0 }));
          g.rows.push(r);
          g.n += p.mod.countLabel ? nOf(r) : 1;
          if (mainTotal.value) g.total += U.toNum(r.vals[mainTotal.value.key]) || 0;
        }
        return out;
      });
      const firstInput = computed(() => cols.value.findIndex((f) => !noInline(f)));
      const sugFields = computed(() => cols.value.filter((f) => !noInline(f) && f.type !== 'select' && (f.suggest || f.autofill)));
      const listId = (f) => (sugFields.value.includes(f) ? 'ls-' + p.mod.key.replace(/\W/g, '') + '-' + f.key : null);
      const sugs = (f) => T.calc.suggestions(p.mod, f);
      const legacyPh = (r, f) => (titleField.value === f && r.rec.d.cases && emptyV(r.rec.d[f.key]) ? 'سجل يومي قديم — ' + r.rec.d.cases + ' ' + unit.value : '');

      const withAutofill = (d, f, exceptId) => {
        if (!f.autofill || emptyV(d[f.key])) return 0;
        const src = T.calc.findPrevious(p.mod, f.key, d[f.key], exceptId);
        if (!src) return 0;
        let n = 0;
        for (const k of f.autofill) if (emptyV(d[k]) && !emptyV(src.d[k])) { d[k] = src.d[k]; n++; }
        if (n) T.toast('✨ تم ملء بيانات «' + d[f.key] + '» من زيارة سابقة', 'info', 2500);
        return n;
      };
      const setField = (r, f, v) => {
        const cur = T.db.get(r.id);
        if (!cur) return;
        const d = Object.assign({}, cur.d);
        if (emptyV(v)) delete d[f.key]; else d[f.key] = v;
        withAutofill(d, f, r.id);
        T.db.put(p.mod.key, r.id, d, user());
      };
      const okDate = (date) => {
        if (!T.auth.can('edit', p.mod, { d: { date } })) { T.toast(T.auth.lockReason(p.mod), 'warn', 4000); return false; }
        return true;
      };
      const setDate = (r, v) => {
        if (!v) return T.toast('التاريخ مطلوب', 'warn');
        if (!okDate(v)) return;
        const cur = T.db.get(r.id);
        if (cur) T.db.put(p.mod.key, r.id, Object.assign({}, cur.d, { date: v }), user());
      };
      const setNew = (f, v) => {
        if (!draftId.value) {
          if (emptyV(v)) return;
          if (!okDate(newDate.value)) return;
          const d = { date: newDate.value, _ts: Date.now(), [f.key]: v };
          for (const x of p.mod.fields) if (x.default != null && d[x.key] == null) d[x.key] = x.default;
          withAutofill(d, f, null);
          const id = p.mod.key + ':' + U.uid();
          T.db.put(p.mod.key, id, d, user());
          draftId.value = id;
          return;
        }
        setField({ id: draftId.value }, f, v);
      };
      const setNewDate = (v) => {
        if (!v) return;
        newDate.value = v;
        if (draftId.value) setDate({ id: draftId.value }, v);
      };
      const newRow = ref(null);
      const newOut = () => setTimeout(() => {
        if (newRow.value && newRow.value.contains(document.activeElement)) return;
        draftId.value = null; // ينتقل السطر إلى مكانه في الجدول ويظهر سطر جديد فارغ
      }, 0);
      const del = async (r) => {
        if (!(await T.confirm('حذف هذا السطر نهائياً؟', { danger: true, okText: 'حذف' }))) return;
        T.db.remove(r.id, user());
        T.toast('تم الحذف');
      };
      const add = () => (editing.value = { rec: null, date: period.value === 'month' && key.value !== U.thisMonth() ? key.value + '-01' : today });
      const edit = (r) => (editing.value = { rec: r.rec });
      const consts = computed(() => Object.entries(p.mod.constants || {}).map(([k, v]) => ({ k, v, label: (p.mod.constLabels || {})[k] || k })));
      const sheetOf = (title, list, sub) => {
        const t = T.calc.totals(p.mod, list);
        const n = p.mod.countLabel ? U.sum(list, nOf) : list.length;
        return {
          title, subtitle: sub, sheetName: title,
          columns: [{ label: 'التاريخ', type: 'date' }, { label: 'اليوم' }].concat(cols.value.map((f) => ({ label: f.label, type: expType(f), width: f.width }))),
          rows: list.map((r) => [r.date, U.dayName(r.date)].concat(cols.value.map((f) => (titleField.value === f && emptyV(r.vals[f.key]) && r.rec.d.cases ? title2(r) : expVal(f, r.vals[f.key]))))),
          totals: hasTotals.value ? ['المجموع', n + ' ' + unit.value].concat(cols.value.map((f) => (f.total ? t[f.key] : null))) : null,
        };
      };
      const title2 = (r) => 'سجل يومي قديم — ' + r.rec.d.cases + ' ' + unit.value;
      const build = () => {
        const name = p.mod.printTitle || p.mod.name;
        if (p.mod.groupBy && groups.value.length > 1) {
          const sheets = groups.value.map((g) => sheetOf(g.label, g.rows, name + ' — ' + periodLabel.value));
          sheets.unshift(sheetOf(name, rows.value, periodLabel.value + ' — كل القيود'));
          return sheets;
        }
        return sheetOf(name, rows.value, (period.value === 'month' ? 'لشهر ' : '') + periodLabel.value);
      };
      return { inv, invoicing, invoice, invCode, period, key, q, today, cols, rows, groups, totals, hasTotals, totalCols, count, unit, fmtTotal, periodLabel, add, edit, editing, build, consts,
        sheet, cards, canAdd, canEdit, canDel, draft, draftVals, newDate, newRow, newOut, setNew, setNewDate, setField, setDate, del, firstInput,
        sugFields, listId, sugs, legacyPh, dayGroups, mainTotal, metaCols, title, isCalc: isCalcF, noInline, empty: emptyV, hl: hlClass, U, T };
    },
  };

  // ======================== القوائم (المنتجات) ========================
  C.CatalogView = {
    props: { mod: Object, ws: Object },
    template: `
      <div>
        <ModHead :mod="mod"></ModHead>
        <div class="toolbar">
          <span class="search"><input class="input" v-model="q" placeholder="ابحث بالاسم…" style="width:200px"></span>
          <span v-if="stock" class="btn-group">
            <button v-for="f in filters" :key="f.k" class="chip" :class="{active: filter===f.k}" @click="filter=f.k">{{ f.l }} <span v-if="f.n != null" class="badge">{{ f.n }}</span></button>
          </span>
          <button v-if="T.auth.can('add', mod)" class="btn primary" @click="add">➕ منتج جديد</button>
          <span class="right"></span>
          <ExportButtons :build="build" :name="mod.name"></ExportButtons>
        </div>
        <div v-if="!rows.length" class="card empty"><div class="big">{{ mod.icon }}</div>لا توجد عناصر</div>
        <div v-else class="table-wrap">
          <table class="grid">
            <thead><tr>
              <th style="width:40px">#</th>
              <th v-for="f in cols" :key="f.key" @click="sort(f.key)" style="cursor:pointer">{{ f.label }} <span v-if="sortKey===f.key">{{ sortDir > 0 ? '▲' : '▼' }}</span></th>
              <th v-if="stock" class="no-print">إجراءات</th>
            </tr></thead>
            <tbody>
              <tr v-for="(r, i) in rows" :key="r.id" class="clickable" @click="edit(r)">
                <td class="muted">{{ i + 1 }}</td>
                <td v-for="f in cols" :key="f.key" :class="{l: f.key==='name' || f.type==='text', calc: f.type==='formula'}">
                  <template v-if="stock && f.key === stock.qtyField"><span class="bold num" :class="{bad: r.vals[f.key] <= 0, warn: r.vals[f.key] > 0 && r.vals[f.key] <= lowStock}">{{ U.fmtNum(r.vals[f.key], 3) }}</span></template>
                  <template v-else-if="f.type==='month' && r.vals[f.key]">
                    <span class="num">{{ T.fmtVal(f, r.vals[f.key]) }}</span>
                    <span v-if="r.exp && r.exp.state==='expired'" class="badge bad">منتهي</span>
                    <span v-else-if="r.exp && r.exp.state==='soon'" class="badge warn">{{ r.exp.days }} يوم</span>
                  </template>
                  <template v-else>{{ T.fmtVal(f, r.vals[f.key]) }}</template>
                </td>
                <td v-if="stock" class="no-print" @click.stop>
                  <button class="btn sm ghost" title="جرد / تعديل الكمية" @click="adjust(r)">📦</button>
                  <button class="btn sm ghost" title="نقل إلى المنتهية الصلاحية" @click="expire(r)">⏳</button>
                </td>
              </tr>
            </tbody>
            <tfoot><tr><td></td>
              <td v-for="f in cols" :key="f.key" class="num">{{ f.key==='name' ? rows.length + ' منتج' : f.total ? U.fmtMoney(totals[f.key]) : '' }}</td>
              <td v-if="stock"></td>
            </tr></tfoot>
          </table>
        </div>
        <RecordForm v-if="editing" :mod="mod" :rec="editing.rec" :initial="editing.initial" @close="editing=null" @saved="afterSave"></RecordForm>
      </div>`,
    setup(p) {
      const q = ref('');
      const filter = ref('all');
      const sortKey = ref('name');
      const sortDir = ref(1);
      const editing = ref(null);
      const stock = computed(() => p.mod.stock || null);
      const lowStock = computed(() => +T.cfg.value.general.lowStock || 0);
      const cols = computed(() => visibleFields(p.mod));
      const all = computed(() => T.db.list(p.mod.key).map((rec) => {
        const d = Object.assign({}, rec.d);
        if (stock.value) d[stock.value.qtyField] = T.stock.current(rec);
        const exp = T.stock.expiryState(rec.d.expiry);
        return { id: rec.id, rec, vals: T.calc.row(p.mod, d), exp };
      }));
      const filters = computed(() => {
        const a = all.value;
        return [
          { k: 'all', l: 'الكل', n: a.length },
          { k: 'soon', l: 'قارب على الانتهاء', n: a.filter((r) => r.exp && r.exp.state === 'soon').length },
          { k: 'expired', l: 'منتهي', n: a.filter((r) => r.exp && r.exp.state === 'expired').length },
          { k: 'low', l: 'مخزون منخفض', n: a.filter((r) => stock.value && r.vals[stock.value.qtyField] <= lowStock.value).length },
        ];
      });
      const rows = computed(() => {
        let r = all.value.filter((x) => U.textMatch(x.vals.name || '', q.value));
        if (filter.value === 'soon') r = r.filter((x) => x.exp && x.exp.state === 'soon');
        if (filter.value === 'expired') r = r.filter((x) => x.exp && x.exp.state === 'expired');
        if (filter.value === 'low') r = r.filter((x) => stock.value && x.vals[stock.value.qtyField] <= lowStock.value);
        return U.sortBy(r, (x) => { const v = x.vals[sortKey.value]; return typeof v === 'string' ? U.normAr(v) : v; }, sortDir.value);
      });
      const totals = computed(() => T.calc.totals(p.mod, rows.value));
      const sort = (k) => { if (sortKey.value === k) sortDir.value *= -1; else { sortKey.value = k; sortDir.value = 1; } };
      const add = () => (editing.value = { rec: null, initial: {} });
      const edit = (r) => {
        const initial = Object.assign({}, r.rec.d);
        if (stock.value) initial[stock.value.qtyField] = r.vals[stock.value.qtyField];
        editing.value = { rec: null, editRec: r.rec, initial, current: r.vals[stock.value ? stock.value.qtyField : 'x'] };
        // نستخدم نموذجاً بقيم «الكمية الحالية» ثم نحفظ فوق السجل الأصلي
        editing.value = { rec: Object.assign({}, r.rec, { d: initial }), orig: r.rec, current: initial[stock.value ? stock.value.qtyField : 'x'] };
      };
      const afterSave = (id) => {
        if (!stock.value || !editing.value) return;
        const rec = T.db.get(id);
        if (!rec) return;
        const qf = stock.value.qtyField;
        const orig = editing.value.orig;
        const newQty = U.toNum(rec.d[qf]);
        if (!orig || newQty !== U.toNum(editing.value.current)) {
          T.db.put(p.mod.key, id, Object.assign({}, rec.d, { qtyAt: Date.now() }), T.session.user.username);
        } else {
          T.db.put(p.mod.key, id, Object.assign({}, rec.d, { [qf]: orig.d[qf], qtyAt: orig.d.qtyAt }), T.session.user.username);
        }
      };
      const adjust = async (r) => {
        const qf = stock.value.qtyField;
        const v = await T.prompt('الكمية الفعلية الموجودة الآن من «' + r.vals.name + '»:', String(r.vals[qf]), { title: '📦 جرد المنتج', type: 'number' });
        if (v == null || v === '') return;
        const n = U.toNum(v);
        if (n == null) return T.toast('رقم غير صحيح', 'warn');
        T.db.put(p.mod.key, r.id, Object.assign({}, r.rec.d, { [qf]: n, qtyAt: Date.now() }), T.session.user.username);
        T.toast('تم تحديث الكمية ✓');
      };
      const expire = async (r) => {
        const em = T.mod(stock.value.expiredModule);
        if (!em) return T.toast('صفحة المنتجات المنتهية غير مفعلة', 'warn');
        const v = await T.prompt('كم قطعة منتهية الصلاحية من «' + r.vals.name + '»؟ (ستخصم من المخزون)', '1', { title: '⏳ نقل للمنتهية الصلاحية', type: 'number' });
        const n = U.toNum(v);
        if (!n) return;
        T.db.put(em.key, em.key + ':' + U.uid(), { date: U.today(), product: r.vals.name, pid: r.id, qty: n, price: r.vals.price, deduct: true, _ts: Date.now() }, T.session.user.username);
        T.toast('تم النقل إلى المنتهية الصلاحية ✓');
      };
      const build = () => ({
        title: p.mod.name, subtitle: 'بتاريخ ' + U.fmtDate(U.today()) + (filter.value !== 'all' ? ' — ' + filters.value.find((f) => f.k === filter.value).l : ''),
        columns: [{ label: '#', type: 'int' }].concat(cols.value.map((f) => ({ label: f.label, type: expType(f), width: f.width }))),
        rows: rows.value.map((r, i) => [i + 1].concat(cols.value.map((f) => (f.type === 'month' ? fmtVal(f, r.vals[f.key]) : expVal(f, r.vals[f.key]))))),
        totals: [null].concat(cols.value.map((f) => (f.key === 'name' ? rows.value.length + ' منتج' : f.total ? totals.value[f.key] : null))),
      });
      return { q, filter, filters, rows, cols, totals, stock, lowStock, sort, sortKey, sortDir, add, edit, editing, afterSave, adjust, expire, build, U, T };
    },
  };
})();
