/* المنتجات والباركود — محل الأعشاب: إضافة المنتجات، باركود تلقائي، طباعة الملصقات */
(function () {
  'use strict';
  const T = window.T;
  const U = T.U;
  const { ref, reactive, computed, watch, onMounted, onBeforeUnmount, nextTick } = Vue;
  const C = T.components;
  const B = T.barcode;
  const KNOWN = ['name', 'barcode', 'category', 'price', 'buy_price', 'qty', 'expiry', 'total'];
  const fieldOf = (mod, k) => (mod.fields || []).find((f) => f.key === k);
  const labelOf = (mod, k, def) => (fieldOf(mod, k) || {}).label || def;
  const productsMod = () => {
    const ms = T.cfg.value.modules;
    return ms['herbs.products'] || Object.values(ms).find((m) => m.stock && m.layout === 'catalog') || null;
  };
  T.productsMod = productsMod;

  // ---------- صورة الباركود ----------
  C.BarcodeImg = {
    props: { code: String, height: Number, text: { type: Boolean, default: true } },
    template: `<span class="bc-img" v-html="svg"></span>`,
    setup(p) {
      const svg = computed(() => B.svg(p.code, { height: p.height || 56, text: p.text }));
      return { svg };
    },
  };

  // ======================== نموذج المنتج ========================
  C.ProductForm = {
    props: { mod: Object, rec: Object, preset: Object },
    emits: ['close', 'saved'],
    template: `
      <Modal :title="step==='done' ? '✓ تم حفظ المنتج' : rec ? '✏️ تعديل منتج' : '➕ منتج جديد'" wide @close="$emit('close')">
        <template v-if="step==='form'">
          <div class="pf-grid">
            <div class="form-grid">
              <label class="field full"><span>{{ labelOf('name', 'اسم المنتج') }} <span class="bad">*</span></span>
                <input ref="nameInp" class="input" v-model="data.name" :disabled="locked" placeholder="مثال: زيت الحبة السوداء 125 مل" autocomplete="off">
              </label>
              <label class="field" v-if="catField"><span>{{ catField.label }}</span>
                <input class="input" v-model="data.category" :disabled="locked" list="pf-cats" placeholder="اختر أو اكتب">
                <datalist id="pf-cats"><option v-for="o in cats" :key="o" :value="o"></option></datalist>
              </label>
              <label class="field"><span>{{ labelOf('price', 'سعر البيع') }}</span>
                <input class="input num" inputmode="decimal" v-model="data.price" :disabled="locked" placeholder="0.000">
              </label>
              <label class="field" v-if="has('buy_price')"><span>{{ labelOf('buy_price', 'سعر الشراء') }}</span>
                <input class="input num" inputmode="decimal" v-model="data.buy_price" :disabled="locked" placeholder="اختياري">
              </label>
              <label class="field"><span>{{ rec ? 'الكمية الموجودة الآن' : 'الكمية' }}</span>
                <input class="input num" inputmode="decimal" v-model="data.qty" :disabled="locked" placeholder="0">
                <span class="hint">تنقص تلقائياً مع كل بيع</span>
              </label>
              <label class="field" v-if="has('expiry')"><span>{{ labelOf('expiry', 'تاريخ الانتهاء') }}</span>
                <input class="input" type="month" v-model="data.expiry" :disabled="locked">
              </label>
              <FieldInput v-for="f in extra" :key="f.key" :field="f" :mod="mod" :data="data" v-model="data[f.key]" :disabled="locked" @patch="Object.assign(data, $event)"></FieldInput>
            </div>
            <div class="pf-code card">
              <div class="row nowrap"><b class="grow">🏷️ الباركود</b><span v-if="code" class="badge" :class="B.isStore(code) ? 'ok' : 'info'">{{ B.isStore(code) ? 'رقم المحل' : 'باركود المصنع' }}</span></div>
              <div class="bc-preview" :class="{flash: flashCode}">
                <BarcodeImg v-if="code && !err" :code="code"></BarcodeImg>
                <div v-else class="muted small" style="padding:1.2rem .3rem">{{ code ? '—' : 'بدون باركود' }}</div>
              </div>
              <input ref="codeInp" class="input num bc-input" dir="ltr" v-model="data.barcode" :disabled="locked" placeholder="امسح أو اكتب الرقم" autocomplete="off" inputmode="numeric">
              <div v-if="err" class="bad small bold">{{ err }}</div>
              <div class="row" style="margin-top:.4rem">
                <button type="button" class="btn sm" :disabled="locked" @click="autoCode">🔢 رقم تلقائي</button>
                <button v-if="code" type="button" class="btn sm ghost" :disabled="locked" @click="data.barcode=''">✕ بدون</button>
              </div>
              <p class="hint" style="margin:.5rem 0 0">إذا كان على المنتج باركود من المصنع امسحه بالجهاز الآن وسيُكتب هنا تلقائياً. وإلا اترك الرقم التلقائي واطبع له ملصقاً.</p>
            </div>
          </div>
          <div v-if="locked" class="badge warn" style="margin-top:.8rem">🔒 لا تملك صلاحية تعديل المنتجات</div>
          <p v-if="rec" class="muted tiny" style="margin-top:.8rem">آخر تعديل: {{ T.auth.staffName(rec.by) }} — {{ U.fmtDateTime(rec.u) }}</p>
        </template>
        <div v-else class="pf-done">
          <div class="pf-ok">✓</div>
          <h3>{{ saved.d.name }}</h3>
          <div class="bc-preview" style="max-width:280px;margin:0 auto"><BarcodeImg v-if="saved.d.barcode" :code="saved.d.barcode"></BarcodeImg><div v-else class="muted">بدون باركود</div></div>
          <div class="muted" style="margin-top:.5rem">السعر <b class="num">{{ U.fmtMoney(U.toNum(saved.d.price) || 0, true) }}</b> — الكمية <b class="num">{{ U.fmtNum(T.stock.current(saved)) }}</b></div>
          <div class="muted tiny" style="margin-top:.3rem">محفوظ في الجهاز ويُرفع للسحابة تلقائياً</div>
        </div>
        <template #foot>
          <template v-if="step==='form'">
            <button class="btn primary" :disabled="locked" @click="save">💾 حفظ المنتج</button>
            <button class="btn" @click="$emit('close')">إلغاء</button>
            <button v-if="rec && canDelete" class="btn danger right" @click="del">🗑️ حذف</button>
          </template>
          <template v-else>
            <button v-if="saved.d.barcode" class="btn primary" @click="printing=true">🏷️ طباعة الملصق</button>
            <button v-if="!rec" class="btn" @click="another">➕ منتج آخر</button>
            <button class="btn right" @click="$emit('close')">إغلاق</button>
          </template>
        </template>
        <Teleport to=".shell"><LabelPrint v-if="printing" :items="[saved]" @close="printing=false"></LabelPrint></Teleport>
      </Modal>`,
    setup(p, { emit }) {
      const mod = p.mod;
      const step = ref('form');
      const saved = ref(null);
      const printing = ref(false);
      const flashCode = ref(false);
      const nameInp = ref(null);
      const codeInp = ref(null);
      const has = (k) => !!fieldOf(mod, k);
      const catField = computed(() => fieldOf(mod, 'category'));
      const cats = computed(() => {
        const s = new Set((catField.value && catField.value.options) || []);
        for (const r of T.db.list(mod.key)) if (r.d.category) s.add(r.d.category);
        return Array.from(s);
      });
      const extra = computed(() => (mod.fields || []).filter((f) => !KNOWN.includes(f.key) && !['formula', 'agg'].includes(f.type) && !f.hidden));
      const fresh = (keep) => {
        const d = { name: '', category: (keep && keep.category) || '', price: '', buy_price: '', qty: '', expiry: '', barcode: '' };
        for (const f of extra.value) d[f.key] = f.default != null ? f.default : null;
        return d;
      };
      const data = reactive(fresh());
      const current = p.rec ? T.stock.current(p.rec) : null;
      const load = () => {
        if (p.rec) {
          const d = p.rec.d;
          Object.assign(data, U.clone(d), {
            price: d.price != null ? String(d.price) : '', buy_price: d.buy_price != null ? String(d.buy_price) : '',
            qty: String(current), barcode: d.barcode || '', category: d.category || '', expiry: d.expiry || '',
          });
        } else {
          Object.assign(data, fresh(), p.preset || {});
          if (!data.barcode) data.barcode = B.next();
        }
      };
      load();
      const locked = computed(() => (p.rec ? !T.auth.can('edit', mod, p.rec) : !T.auth.can('add', mod)));
      const canDelete = computed(() => !!p.rec && T.auth.can('delete', mod, p.rec));
      const code = computed(() => B.clean(data.barcode));
      const err = computed(() => {
        if (!code.value) return '';
        const pr = B.problem(code.value);
        if (pr) return pr;
        const dup = B.find(code.value, p.rec && p.rec.id);
        return dup ? 'هذا الباركود مسجل للمنتج «' + dup.d.name + '»' : '';
      });
      const autoCode = () => { data.barcode = B.next(); };
      const flash = () => { flashCode.value = false; nextTick(() => { flashCode.value = true; setTimeout(() => (flashCode.value = false), 900); }); };

      // قارئ الباركود أثناء فتح النموذج = تعبئة خانة الباركود
      let off = null;
      onMounted(() => {
        off = B.listen((c) => {
          if (step.value !== 'form' || locked.value) return;
          data.barcode = c;
          const dup = B.find(c, p.rec && p.rec.id);
          B.beep(!dup && !B.problem(c));
          flash();
        });
        nextTick(() => { if (nameInp.value && !p.rec) nameInp.value.focus(); });
      });
      onBeforeUnmount(() => off && off());

      const num = (v) => (v === '' || v == null ? null : U.toNum(v));
      const save = async () => {
        const name = String(data.name || '').trim();
        if (!name) { T.toast('اكتب اسم المنتج', 'warn'); if (nameInp.value) nameInp.value.focus(); return; }
        if (err.value) { T.toast(err.value, 'warn'); return; }
        for (const k of ['price', 'buy_price', 'qty']) if (data[k] !== '' && data[k] != null && num(data[k]) == null) { T.toast('رقم غير صحيح في «' + labelOf(k, k) + '»', 'warn'); return; }
        if (!p.rec) {
          const same = T.db.list(mod.key).find((r) => U.normAr(r.d.name || '') === U.normAr(name));
          if (same && !(await T.confirm('يوجد منتج بنفس الاسم «' + same.d.name + '». إضافته مرة أخرى؟', { okText: 'نعم، أضفه' }))) return;
        }
        const d = Object.assign({}, p.rec ? p.rec.d : {});
        for (const f of extra.value) d[f.key] = data[f.key];
        d.name = name;
        d.category = String(data.category || '').trim();
        d.price = num(data.price);
        d.buy_price = num(data.buy_price);
        d.expiry = data.expiry || null;
        d.barcode = code.value || null;
        const q = num(data.qty);
        if (!p.rec || q !== current) { d.qty = q == null ? 0 : q; d.qtyAt = Date.now(); }
        if (!d._ts) d._ts = Date.now();
        for (const k of Object.keys(d)) if (d[k] === null || d[k] === '' || d[k] === undefined) delete d[k];
        const id = p.rec ? p.rec.id : mod.key + ':' + U.uid();
        T.db.put(mod.key, id, d, T.session.user.username);
        saved.value = T.db.get(id);
        emit('saved', id);
        if (p.rec) { T.toast('تم حفظ التعديل ✓'); emit('close'); return; }
        step.value = 'done';
      };
      const another = () => {
        const keep = { category: saved.value && saved.value.d.category };
        Object.assign(data, fresh(keep));
        data.barcode = B.next();
        saved.value = null;
        step.value = 'form';
        nextTick(() => nameInp.value && nameInp.value.focus());
      };
      const del = async () => {
        if (!(await T.confirm('حذف المنتج «' + p.rec.d.name + '»؟ (يبقى في سجل المبيعات السابقة)', { danger: true, okText: 'حذف' }))) return;
        T.db.remove(p.rec.id, T.session.user.username);
        T.toast('تم حذف المنتج');
        emit('close');
      };
      return { step, saved, printing, data, has, catField, cats, extra, locked, canDelete, code, err, autoCode, save, another, del, flashCode, nameInp, codeInp, labelOf: (k, d) => labelOf(mod, k, d), B, T, U };
    },
  };

  // ======================== طباعة الملصقات ========================
  const PRESETS = [
    { k: '50x30', l: 'ملصق 50×30 ملم — طابعة ملصقات', w: 50, h: 30 },
    { k: '40x25', l: 'ملصق 40×25 ملم — طابعة ملصقات', w: 40, h: 25 },
    { k: '60x40', l: 'ملصق 60×40 ملم — طابعة ملصقات', w: 60, h: 40 },
    { k: 'a4-24', l: 'ورق A4 — 24 ملصق (3×8، مقاس 70×37)', w: 70, h: 37, cols: 3, rows: 8, mt: 0.5, ml: 0, gx: 0 },
    { k: 'a4-65', l: 'ورق A4 — 65 ملصق (5×13، مقاس 38×21)', w: 38.1, h: 21.2, cols: 5, rows: 13, mt: 10.7, ml: 4.7, gx: 2.5 },
  ];
  const LS = 'taj.labels';
  const loadOpts = () => {
    const def = { preset: '50x30', name: true, price: true, shop: false, mode: 'one', skip: 0 };
    try { return Object.assign(def, JSON.parse(localStorage.getItem(LS) || '{}')); } catch (e) { return def; }
  };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  /** مستند HTML للملصقات (للطباعة والمعاينة) */
  function labelsDoc(list, o, opts) {
    const P = PRESETS.find((x) => x.k === o.preset) || PRESETS[0];
    const g = T.cfgGeneral();
    const pad = P.h < 24 ? 1 : 1.5;
    const shopH = o.shop && g.orgName ? (P.h < 24 ? 2.4 : 2.9) : 0;
    const nameLines = P.h >= 30 ? 2 : 1;
    const nameFs = P.h < 24 ? 2.5 : P.h < 30 ? 2.9 : 3.2;
    const nameH = o.name ? nameFs * 1.25 * nameLines : 0;
    const priceFs = P.h < 24 ? 2.9 : 3.5;
    const priceH = o.price ? priceFs * 1.3 : 0;
    const bw = Math.min(P.w - pad * 2 - 1, 46);
    const bh = Math.max(7, P.h - pad * 2 - shopH - nameH - priceH - 0.6);
    const one = (it) => {
      const k = B.kind(it.code);
      const vw = k === 'ean13' || k === 'upca' ? 113 : k === 'ean8' ? 81 : (B._modules.code128(B.clean(it.code)).length + 20);
      const units = Math.max(20, Math.round((vw * bh) / bw) - 13);
      return `<div class="lbl">${shopH ? `<div class="shop">${esc(g.orgName)}</div>` : ''}${o.name ? `<div class="nm">${esc(it.name)}</div>` : ''}<div class="bc">${B.svg(it.code, { height: units })}</div>${o.price ? `<div class="pr">${esc(U.fmtMoney(it.price || 0, true))}</div>` : ''}</div>`;
    };
    const labels = [];
    for (const it of list) for (let i = 0; i < it.copies; i++) labels.push(one(it));
    const fontUrl = (w) => new URL('fonts/cairo-arabic-' + w + '-normal.woff2', location.href).href;
    let css = `@font-face{font-family:Cairo;src:url(${fontUrl(400)}) format('woff2');font-weight:400}
@font-face{font-family:Cairo;src:url(${fontUrl(700)}) format('woff2');font-weight:700}
*{box-sizing:border-box;margin:0;padding:0}
html,body{background:#fff;color:#000;font-family:Cairo,Tahoma,Arial,sans-serif}
.lbl{width:${P.w}mm;height:${P.h}mm;padding:${pad}mm;display:flex;flex-direction:column;align-items:center;justify-content:center;overflow:hidden;text-align:center}
.shop{font-size:${shopH * 0.72}mm;line-height:${shopH}mm;height:${shopH}mm;color:#333;white-space:nowrap;overflow:hidden;max-width:100%}
.nm{font-size:${nameFs}mm;line-height:1.25;font-weight:700;max-height:${nameH}mm;overflow:hidden;display:-webkit-box;-webkit-line-clamp:${nameLines};-webkit-box-orient:vertical;max-width:100%;word-break:break-word}
.bc{width:${bw}mm;height:${bh}mm;margin-top:.3mm;line-height:0}
.bc svg{width:100%;height:100%;display:block}
.pr{font-size:${priceFs}mm;line-height:1.3;font-weight:700;direction:rtl;unicode-bidi:plaintext;white-space:nowrap}
`;
    let body;
    if (P.cols) {
      const per = P.cols * P.rows;
      const cells = Array(Math.min(+o.skip || 0, per - 1)).fill('<div class="lbl"></div>').concat(labels);
      const pages = [];
      for (let i = 0; i < cells.length; i += per) pages.push(cells.slice(i, i + per));
      css += `@page{size:A4 portrait;margin:0}
.sheet{width:210mm;height:296mm;padding:${P.mt}mm ${P.ml}mm 0;display:grid;grid-template-columns:repeat(${P.cols},${P.w}mm);grid-auto-rows:${P.h}mm;column-gap:${P.gx}mm;direction:rtl;break-after:page;page-break-after:always;overflow:hidden}
.sheet:last-child{break-after:auto;page-break-after:auto}
`;
      body = pages.map((pg) => `<div class="sheet">${pg.join('')}</div>`).join('');
      if (opts && opts.preview) body = `<div class="sheet" style="height:auto">${cells.slice(0, Math.min(cells.length, P.cols * 2)).join('')}</div>`;
    } else {
      css += `@page{size:${P.w}mm ${P.h}mm;margin:0}
.lbl{break-after:page;page-break-after:always}
.lbl:last-child{break-after:auto;page-break-after:auto}
`;
      body = labels.join('');
      if (opts && opts.preview) body = labels.slice(0, 1).join('');
    }
    if (opts && opts.preview) css += `html{zoom:${opts.zoom || 2}} .lbl{outline:.2mm dashed #bbb} body{display:flex;justify-content:center}`;
    return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>ملصقات الباركود</title><style>${css}</style></head><body>${body}</body></html>`;
  }
  T.labelsDoc = labelsDoc;

  C.LabelPrint = {
    props: { items: Array },
    emits: ['close'],
    template: `
      <Modal title="🏷️ طباعة ملصقات الباركود" wide @close="$emit('close')">
        <div class="lp-grid">
          <div>
            <label class="field"><span>نوع الورق / الملصق</span>
              <select class="input" v-model="o.preset"><option v-for="x in PRESETS" :key="x.k" :value="x.k">{{ x.l }}</option></select>
            </label>
            <div class="row" style="margin:.6rem 0;gap:1rem">
              <label class="row nowrap small"><span class="switch"><input type="checkbox" v-model="o.name"><span></span></span>اسم المنتج</label>
              <label class="row nowrap small"><span class="switch"><input type="checkbox" v-model="o.price"><span></span></span>السعر</label>
              <label class="row nowrap small" v-if="orgName"><span class="switch"><input type="checkbox" v-model="o.shop"><span></span></span>اسم المحل</label>
            </div>
            <div class="row" style="margin-bottom:.6rem">
              <span class="small bold">عدد النسخ:</span>
              <button class="chip" :class="{active: o.mode==='one'}" @click="setMode('one')">ملصق واحد لكل منتج</button>
              <button class="chip" :class="{active: o.mode==='stock'}" @click="setMode('stock')">حسب الكمية</button>
            </div>
            <label v-if="preset.cols" class="field" style="max-width:260px"><span>ابدأ من الملصق رقم (لورقة مستعملة)</span>
              <input class="input num" type="number" min="1" :max="preset.cols*preset.rows" :value="(+o.skip||0)+1" @input="o.skip = Math.max(0, Math.min(preset.cols*preset.rows-1, (+$event.target.value||1)-1))">
            </label>
            <div class="lp-list">
              <div v-for="(it, i) in list" :key="it.id" class="lp-item">
                <span class="grow"><b>{{ it.name }}</b><br><span class="num muted tiny">{{ B.pretty(it.code) }}</span></span>
                <span class="qty">
                  <button class="btn sm icon" @click="it.copies = Math.max(0, it.copies - 1)">−</button>
                  <input class="input num" inputmode="numeric" v-model.number="it.copies">
                  <button class="btn sm icon" @click="it.copies++">+</button>
                </span>
                <button class="btn sm ghost icon" title="إزالة" @click="list.splice(i,1)">✕</button>
              </div>
              <div v-if="!list.length" class="empty small">لا توجد منتجات — امسح باركود منتج لإضافته</div>
              <div v-if="skipped" class="hint">تم تجاهل {{ skipped }} منتج بدون باركود</div>
            </div>
          </div>
          <div>
            <div class="small bold" style="margin-bottom:.3rem">معاينة</div>
            <div class="lp-prev"><iframe v-if="list.length" :srcdoc="preview" title="معاينة الملصق" :style="frameStyle" tabindex="-1"></iframe></div>
            <p class="hint" style="margin-top:.6rem">في نافذة الطباعة: اختر طابعة الملصقات، والحجم <b>100%</b> (بدون تكبير/تصغير)، والهوامش <b>بدون</b>. {{ preset.cols ? '' : 'اضبط مقاس الملصق في إعدادات الطابعة على ' + preset.w + '×' + preset.h + ' ملم.' }}</p>
          </div>
        </div>
        <template #foot>
          <button class="btn primary" :disabled="!total" @click="print">🖨️ طباعة {{ total }} ملصق</button>
          <button class="btn" @click="$emit('close')">إغلاق</button>
        </template>
      </Modal>`,
    setup(p) {
      const o = reactive(loadOpts());
      watch(o, () => localStorage.setItem(LS, JSON.stringify(o)), { deep: true });
      const preset = computed(() => PRESETS.find((x) => x.k === o.preset) || PRESETS[0]);
      const orgName = computed(() => T.cfgGeneral().orgName);
      const copiesFor = (rec) => (o.mode === 'stock' ? Math.max(0, Math.round(T.stock.current(rec))) : 1);
      const withCode = (p.items || []).filter((r) => r && r.d && B.kind(r.d.barcode));
      const skipped = (p.items || []).length - withCode.length;
      const list = reactive(withCode.map((r) => ({ id: r.id, rec: r, name: r.d.name, price: U.toNum(r.d.price), code: B.clean(r.d.barcode), copies: copiesFor(r) })));
      const setMode = (m) => { o.mode = m; for (const it of list) it.copies = copiesFor(it.rec); };
      const total = computed(() => U.sum(list, (it) => Math.max(0, +it.copies || 0)));
      const clean = () => list.map((it) => Object.assign({}, it, { copies: Math.max(0, Math.min(500, Math.round(+it.copies || 0))) })).filter((it) => it.copies > 0);
      const MM = 96 / 25.4;
      const zoom = computed(() => { const P = preset.value; return Math.min(3, 360 / ((P.cols ? 210 : P.w) * MM)); });
      const preview = computed(() => labelsDoc(list.map((x) => Object.assign({}, x, { copies: 1 })), o, { preview: true, zoom: zoom.value }));
      const frameStyle = computed(() => {
        const P = preset.value;
        const w = (P.cols ? 210 : P.w) * MM * zoom.value + 8;
        const h = (P.cols ? P.mt + P.h * 2 : P.h) * MM * zoom.value + 8;
        return { width: Math.round(w) + 'px', height: Math.round(h) + 'px' };
      });
      const print = () => {
        const items = clean();
        if (!items.length) return;
        T.exporter.printDoc(labelsDoc(items, o));
      };
      // مسح منتج أثناء فتح النافذة = إضافته للقائمة
      let off = null;
      onMounted(() => {
        off = B.listen((c) => {
          const r = B.find(c);
          if (!r) { B.beep(false); T.toast('الباركود ' + c + ' غير مسجل', 'warn'); return; }
          const ex = list.find((x) => x.id === r.id);
          if (ex) ex.copies++;
          else list.push({ id: r.id, rec: r, name: r.d.name, price: U.toNum(r.d.price), code: B.clean(r.d.barcode), copies: copiesFor(r) || 1 });
          B.beep(true);
        });
      });
      onBeforeUnmount(() => off && off());
      return { o, PRESETS, preset, orgName, list, skipped, setMode, total, preview, frameStyle, print, B };
    },
  };

  // ======================== صفحة المنتجات والباركود ========================
  C.ProductsView = {
    props: { mod: Object, ws: Object },
    template: `
      <div>
        <ModHead :mod="mod"></ModHead>
        <div class="kpis prod-kpis">
          <div class="kpi" style="--c:#3f7d20"><div class="l">📦 المنتجات</div><div class="v num">{{ U.fmtNum(all.length) }}</div><div class="s">{{ cats.length ? cats.length + ' تصنيف' : 'كل المنتجات' }}</div></div>
          <div class="kpi" style="--c:#0e7490"><div class="l">🏷️ لها باركود</div><div class="v num">{{ U.fmtNum(withCode) }}<span class="muted" style="font-size:.9rem"> / {{ U.fmtNum(all.length) }}</span></div><div class="s">{{ noCode ? noCode + ' بدون باركود' : 'كل المنتجات جاهزة للمسح ✓' }}</div></div>
          <div class="kpi" style="--c:#f47230"><div class="l">💰 قيمة المخزون</div><div class="v num">{{ U.fmtMoney(stockValue) }}</div><div class="s">{{ U.fmtNum(totalQty) }} قطعة بسعر البيع</div></div>
          <div class="kpi" :style="{'--c': attention ? '#b45309' : '#15803d'}"><div class="l">⚠️ تحتاج متابعة</div><div class="v num">{{ attention }}</div><div class="s">{{ counts.low }} منخفض · {{ counts.soon }} قارب · {{ counts.expired }} منتهي</div></div>
        </div>

        <div v-if="dups.length" class="bc-banner bad">
          <span class="grow">⚠️ يوجد باركود مكرر لأكثر من منتج ({{ dups.length }}) — غالباً بسبب إضافة منتجات من جهازين بدون إنترنت في نفس الوقت.</span>
          <button class="btn sm" @click="filter='dup'">عرض</button>
          <button v-if="canEditAll" class="btn sm primary" @click="fixDups">🔧 إصلاح تلقائي</button>
        </div>
        <div v-else-if="noCode && canEditAll" class="bc-banner info">
          <span class="grow">🏷️ {{ noCode }} منتج بدون باركود. يمكن إنشاء أرقام مرتبة لها تلقائياً (حسب التصنيف ثم الاسم) ثم طباعة ملصقاتها.</span>
          <button class="btn sm primary" @click="genAll">🔢 إنشاء الباركود لها</button>
        </div>

        <div class="toolbar">
          <span class="search"><input ref="qInp" class="input" v-model="q" placeholder="ابحث بالاسم أو امسح الباركود…" style="width:240px"></span>
          <select v-if="cats.length" class="input" style="width:auto" v-model="cat"><option value="">كل التصنيفات</option><option v-for="c in cats" :key="c" :value="c">{{ c }}</option></select>
          <button v-if="canAdd" class="btn primary" @click="openNew()">➕ منتج جديد</button>
          <button class="btn" @click="openLabels()" :disabled="!labelSource.length">🏷️ طباعة ملصقات <span class="badge">{{ sel.size || labelSource.length }}</span></button>
          <span class="scan-ready hide-sm" title="وجّه قارئ الباركود على أي منتج للبحث عنه">جاهز للمسح</span>
          <span class="right"></span>
          <ExportButtons :build="build" :name="mod.name"></ExportButtons>
        </div>
        <div class="toolbar">
          <span class="btn-group">
            <button v-for="f in filters" :key="f.k" class="chip" :class="{active: filter===f.k}" @click="filter=f.k">{{ f.l }} <span v-if="f.n != null" class="badge">{{ f.n }}</span></button>
          </span>
          <span v-if="sel.size" class="right row nowrap small">تم تحديد {{ sel.size }} <button class="btn sm ghost" @click="sel.clear()">إلغاء التحديد</button></span>
        </div>

        <div v-if="!all.length" class="card empty">
          <div class="big">📦</div>
          <p>لا توجد منتجات بعد</p>
          <button v-if="canAdd" class="btn primary" @click="openNew()">➕ أضف أول منتج</button>
        </div>
        <div v-else class="table-wrap">
          <table class="grid prod-table">
            <thead><tr>
              <th class="no-print" style="width:34px"><input type="checkbox" :checked="allSel" @change="toggleAll" title="تحديد الكل"></th>
              <th class="hide-sm" style="width:40px">#</th>
              <th @click="sort('code')" style="cursor:pointer">الباركود {{ arrow('code') }}</th>
              <th @click="sort('name')" style="cursor:pointer">{{ labelOf('name', 'المنتج') }} {{ arrow('name') }}</th>
              <th v-if="hasCat" class="hide-sm" @click="sort('category')" style="cursor:pointer">{{ labelOf('category', 'التصنيف') }} {{ arrow('category') }}</th>
              <th @click="sort('price')" style="cursor:pointer">{{ labelOf('price', 'السعر') }} {{ arrow('price') }}</th>
              <th @click="sort('stock')" style="cursor:pointer">المخزون {{ arrow('stock') }}</th>
              <th v-if="hasExp" @click="sort('expiry')" style="cursor:pointer">{{ labelOf('expiry', 'الانتهاء') }} {{ arrow('expiry') }}</th>
              <th v-for="f in extraCols" :key="f.key">{{ f.label }}</th>
              <th class="no-print">إجراءات</th>
            </tr></thead>
            <tbody>
              <tr v-for="(r, i) in rows" :key="r.id" class="clickable" :class="{flash: flashId===r.id, selected: sel.has(r.id)}" :data-id="r.id" @click="openEdit(r)">
                <td class="no-print" @click.stop><input type="checkbox" :checked="sel.has(r.id)" @change="toggle(r.id)"></td>
                <td class="muted hide-sm">{{ i + 1 }}</td>
                <td><span v-if="r.code" class="bc-code" :class="{dup: r.dup}">{{ B.pretty(r.code) }}</span><span v-else class="muted small">— بدون —</span></td>
                <td class="l bold">{{ r.name }}</td>
                <td v-if="hasCat" class="small hide-sm">{{ r.rec.d.category || '' }}</td>
                <td class="num">{{ U.fmtMoney(r.price) }}</td>
                <td><span class="bold num" :class="{bad: r.stock <= 0, warn: r.stock > 0 && r.stock <= lowStock}">{{ U.fmtNum(r.stock, 3) }}</span></td>
                <td v-if="hasExp" class="nowrap">
                  <span class="num">{{ r.rec.d.expiry ? T.fmtVal({type:'month'}, r.rec.d.expiry) : '' }}</span>
                  <span v-if="r.exp && r.exp.state==='expired'" class="badge bad">منتهي</span>
                  <span v-else-if="r.exp && r.exp.state==='soon'" class="badge warn">{{ r.exp.days }} يوم</span>
                </td>
                <td v-for="f in extraCols" :key="f.key" class="small">{{ T.fmtVal(f, r.rec.d[f.key]) }}</td>
                <td class="no-print nowrap" @click.stop>
                  <button class="btn sm ghost" title="طباعة ملصق" :disabled="!r.code" @click="openLabels([r.rec])">🏷️</button>
                  <button v-if="canEdit(r.rec)" class="btn sm ghost" title="جرد / تعديل الكمية" @click="adjust(r)">📦</button>
                  <button v-if="canExpire" class="btn sm ghost" title="نقل إلى المنتهية الصلاحية" @click="expire(r)">⏳</button>
                </td>
              </tr>
              <tr v-if="!rows.length"><td :colspan="20" class="empty">لا توجد منتجات مطابقة</td></tr>
            </tbody>
            <tfoot><tr>
              <td class="no-print"></td><td class="hide-sm"></td><td></td>
              <td class="l">{{ rows.length }} منتج</td>
              <td v-if="hasCat" class="hide-sm"></td><td></td>
              <td class="num">{{ U.fmtNum(U.sum(rows, r => Math.max(0, r.stock))) }}</td>
              <td v-if="hasExp"></td><td v-for="f in extraCols" :key="f.key"></td><td class="no-print"></td>
            </tr></tfoot>
          </table>
        </div>
        <ProductForm v-if="form" :mod="mod" :rec="form.rec" :preset="form.preset" @close="form=null" @saved="onSaved"></ProductForm>
        <LabelPrint v-if="labels" :items="labels" @close="labels=null"></LabelPrint>
      </div>`,
    setup(p) {
      const q = ref('');
      const cat = ref('');
      const filter = ref('all');
      const sortKey = ref('name');
      const sortDir = ref(1);
      const form = ref(null);
      const labels = ref(null);
      const flashId = ref(null);
      const qInp = ref(null);
      const sel = reactive(new Set());
      const lowStock = computed(() => +T.cfg.value.general.lowStock || 0);
      const hasCat = computed(() => !!fieldOf(p.mod, 'category'));
      const hasExp = computed(() => !!fieldOf(p.mod, 'expiry'));
      const extraCols = computed(() => (p.mod.fields || []).filter((f) => !KNOWN.includes(f.key) && !f.hidden && !['formula', 'agg'].includes(f.type)));
      const canAdd = computed(() => T.auth.can('add', p.mod));
      const canEditAll = computed(() => T.auth.can('edit', p.mod));
      const canEdit = (rec) => T.auth.can('edit', p.mod, rec);
      const canExpire = computed(() => p.mod.stock && p.mod.stock.expiredModule && T.mod(p.mod.stock.expiredModule) && T.auth.can('add', T.mod(p.mod.stock.expiredModule)));

      const dups = computed(() => B.duplicates());
      const dupIds = computed(() => new Set(dups.value.flat().map((r) => r.id)));
      const all = computed(() => T.db.list(p.mod.key).map((rec) => ({
        id: rec.id, rec, name: rec.d.name || '', code: B.clean(rec.d.barcode), price: U.toNum(rec.d.price) || 0,
        stock: T.stock.current(rec), exp: T.stock.expiryState(rec.d.expiry), dup: dupIds.value.has(rec.id),
      })));
      const cats = computed(() => {
        const f = fieldOf(p.mod, 'category');
        const order = (f && f.options) || [];
        const s = new Set(all.value.map((r) => r.rec.d.category).filter(Boolean));
        return order.filter((o) => s.has(o)).concat(Array.from(s).filter((o) => !order.includes(o)));
      });
      const withCode = computed(() => all.value.filter((r) => r.code).length);
      const noCode = computed(() => all.value.length - withCode.value);
      const totalQty = computed(() => U.sum(all.value, (r) => Math.max(0, r.stock)));
      const stockValue = computed(() => U.sum(all.value, (r) => Math.max(0, r.stock) * r.price));
      const counts = computed(() => ({
        low: all.value.filter((r) => r.stock <= lowStock.value).length,
        soon: all.value.filter((r) => r.exp && r.exp.state === 'soon').length,
        expired: all.value.filter((r) => r.exp && r.exp.state === 'expired').length,
      }));
      const attention = computed(() => counts.value.low + counts.value.soon + counts.value.expired);
      const filters = computed(() => {
        const f = [
          { k: 'all', l: 'الكل', n: all.value.length },
          { k: 'nocode', l: 'بدون باركود', n: noCode.value },
          { k: 'low', l: 'مخزون منخفض', n: counts.value.low },
          { k: 'soon', l: 'قارب على الانتهاء', n: counts.value.soon },
          { k: 'expired', l: 'منتهي', n: counts.value.expired },
        ];
        if (dups.value.length) f.push({ k: 'dup', l: '⚠️ مكرر', n: dupIds.value.size });
        return f;
      });
      const matches = (r, s) => {
        if (!s) return true;
        const k = B.key(s);
        if (r.code && /\d{3,}/.test(k) && B.key(r.code).includes(k)) return true;
        return U.textMatch(r.name + ' ' + (r.rec.d.category || ''), s);
      };
      const rows = computed(() => {
        let r = all.value.filter((x) => matches(x, q.value) && (!cat.value || x.rec.d.category === cat.value));
        const f = filter.value;
        if (f === 'nocode') r = r.filter((x) => !x.code);
        if (f === 'low') r = r.filter((x) => x.stock <= lowStock.value);
        if (f === 'soon') r = r.filter((x) => x.exp && x.exp.state === 'soon');
        if (f === 'expired') r = r.filter((x) => x.exp && x.exp.state === 'expired');
        if (f === 'dup') r = r.filter((x) => x.dup);
        const key = sortKey.value;
        const val = (x) => (key === 'code' ? x.code || '~' : key === 'category' ? U.normAr(x.rec.d.category || '~') : key === 'expiry' ? x.rec.d.expiry || '9999' : key === 'name' ? U.normAr(x.name) : x[key]);
        return U.sortBy(r, val, sortDir.value);
      });
      watch(filter, (f) => { if (f === 'dup' && !dups.value.length) filter.value = 'all'; });
      const sort = (k) => { if (sortKey.value === k) sortDir.value *= -1; else { sortKey.value = k; sortDir.value = 1; } };
      const arrow = (k) => (sortKey.value === k ? (sortDir.value > 0 ? '▲' : '▼') : '');
      const toggle = (id) => (sel.has(id) ? sel.delete(id) : sel.add(id));
      const allSel = computed(() => rows.value.length > 0 && rows.value.every((r) => sel.has(r.id)));
      const toggleAll = () => { if (allSel.value) rows.value.forEach((r) => sel.delete(r.id)); else rows.value.forEach((r) => sel.add(r.id)); };
      const labelSource = computed(() => (sel.size ? all.value.filter((r) => sel.has(r.id)) : rows.value).filter((r) => r.code));

      const openNew = (preset) => { if (canAdd.value) form.value = { rec: null, preset: preset || null }; };
      const openEdit = (r) => (form.value = { rec: r.rec, preset: null });
      const openLabels = (recs) => {
        const list = recs || labelSource.value.map((r) => r.rec);
        if (!list.length) return T.toast('لا توجد منتجات لها باركود للطباعة', 'warn');
        labels.value = list;
      };
      const show = (id) => {
        flashId.value = null;
        nextTick(() => {
          flashId.value = id;
          const tr = document.querySelector('tr[data-id="' + CSS.escape(id) + '"]');
          if (tr) tr.scrollIntoView({ block: 'center', behavior: 'smooth' });
          setTimeout(() => { if (flashId.value === id) flashId.value = null; }, 1500);
        });
      };
      const onSaved = (id) => { filter.value = filter.value === 'nocode' ? 'all' : filter.value; show(id); };

      const adjust = async (r) => {
        const v = await T.prompt('الكمية الفعلية الموجودة الآن من «' + r.name + '»:', String(r.stock), { title: '📦 جرد المنتج', type: 'number' });
        if (v == null || v === '') return;
        const n = U.toNum(v);
        if (n == null) return T.toast('رقم غير صحيح', 'warn');
        T.db.put(p.mod.key, r.id, Object.assign({}, r.rec.d, { qty: n, qtyAt: Date.now() }), T.session.user.username);
        T.toast('تم تحديث الكمية ✓');
      };
      const expire = async (r) => {
        const em = T.mod(p.mod.stock.expiredModule);
        const v = await T.prompt('كم قطعة منتهية الصلاحية من «' + r.name + '»؟ (ستخصم من المخزون)', '1', { title: '⏳ نقل للمنتهية الصلاحية', type: 'number' });
        const n = U.toNum(v);
        if (!n) return;
        T.db.put(em.key, em.key + ':' + U.uid(), { date: U.today(), product: r.name, pid: r.id, qty: n, price: r.price, deduct: true, _ts: Date.now() }, T.session.user.username);
        T.toast('تم النقل إلى المنتهية الصلاحية ✓');
      };

      // إنشاء باركود مرتب للمنتجات التي ليس لها رقم
      const genAll = async () => {
        const order = cats.value;
        const list = U.sortBy(all.value.filter((r) => !r.code), (r) => {
          const ci = order.indexOf(r.rec.d.category);
          return String(ci < 0 ? 999 : ci).padStart(3, '0') + ' ' + U.normAr(r.name);
        });
        if (!list.length) return;
        if (!(await T.confirm('إنشاء باركود تلقائي مرتب لـ ' + list.length + ' منتج؟\nالترتيب: حسب التصنيف ثم الاسم، بدءاً من الرقم ' + B.pretty(B.next()), { okText: 'إنشاء' }))) return;
        const taken = [];
        for (const r of list) {
          const c = B.next(taken);
          taken.push(c);
          T.db.put(p.mod.key, r.id, Object.assign({}, r.rec.d, { barcode: c }), T.session.user.username);
        }
        T.toast('تم إنشاء ' + list.length + ' باركود ✓ — يمكنك الآن طباعة الملصقات');
        filter.value = 'all';
        sel.clear();
        for (const r of list) sel.add(r.id);
      };
      // إصلاح التكرار: يبقى الرقم للمنتج الأقدم، ويأخذ الباقي أرقاماً جديدة (أرقام المحل فقط)
      const fixDups = async () => {
        const changes = [];
        const manual = [];
        for (const g of dups.value) for (const r of g.slice(1)) (B.isStore(B.clean(r.d.barcode)) ? changes : manual).push(r);
        if (!changes.length && manual.length) {
          return T.alert('هذه المنتجات تحمل نفس باركود المصنع ويجب تعديلها يدوياً (غالباً نفس المنتج مسجل مرتين — احذف المكرر):\n\n' + manual.map((r) => '• ' + r.d.name + ' — ' + B.clean(r.d.barcode)).join('\n'));
        }
        if (!(await T.confirm('سيُعطى ' + changes.length + ' منتج رقماً جديداً، ويبقى الرقم الأصلي للمنتج الأقدم.\nاطبع ملصقات جديدة للمنتجات التي تغير رقمها.', { okText: 'إصلاح' }))) return;
        const taken = [];
        for (const r of changes) {
          const c = B.next(taken);
          taken.push(c);
          T.db.put(p.mod.key, r.id, Object.assign({}, r.d, { barcode: c }), T.session.user.username);
        }
        sel.clear();
        for (const r of changes) sel.add(r.id);
        filter.value = 'all';
        T.toast('تم الإصلاح ✓ — المنتجات التي تغير رقمها محددة الآن لطباعة ملصقاتها', 'ok', 5000);
        if (manual.length) T.alert('بقيت منتجات بنفس باركود المصنع تحتاج تعديلاً يدوياً:\n\n' + manual.map((r) => '• ' + r.d.name).join('\n'));
      };

      // قارئ الباركود في صفحة المنتجات: يبحث عن المنتج أو يعرض إضافته
      let off = null;
      onMounted(() => {
        off = B.listen(async (c) => {
          const r = B.find(c);
          if (r) {
            B.beep(true);
            q.value = '';
            cat.value = '';
            filter.value = 'all';
            show(r.id);
            T.toast('📦 ' + r.d.name + ' — المخزون ' + U.fmtNum(T.stock.current(r)), 'info', 2500);
            return;
          }
          B.beep(false);
          if (!canAdd.value) return T.toast('الباركود ' + c + ' غير مسجل', 'warn');
          if (B.problem(c)) return T.toast(B.problem(c), 'warn');
          if (await T.confirm('الباركود ' + c + ' غير مسجل لأي منتج.\nإضافة منتج جديد بهذا الباركود؟', { okText: '➕ إضافة منتج' })) openNew({ barcode: c });
        });
      });
      onBeforeUnmount(() => off && off());

      const build = () => {
        const cols = [{ label: '#', type: 'int' }, { label: 'الباركود', type: 'text', width: 130 }, { label: labelOf(p.mod, 'name', 'المنتج'), width: 220 }];
        if (hasCat.value) cols.push({ label: labelOf(p.mod, 'category', 'التصنيف') });
        cols.push({ label: labelOf(p.mod, 'price', 'السعر'), type: 'money' });
        if (fieldOf(p.mod, 'buy_price')) cols.push({ label: labelOf(p.mod, 'buy_price', 'سعر الشراء'), type: 'money' });
        cols.push({ label: 'المخزون', type: 'number' }, { label: 'القيمة', type: 'money' });
        if (hasExp.value) cols.push({ label: labelOf(p.mod, 'expiry', 'الانتهاء') });
        const rowsOut = rows.value.map((r, i) => {
          const row = [i + 1, r.code || '', r.name];
          if (hasCat.value) row.push(r.rec.d.category || '');
          row.push(r.price);
          if (fieldOf(p.mod, 'buy_price')) row.push(U.toNum(r.rec.d.buy_price));
          row.push(r.stock, U.round(Math.max(0, r.stock) * r.price, 3));
          if (hasExp.value) row.push(r.rec.d.expiry ? T.fmtVal({ type: 'month' }, r.rec.d.expiry) : '');
          return row;
        });
        const tot = cols.map((c, i) => (i === 2 ? rows.value.length + ' منتج' : c.label === 'المخزون' ? U.sum(rows.value, (r) => Math.max(0, r.stock)) : c.label === 'القيمة' ? U.sum(rowsOut, (x) => x[i]) : null));
        return { title: p.mod.name, subtitle: 'بتاريخ ' + U.fmtDate(U.today()) + (filter.value !== 'all' ? ' — ' + filters.value.find((f) => f.k === filter.value).l : ''), columns: cols, rows: rowsOut, totals: tot };
      };

      return { q, cat, filter, filters, rows, all, cats, withCode, noCode, totalQty, stockValue, counts, attention, dups, lowStock, hasCat, hasExp, extraCols,
        canAdd, canEditAll, canEdit, canExpire, sort, arrow, sel, toggle, allSel, toggleAll, labelSource, form, labels, flashId, qInp,
        openNew, openEdit, openLabels, onSaved, adjust, expire, genAll, fixDups, build, labelOf: (k, d) => labelOf(p.mod, k, d), B, T, U };
    },
  };
})();
