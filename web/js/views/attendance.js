/* الحضور وساعات العمل + صفحة الموظف الشخصية */
(function () {
  'use strict';
  const T = window.T;
  const U = T.U;
  const { ref, computed, watch } = Vue;
  const C = T.components;

  /** ورقة تصدير ساعات موظف لشهر (نفس شكل ملف Excel الأصلي) */
  T.hoursSheet = function (username, ym) {
    const shifts = T.att.shifts();
    const name = T.auth.staffName(username);
    const columns = [{ label: 'التاريخ', type: 'date' }, { label: 'اليوم' }];
    for (const s of shifts) columns.push({ label: s.name + ' — من', type: 'time' }, { label: s.name + ' — إلى', type: 'time' });
    columns.push({ label: 'المجموع', type: 'duration' }, { label: 'ملاحظة' });
    let total = 0, days = 0;
    const rows = U.monthDays(ym).map((date) => {
      const r = T.att.get(username, date);
      const d = r ? r.d : {};
      const m = T.att.minutes(d);
      total += m; if (m > 0) days++;
      const row = [date, U.dayName(date)];
      for (const s of shifts) row.push(d[s.key + '_in'] || null, d[s.key + '_out'] || null);
      row.push(m ? U.fmtDuration(m) : '', d.note || '');
      return row;
    });
    const totals = ['المجموع', ''];
    for (let i = 0; i < shifts.length * 2; i++) totals.push('');
    totals.push(U.fmtDuration(total), days + ' يوم');
    return { title: 'ساعات عمل ' + name, sheetName: name, subtitle: 'الشهر: ' + U.monthLabel(ym) + ' — المجموع: ' + U.fmtHours(total) + ' — أيام العمل: ' + days, columns, rows, totals, total, days };
  };

  T.staffFor = function (wsKey) {
    return U.sortBy(T.auth.staff().filter((s) => s.active !== false && (!wsKey || wsKey === 'mgr' || (s.ws || []).includes(wsKey) || s.shop === wsKey) && (s.role !== 'admin' || s.shop)), 'name');
  };

  // ---------------- بطاقة الحضور السريع ----------------
  C.ClockCard = {
    props: { shop: String, compact: Boolean },
    template: `
      <div class="card clock-card" v-if="user">
        <div class="grow">
          <div class="muted small">{{ clock.date }}</div>
          <div class="big-time">{{ clock.time }}</div>
          <div v-if="open" class="bold ok">🟢 في الدوام منذ {{ U.fmtTime(open.since) }} — {{ open.shift.name }}</div>
          <div v-else-if="action.type==='done'" class="bold muted">✅ تم تسجيل كل فترات اليوم</div>
          <div v-else class="muted">لم تسجل حضورك {{ action.shift ? 'لـ' + action.shift.name : '' }} بعد</div>
          <div v-if="todayText" class="small muted">اليوم: {{ todayText }}</div>
        </div>
        <div v-if="!allowed" class="small muted" style="max-width:260px">تسجيل الحضور من الهاتف غير مفعّل — سجّل من جهاز المحل</div>
        <button v-else-if="action.type==='in'" class="btn ok xl" style="width:auto;min-width:220px" @click="go">✅ تسجيل الحضور</button>
        <button v-else-if="action.type==='out'" class="btn danger xl" style="width:auto;min-width:220px" @click="go">👋 تسجيل الانصراف</button>
      </div>`,
    setup(p) {
      const clock = T.useClock();
      const user = computed(() => T.session.user);
      const tick = ref(0);
      setInterval(() => tick.value++, 30000);
      const action = computed(() => { void tick.value; void T.db.ver['att.days']; return user.value ? T.att.nextAction(user.value.username) : {}; });
      const open = computed(() => { void tick.value; void T.db.ver['att.days']; return user.value ? T.att.open(user.value.username) : null; });
      const allowed = computed(() => T.device.mode === 'shared' || T.cfg.value.general.phoneClock !== false);
      const todayText = computed(() => {
        if (!user.value) return '';
        const r = T.att.get(user.value.username, U.today());
        if (!r) return '';
        const parts = T.att.shifts().filter((s) => r.d[s.key + '_in']).map((s) => s.name.replace('الفترة ', '') + ' ' + U.fmtTime(r.d[s.key + '_in']) + ' ← ' + (r.d[s.key + '_out'] ? U.fmtTime(r.d[s.key + '_out']) : '…'));
        return parts.join(' | ') + ' (' + U.fmtDuration(T.att.minutes(r.d)) + ')';
      });
      const go = async () => {
        const a = T.att.nextAction(user.value.username);
        if (a.type === 'done') return;
        const shifts = T.att.shifts();
        let msg = (a.type === 'in' ? 'تسجيل حضور ' : 'تسجيل انصراف ') + a.shift.name + ' الساعة ' + U.fmtTime(a.time);
        if (!(await T.confirm(msg, { okText: 'تأكيد' }))) return;
        T.att.apply(user.value.username, a, p.shop || user.value.shop);
        T.toast(a.type === 'in' ? 'تم تسجيل الحضور ✓' : 'تم تسجيل الانصراف ✓ — يعطيك العافية');
        void shifts;
      };
      return { clock, user, action, open, allowed, todayText, go, U };
    },
  };

  // ---------------- جدول ساعات موظف ----------------
  C.HoursGrid = {
    props: { username: String, ym: String, shop: String },
    template: `
      <div class="table-wrap">
        <table class="grid">
          <thead>
            <tr><th rowspan="2">التاريخ</th><th rowspan="2">اليوم</th><th v-for="s in shifts" :key="s.key" colspan="2">{{ s.name }}</th><th rowspan="2">المجموع</th><th rowspan="2">ملاحظة</th></tr>
            <tr><template v-for="s in shifts" :key="s.key+'h'"><th style="top:34px">من</th><th style="top:34px">إلى</th></template></tr>
          </thead>
          <tbody>
            <tr v-for="r in rows" :key="r.date" :class="{today: r.date===today, future: r.date > today, weekend: U.weekday(r.date)===5}">
              <td class="daycell num">{{ +r.date.slice(8) }}/{{ +r.date.slice(5,7) }}</td>
              <td class="daycell">{{ r.day }}</td>
              <template v-for="s in shifts" :key="s.key">
                <td><TimeInput cls="cell" :hint="s" :model-value="r.d[s.key+'_in']" :disabled="!can(r)" @commit="v => set(r, s.key+'_in', v)"></TimeInput></td>
                <td><TimeInput cls="cell" :hint="s" :model-value="r.d[s.key+'_out']" :disabled="!can(r)" @commit="v => set(r, s.key+'_out', v)"></TimeInput></td>
              </template>
              <td class="total num">{{ r.min ? U.fmtDuration(r.min) : '' }}</td>
              <td><CellInput type="text" :model-value="r.d.note" :disabled="!can(r)" @commit="v => set(r, 'note', v)"></CellInput></td>
            </tr>
          </tbody>
          <tfoot><tr><td colspan="2">المجموع</td><td :colspan="shifts.length*2" class="muted">أيام العمل: {{ days }} — المتوسط: {{ U.fmtDuration(days ? total/days : 0) }} يومياً</td><td class="num">{{ U.fmtDuration(total) }}</td><td></td></tr></tfoot>
        </table>
      </div>`,
    setup(p) {
      const today = U.today();
      const shifts = computed(() => T.att.shifts());
      const mod = computed(() => T.mod('att.days'));
      const rows = computed(() => { void T.db.ver['att.days']; return U.monthDays(p.ym).map((date) => { const r = T.att.get(p.username, date); const d = r ? r.d : {}; return { date, day: U.dayName(date), d, rec: r, min: T.att.minutes(d) }; }); });
      const total = computed(() => U.sum(rows.value, (r) => r.min));
      const days = computed(() => rows.value.filter((r) => r.min > 0).length);
      const can = (r) => {
        const u = T.session.user;
        if (!u) return false;
        if (T.auth.isSup()) return true;
        if (U.normalizeUser(u.username) !== U.normalizeUser(p.username)) return false;
        if (T.device.mode !== 'shared' && T.cfg.value.general.phoneEditHours === false) return false;
        return T.auth.can('edit', mod.value, { d: { date: r.date } });
      };
      const set = (r, field, v) => {
        if (field === 'note') {
          const id = T.att.id(p.username, r.date);
          const cur = T.db.get(id);
          const d = Object.assign({ emp: U.normalizeUser(p.username), date: r.date, shop: p.shop || '' }, cur ? cur.d : {});
          if (v) d.note = v; else delete d.note;
          T.db.put('att.days', id, d, T.session.user.username);
          return;
        }
        T.att.setTime(p.username, r.date, field, v, p.shop);
      };
      return { today, shifts, rows, total, days, can, set, U };
    },
  };

  // ---------------- صفحة الحضور في المساحة ----------------
  C.AttendanceView = {
    props: { mod: Object, ws: Object },
    template: `
      <div>
        <ModHead :mod="mod"></ModHead>
        <ClockCard :shop="ws && ws.key" style="margin-bottom:1rem"></ClockCard>
        <div class="staff-chips">
          <button v-for="s in staff" :key="s.username" class="chip" :class="{active: norm(s.username)===norm(sel)}" @click="sel=s.username">
            <Avatar :name="s.name" :color="s.color" sm></Avatar>{{ s.name }}
          </button>
          <span v-if="!staff.length" class="muted">لا يوجد موظفون مرتبطون بهذه الواجهة — أضفهم من «المستخدمون والصلاحيات»</span>
        </div>
        <template v-if="sel">
          <div class="toolbar">
            <PeriodNav v-model="ym"></PeriodNav>
            <span class="badge info">المجموع: {{ U.fmtHours(total) }}</span>
            <span class="muted small">اكتب الوقت مثل 4:30 أو 16:30 — يفهم الصباحي والمسائي تلقائياً</span>
            <span class="right"></span>
            <ExportButtons :build="build" :name="'ساعات عمل ' + T.auth.staffName(sel) + ' ' + U.monthLabel(ym)"></ExportButtons>
            <button v-if="staff.length > 1" class="btn sm" @click="exportAll">📚 كل الموظفين (Excel)</button>
          </div>
          <HoursGrid :username="sel" :ym="ym" :shop="ws && ws.key"></HoursGrid>
        </template>
      </div>`,
    setup(p) {
      const ym = ref(T.route.query.ym || U.thisMonth());
      const staff = computed(() => T.staffFor(p.ws && p.ws.key));
      const me = T.session.user;
      const norm = U.normalizeUser;
      const sel = ref((staff.value.find((s) => norm(s.username) === norm(me.username)) || staff.value[0] || {}).username || '');
      watch(staff, (l) => { if (!sel.value && l.length) sel.value = l[0].username; });
      const total = computed(() => { void T.db.ver['att.days']; return sel.value ? T.att.total(sel.value, 'month', ym.value) : 0; });
      const build = () => T.hoursSheet(sel.value, ym.value);
      const exportAll = () => T.exporter.xlsx(staff.value.map((s) => T.hoursSheet(s.username, ym.value)), 'ساعات العمل ' + U.monthLabel(ym.value));
      return { ym, staff, sel, norm, total, build, exportAll, U, T };
    },
  };

  // ---------------- ساعات كل الموظفين (للمدير) ----------------
  C.HoursOverview = {
    template: `
      <div>
        <div class="page-head"><div class="title">👥 ساعات عمل الموظفين</div><div class="desc">ملخص الشهر لكل الموظفين — اضغط على الموظف لعرض وتعديل أيامه</div></div>
        <div class="toolbar">
          <PeriodNav v-model="ym"></PeriodNav>
          <span class="right"></span>
          <ExportButtons :build="build" :name="'ساعات عمل الموظفين ' + U.monthLabel(ym)"></ExportButtons>
        </div>
        <div class="table-wrap auto-h">
          <table class="grid">
            <thead><tr><th>الموظف</th><th>المحل</th><th>أيام العمل</th><th>إجمالي الساعات</th><th>المتوسط اليومي</th><th>أجر الساعة</th><th>المستحق التقديري</th><th></th></tr></thead>
            <tbody>
              <tr v-for="r in rows" :key="r.s.username" class="clickable" @click="sel = r.s.username">
                <td class="l"><span class="row nowrap"><Avatar :name="r.s.name" :color="r.s.color" sm></Avatar>{{ r.s.name }}</span></td>
                <td>{{ wsName(r.s.shop) }}</td>
                <td class="num">{{ r.days }}</td>
                <td class="num bold">{{ U.fmtDuration(r.total) }}</td>
                <td class="num">{{ U.fmtDuration(r.days ? r.total / r.days : 0) }}</td>
                <td class="num">{{ r.s.rate ? U.fmtMoney(r.s.rate) : '—' }}</td>
                <td class="num">{{ r.pay != null ? U.fmtMoney(r.pay, true) : '—' }}</td>
                <td>📋</td>
              </tr>
            </tbody>
            <tfoot><tr><td>المجموع</td><td></td><td class="num">{{ U.sum(rows, r => r.days) }}</td><td class="num">{{ U.fmtDuration(U.sum(rows, r => r.total)) }}</td><td></td><td></td><td class="num">{{ U.fmtMoney(U.sum(rows, r => r.pay), true) }}</td><td></td></tr></tfoot>
          </table>
        </div>
        <div v-if="chartRows.length" class="card" style="margin-top:1rem">
          <h3>ساعات العمل — {{ U.monthLabel(ym) }}</h3>
          <div v-for="r in chartRows" :key="r.s.username" class="hbar">
            <span>{{ r.s.name }}</span>
            <span><span class="bar" :style="{width: (r.total / maxT * 100) + '%', display:'block', '--c':'#257de0'}" :title="U.fmtHours(r.total)"></span></span>
            <span class="num small">{{ U.fmtDuration(r.total) }}</span>
          </div>
        </div>
        <Modal v-if="sel" wide :title="'ساعات عمل ' + T.auth.staffName(sel) + ' — ' + U.monthLabel(ym)" @close="sel=null">
          <template #head><ExportButtons :build="() => T.hoursSheet(sel, ym)" :name="'ساعات عمل ' + T.auth.staffName(sel) + ' ' + U.monthLabel(ym)"></ExportButtons></template>
          <HoursGrid :username="sel" :ym="ym"></HoursGrid>
        </Modal>
      </div>`,
    setup() {
      const ym = ref(U.thisMonth());
      const sel = ref(null);
      const rows = computed(() => {
        void T.db.ver['att.days'];
        const staff = T.auth.staff().filter((s) => s.active !== false || T.att.total(s.username, 'month', ym.value) > 0);
        return U.sortBy(staff.map((s) => {
          const total = T.att.total(s.username, 'month', ym.value);
          const days = T.att.daysWorked(s.username, 'month', ym.value);
          return { s, total, days, pay: s.rate ? U.round((total / 60) * +s.rate, 3) : null };
        }).filter((r) => r.s.role !== 'admin' || r.total > 0), (r) => -r.total);
      });
      const chartRows = computed(() => rows.value.filter((r) => r.total > 0));
      const maxT = computed(() => Math.max(1, ...chartRows.value.map((r) => r.total)));
      const wsName = (k) => (T.ws(k) || {}).name || '—';
      const build = () => {
        const summary = {
          title: 'ملخص ساعات عمل الموظفين', sheetName: 'الملخص', subtitle: 'الشهر: ' + U.monthLabel(ym.value),
          columns: [{ label: 'الموظف' }, { label: 'المحل' }, { label: 'أيام العمل', type: 'int' }, { label: 'إجمالي الساعات', type: 'duration' }, { label: 'الساعات (عشري)', type: 'number' }, { label: 'المستحق التقديري', type: 'money' }],
          rows: rows.value.map((r) => [r.s.name, wsName(r.s.shop), r.days, r.total, U.round(r.total / 60, 2), r.pay]),
          totals: ['المجموع', '', U.sum(rows.value, (r) => r.days), U.sum(rows.value, (r) => r.total), U.round(U.sum(rows.value, (r) => r.total) / 60, 2), U.sum(rows.value, (r) => r.pay)],
        };
        return [summary].concat(rows.value.map((r) => T.hoursSheet(r.s.username, ym.value)));
      };
      return { ym, sel, rows, chartRows, maxT, wsName, build, U, T };
    },
  };

  // ---------------- صفحة الموظف (الهاتف) ----------------
  C.MyView = {
    template: `
      <div style="max-width:900px;margin:0 auto">
        <div class="page-head"><div class="title">🙋 أهلاً {{ me.name }}</div><div class="desc">{{ me.job || roleName }}</div></div>
        <ClockCard :shop="me.shop" style="margin-bottom:1rem"></ClockCard>
        <div class="kpis" style="margin-bottom:1rem">
          <div class="kpi" style="--c:#0e7490"><div class="l">⏱️ ساعاتي هذا الشهر</div><div class="v num">{{ U.fmtDuration(monthTotal) }}</div><div class="s">{{ U.fmtHours(monthTotal) }}</div></div>
          <div class="kpi" style="--c:#257de0"><div class="l">📅 أيام العمل</div><div class="v num">{{ days }}</div><div class="s">في {{ U.monthLabel(ym) }}</div></div>
          <div class="kpi" style="--c:#f47230"><div class="l">📈 الشهر الماضي</div><div class="v num">{{ U.fmtDuration(lastTotal) }}</div><div class="s">{{ U.monthLabel(U.addMonths(ym, -1)) }}</div></div>
          <div class="kpi" style="--c:#7c3aed" v-if="me.rate"><div class="l">💵 المستحق التقديري</div><div class="v num">{{ U.fmtMoney(monthTotal / 60 * me.rate) }}</div><div class="s">{{ T.cfg.value.general.currency }}</div></div>
        </div>
        <div class="tabs">
          <button :class="{active: tab==='hours'}" @click="tab='hours'">🕘 ساعات عملي</button>
          <button :class="{active: tab==='info'}" @click="tab='info'">📢 التعليمات <span v-if="notes.length" class="badge">{{ notes.length }}</span></button>
          <button :class="{active: tab==='chat'}" @click="tab='chat'">💬 الدردشة <span v-if="chatUnread" class="badge bad">{{ chatUnread }}</span></button>
          <button :class="{active: tab==='me'}" @click="tab='me'">👤 معلوماتي</button>
        </div>
        <div v-if="tab==='hours'">
          <div class="toolbar"><PeriodNav v-model="ym"></PeriodNav><span class="right"></span><ExportButtons :build="() => T.hoursSheet(me.username, ym)" :name="'ساعات عمل ' + me.name + ' ' + U.monthLabel(ym)"></ExportButtons></div>
          <HoursGrid :username="me.username" :ym="ym" :shop="me.shop"></HoursGrid>
        </div>
        <div v-if="tab==='info'">
          <div v-if="!notes.length" class="card empty">لا توجد تعليمات حالياً</div>
          <div v-for="n in notes" :key="n.id" class="card note-card" :style="{'--c': n.d.color || '#a16207'}">
            <div class="row"><span class="bold grow">{{ n.d.pinned ? '📌 ' : '' }}{{ n.d.title }}</span><span class="meta">{{ U.fmtDateTime(n.d.at) }}</span></div>
            <div class="body">{{ n.d.body }}</div>
          </div>
        </div>
        <div v-if="tab==='chat'" class="card home-panel chat-card"><ChatPanel embed></ChatPanel></div>
        <div v-if="tab==='me'" class="card">
          <div class="form-grid">
            <div><div class="muted small">الاسم</div><div class="bold">{{ me.name }}</div></div>
            <div><div class="muted small">اسم المستخدم</div><div class="bold code">{{ me.username }}</div></div>
            <div><div class="muted small">المحل</div><div class="bold">{{ (T.ws(me.shop)||{}).name || '—' }}</div></div>
            <div><div class="muted small">الهاتف</div><div class="bold num">{{ me.phone || '—' }}</div></div>
          </div>
          <div v-if="schedule.length" style="margin-top:1rem">
            <div class="bold">جدول دوامي الأسبوعي</div>
            <table class="grid" style="margin-top:.4rem"><tbody><tr v-for="s in schedule" :key="s.d"><td class="daycell">{{ s.d }}</td><td>{{ s.v }}</td></tr></tbody></table>
          </div>
          <a class="btn" style="margin-top:1rem" href="#/account">🔑 تغيير كلمة المرور</a>
        </div>
      </div>`,
    setup() {
      const ym = ref(U.thisMonth());
      const tab = ref(T.route.query.tab || 'hours');
      const chatUnread = computed(() => { void T.db.ver['chat.msg']; return T.chat.totalUnread(); });
      const me = computed(() => { const u = T.session.user || {}; const s = T.db.get('sys.staff:' + U.normalizeUser(u.username)); return Object.assign({}, u, s ? s.d : {}); });
      const monthTotal = computed(() => { void T.db.ver['att.days']; return T.att.total(me.value.username, 'month', ym.value); });
      const days = computed(() => { void T.db.ver['att.days']; return T.att.daysWorked(me.value.username, 'month', ym.value); });
      const lastTotal = computed(() => { void T.db.ver['att.days']; return T.att.total(me.value.username, 'month', U.addMonths(ym.value, -1)); });
      const notes = computed(() => U.sortBy(T.db.list('sys.notes').filter((n) => !n.d.to || !n.d.to.length || n.d.to.includes(U.normalizeUser(me.value.username))), (n) => (n.d.pinned ? 0 : 1) + '-' + (1e13 - (n.d.at || 0))));
      const roleName = computed(() => T.cfg.value.general.roles[me.value.role] || '');
      const schedule = computed(() => { const sc = me.value.schedule || {}; return U.DAY_NAMES.map((d, i) => ({ d, v: sc[i] })).filter((x) => x.v); });
      return { ym, tab, chatUnread, me, monthTotal, days, lastTotal, notes, roleName, schedule, U, T };
    },
  };
})();
