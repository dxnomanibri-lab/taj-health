/* شاشة البيع لمحل الأعشاب */
(function () {
  'use strict';
  const T = window.T;
  const U = T.U;
  const { ref, reactive, computed, watch, onMounted, onBeforeUnmount, nextTick } = Vue;
  const C = T.components;

  C.SalesView = {
    props: { mod: Object, ws: Object },
    template: `
      <div>
        <ModHead :mod="mod"></ModHead>
        <div class="tabs">
          <button :class="{active: tab==='pos'}" @click="tab='pos'" v-if="T.auth.can('add', mod)">🛒 {{ edit ? 'تعديل عملية بيع' : 'بيع جديد' }}</button>
          <button :class="{active: tab==='list'}" @click="tab='list'">📋 سجل المبيعات</button>
          <button :class="{active: tab==='days'}" @click="tab='days'">📅 الملخص اليومي</button>
        </div>

        <ProductForm v-if="newProduct" :mod="prodMod" :rec="null" :preset="newProduct" @close="newProduct=null" @saved="onProductSaved"></ProductForm>
        <InvoicePrint v-if="invRec" :key="invRec.id" :mod="mod" :rec="invRec" :scan-close="tab==='pos'" @close="closeInvoice" @scan="onScan"></InvoicePrint>

        <!-- ============ نقطة البيع ============ -->
        <div v-if="tab==='pos'" class="pos">
          <div>
            <div class="toolbar">
              <span class="search grow"><input ref="searchInp" class="input scan-input" v-model="q" placeholder="امسح الباركود أو ابحث عن منتج…" @keydown.enter.prevent="addFirst" autocomplete="off"></span>
              <button class="btn" @click="addCustom">➕ صنف غير مسجل</button>
            </div>
            <div class="scan-bar">
              <span class="scan-ready">جاهز للمسح</span>
              <span class="muted small grow">وجّه قارئ الباركود على المنتج — يُضاف للفاتورة مباشرة (مسحه مرة ثانية يزيد الكمية)</span>
              <button class="btn sm ghost" :title="sound ? 'إيقاف صوت المسح' : 'تشغيل صوت المسح'" @click="toggleSound">{{ sound ? '🔊' : '🔇' }}</button>
            </div>
            <div v-if="unknown" class="bc-banner warn">
              <span class="grow">⚠️ الباركود <b class="num">{{ unknown }}</b> غير مسجل لأي منتج</span>
              <button v-if="canAddProduct" class="btn sm primary" @click="addUnknown">➕ إضافة منتج بهذا الباركود</button>
              <button class="btn sm ghost" @click="unknown=''">✕</button>
            </div>
            <div class="prod-grid">
              <button v-for="p in products" :key="p.id" class="prod" :class="{out: p.stock <= 0}" @click="addItem(p)">
                <span class="n">{{ p.name }}</span>
                <span class="row nowrap"><span class="p num grow">{{ U.fmtMoney(p.price) }}</span><span class="badge" :class="p.stock <= 0 ? 'bad' : p.stock <= low ? 'warn' : ''">{{ U.fmtNum(p.stock) }}</span></span>
              </button>
              <div v-if="!products.length" class="empty grow">لا توجد منتجات مطابقة — أضف المنتجات من «{{ prodMod ? prodMod.name : 'المنتجات' }}»</div>
            </div>
          </div>
          <div class="card cart">
            <div class="row"><h3 class="grow" style="margin:0">🧺 الفاتورة</h3><input type="date" class="input" style="width:auto" v-model="sale.date"></div>
            <div v-if="!sale.items.length" class="empty small">اختر المنتجات من القائمة<br>أو أدخل المبلغ مباشرة بالأسفل</div>
            <div v-for="(it, i) in sale.items" :key="i" class="cart-item" :class="{flash: it.pid && it.pid === flashPid}">
              <div>
                <input v-if="!it.pid" class="input" style="min-height:32px;padding:.2rem .5rem" v-model="it.name" placeholder="اسم الصنف">
                <div v-else class="bold small">{{ it.name }}</div>
                <div class="row nowrap small muted">السعر <input class="input num" style="width:80px;min-height:28px;padding:.1rem .4rem" inputmode="decimal" :value="it.price" @change="it.price = U.toNum($event.target.value)"></div>
              </div>
              <span class="qty">
                <button class="btn sm icon" @click="it.qty = Math.max(0, (it.qty||0) - 1); if (!it.qty) sale.items.splice(i,1)">−</button>
                <input class="input num" style="min-height:30px;padding:.1rem" inputmode="decimal" :value="it.qty" @change="it.qty = U.toNum($event.target.value) || 1">
                <button class="btn sm icon" @click="it.qty = (it.qty||0) + 1">+</button>
              </span>
              <span class="num bold" style="min-width:60px;text-align:left">{{ U.fmtMoney((it.qty||0) * (it.price||0)) }}</span>
            </div>
            <div class="cart-total"><span>المجموع <span class="muted small">({{ U.fmtNum(count) }} منتج)</span></span><span class="num">{{ U.fmtMoney(total, true) }}</span></div>
            <div class="sale-fields">
              <label class="field">📦 عدد المنتجات
                <span class="qty">
                  <button type="button" class="btn sm icon" @click="stepQty(-1)">−</button>
                  <input class="input num" inputmode="numeric" v-model="sale.qty" :placeholder="String(itemsCount)" @focus="$event.target.select()">
                  <button type="button" class="btn sm icon" @click="stepQty(1)">+</button>
                </span>
              </label>
              <label class="field">💵 المبلغ المدفوع فعلياً
                <input class="input num" inputmode="decimal" v-model="sale.manual" :placeholder="U.fmtMoney(itemsTotal)">
              </label>
            </div>
            <div class="hint" style="margin-top:-.3rem">العدد والمبلغ يُحسبان من الأصناف تلقائياً — أو اكتبهما مباشرة لتسجيل البيع بدون اختيار الأصناف (مثلاً مبيعات اليوم كاملة)</div>
            <div class="row" style="margin:.6rem 0">
              <button v-for="o in payOptions" :key="o" class="chip" :class="{active: sale.pay===o}" @click="sale.pay=o">{{ o }}</button>
            </div>
            <input class="input" v-model="sale.note" placeholder="ملاحظات (اختياري — لا تظهر في الفاتورة)">
            <button v-if="!showCust" type="button" class="cust-toggle" @click="showCust=true">👤 إضافة اسم الزبون ورقمه للفاتورة (اختياري)</button>
            <div v-else class="sale-fields" style="margin-top:.5rem">
              <label class="field">👤 اسم الزبون<input class="input" v-model="sale.customer" placeholder="زبون نقدي"></label>
              <label class="field">📞 هاتف الزبون<input class="input num" v-model="sale.cphone" inputmode="tel"></label>
            </div>
            <div class="row" style="margin-top:.8rem">
              <button class="btn primary lg grow" :disabled="!canSave" @click="save(false)">💾 {{ edit ? 'حفظ التعديل' : 'حفظ البيع' }}</button>
              <button class="btn lg" :disabled="!canSave" title="حفظ العملية ثم فتح فاتورة الزبون للطباعة" @click="save(true)">🧾 حفظ وفاتورة</button>
              <button class="btn lg" @click="reset">مسح</button>
            </div>
            <div v-if="edit" class="row" style="margin-top:.6rem">
              <button class="btn sm" @click="openInvoice(edit)">🧾 فاتورة هذه العملية{{ T.invoice.codeOf(mod, edit) ? ' ' + T.invoice.codeOf(mod, edit) : '' }}</button>
              <button class="btn danger sm" @click="removeSale">🗑️ حذف هذه العملية</button>
            </div>
            <div v-if="last" class="last-sale small">
              <span class="grow">✓ آخر عملية <b v-if="last.code" class="num">{{ last.code }}</b>: <b class="num">{{ U.fmtMoney(last.amount, true) }}</b> — {{ last.items }}</span>
              <button v-if="lastRec" class="btn sm" @click="openInvoice(lastRec)">🧾 طباعة الفاتورة</button>
            </div>
            <div class="muted small" style="margin-top:.4rem">مبيعات اليوم: <b class="num">{{ U.fmtMoney(todayTotal, true) }}</b> — <b class="num">{{ U.fmtNum(todayItems) }}</b> منتج ({{ todayCount }} عملية)</div>
          </div>
        </div>

        <!-- ============ سجل المبيعات ============ -->
        <div v-if="tab==='list'">
          <div class="toolbar">
            <PeriodNav v-model="ym"></PeriodNav>
            <span class="search"><input class="input" v-model="lq" placeholder="بحث: صنف، زبون، رقم فاتورة…" style="width:220px"></span>
            <span class="badge info">المجموع: {{ U.fmtMoney(listTotal, true) }}</span>
            <span class="badge">عدد المنتجات: {{ U.fmtNum(listItems) }}</span>
            <span class="right"></span>
            <ExportButtons :build="buildList" :name="mod.name + ' ' + U.monthLabel(ym)"></ExportButtons>
          </div>
          <div class="table-wrap">
            <table class="grid">
              <thead><tr><th class="no-print">الفاتورة</th><th>اليوم</th><th>التاريخ</th><th>الصنف</th><th>عدد المنتجات</th><th>المبلغ</th><th>الدفع</th><th>ملاحظات</th><th>بواسطة</th></tr></thead>
              <tbody>
                <tr v-for="r in listRows" :key="r.id" class="clickable" @click="openEdit(r.rec)" :class="{today: r.date===today}">
                  <td class="no-print inv-no-cell"><button class="btn sm ghost icon inv-btn" title="طباعة فاتورة الزبون" @click.stop="openInvoice(r.rec)">🧾</button><span class="num small muted">{{ T.invoice.codeOf(mod, r.rec) }}</span></td>
                  <td class="daycell">{{ U.dayName(r.date) }}</td>
                  <td class="num">{{ U.fmtDate(r.date) }}</td>
                  <td class="l">{{ T.fmtVal({type:'items'}, r.rec.d.items) || 'بيع بالمبلغ' }}<span v-if="r.rec.d.customer" class="muted small"> — 👤 {{ r.rec.d.customer }}</span></td>
                  <td class="num">{{ r.vals.items_count || '' }}</td>
                  <td class="num bold">{{ U.fmtMoney(r.vals.amount) }}</td>
                  <td>{{ r.rec.d.pay || '' }}</td>
                  <td class="l small">{{ r.rec.d.note || '' }}</td>
                  <td class="small muted">{{ T.auth.staffName(r.rec.by) }}</td>
                </tr>
                <tr v-if="!listRows.length"><td colspan="9" class="empty">لا توجد مبيعات في هذا الشهر</td></tr>
              </tbody>
              <tfoot><tr><td class="no-print"></td><td colspan="3">المجموع ({{ listRows.length }} عملية)</td><td class="num">{{ U.fmtNum(listItems) }}</td><td class="num">{{ U.fmtMoney(listTotal) }}</td><td colspan="3"></td></tr></tfoot>
            </table>
          </div>
        </div>

        <!-- ============ الملخص اليومي ============ -->
        <div v-if="tab==='days'">
          <div class="toolbar">
            <PeriodNav v-model="ym"></PeriodNav>
            <span class="right"></span>
            <ExportButtons :build="buildDays" :name="'ملخص ' + mod.name + ' ' + U.monthLabel(ym)"></ExportButtons>
          </div>
          <div class="table-wrap">
            <table class="grid">
              <thead><tr><th>التاريخ</th><th>اليوم</th><th>عدد العمليات</th><th>عدد المنتجات</th><th v-for="o in payOptions" :key="o">{{ o }}</th><th>المجموع</th></tr></thead>
              <tbody>
                <tr v-for="d in dayRows" :key="d.date" :class="{today: d.date===today, future: d.date > today}">
                  <td class="daycell num">{{ +d.date.slice(8) }}/{{ +d.date.slice(5,7) }}</td><td class="daycell">{{ U.dayName(d.date) }}</td>
                  <td class="num">{{ d.n || '' }}</td><td class="num">{{ d.items || '' }}</td>
                  <td v-for="o in payOptions" :key="o" class="num">{{ d.by[o] ? U.fmtMoney(d.by[o]) : '' }}</td>
                  <td class="num bold">{{ d.total ? U.fmtMoney(d.total) : '' }}</td>
                </tr>
              </tbody>
              <tfoot><tr><td colspan="2">المجموع</td><td class="num">{{ U.sum(dayRows, d => d.n) }}</td><td class="num">{{ U.sum(dayRows, d => d.items) }}</td><td v-for="o in payOptions" :key="o" class="num">{{ U.fmtMoney(U.sum(dayRows, d => d.by[o])) }}</td><td class="num">{{ U.fmtMoney(U.sum(dayRows, d => d.total)) }}</td></tr></tfoot>
            </table>
          </div>
          <div class="card" style="margin-top:1rem">
            <h3>الأكثر مبيعاً — {{ U.monthLabel(ym) }}</h3>
            <div v-for="b in best" :key="b.name" class="hbar"><span class="small">{{ b.name }}</span><span><span class="bar" :style="{width: (b.qty / bestMax * 100) + '%', display:'block', '--c':'#f47230'}"></span></span><span class="num small">{{ U.fmtNum(b.qty) }} منتج</span></div>
            <div v-if="!best.length" class="muted small">لا توجد بيانات أصناف</div>
          </div>
        </div>
      </div>`,
    setup(p) {
      const tab = ref(T.route.query.ym ? 'days' : T.auth.can('add', p.mod) ? 'pos' : 'list');
      const q = ref('');
      const lq = ref('');
      const ym = ref(T.route.query.ym || U.thisMonth());
      const today = U.today();
      const edit = ref(null);
      const last = ref(null);
      const searchInp = ref(null);
      const low = computed(() => +T.cfg.value.general.lowStock || 0);
      const payField = computed(() => p.mod.fields.find((f) => f.key === 'pay'));
      const payOptions = computed(() => (payField.value && payField.value.options) || ['كاش']);
      const blank = () => ({ date: U.today(), items: [], pay: (payField.value && payField.value.default) || payOptions.value[0], note: '', manual: '', qty: '', customer: '', cphone: '' });
      const sale = reactive(blank());

      const popularity = computed(() => {
        const m = new Map();
        const from = U.addDays(today, -45);
        for (const r of T.db.list(p.mod.key)) if (r.d.date >= from) for (const it of r.d.items || []) if (it.pid) m.set(it.pid, (m.get(it.pid) || 0) + (U.toNum(it.qty) || 0));
        return m;
      });
      const products = computed(() => {
        const k = T.barcode.key(q.value);
        const byCode = k.length >= 3 && /^\d+$/.test(k);
        const list = T.stock.products().filter((x) => U.textMatch(x.name, q.value) || (byCode && x.barcode && T.barcode.key(x.barcode).includes(k)));
        return list.sort((a, b) => (popularity.value.get(b.id) || 0) - (popularity.value.get(a.id) || 0) || U.normAr(a.name).localeCompare(U.normAr(b.name), 'ar'));
      });
      const itemsTotal = computed(() => U.sum(sale.items, (it) => (U.toNum(it.qty) || 0) * (U.toNum(it.price) || 0)));
      const total = computed(() => (sale.manual !== '' && U.toNum(sale.manual) != null ? U.toNum(sale.manual) : itemsTotal.value));
      const itemsCount = computed(() => U.sum(sale.items, (it) => U.toNum(it.qty) || 0));
      const manualQty = computed(() => (sale.qty !== '' && sale.qty != null && U.toNum(sale.qty) != null ? Math.max(0, U.toNum(sale.qty)) : null));
      const count = computed(() => (manualQty.value != null ? manualQty.value : itemsCount.value));
      const stepQty = (d) => { sale.qty = String(Math.max(0, count.value + d)); };
      const canSave = computed(() => total.value > 0 || sale.items.length > 0);

      const flashPid = ref(null);
      const addItem = (prod) => {
        const ex = sale.items.find((x) => x.pid === prod.id);
        if (ex) ex.qty = (U.toNum(ex.qty) || 0) + 1;
        else sale.items.push({ pid: prod.id, name: prod.name, qty: 1, price: prod.price || 0 });
        const left = prod.stock - (ex ? U.toNum(ex.qty) || 0 : 1);
        if (left < 0) T.toast('تنبيه: المخزون المسجل لـ «' + prod.name + '» لا يكفي (' + U.fmtNum(prod.stock) + ')', 'warn');
        flashPid.value = null;
        nextTick(() => {
          flashPid.value = prod.id;
          setTimeout(() => { if (flashPid.value === prod.id) flashPid.value = null; }, 900);
        });
      };

      // ---------- قارئ الباركود ----------
      const prodMod = computed(() => T.productsMod());
      const canAddProduct = computed(() => !!prodMod.value && T.auth.can('add', prodMod.value));
      const unknown = ref('');
      const newProduct = ref(null);
      const sound = ref(T.barcode.soundOn());
      const toggleSound = () => { sound.value = !sound.value; localStorage.setItem('taj.scanSound', sound.value ? '1' : '0'); if (sound.value) T.barcode.beep(true); };
      const byCode = (code) => {
        const r = T.barcode.find(code);
        return r ? T.stock.products().find((x) => x.id === r.id) : null;
      };
      const onScan = (code) => {
        // مسح باركود فاتورة مطبوعة = فتحها لإعادة الطباعة
        const inv = T.invoice.parseCode(code);
        if (inv && inv.modKey === p.mod.key) {
          const r = T.invoice.findByCode(code);
          if (r) { unknown.value = ''; T.barcode.beep(true); openInvoice(r); return true; }
          T.barcode.beep(false);
          T.toast('الفاتورة ' + code + ' غير موجودة', 'warn');
          return false;
        }
        const prod = byCode(code);
        if (prod) {
          unknown.value = '';
          addItem(prod);
          T.barcode.beep(true);
          return true;
        }
        unknown.value = code;
        T.barcode.beep(false);
        return false;
      };
      const addFirst = () => {
        const v = T.barcode.clean(q.value);
        if (/^[\x21-\x7e]{4,}$/.test(v) && /\d/.test(v)) {
          if (byCode(v)) { onScan(v); q.value = ''; return; }
          if (/^\d{6,}$/.test(v) && !products.value.length) { onScan(v); q.value = ''; return; }
        }
        if (products.value[0]) { addItem(products.value[0]); q.value = ''; }
      };
      const addUnknown = () => { newProduct.value = { barcode: unknown.value }; };
      const onProductSaved = (id) => {
        const prod = T.stock.products().find((x) => x.id === id);
        if (prod) { addItem(prod); T.toast('تم حفظ المنتج وإضافته للفاتورة ✓'); }
        unknown.value = '';
        newProduct.value = null;
        nextTick(() => searchInp.value && searchInp.value.focus());
      };
      const isField = (el) => el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
      // الكتابة خارج الحقول في شاشة البيع تذهب لخانة البحث/المسح
      const onType = (e) => {
        if (tab.value !== 'pos' || e.ctrlKey || e.altKey || e.metaKey || !e.key || e.key.length !== 1) return;
        if (isField(e.target) || document.querySelector('.overlay')) return;
        if (/[0-9٠-٩۰-۹]/.test(e.key)) return; // الأرقام غالباً من قارئ الباركود (يلتقطه القارئ مباشرة)
        if (searchInp.value) searchInp.value.focus();
      };
      let off = null;
      const startScan = () => { if (!off) off = T.barcode.listen((c) => onScan(c)); };
      const stopScan = () => { if (off) { off(); off = null; } };
      watch(tab, (t) => (t === 'pos' ? startScan() : stopScan()));
      onMounted(() => {
        if (tab.value === 'pos') startScan();
        window.addEventListener('keydown', onType);
      });
      onBeforeUnmount(() => { stopScan(); window.removeEventListener('keydown', onType); });
      const addCustom = () => sale.items.push({ pid: null, name: '', qty: 1, price: 0 });
      const showCust = ref(false);
      const reset = () => { Object.assign(sale, blank()); edit.value = null; showCust.value = false; };
      // ---------- الفاتورة ----------
      const invRec = ref(null);
      const lastId = ref(null);
      const lastRec = computed(() => (lastId.value ? T.db.get(lastId.value) : null));
      const openInvoice = (rec) => { const r = rec && T.db.get(rec.id); if (r) invRec.value = r; else T.toast('العملية غير موجودة (ربما حُذفت)', 'warn'); };
      const closeInvoice = () => {
        invRec.value = null;
        nextTick(() => { if (tab.value === 'pos' && searchInp.value) searchInp.value.focus(); });
      };
      const save = (withInvoice) => {
        const items = sale.items.filter((it) => (it.name || '').trim() && it.qty > 0).map((it) => ({ pid: it.pid || null, name: it.name.trim(), qty: U.toNum(it.qty), price: U.toNum(it.price) || 0 }));
        const d = { date: sale.date || U.today(), items, amount: U.round(total.value, 3), pay: sale.pay };
        const itemsQty = U.sum(items, (it) => it.qty || 0);
        if (manualQty.value != null && (manualQty.value !== itemsQty || !items.length)) d.qty = manualQty.value; // عدد مكتوب يدوياً
        if (sale.note) d.note = sale.note;
        if ((sale.customer || '').trim()) d.customer = sale.customer.trim();
        if ((sale.cphone || '').trim()) d.cphone = sale.cphone.trim();
        // رقم الفاتورة: يبقى كما هو عند التعديل، ورقم جديد لكل عملية جديدة
        if (edit.value) { if (+edit.value.d.no) d.no = +edit.value.d.no; } else d.no = T.invoice.nextNo(p.mod.key);
        d._ts = edit.value ? edit.value.d._ts || Date.now() : Date.now();
        const id = edit.value ? edit.value.id : p.mod.key + ':' + U.uid();
        T.db.put(p.mod.key, id, d, T.session.user.username);
        const n = d.qty != null ? d.qty : itemsQty;
        last.value = { amount: d.amount, code: d.no ? T.invoice.label(p.mod.key, d.no) : '', items: (items.map((x) => x.name).join('، ') || 'بيع بالمبلغ') + (n ? ' — ' + U.fmtNum(n) + ' منتج' : '') };
        lastId.value = id;
        T.toast(edit.value ? 'تم حفظ التعديل ✓' : 'تم حفظ البيع ✓ ' + U.fmtMoney(d.amount, true));
        reset();
        if (withInvoice === true) openInvoice({ id });
        else if (searchInp.value) searchInp.value.focus();
      };
      const openEdit = (rec) => {
        if (!T.auth.can('edit', p.mod, rec)) return T.toast(T.auth.lockReason(p.mod), 'warn');
        edit.value = rec;
        Object.assign(sale, { date: rec.d.date, items: U.clone(rec.d.items || []), pay: rec.d.pay || payOptions.value[0], note: rec.d.note || '', manual: '', qty: rec.d.qty != null ? String(rec.d.qty) : '', customer: rec.d.customer || '', cphone: rec.d.cphone || '' });
        showCust.value = !!(rec.d.customer || rec.d.cphone);
        const it = U.sum(sale.items, (x) => (x.qty || 0) * (x.price || 0));
        if (Math.abs(it - (rec.d.amount || 0)) > 0.0005) sale.manual = String(rec.d.amount);
        tab.value = 'pos';
      };
      const removeSale = async () => {
        if (!edit.value || !T.auth.can('delete', p.mod, edit.value)) return T.toast('لا تملك صلاحية الحذف', 'warn');
        if (!(await T.confirm('حذف عملية البيع؟ (ستعود الكميات للمخزون)', { danger: true, okText: 'حذف' }))) return;
        T.db.remove(edit.value.id, T.session.user.username);
        reset();
        T.toast('تم الحذف');
      };

      const todayRows = computed(() => T.db.list(p.mod.key).filter((r) => r.d.date === today));
      const todayTotal = computed(() => U.sum(todayRows.value, (r) => U.toNum(r.d.amount)));
      const todayCount = computed(() => todayRows.value.length);
      const todayItems = computed(() => U.sum(todayRows.value, (r) => T.calc.row(p.mod, r.d).items_count || 0));

      const listRows = computed(() => U.sortBy(T.calc.listRows(p.mod, 'month', ym.value).filter((r) => U.textMatch(T.fmtVal({ type: 'items' }, r.rec.d.items) + ' ' + (r.rec.d.note || '') + ' ' + (r.rec.d.customer || '') + ' ' + (r.rec.d.cphone || '') + ' ' + T.invoice.codeOf(p.mod, r.rec), lq.value)), (r) => r.date + (r.rec.d._ts || 0)));
      const listTotal = computed(() => U.sum(listRows.value, (r) => U.toNum(r.vals.amount)));
      const listItems = computed(() => U.sum(listRows.value, (r) => r.vals.items_count || 0));
      const dayRows = computed(() => {
        const map = new Map(U.monthDays(ym.value).map((d) => [d, { date: d, n: 0, items: 0, total: 0, by: {} }]));
        for (const r of T.calc.listRows(p.mod, 'month', ym.value)) {
          const x = map.get(r.date);
          if (!x) continue;
          x.n++; x.items += r.vals.items_count || 0; x.total += U.toNum(r.vals.amount) || 0;
          const pay = r.rec.d.pay || payOptions.value[0];
          x.by[pay] = (x.by[pay] || 0) + (U.toNum(r.vals.amount) || 0);
        }
        return Array.from(map.values());
      });
      const best = computed(() => {
        const m = new Map();
        for (const r of T.calc.listRows(p.mod, 'month', ym.value)) for (const it of r.rec.d.items || []) m.set(it.name, (m.get(it.name) || 0) + (U.toNum(it.qty) || 0));
        return Array.from(m, ([name, qty]) => ({ name, qty })).sort((a, b) => b.qty - a.qty).slice(0, 12);
      });
      const bestMax = computed(() => Math.max(1, ...best.value.map((b) => b.qty)));

      const buildList = () => ({
        title: p.mod.name, subtitle: 'الشهر: ' + U.monthLabel(ym.value),
        columns: [{ label: 'اليوم' }, { label: 'التاريخ', type: 'date' }, { label: 'رقم الفاتورة' }, { label: 'الصنف', width: 320 }, { label: 'عدد المنتجات', type: 'number' }, { label: 'المبلغ', type: 'money' }, { label: 'طريقة الدفع' }, { label: 'الزبون' }, { label: 'ملاحظات' }],
        rows: listRows.value.map((r) => [U.dayName(r.date), r.date, T.invoice.codeOf(p.mod, r.rec), T.fmtVal({ type: 'items' }, r.rec.d.items) || 'بيع بالمبلغ', r.vals.items_count || null, r.vals.amount, r.rec.d.pay || '', [r.rec.d.customer, r.rec.d.cphone].filter(Boolean).join(' — '), r.rec.d.note || '']),
        totals: ['المجموع', '', '', listRows.value.length + ' عملية', U.sum(listRows.value, (r) => r.vals.items_count), listTotal.value, '', '', ''],
      });
      const buildDaysRaw = () => ({
        title: 'ملخص ' + p.mod.name + ' اليومي', subtitle: 'الشهر: ' + U.monthLabel(ym.value),
        columns: [{ label: 'التاريخ', type: 'date' }, { label: 'اليوم' }, { label: 'عدد العمليات', type: 'int' }, { label: 'عدد المنتجات', type: 'number' }].concat(payOptions.value.map((o) => ({ label: o, type: 'money' }))).concat([{ label: 'المجموع', type: 'money' }]),
        rows: dayRows.value.map((d) => [d.date, U.dayName(d.date), d.n || null, d.items || null].concat(payOptions.value.map((o) => d.by[o] || null)).concat([d.total || null])),
        totals: ['المجموع', '', U.sum(dayRows.value, (d) => d.n), U.sum(dayRows.value, (d) => d.items)].concat(payOptions.value.map((o) => U.sum(dayRows.value, (d) => d.by[o]))).concat([U.sum(dayRows.value, (d) => d.total)]),
      });
      return { flashPid, prodMod, canAddProduct, unknown, newProduct, sound, toggleSound, addUnknown, onProductSaved, onScan, showCust, invRec, lastRec, openInvoice, closeInvoice,
        tab, q, lq, ym, today, sale, edit, last, low, payOptions, products, itemsTotal, itemsCount, count, stepQty, total, canSave, todayItems, listItems, addItem, addFirst, addCustom, reset, save, openEdit, removeSale, todayTotal, todayCount, listRows, listTotal, dayRows, best, bestMax, buildList, buildDays: buildDaysRaw, searchInp, U, T };
    },
  };
})();
