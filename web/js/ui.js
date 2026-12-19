/* مكونات واجهة مشتركة */
(function () {
  'use strict';
  const T = (window.T = window.T || {});
  const U = T.U;
  const { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } = Vue;
  const C = (T.components = T.components || {});

  // ---------- أفاتار ----------
  const COLORS = ['#b4232b', '#3f7d20', '#0e7490', '#7c3aed', '#c2410c', '#1d4ed8', '#a16207', '#be185d', '#0f766e', '#475569'];
  T.colorFor = (s) => { let h = 0; for (const ch of String(s || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return COLORS[h % COLORS.length]; };
  C.Avatar = {
    props: { name: String, color: String, sm: Boolean },
    template: `<span class="avatar" :class="{sm}" :style="{'--c': color || T.colorFor(name)}">{{ (name||'?').trim().charAt(0) }}</span>`,
    setup() { return { T }; },
  };

  // ---------- مؤشر المزامنة ----------
  C.SyncPill = {
    template: `
      <span class="sync-pill" :title="tip" @click="click">
        <span class="dot" :class="cls"></span>
        <span>{{ label }}</span>
        <span v-if="pending" class="badge warn">{{ pending }}</span>
      </span>`,
    setup() {
      const s = T.sync;
      const pending = computed(() => (T.isRemote() ? T.pending.value : 0));
      const cls = computed(() => ({ ok: s.status === 'ok' || s.status === 'local', warn: s.status === 'offline' || s.status === 'auth', bad: s.status === 'error', info: s.status === 'syncing', pulse: s.status === 'syncing' }));
      const label = computed(() => ({
        local: 'محفوظ على الجهاز', syncing: 'جارٍ المزامنة…', ok: 'متزامن', offline: 'غير متصل', auth: 'المزامنة متوقفة', error: 'خطأ مزامنة', idle: 'جاهز',
      })[s.status] || s.status);
      const tip = computed(() => (s.status === 'local' ? 'الوضع المحلي: البيانات تحفظ تلقائياً على هذا الجهاز. اربط الخادم من الإعدادات لمزامنة كل الأجهزة.' : (s.error || 'آخر مزامنة: ' + U.relTime(s.lastOk))) + (pending.value ? '\nتغييرات بانتظار الرفع: ' + pending.value : ''));
      const click = () => { if (T.isRemote()) { T.sync.now('manual'); T.toast('جارٍ المزامنة…', 'info', 1500); } else T.toast('الوضع المحلي — البيانات محفوظة تلقائياً على هذا الجهاز', 'info'); };
      return { label, cls, tip, pending, click };
    },
  };

  // ---------- تنقل الشهر/السنة ----------
  C.PeriodNav = {
    props: { modelValue: String, period: { type: String, default: 'month' } },
    emits: ['update:modelValue'],
    template: `
      <span class="month-nav">
        <button class="btn ghost sm" @click="step(-1)" title="السابق">›</button>
        <span class="lbl" @click="cur" title="العودة للحالي">{{ label }}</span>
        <button class="btn ghost sm" @click="step(1)" title="التالي">‹</button>
      </span>`,
    setup(p, { emit }) {
      const label = computed(() => (p.period === 'year' ? 'سنة ' + p.modelValue : U.monthLabel(p.modelValue)));
      const step = (n) => emit('update:modelValue', p.period === 'year' ? String(+p.modelValue + n) : U.addMonths(p.modelValue, n));
      const cur = () => emit('update:modelValue', p.period === 'year' ? U.today().slice(0, 4) : U.thisMonth());
      return { label, step, cur };
    },
  };

  // ---------- أزرار الطباعة والتصدير (لكل جدول) ----------
  C.ExportButtons = {
    props: { build: Function, name: String },
    template: `
      <span class="btn-group no-print">
        <button class="btn sm" @click="print" title="طباعة الجدول أو حفظه PDF">🖨️ طباعة</button>
        <button class="btn sm" @click="pdf" title="حفظ الجدول كملف PDF">📄 PDF</button>
        <button class="btn sm" @click="xlsx" title="تصدير الجدول إلى Excel">📊 Excel</button>
      </span>`,
    setup(p) {
      const get = () => { const s = p.build(); return Array.isArray(s) ? s : [s]; };
      return {
        print: () => T.exporter.print(get()),
        pdf: () => T.exporter.pdf(get(), p.name),
        xlsx: () => T.exporter.xlsx(get(), p.name),
      };
    },
  };

  // ---------- نافذة ----------
  C.Modal = {
    props: { title: String, wide: Boolean, small: Boolean },
    emits: ['close'],
    template: `
      <div class="overlay" @mousedown.self="$emit('close')">
        <div class="modal" :class="{wide, small}" role="dialog">
          <div class="mh"><span class="grow">{{ title }}</span><slot name="head"></slot><button class="btn ghost icon" @click="$emit('close')" aria-label="إغلاق">✕</button></div>
          <div class="mb"><slot></slot></div>
          <div class="mf" v-if="$slots.foot"><slot name="foot"></slot></div>
        </div>
      </div>`,
    setup(p, { emit }) {
      const onKey = (e) => { if (e.key === 'Escape') emit('close'); };
      onMounted(() => window.addEventListener('keydown', onKey));
      onBeforeUnmount(() => window.removeEventListener('keydown', onKey));
      return {};
    },
  };

  // ---------- الحوارات العامة والتنبيهات ----------
  C.Dialogs = {
    template: `
      <div class="toasts"><div v-for="t in ui.toasts" :key="t.id" class="toast" :class="t.type">{{ t.msg }}</div></div>
      <div v-if="ui.dialog" class="overlay" style="z-index:150" @mousedown.self="cancel">
        <div class="modal small">
          <div class="mh">{{ ui.dialog.title || (ui.dialog.kind==='confirm' ? 'تأكيد' : ui.dialog.kind==='prompt' ? 'إدخال' : 'تنبيه') }}</div>
          <div class="mb">
            <div style="white-space:pre-wrap">{{ ui.dialog.msg }}</div>
            <input v-if="ui.dialog.kind==='prompt'" ref="inp" class="input" style="margin-top:.8rem" v-model="ui.dialog.value" :type="ui.dialog.type||'text'" @keydown.enter="ok">
          </div>
          <div class="mf">
            <button class="btn" :class="ui.dialog.danger ? 'danger' : 'primary'" @click="ok">{{ ui.dialog.okText || 'موافق' }}</button>
            <button v-if="ui.dialog.kind!=='alert'" class="btn" @click="cancel">{{ ui.dialog.cancelText || 'إلغاء' }}</button>
          </div>
        </div>
      </div>`,
    setup() {
      const ui = T.ui;
      const inp = ref(null);
      watch(() => ui.dialog, (d) => { if (d && d.kind === 'prompt') nextTick(() => inp.value && inp.value.focus()); });
      const ok = () => { const d = ui.dialog; ui.dialog = null; d.resolve(d.kind === 'prompt' ? d.value : true); };
      const cancel = () => { const d = ui.dialog; if (!d) return; ui.dialog = null; d.resolve(d.kind === 'prompt' ? null : false); };
      return { ui, ok, cancel, inp };
    },
  };

  // ---------- إدخال الوقت الذكي ----------
  C.TimeInput = {
    props: { modelValue: String, hint: Object, disabled: Boolean, cls: String, placeholder: String },
    emits: ['update:modelValue', 'commit'],
    template: `<input :class="cls || 'input'" class="num time-cell" :disabled="disabled" :value="focused ? raw : shown" :placeholder="placeholder || '—'" @focus="onFocus" @input="raw=$event.target.value" @blur="onBlur" @keydown.enter.prevent="$event.target.blur()" inputmode="text">`,
    setup(p, { emit }) {
      const focused = ref(false);
      const raw = ref('');
      const shown = computed(() => (p.modelValue ? U.fmtTime(p.modelValue) : ''));
      const onFocus = (e) => { focused.value = true; raw.value = p.modelValue ? U.fmtTime(p.modelValue, true).replace(/^0/, '') : ''; nextTick(() => e.target.select()); };
      const onBlur = () => {
        focused.value = false;
        const txt = raw.value.trim();
        if (!txt) { if (p.modelValue) { emit('update:modelValue', ''); emit('commit', ''); } return; }
        const t = U.parseTime(txt, p.hint);
        if (!t) { T.toast('صيغة الوقت غير صحيحة، مثال: 4:30 أو 16:30', 'warn'); return; }
        if (t !== p.modelValue) { emit('update:modelValue', t); emit('commit', t); }
      };
      return { focused, raw, shown, onFocus, onBlur };
    },
  };

  // ---------- خلية رقمية/نصية في الجدول ----------
  C.CellInput = {
    props: { modelValue: [String, Number], type: String, disabled: Boolean, placeholder: [String, Number], options: Array, list: String },
    emits: ['commit'],
    template: `
      <select v-if="type==='select'" class="cell" :value="modelValue ?? ''" :disabled="disabled" @change="$emit('commit', $event.target.value || null)">
        <option value=""></option><option v-for="o in options" :key="o" :value="o">{{ o }}</option>
      </select>
      <input v-else-if="type==='date'" type="date" :class="['cell', 'date', flash ? 'saved' : '']" :value="modelValue || ''" :disabled="disabled" @change="commitDate($event)">
      <input v-else size="2" :class="['cell', isText ? 'text' : 'num', type === 'phone' ? 'phone' : '', flash ? 'saved' : '']" :value="local" :disabled="disabled" :list="list || null" :placeholder="placeholder == null ? '' : String(placeholder)" :inputmode="type === 'phone' ? 'tel' : isText ? 'text' : 'decimal'" :dir="type === 'phone' ? 'ltr' : null" autocomplete="off" @focus="f=true" @input="local=$event.target.value" @blur="commit" @keydown.enter.prevent="enter($event)" @keydown.down.prevent="move($event, 1)" @keydown.up.prevent="move($event, -1)">`,
    setup(p, { emit }) {
      const isText = computed(() => !['money', 'number', 'int'].includes(p.type));
      const commitDate = (e) => {
        const v = e.target.value || null;
        if (v === (p.modelValue || null)) return;
        emit('commit', v);
        flash.value = true; setTimeout(() => (flash.value = false), 800);
      };
      const local = ref(p.modelValue ?? '');
      const f = ref(false);
      const flash = ref(false);
      watch(() => p.modelValue, (v) => { if (!f.value) local.value = v ?? ''; });
      const commit = () => {
        f.value = false;
        let v = local.value;
        if (!isText.value) {
          v = U.toNum(v);
          if (local.value !== '' && v == null) { T.toast('أدخل رقماً صحيحاً', 'warn'); local.value = p.modelValue ?? ''; return; }
          if (p.type === 'int' && v != null) v = Math.round(v);
        } else v = (p.type === 'phone' ? U.latinDigits(String(v)) : String(v)).trim() || null;
        const old = p.modelValue === '' || p.modelValue == null ? null : p.modelValue;
        if (v !== old) {
          emit('commit', v);
          flash.value = true; setTimeout(() => (flash.value = false), 800);
        }
      };
      const move = (e, dir) => {
        const td = e.target.closest('td');
        const tr = td && td.parentElement;
        if (!tr) return;
        const idx = Array.from(tr.children).indexOf(td);
        let row = dir > 0 ? tr.nextElementSibling : tr.previousElementSibling;
        while (row) {
          const cell = row.children[idx];
          const inp = cell && cell.querySelector('input,select');
          if (inp && !inp.disabled) { inp.focus(); inp.select && inp.select(); return; }
          row = dir > 0 ? row.nextElementSibling : row.previousElementSibling;
        }
      };
      const enter = (e) => { e.target.blur(); move(e, 1); };
      return { isText, local, f, flash, commit, commitDate, move, enter };
    },
  };

  // ---------- اختيار منتج ----------
  C.ProductPicker = {
    props: { modelValue: String, pid: String, disabled: Boolean },
    emits: ['pick'],
    template: `
      <div style="position:relative">
        <input class="input" :value="q" :disabled="disabled" placeholder="ابحث عن المنتج…" @input="q=$event.target.value; open=true" @focus="open=true" @blur="close">
        <div v-if="open && list.length" class="card" style="position:absolute;z-index:30;inset-inline:0;top:100%;max-height:240px;overflow:auto;padding:.3rem">
          <div v-for="p in list" :key="p.id" class="row nowrap" style="padding:.35rem .5rem;cursor:pointer;border-radius:8px" @mousedown.prevent="pick(p)">
            <span class="grow">{{ p.name }}</span><span class="muted small num">{{ U.fmtMoney(p.price) }}</span><span class="badge">{{ U.fmtNum(p.stock) }}</span>
          </div>
        </div>
      </div>`,
    setup(p, { emit }) {
      const q = ref(p.modelValue || '');
      const open = ref(false);
      watch(() => p.modelValue, (v) => (q.value = v || ''));
      const list = computed(() => {
        const k = T.barcode ? T.barcode.key(q.value) : '';
        const byCode = k.length >= 4 && /^\d+$/.test(k);
        return U.sortBy(T.stock.products().filter((x) => U.textMatch(x.name, q.value) || (byCode && x.barcode && T.barcode.key(x.barcode).includes(k))), 'name').slice(0, 40);
      });
      const pick = (x) => { q.value = x.name; open.value = false; emit('pick', x); };
      const close = () => setTimeout(() => { open.value = false; if (q.value !== p.modelValue) emit('pick', { id: null, name: q.value, price: null }); }, 150);
      return { q, open, list, pick, close, U };
    },
  };

  // ---------- حقل في نموذج ----------
  C.FieldInput = {
    props: { field: Object, modelValue: null, computedValue: null, disabled: Boolean, data: Object, mod: Object },
    emits: ['update:modelValue', 'patch', 'done'],
    template: `
      <label class="field" :class="{full: field.type==='longtext' || field.width > 260}">
        <span>{{ field.label }} <span v-if="field.required" class="bad">*</span></span>
        <template v-if="field.type==='formula' || field.type==='agg'">
          <div class="input num" style="background:var(--surface2);font-weight:700">{{ fmt(computedValue) }}</div>
        </template>
        <textarea v-else-if="field.type==='longtext'" class="input" :value="modelValue||''" :disabled="disabled" @input="set($event.target.value)"></textarea>
        <select v-else-if="field.type==='select'" class="input" :value="modelValue||''" :disabled="disabled" @change="set($event.target.value)">
          <option value=""></option><option v-for="o in field.options||[]" :key="o" :value="o">{{ o }}</option>
        </select>
        <template v-else-if="field.type==='staff'">
          <input class="input" :list="'staff-'+field.key" :value="staffLabel" :disabled="disabled" @change="setStaff($event.target.value)" placeholder="اختر أو اكتب">
          <datalist :id="'staff-'+field.key"><option v-for="s in staff" :key="s.username" :value="s.name"></option></datalist>
        </template>
        <ProductPicker v-else-if="field.type==='product'" :model-value="modelValue" :disabled="disabled" @pick="pickProduct"></ProductPicker>
        <TimeInput v-else-if="field.type==='time'" :model-value="modelValue" :disabled="disabled" @update:model-value="set"></TimeInput>
        <span v-else-if="field.type==='check'" class="row"><span class="switch"><input type="checkbox" :checked="!!modelValue" :disabled="disabled" @change="set($event.target.checked)"><span></span></span></span>
        <input v-else-if="field.type==='date'" class="input" type="date" :value="modelValue||''" :disabled="disabled" @input="set($event.target.value)">
        <input v-else-if="field.type==='month'" class="input" type="month" :value="modelValue||''" :disabled="disabled" @input="set($event.target.value)">
        <input v-else-if="isNum" class="input num" inputmode="decimal" :value="modelValue ?? ''" :disabled="disabled" @input="setNum($event.target.value)" :placeholder="placeholder">
        <input v-else-if="field.type==='phone'" class="input num" type="tel" inputmode="tel" dir="ltr" :value="modelValue||''" :disabled="disabled" @input="set(U.latinDigits($event.target.value))" placeholder="9xxxxxxx">
        <template v-else>
          <input class="input" :value="modelValue||''" :disabled="disabled" :list="sugId" autocomplete="off" @input="set($event.target.value)" @change="$emit('done', field.key)">
          <datalist v-if="sugId" :id="sugId"><option v-for="o in sugs" :key="o" :value="o"></option></datalist>
        </template>
        <span v-if="field.help" class="hint">{{ field.help }}</span>
      </label>`,
    setup(p, { emit }) {
      const isNum = computed(() => ['money', 'number', 'int'].includes(p.field.type));
      const staff = computed(() => T.auth.staff().filter((s) => s.active !== false));
      const staffLabel = computed(() => T.auth.staffName(p.modelValue) || p.modelValue || '');
      const set = (v) => emit('update:modelValue', v === '' ? null : v);
      const setNum = (v) => emit('update:modelValue', v === '' ? null : U.toNum(v) ?? v);
      const setStaff = (name) => {
        const s = staff.value.find((x) => x.name === name || U.normalizeUser(x.username) === U.normalizeUser(name));
        set(s ? U.normalizeUser(s.username) : name);
      };
      const pickProduct = (x) => {
        const patch = { [p.field.key]: x.name || null, pid: x.id || null };
        if (x.price != null && p.data && (p.data.price == null || p.data.price === '')) patch.price = x.price;
        emit('patch', patch);
      };
      const fmt = (v) => (v == null ? '—' : p.field.type === 'int' ? U.fmtNum(v, 0) : U.fmtMoney(v));
      const placeholder = computed(() => (p.field.prevHint != null ? String(p.field.prevHint) : ''));
      const wantsSug = computed(() => !!(p.mod && (p.field.suggest || p.field.autofill || (p.field.options && p.field.type === 'text'))));
      const sugId = computed(() => (wantsSug.value ? 'sg-' + p.mod.key.replace(/\W/g, '') + '-' + p.field.key : null));
      const sugs = computed(() => (wantsSug.value ? T.calc.suggestions(p.mod, p.field) : []));
      return { isNum, staff, staffLabel, set, setNum, setStaff, pickProduct, fmt, placeholder, sugId, sugs, U };
    },
  };

  // ---------- نموذج سجل كامل ----------
  C.RecordForm = {
    props: { mod: Object, rec: Object, initial: Object, date: String },
    emits: ['close', 'saved'],
    template: `
      <Modal :title="(rec ? 'تعديل' : 'إضافة') + ' — ' + mod.name" @close="$emit('close')">
        <div v-if="locked" class="badge warn" style="margin-bottom:.8rem">🔒 {{ T.auth.lockReason(mod) }}</div>
        <div class="form-grid">
          <FieldInput v-for="f in fields" :key="f.key" :field="f" :mod="mod" :data="data" v-model="data[f.key]" :computed-value="vals[f.key]" :disabled="locked" @patch="Object.assign(data, $event)" @done="autofill"></FieldInput>
        </div>
        <p v-if="rec" class="muted tiny" style="margin-top:1rem">آخر تعديل: {{ T.auth.staffName(rec.by) }} — {{ U.fmtDateTime(rec.u) }}</p>
        <template #foot>
          <button class="btn primary" :disabled="locked" @click="save">💾 حفظ</button>
          <button class="btn" @click="$emit('close')">إلغاء</button>
          <button v-if="rec && canDelete" class="btn danger right" @click="del">🗑️ حذف</button>
        </template>
      </Modal>`,
    setup(p, { emit }) {
      const mod = p.mod;
      const base = p.rec ? U.clone(p.rec.d) : Object.assign({}, p.initial || {});
      if (!p.rec) {
        for (const f of mod.fields) {
          if (f.default != null && base[f.key] == null) base[f.key] = f.default;
          if (f.type === 'date' && !base[f.key]) base[f.key] = p.date || U.today();
        }
      }
      const data = Vue.reactive(base);
      const fields = computed(() => mod.fields.filter((f) => !f.hidden || data[f.key] != null));
      const aggs = T.calc.aggsFor(mod);
      const vals = computed(() => T.calc.row(mod, data, { aggs, date: data.date || p.date }));
      const locked = computed(() => !!p.rec && !T.auth.can('edit', mod, p.rec));
      const canDelete = computed(() => T.auth.can('delete', mod, p.rec));
      const autofill = (key) => {
        const f = mod.fields.find((x) => x.key === key);
        if (!f || !f.autofill) return;
        const src = T.calc.findPrevious(mod, key, data[key], p.rec && p.rec.id);
        if (!src) return;
        let n = 0;
        for (const k of f.autofill) if ((data[k] == null || data[k] === '') && src.d[k] != null && src.d[k] !== '') { data[k] = src.d[k]; n++; }
        if (n) T.toast('✨ تم ملء بيانات «' + data[key] + '» من زيارة سابقة', 'info', 2500);
      };
      const save = () => {
        for (const f of mod.fields) {
          if (f.required && (data[f.key] == null || data[f.key] === '') && !['formula', 'agg'].includes(f.type)) { T.toast('الحقل «' + f.label + '» مطلوب', 'warn'); return; }
        }
        const clean = {};
        for (const [k, v] of Object.entries(data)) if (v !== null && v !== '' && v !== undefined) clean[k] = v;
        if (!clean._ts) clean._ts = Date.now();
        const id = p.rec ? p.rec.id : (mod.layout === 'daily' ? mod.key + ':' + (p.date || clean.date) : mod.key + ':' + U.uid());
        if (mod.layout === 'daily') clean.date = p.date || clean.date;
        T.db.put(mod.key, id, clean, T.session.user.username);
        T.toast('تم الحفظ ✓');
        emit('saved', id);
        emit('close');
      };
      const del = async () => {
        if (!(await T.confirm('حذف هذا السجل نهائياً؟', { danger: true, okText: 'حذف' }))) return;
        T.db.remove(p.rec.id, T.session.user.username);
        T.toast('تم الحذف');
        emit('close');
      };
      return { data, fields, vals, save, del, locked, canDelete, autofill, T, U };
    },
  };

  // ---------- رسم أعمدة بسيط (SVG) ----------
  C.BarChart = {
    props: { labels: Array, series: Array, height: { type: Number, default: 220 }, money: Boolean },
    template: `
      <div class="chart" ref="box">
        <div class="legend" style="margin-bottom:.4rem"><span v-for="s in series" :key="s.label"><i :style="{background:s.color}"></i>{{ s.label }}</span></div>
        <div v-if="empty" class="empty small" :style="{height: (height + 28) + 'px', display: 'grid', placeItems: 'center'}">لا توجد بيانات مسجلة لهذه الفترة بعد</div>
        <svg v-else :width="W" :height="height + 28" :viewBox="'0 0 ' + W + ' ' + (height + 28)" role="img" style="direction:ltr">
          <g v-for="(t, i) in ticks" :key="'t'+i">
            <line :x1="40" :x2="W" :y1="y(t)" :y2="y(t)" stroke="var(--border)" stroke-width="1"></line>
            <text :x="34" :y="y(t) + 4" text-anchor="end" font-size="10" fill="var(--muted)">{{ fmt(t) }}</text>
          </g>
          <g v-for="(lab, i) in labels" :key="'g'+i">
            <rect v-for="(s, j) in series" :key="j" :x="x(i) + j * bw" :y="y(s.data[i] || 0)" :width="Math.max(bw - 2, 1)" :height="Math.max(height - y(s.data[i] || 0), 0)" :fill="s.color" rx="3"><title>{{ lab }} — {{ s.label }}: {{ fmt(s.data[i] || 0) }}</title></rect>
            <text v-if="labels.length <= 16 || i % 2 === 0" :x="x(i) + gw / 2 - 2" :y="height + 16" text-anchor="middle" font-size="10" fill="var(--muted)">{{ lab }}</text>
          </g>
        </svg>
      </div>`,
    setup(p) {
      // العرض يتبع عرض البطاقة (مع حد أدنى يسمح بالتمرير على الهاتف)
      const box = ref(null);
      const cw = ref(0);
      let ro = null;
      onMounted(() => { if (window.ResizeObserver && box.value) { ro = new ResizeObserver((e) => { cw.value = Math.floor(e[0].contentRect.width); }); ro.observe(box.value); } });
      onBeforeUnmount(() => ro && ro.disconnect());
      const W = computed(() => Math.max(cw.value || 360, 46 + p.labels.length * Math.max(18, p.series.length * 9 + 6)));
      const max = computed(() => { let m = 0; for (const s of p.series) for (const v of s.data) m = Math.max(m, v || 0); return m; });
      const empty = computed(() => !max.value);
      const scale = computed(() => { const m = max.value || 1; const e = Math.pow(10, Math.floor(Math.log10(m))); const f = m / e; const k = f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10; return { nice: k * e, n: k === 2 ? 4 : 5 }; });
      const nice = computed(() => scale.value.nice);
      // تدريج بأرقام مستديرة (0، 1، 2… أو 0، 50، 100…)
      const ticks = computed(() => Array.from({ length: scale.value.n + 1 }, (_, i) => (i * nice.value) / scale.value.n));
      const gw = computed(() => (W.value - 46) / Math.max(p.labels.length, 1));
      const bw = computed(() => Math.max((gw.value - 4) / p.series.length, 2));
      const x = (i) => 44 + i * gw.value;
      const y = (v) => 6 + (p.height - 6) * (1 - v / nice.value);
      const fmt = (v) => (v >= 1000 ? U.fmtNum(v / 1000, 1) + 'k' : U.fmtNum(v, v < 10 ? 1 : 0));
      return { W, ticks, gw, bw, x, y, fmt, empty, box };
    },
  };
})();
