/* مركز الإعدادات والتخصيص (للمدير) + صفحة الحساب */
(function () {
  'use strict';
  const T = window.T;
  const U = T.U;
  const { ref, reactive, computed, watch, onMounted, onBeforeUnmount } = Vue;
  const C = T.components;

  /** تقرير المزامنة: حالة رفع وتنزيل البيانات على هذا الجهاز (يُنسخ ويُرسل للدعم عند أي مشكلة) */
  C.SyncReport = {
    emits: ['close'],
    template: `
      <Modal title="🩺 تقرير المزامنة" @close="$emit('close')">
        <p class="muted small" style="margin-top:0">يوضح حالة المزامنة على هذا الجهاز. إذا بقيت البيانات «بانتظار المزامنة» اضغط «نسخ التقرير» وأرسله للدعم.</p>
        <pre class="report-pre">{{ text }}</pre>
        <template #foot>
          <button class="btn primary" @click="copy">📋 نسخ التقرير</button>
          <button class="btn" @click="again">🔄 إعادة المحاولة الآن</button>
          <button class="btn ghost" @click="$emit('close')">إغلاق</button>
        </template>
      </Modal>`,
    setup() {
      const text = ref(T.syncReport());
      if (T.isRemote()) T.checkServer().then(() => { text.value = T.syncReport(); });
      const t = setInterval(() => { text.value = T.syncReport(); }, 1500);
      onBeforeUnmount(() => clearInterval(t));
      const again = () => { T.db.clearRejected(); T.sync.now('report'); T.toast('جارٍ إعادة المحاولة…', 'info', 1500); setTimeout(() => { text.value = T.syncReport(); }, 300); };
      const copy = async () => {
        const v = T.syncReport();
        try { await navigator.clipboard.writeText(v); T.toast('تم نسخ التقرير ✓ — الصقه في رسالة'); return; } catch (e) { /* نسخ بديل */ }
        const ta = document.createElement('textarea');
        ta.value = v; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select();
        let ok = false;
        try { ok = document.execCommand('copy'); } catch (e) { /* */ }
        ta.remove();
        T.toast(ok ? 'تم نسخ التقرير ✓ — الصقه في رسالة' : 'تعذّر النسخ — صوّر الشاشة بدلاً من ذلك', ok ? 'ok' : 'bad');
      };
      return { text, copy, again };
    },
  };

  const GEN_FIELDS = [
    { g: 'الهوية', k: 'orgName', l: 'اسم المؤسسة' },
    { g: 'الهوية', k: 'orgSubtitle', l: 'الوصف / الفرع' },
    { g: 'الهوية', k: 'welcome', l: 'رسالة الترحيب في شاشة الدخول' },
    { g: 'الهوية', k: 'loginNote', l: 'ملاحظة تظهر في شاشة الدخول', t: 'longtext' },
    { g: 'المظهر', k: 'primary', l: 'اللون الأساسي', t: 'color' },
    { g: 'المظهر', k: 'theme', l: 'الوضع', t: 'select', o: { light: 'فاتح', dark: 'داكن', auto: 'تلقائي حسب الجهاز' } },
    { g: 'المظهر', k: 'fontScale', l: 'حجم الخط %', t: 'number' },
    { g: 'الأرقام', k: 'currency', l: 'رمز العملة' },
    { g: 'الأرقام', k: 'decimals', l: 'عدد الخانات العشرية', t: 'number' },
    { g: 'الأرقام', k: 'fixedDecimals', l: 'إظهار الخانات العشرية دائماً (0.500)', t: 'check' },
    { g: 'الأرقام', k: 'arabicDigits', l: 'أرقام عربية (١٢٣)', t: 'check' },
    { g: 'الأرقام', k: 'timeFormat', l: 'صيغة الوقت', t: 'select', o: { 12: '12 ساعة (4:30 م)', 24: '24 ساعة (16:30)' } },
    { g: 'العمل', k: 'lockDays', l: 'الموظف يعدل السجلات خلال (أيام)', t: 'number', h: '0 = بدون حد' },
    { g: 'العمل', k: 'autoLockMin', l: 'قفل جهاز المحل بعد خمول (دقائق)', t: 'number', h: '0 = بدون قفل' },
    { g: 'العمل', k: 'syncSeconds', l: 'المزامنة كل (ثانية)', t: 'number' },
    { g: 'العمل', k: 'expiryAlertDays', l: 'التنبيه قبل انتهاء الصلاحية بـ (يوم)', t: 'number' },
    { g: 'العمل', k: 'lowStock', l: 'حد المخزون المنخفض', t: 'number' },
    { g: 'العمل', k: 'phoneClock', l: 'السماح بتسجيل الحضور من الهاتف', t: 'check' },
    { g: 'العمل', k: 'phoneEditHours', l: 'السماح للموظف بتعديل ساعاته من الهاتف', t: 'check' },
    { g: 'الطباعة', k: 'printFooter', l: 'تذييل الصفحات المطبوعة' },
    { g: 'الطباعة', k: 'printLogo', l: 'إظهار الشعار في الطباعة', t: 'check' },
    { g: 'فاتورة الزبائن', k: 'invPhone', l: 'هاتف المحل (يظهر في الفاتورة)' },
    { g: 'فاتورة الزبائن', k: 'invAddress', l: 'العنوان', h: 'مثال: عبري — السوق' },
    { g: 'فاتورة الزبائن', k: 'invSocial', l: 'حساب التواصل الاجتماعي', h: 'مثال: انستغرام ‎@taj.health' },
    { g: 'فاتورة الزبائن', k: 'invCR', l: 'رقم السجل التجاري (اختياري)' },
    { g: 'فاتورة الزبائن', k: 'invVat', l: 'الرقم الضريبي VATIN (اختياري)', h: 'اتركه فارغاً إذا لم يكن المحل مسجلاً في ضريبة القيمة المضافة' },
    { g: 'فاتورة الزبائن', k: 'invVatRate', l: 'نسبة ضريبة القيمة المضافة %', t: 'number', h: '0 = لا تظهر الضريبة. الأسعار تعتبر شاملة الضريبة' },
    { g: 'فاتورة الزبائن', k: 'invPaper', l: 'مقاس الفاتورة الافتراضي', t: 'select', o: { 80: 'حراري 80 ملم (طابعة الكاشير)', 58: 'حراري 58 ملم', a5: 'A5 (نصف ورقة)', a4: 'A4 (ورقة كاملة)' }, h: 'كل جهاز يتذكر آخر مقاس اختاره' },
    { g: 'فاتورة الزبائن', k: 'invFooter', l: 'رسالة الشكر أسفل الفاتورة' },
    { g: 'فاتورة الزبائن', k: 'invTerms', l: 'ملاحظة أسفل الفاتورة (سياسة الاستبدال مثلاً)', t: 'longtext' },
    { g: 'فاتورة الزبائن', k: 'invEnglish', l: 'فاتورة ثنائية اللغة (عناوين إنجليزية صغيرة بجانب العربية)', t: 'check' },
  ];

  C.SettingsView = {
    template: `
      <div>
        <div class="page-head"><div class="title">⚙️ الإعدادات والتخصيص</div><div class="desc">كل تغيير هنا يحفظ ويطبق على كل الأجهزة تلقائياً</div></div>
        <div class="tabs">
          <button v-for="t in tabs" :key="t.k" :class="{active: tab===t.k}" @click="tab=t.k">{{ t.l }}</button>
        </div>
        <GeneralSettings v-if="tab==='general'"></GeneralSettings>
        <WorkspacesSettings v-if="tab==='ws'" :initial="q.key"></WorkspacesSettings>
        <ModulesSettings v-if="tab==='modules'" :initial="q.key"></ModulesSettings>
        <ShiftsSettings v-if="tab==='shifts'"></ShiftsSettings>
        <DashSettings v-if="tab==='dash'"></DashSettings>
        <SyncSettings v-if="tab==='sync'"></SyncSettings>
        <BackupSettings v-if="tab==='backup'"></BackupSettings>
      </div>`,
    setup() {
      const q = T.route.query || {};
      const tab = ref(q.tab || 'general');
      const tabs = [
        { k: 'general', l: '🏷️ عام' }, { k: 'ws', l: '🧭 الواجهات' }, { k: 'modules', l: '🧩 الصفحات والحقول' }, { k: 'shifts', l: '🕘 فترات الدوام' },
        { k: 'dash', l: '📊 لوحة المعلومات' }, { k: 'sync', l: '🔗 الربط والمزامنة' }, { k: 'backup', l: '💾 النسخ الاحتياطي' },
      ];
      return { tab, tabs, q };
    },
  };

  // ---------------- عام ----------------
  C.GeneralSettings = {
    template: `
      <div>
        <div class="card">
          <h3>الشعار</h3>
          <div class="row"><img :src="T.cfg.value.logo" style="width:80px;height:80px;border-radius:14px;object-fit:contain;background:#41434f">
            <label class="btn">📁 رفع شعار<input type="file" accept="image/*" class="hide" @change="logo"></label>
            <button class="btn ghost" @click="resetLogo">استعادة الافتراضي</button></div>
        </div>
        <div class="card" v-for="g in groups" :key="g">
          <h3>{{ g }}</h3>
          <div class="form-grid">
            <template v-for="f in fields.filter(x => x.g === g)" :key="f.k">
              <label v-if="f.t==='check'" class="check"><input type="checkbox" v-model="form[f.k]"> {{ f.l }}</label>
              <label v-else class="field" :class="{full: f.t==='longtext'}">{{ f.l }}
                <textarea v-if="f.t==='longtext'" class="input" v-model="form[f.k]"></textarea>
                <select v-else-if="f.t==='select'" class="input" v-model="form[f.k]"><option v-for="(n, k) in f.o" :key="k" :value="String(k)">{{ n }}</option></select>
                <input v-else-if="f.t==='color'" type="color" class="input" v-model="form[f.k]">
                <input v-else-if="f.t==='number'" class="input num" type="number" v-model.number="form[f.k]">
                <input v-else class="input" v-model="form[f.k]">
                <span v-if="f.h" class="hint">{{ f.h }}</span>
              </label>
            </template>
          </div>
        </div>
        <div class="card">
          <h3>أسماء الأدوار</h3>
          <div class="form-grid"><label v-for="(n, k) in form.roles" :key="k" class="field">{{ k }}<input class="input" v-model="form.roles[k]"></label></div>
        </div>
        <div class="row save-bar">
          <button class="btn primary lg" @click="save">💾 حفظ الإعدادات</button>
          <button class="btn" @click="reset">↩️ استعادة الافتراضي</button>
        </div>
      </div>`,
    setup() {
      const form = reactive(U.clone(T.cfg.value.general));
      for (const f of GEN_FIELDS) if (f.t === 'select' && form[f.k] != null) form[f.k] = String(form[f.k]);
      const groups = [...new Set(GEN_FIELDS.map((f) => f.g))];
      const save = () => {
        const d = U.clone(form);
        T.saveSetting('sys.settings:general', d);
        T.applyTheme();
        T.toast('تم حفظ الإعدادات ✓');
      };
      const reset = async () => {
        if (!(await T.confirm('استعادة كل الإعدادات العامة إلى الافتراضي؟'))) return;
        const r = T.db.get('sys.settings:general'); if (r) T.db.remove(r.id, T.session.user.username);
        Object.assign(form, U.clone(T.DEFAULTS.general));
        T.applyTheme();
      };
      const logo = async (e) => {
        const f = e.target.files[0]; if (!f) return;
        const url = await U.readFile(f, 'dataurl');
        const img = new Image();
        img.onload = () => {
          const s = Math.min(1, 256 / Math.max(img.width, img.height));
          const c = document.createElement('canvas');
          c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          T.saveSetting('sys.settings:logo', { dataUrl: c.toDataURL('image/png') });
          T.toast('تم تحديث الشعار');
        };
        img.src = url;
      };
      const resetLogo = () => { const r = T.db.get('sys.settings:logo'); if (r) T.db.remove(r.id, T.session.user.username); };
      return { form, fields: GEN_FIELDS, groups, save, reset, logo, resetLogo, T };
    },
  };

  // ---------------- الواجهات ----------------
  C.WorkspacesSettings = {
    props: { initial: String },
    template: `
      <div style="display:grid;grid-template-columns:240px 1fr;gap:1rem" class="set-grid">
        <div class="card" style="padding:.5rem">
          <div v-for="w in list" :key="w.key" class="nav"><a href="javascript:void 0" :class="{active: sel===w.key}" @click="pick(w.key)"><span class="ic">{{ w.icon }}</span>{{ w.name }}</a></div>
          <button class="btn sm" style="margin:.5rem" @click="addWs">➕ واجهة جديدة</button>
        </div>
        <div v-if="form" class="card">
          <div class="form-grid">
            <label class="field">الاسم<input class="input" v-model="form.name"></label>
            <label class="field">الأيقونة<select class="input" v-model="form.icon"><option v-for="i in T.ICONS" :key="i" :value="i">{{ i }}</option></select></label>
            <label class="field">اللون<input type="color" class="input" v-model="form.color"></label>
            <label class="field">الترتيب<input type="number" class="input" v-model.number="form.order"></label>
            <label class="field full">الوصف<input class="input" v-model="form.desc"></label>
          </div>
          <div class="section-title">البلاطات (الأزرار) في الصفحة الرئيسية — بالترتيب</div>
          <div v-for="(k, i) in form.items" :key="k" class="row" style="padding:.35rem;border-bottom:1px solid var(--border)">
            <span class="grow">{{ label(k) }}</span>
            <button class="btn sm ghost" :disabled="i===0" @click="move(i,-1)">▲</button>
            <button class="btn sm ghost" :disabled="i===form.items.length-1" @click="move(i,1)">▼</button>
            <button class="btn sm ghost" @click="form.items.splice(i,1)">✕</button>
          </div>
          <div class="row" style="margin-top:.6rem">
            <select class="input" style="width:auto" v-model="toAdd"><option value="">— إضافة صفحة —</option><option v-for="o in available" :key="o.k" :value="o.k">{{ o.l }}</option></select>
            <button class="btn sm" :disabled="!toAdd" @click="form.items.push(toAdd); toAdd=''">➕ إضافة</button>
          </div>
          <div class="row" style="margin-top:1rem">
            <button class="btn primary" @click="save">💾 حفظ</button>
            <button v-if="isDefault" class="btn" @click="reset">↩️ استعادة الافتراضي</button>
            <button v-else class="btn danger" @click="remove">🗑️ حذف الواجهة</button>
          </div>
        </div>
      </div>`,
    setup(p) {
      const list = computed(() => T.cfg.value.workspaces);
      const sel = ref(p.initial && T.ws(p.initial) ? p.initial : list.value[0].key);
      const form = ref(null);
      const toAdd = ref('');
      const pick = (k) => { sel.value = k; form.value = U.clone(T.ws(k)); if (!form.value.items) form.value.items = []; };
      pick(sel.value);
      const isDefault = computed(() => T.DEFAULTS.workspaces.some((w) => w.key === sel.value));
      const label = (k) => (k.startsWith('page.') ? (T.PAGES[k] ? T.PAGES[k].icon + ' ' + T.PAGES[k].name : k) : T.mod(k) ? T.mod(k).icon + ' ' + T.mod(k).name : k + ' (غير موجود)');
      const available = computed(() => {
        const out = [];
        for (const m of Object.values(T.cfg.value.modules)) if (!form.value.items.includes(m.key)) out.push({ k: m.key, l: m.icon + ' ' + m.name });
        for (const k of Object.keys(T.PAGES)) if (!form.value.items.includes(k)) out.push({ k, l: T.PAGES[k].icon + ' ' + T.PAGES[k].name });
        return out;
      });
      const move = (i, d) => { const a = form.value.items; const x = a.splice(i, 1)[0]; a.splice(i + d, 0, x); };
      const save = () => { T.saveWorkspace(form.value); T.toast('تم حفظ الواجهة ✓'); };
      const reset = () => { const r = T.db.get('sys.workspaces:' + sel.value); if (r) T.db.remove(r.id, T.session.user.username); setTimeout(() => pick(sel.value), 50); };
      const remove = async () => {
        if (!(await T.confirm('حذف الواجهة؟ (البيانات لا تحذف)', { danger: true }))) return;
        T.saveWorkspace(Object.assign({}, form.value, { removed: true }));
        pick(list.value[0].key);
      };
      const addWs = async () => {
        const name = await T.prompt('اسم الواجهة الجديدة (مثلاً: محل فرع 2):');
        if (!name) return;
        const key = 'ws' + Date.now().toString(36);
        T.saveWorkspace({ key, name, icon: '🏪', color: '#0f766e', desc: '', items: ['att.days', 'page.archive'], order: list.value.length });
        T.toast('تم إنشاء الواجهة — أضف لها الصفحات');
        setTimeout(() => pick(key), 50);
      };
      return { list, sel, form, toAdd, pick, isDefault, label, available, move, save, reset, remove, addWs, T };
    },
  };

  // ---------------- الصفحات والحقول ----------------
  C.ModulesSettings = {
    props: { initial: String },
    template: `
      <div style="display:grid;grid-template-columns:260px 1fr;gap:1rem" class="set-grid">
        <div class="card" style="padding:.5rem">
          <div class="nav"><a v-for="m in list" :key="m.key" href="javascript:void 0" :class="{active: sel===m.key}" @click="pick(m.key)"><span class="ic">{{ m.icon }}</span><span class="grow">{{ m.name }}</span><span v-if="m.enabled===false" class="tiny">⏸</span></a></div>
          <button class="btn sm" style="margin:.5rem" @click="newMod=true">➕ صفحة جديدة</button>
        </div>
        <div v-if="form">
          <div class="card">
            <div class="row"><h3 class="grow" style="margin:0">{{ form.icon }} {{ form.name }}</h3><span class="badge">{{ T.LAYOUTS[form.layout] || form.layout }}</span><span class="badge code">{{ form.key }}</span></div>
            <div class="form-grid" style="margin-top:.8rem">
              <label class="field">اسم الصفحة<input class="input" v-model="form.name"></label>
              <label class="field">الأيقونة<select class="input" v-model="form.icon"><option v-for="i in T.ICONS" :key="i" :value="i">{{ i }}</option></select></label>
              <label class="field">اللون<input type="color" class="input" v-model="form.color"></label>
              <label class="field full">الوصف<input class="input" v-model="form.desc"></label>
              <label v-if="['list'].includes(form.layout)" class="field">التنقل حسب<select class="input" v-model="form.period"><option value="month">الشهر</option><option value="year">السنة</option></select></label>
              <label v-if="['list'].includes(form.layout)" class="field">التجميع<select class="input" v-model="form.groupBy"><option :value="null">بدون</option><option value="day">اليوم</option><option value="month">الشهر</option><option value="quarter">الربع (Q1–Q4)</option></select></label>
              <label class="field">مدة السماح بالتعديل للموظف (أيام)<input class="input num" type="number" v-model="form.lockDays" placeholder="حسب الإعداد العام"></label>
              <label class="check"><input type="checkbox" v-model="form.enabled"> الصفحة مفعلة</label>
            </div>
          </div>

          <div class="card">
            <div class="row"><h3 class="grow" style="margin:0">الحقول (الأعمدة)</h3><button class="btn sm primary" @click="editField(null)">➕ حقل جديد</button></div>
            <div class="field-row muted small bold"><span></span><span>الاسم</span><span>النوع</span><span>مجموع</span><span>مطلوب</span><span>مخفي</span><span></span></div>
            <div v-for="(f, i) in form.fields" :key="f.key" class="field-row">
              <span class="muted">{{ i + 1 }}</span>
              <span><b>{{ f.label }}</b> <span class="tiny code muted">{{ f.key }}</span><div v-if="f.formula" class="tiny code muted">= {{ f.formula }}</div></span>
              <span class="small">{{ T.FIELD_TYPES[f.type] || f.type }}</span>
              <span><input type="checkbox" v-model="f.total"></span>
              <span><input type="checkbox" v-model="f.required"></span>
              <span><input type="checkbox" v-model="f.hidden"></span>
              <span class="row nowrap">
                <button class="btn sm ghost" :disabled="i===0" @click="move(i,-1)">▲</button>
                <button class="btn sm ghost" :disabled="i===form.fields.length-1" @click="move(i,1)">▼</button>
                <button class="btn sm ghost" @click="editField(i)">✏️</button>
                <button class="btn sm ghost" :disabled="protectedField(f)" @click="removeField(i)">🗑️</button>
              </span>
            </div>
          </div>

          <div class="card" v-if="Object.keys(form.constants||{}).length || form.layout!=='attendance'">
            <div class="row"><h3 class="grow" style="margin:0">الثوابت (تستخدم في المعادلات)</h3><button class="btn sm" @click="addConst">➕ ثابت</button></div>
            <div v-for="(v, k) in form.constants" :key="k" class="row" style="margin-top:.4rem">
              <span class="code badge">{{ k }}</span>
              <input class="input" style="max-width:220px" v-model="form.constLabels[k]" placeholder="الوصف">
              <input class="input num" style="max-width:140px" type="number" step="any" v-model.number="form.constants[k]">
              <button class="btn sm ghost" @click="delete form.constants[k]">✕</button>
            </div>
          </div>

          <div class="card">
            <h3>الصلاحيات</h3>
            <table class="grid" style="max-width:560px">
              <thead><tr><th>الدور</th><th v-for="a in actions" :key="a.k">{{ a.l }}</th></tr></thead>
              <tbody><tr v-for="r in ['supervisor','employee']" :key="r"><td>{{ T.cfg.value.general.roles[r] }}</td>
                <td v-for="a in actions" :key="a.k"><input type="checkbox" :checked="(form.perms[r]||[]).includes(a.k)" @change="togglePerm(r, a.k, $event.target.checked)"></td></tr></tbody>
            </table>
            <p class="muted tiny">المدير العام له كل الصلاحيات دائماً.</p>
          </div>

          <div class="row save-bar">
            <button class="btn primary lg" @click="save">💾 حفظ الصفحة</button>
            <button v-if="form.builtin" class="btn" @click="reset">↩️ استعادة الافتراضي</button>
            <button v-else class="btn danger" @click="removeMod">🗑️ حذف الصفحة</button>
          </div>
        </div>

        <Modal v-if="fieldForm" :title="fieldIndex == null ? 'حقل جديد' : 'تعديل الحقل'" @close="fieldForm=null">
          <div class="form-grid">
            <label class="field">اسم الحقل (العنوان)<input class="input" v-model="fieldForm.label" @input="autoKey"></label>
            <label class="field">المفتاح (بالإنجليزي، يستخدم في المعادلات)<input class="input code" v-model="fieldForm.key" :disabled="fieldIndex != null"></label>
            <label class="field">النوع<select class="input" v-model="fieldForm.type"><option v-for="(n, k) in T.FIELD_TYPES" :key="k" :value="k">{{ n }}</option></select></label>
            <label class="field">العرض (بكسل)<input class="input num" type="number" v-model.number="fieldForm.width"></label>
            <label class="field full">تلميح / شرح<input class="input" v-model="fieldForm.help"></label>
            <label v-if="fieldForm.type==='select'" class="field full">الخيارات (كل خيار في سطر)<textarea class="input" :value="(fieldForm.options||[]).join('\\n')" @input="fieldForm.options = $event.target.value.split('\\n').map(s=>s.trim()).filter(Boolean)"></textarea></label>
            <template v-if="fieldForm.type==='formula'">
              <label class="field full">المعادلة<input class="input code" v-model="fieldForm.formula" placeholder="مثال: cash_after - cash_before + visa">
                <span class="hint">العمليات: + − × ÷ ( ) والنسب مثل 18% — الدوال: round(x,3) min max abs if(شرط,أ,ب)</span></label>
              <div class="full small">
                <span class="muted">المتاح: </span>
                <button v-for="k in formulaVars" :key="k.k" class="chip" style="margin:.15rem;padding:.1rem .5rem;font-size:.75rem" @click="fieldForm.formula = (fieldForm.formula||'') + ' ' + k.k">{{ k.l }} <span class="code">{{ k.k }}</span></button>
              </div>
              <div class="full small" :class="formulaErr ? 'bad' : 'ok'">{{ formulaErr ? '✗ ' + formulaErr : '✓ المعادلة صحيحة' }}</div>
              <label class="field">تمييز القيم<select class="input" v-model="fieldForm.highlight"><option :value="undefined">بدون</option><option value="sign">أخضر للموجب وأحمر للسالب</option><option value="nonzero">تظليل إذا لم تكن صفراً</option></select></label>
            </template>
            <template v-if="fieldForm.type==='agg'">
              <label class="field">من الصفحة<select class="input" v-model="fieldForm.agg.module"><option v-for="m in allMods" :key="m.key" :value="m.key">{{ m.name }}</option></select></label>
              <label class="field">الحقل<select class="input" v-model="fieldForm.agg.field"><option v-for="f in aggFields" :key="f.key" :value="f.key">{{ f.label }}</option></select></label>
              <label class="field">العملية<select class="input" v-model="fieldForm.agg.op"><option value="sum">المجموع لنفس اليوم</option><option value="count">عدد القيود لنفس اليوم</option></select></label>
            </template>
            <label v-if="form.layout==='daily' && ['money','number','int'].includes(fieldForm.type)" class="field">القيمة الافتراضية من اليوم السابق<select class="input" v-model="fieldForm.prevFrom"><option :value="undefined">بدون</option><option v-for="f in form.fields" :key="f.key" :value="f.key">{{ f.label }}</option></select></label>
            <label v-if="!['formula','agg'].includes(fieldForm.type)" class="field">القيمة الافتراضية<input class="input" v-model="fieldForm.default"></label>
            <label class="check"><input type="checkbox" v-model="fieldForm.total"> إظهار المجموع أسفل الجدول</label>
            <label class="check"><input type="checkbox" v-model="fieldForm.required"> مطلوب</label>
            <label class="check"><input type="checkbox" v-model="fieldForm.hidden"> مخفي من الجدول</label>
          </div>
          <template #foot><button class="btn primary" @click="saveField">✓ تطبيق</button><button class="btn" @click="fieldForm=null">إلغاء</button><span class="muted small">لا تنس «حفظ الصفحة» بعدها</span></template>
        </Modal>

        <Modal v-if="newMod" title="➕ صفحة جديدة" @close="newMod=false">
          <div class="form-grid">
            <label class="field">اسم الصفحة<input class="input" v-model="nm.name" placeholder="مثال: الطلبيات"></label>
            <label class="field">النوع<select class="input" v-model="nm.layout"><option v-for="(n, k) in T.LAYOUTS" :key="k" :value="k">{{ n }}</option></select></label>
            <label class="field">تابعة لـ (من يرى بياناتها)<select class="input" v-model="nm.scope"><option value="dxn">محل DXN</option><option value="herbs">محل الأعشاب</option><option value="mgr">المدير فقط</option></select></label>
            <label class="field">الأيقونة<select class="input" v-model="nm.icon"><option v-for="i in T.ICONS" :key="i" :value="i">{{ i }}</option></select></label>
            <label class="check full"><input type="checkbox" v-model="nm.addToWs"> إضافتها كبلاطة في واجهة نفس المحل</label>
          </div>
          <template #foot><button class="btn primary" @click="createMod">إنشاء</button></template>
        </Modal>
      </div>`,
    setup(p) {
      const list = computed(() => Object.values(T.cfg.value.modules));
      const sel = ref(p.initial && T.mod(p.initial) ? p.initial : list.value[0].key);
      const form = ref(null);
      const fieldForm = ref(null);
      const fieldIndex = ref(null);
      const newMod = ref(false);
      const nm = reactive({ name: '', layout: 'list', scope: 'dxn', icon: '📋', addToWs: true });
      const actions = [{ k: 'view', l: 'عرض' }, { k: 'add', l: 'إضافة' }, { k: 'edit', l: 'تعديل' }, { k: 'delete', l: 'حذف' }];
      const pick = (k) => {
        sel.value = k;
        const m = U.clone(T.mod(k));
        m.perms = m.perms || {}; m.constants = m.constants || {}; m.constLabels = m.constLabels || {}; m.fields = m.fields || [];
        form.value = m;
      };
      pick(sel.value);
      const move = (i, d) => { const a = form.value.fields; const x = a.splice(i, 1)[0]; a.splice(i + d, 0, x); };
      const protectedField = (f) => form.value.builtin && ['date', 'items', 'amount', 'name', 'qty'].includes(f.key) && ['sales', 'catalog', 'list'].includes(form.value.layout) && (f.key !== 'qty' || !!form.value.stock);
      const removeField = async (i) => { if (await T.confirm('حذف الحقل «' + form.value.fields[i].label + '»؟ (البيانات المسجلة فيه تبقى مخزنة)')) form.value.fields.splice(i, 1); };
      const editField = (i) => {
        fieldIndex.value = i;
        fieldForm.value = i == null ? { key: '', label: '', type: 'money', total: false } : U.clone(form.value.fields[i]);
        if (!fieldForm.value.agg) fieldForm.value.agg = { module: '', field: '', op: 'sum' };
      };
      const autoKey = () => {
        if (fieldIndex.value != null) return;
        let base = U.slug(fieldForm.value.label);
        if (!base || /^_*$/.test(base)) base = 'f' + (form.value.fields.length + 1);
        let k = base, n = 2;
        while (form.value.fields.some((f) => f.key === k)) k = base + n++;
        fieldForm.value.key = k;
      };
      const formulaVars = computed(() => form.value.fields.filter((f) => !fieldForm.value || f.key !== fieldForm.value.key).map((f) => ({ k: f.key, l: f.label })).concat(Object.keys(form.value.constants || {}).map((k) => ({ k, l: (form.value.constLabels || {})[k] || k }))));
      const formulaErr = computed(() => {
        if (!fieldForm.value || !fieldForm.value.formula) return 'أدخل المعادلة';
        const e = T.F.check(fieldForm.value.formula);
        if (e) return e;
        const known = new Set(formulaVars.value.map((v) => v.k).concat(['items_count', 'items_total']));
        const bad = T.F.identifiers(fieldForm.value.formula).filter((x) => !known.has(x));
        return bad.length ? 'أسماء غير معروفة: ' + bad.join('، ') : '';
      });
      const allMods = computed(() => Object.values(T.cfg.value.modules).filter((m) => m.layout !== 'catalog' && m.key !== form.value.key));
      const aggFields = computed(() => { const m = T.mod(fieldForm.value && fieldForm.value.agg && fieldForm.value.agg.module); return m ? m.fields.filter((f) => ['money', 'number', 'int', 'formula'].includes(f.type)) : []; });
      const saveField = () => {
        const f = fieldForm.value;
        if (!f.label || !f.key) return T.toast('أدخل اسم الحقل', 'warn');
        if (!/^[a-z_][a-z0-9_]*$/i.test(f.key)) return T.toast('المفتاح يجب أن يكون بالإنجليزي بدون مسافات', 'warn');
        if (f.type !== 'agg') delete f.agg;
        if (f.type !== 'formula') { delete f.formula; delete f.highlight; }
        if (f.type === 'formula' && formulaErr.value) return T.toast(formulaErr.value, 'warn');
        for (const k of Object.keys(f)) if (f[k] === undefined || f[k] === '') delete f[k];
        if (fieldIndex.value == null) {
          if (form.value.fields.some((x) => x.key === f.key)) return T.toast('المفتاح مستخدم', 'warn');
          form.value.fields.push(f);
        } else form.value.fields[fieldIndex.value] = f;
        fieldForm.value = null;
      };
      const addConst = async () => {
        const k = await T.prompt('اسم الثابت بالإنجليزي (مثال: rate):');
        if (!k || !/^[a-z_][a-z0-9_]*$/i.test(k)) return;
        form.value.constants[k] = 0; form.value.constLabels[k] = k;
      };
      const togglePerm = (r, a, on) => {
        const s = new Set(form.value.perms[r] || []);
        if (on) s.add(a); else s.delete(a);
        form.value.perms[r] = Array.from(s);
      };
      const save = () => {
        if (form.value.lockDays === '') form.value.lockDays = null;
        T.saveModule(form.value);
        T.toast('تم حفظ الصفحة ✓ — تطبق على كل الأجهزة');
      };
      const reset = async () => { if (await T.confirm('استعادة الصفحة لإعداداتها الأصلية؟')) { T.resetModule(sel.value); setTimeout(() => pick(sel.value), 50); } };
      const removeMod = async () => {
        if (!(await T.confirm('حذف الصفحة «' + form.value.name + '»؟ (البيانات المسجلة تبقى مخزنة)', { danger: true }))) return;
        T.saveModule({ key: form.value.key, removed: true });
        pick(list.value[0].key);
      };
      const createMod = () => {
        if (!nm.name) return T.toast('أدخل اسم الصفحة', 'warn');
        const key = nm.scope + '.c' + Date.now().toString(36);
        const fields = nm.layout === 'catalog'
          ? [{ key: 'name', label: 'الاسم', type: 'text', required: true, width: 220 }, { key: 'note', label: 'ملاحظات', type: 'text' }]
          : nm.layout === 'daily'
            ? [{ key: 'amount', label: 'المبلغ', type: 'money', total: true }, { key: 'note', label: 'ملاحظات', type: 'text' }]
            : [{ key: 'date', label: 'التاريخ', type: 'date', required: true }, { key: 'amount', label: 'المبلغ', type: 'money', total: true }, { key: 'note', label: 'ملاحظات', type: 'text' }];
        const m = { key, scope: nm.scope, name: nm.name, icon: nm.icon, color: '#0f766e', layout: nm.layout, builtin: false, enabled: true, period: 'month', groupBy: null, fields, perms: { employee: ['view', 'add', 'edit'], supervisor: ['view', 'add', 'edit', 'delete'] }, constants: {}, constLabels: {} };
        T.saveModule(m);
        if (nm.addToWs) { const w = U.clone(T.ws(nm.scope)); if (w) { w.items = (w.items || []).concat([key]); T.saveWorkspace(w); } }
        newMod.value = false; nm.name = '';
        setTimeout(() => pick(key), 50);
        T.toast('تم إنشاء الصفحة — عدّل حقولها ثم احفظ');
      };
      return { list, sel, form, pick, move, protectedField, removeField, editField, fieldForm, fieldIndex, autoKey, formulaVars, formulaErr, allMods, aggFields, saveField, addConst, togglePerm, actions, save, reset, removeMod, newMod, nm, createMod, T };
    },
  };

  // ---------------- الفترات ----------------
  C.ShiftsSettings = {
    template: `
      <div class="card" style="max-width:760px">
        <h3>فترات الدوام</h3>
        <p class="muted small">تستخدم لتسجيل الحضور وحساب الساعات، ولتفسير الأوقات المكتوبة بدون ص/م (مثلاً 4:30 في الفترة المسائية = 4:30 م).</p>
        <div v-for="(s, i) in shifts" :key="i" class="row" style="margin:.4rem 0">
          <input class="input" style="max-width:220px" v-model="s.name">
          <span class="small">من</span><TimeInput v-model="s.start" :hint="{start:'00:00', end:'23:59'}" style="max-width:120px"></TimeInput>
          <span class="small">إلى</span><TimeInput v-model="s.end" :hint="{start:'12:00', end:'23:59'}" style="max-width:120px"></TimeInput>
          <button class="btn sm ghost" :disabled="shifts.length<=1" @click="shifts.splice(i,1)">✕</button>
        </div>
        <button class="btn sm" @click="shifts.push({key:'s'+(Date.now()%100000), name:'فترة جديدة', start:'08:00', end:'12:00'})">➕ فترة</button>
        <div class="row" style="margin-top:1rem"><button class="btn primary" @click="save">💾 حفظ</button></div>
      </div>`,
    setup() {
      const shifts = ref(U.clone(T.cfg.value.general.shifts));
      const save = () => {
        const g = (T.db.get('sys.settings:general') || { d: {} }).d;
        T.saveSetting('sys.settings:general', Object.assign({}, g, { shifts: U.clone(shifts.value) }));
        T.toast('تم حفظ الفترات ✓');
      };
      return { shifts, save };
    },
  };

  // ---------------- لوحة المعلومات ----------------
  C.DashSettings = {
    template: `
      <div>
        <div class="card">
          <div class="row"><h3 class="grow" style="margin:0">بطاقات الأرقام</h3><button class="btn sm" @click="addK">➕ بطاقة</button></div>
          <div v-for="(k, i) in d.kpis" :key="k.id" class="card" style="margin-top:.6rem;background:var(--surface2)">
            <div class="form-grid">
              <label class="field">العنوان<input class="input" v-model="k.label"></label>
              <label class="field">الأيقونة<select class="input" v-model="k.icon"><option v-for="x in T.ICONS" :key="x" :value="x">{{ x }}</option></select></label>
              <label class="field">اللون<input type="color" class="input" v-model="k.color"></label>
              <label class="field">الفترة<select class="input" v-model="k.period"><option value="today">اليوم</option><option value="month">الشهر</option><option value="year">السنة</option></select></label>
              <label class="field">الوحدة<select class="input" v-model="k.unit"><option :value="undefined">مبلغ</option><option value="count">عدد</option><option value="hours">ساعات</option></select></label>
              <label class="check"><input type="checkbox" :checked="k.show!==false" @change="k.show=$event.target.checked"> ظاهرة</label>
            </div>
            <div class="small bold" style="margin-top:.5rem">مصادر الرقم (يجمعها):</div>
            <div v-for="(s, j) in k.sources" :key="j" class="row" style="margin:.3rem 0">
              <select class="input" style="max-width:240px" v-model="s.m"><option value="att.days">الحضور</option><option v-for="m in mods" :key="m.key" :value="m.key">{{ m.name }}</option></select>
              <select class="input" style="max-width:220px" v-model="s.f"><option v-if="s.m==='att.days'" value="__hours">ساعات العمل</option><option v-for="f in numFields(s.m)" :key="f.key" :value="f.key">{{ f.label }}</option></select>
              <button class="btn sm ghost" @click="k.sources.splice(j,1)">✕</button>
            </div>
            <div class="row"><button class="btn sm" @click="k.sources.push({m:'', f:''})">➕ مصدر</button>
              <span class="right"></span>
              <button class="btn sm ghost" :disabled="i===0" @click="mv(i,-1)">▲</button><button class="btn sm ghost" @click="mv(i,1)">▼</button>
              <button class="btn sm danger" @click="d.kpis.splice(i,1)">حذف البطاقة</button></div>
          </div>
        </div>
        <div class="card">
          <h3>الرسم البياني اليومي</h3>
          <div v-for="(s, i) in d.chart" :key="i" class="row" style="margin:.3rem 0">
            <input class="input" style="max-width:180px" v-model="s.label">
            <select class="input" style="max-width:220px" v-model="s.m"><option v-for="m in mods" :key="m.key" :value="m.key">{{ m.name }}</option></select>
            <select class="input" style="max-width:200px" v-model="s.f"><option v-for="f in numFields(s.m)" :key="f.key" :value="f.key">{{ f.label }}</option></select>
            <input type="color" class="input" style="max-width:70px" v-model="s.color">
            <button class="btn sm ghost" @click="d.chart.splice(i,1)">✕</button>
          </div>
          <button class="btn sm" @click="d.chart.push({label:'سلسلة', m:'', f:'', color:'#00b894'})">➕ سلسلة</button>
          <p class="muted tiny">ألوان مقترحة متمايزة لعمى الألوان: أزرق #257de0، برتقالي #f47230، فيروزي #00b894، بنفسجي #6a4ce2</p>
        </div>
        <div class="row save-bar"><button class="btn primary lg" @click="save">💾 حفظ</button><button class="btn" @click="reset">↩️ الافتراضي</button></div>
      </div>`,
    setup() {
      const d = reactive(U.clone(T.cfg.value.dashboard));
      const mods = computed(() => Object.values(T.cfg.value.modules).filter((m) => m.layout !== 'attendance'));
      const numFields = (k) => { const m = T.mod(k); return m ? m.fields.filter((f) => ['money', 'number', 'int', 'formula', 'agg'].includes(f.type)) : []; };
      const addK = () => d.kpis.push({ id: U.uid('k'), label: 'بطاقة جديدة', icon: '📊', color: '#257de0', period: 'month', sources: [{ m: '', f: '' }] });
      const mv = (i, n) => { const x = d.kpis.splice(i, 1)[0]; d.kpis.splice(Math.max(0, i + n), 0, x); };
      const save = () => { T.saveSetting('sys.settings:dashboard', U.clone(d)); T.toast('تم الحفظ ✓'); };
      const reset = () => { const r = T.db.get('sys.settings:dashboard'); if (r) T.db.remove(r.id, T.session.user.username); Object.assign(d, U.clone(T.DEFAULTS.dashboard)); };
      return { d, mods, numFields, addK, mv, save, reset, T };
    },
  };

  // ---------------- الربط والمزامنة ----------------
  C.SyncSettings = {
    template: `
      <div style="max-width:900px">
        <div class="card">
          <h3>حالة هذا الجهاز</h3>
          <div class="form-grid">
            <div><div class="muted small">الوضع</div><div class="bold">{{ T.isRemote() ? '🌐 متصل بخادم' : '💻 محلي (هذا الجهاز فقط)' }}</div></div>
            <div><div class="muted small">المزامنة</div><SyncPill></SyncPill></div>
            <div><div class="muted small">آخر مزامنة ناجحة</div><div class="bold">{{ U.relTime(T.sync.lastOk) }}</div></div>
            <div><div class="muted small">بانتظار الرفع</div><div class="bold">{{ T.pending.value }}</div></div>
            <div><div class="muted small">السجلات على الجهاز</div><div class="bold">{{ T.db.count() }}</div></div>
            <div><div class="muted small">الحفظ المحلي</div><div class="bold">{{ T.db.isPersistent() ? 'IndexedDB ✓' : 'مؤقت ⚠️' }}</div></div>
          </div>
          <div class="row" style="margin-top:1rem">
            <button class="btn primary" @click="showConnect=true">🔗 تغيير رابط الخادم / نوع الجهاز</button>
            <button v-if="T.isRemote()" class="btn" @click="T.sync.now('manual')">🔄 مزامنة الآن</button>
            <button v-if="T.isRemote()" class="btn ghost" @click="showReport=true">🩺 تقرير المزامنة</button>
          </div>
          <SyncReport v-if="showReport" @close="showReport=false"></SyncReport>
          <div v-if="T.sync.error" class="small bad" style="margin-top:.5rem">{{ T.sync.error }}</div>
        </div>
        <div class="card" v-if="T.isRemote()">
          <h3>📲 ربط أجهزة أخرى بضغطة واحدة</h3>
          <p class="small">أرسل هذا الرابط للموظفين عبر واتساب — يفتح النظام ويربط الجهاز بالخادم تلقائياً، ثم يدخل كل موظف بحسابه:</p>
          <div class="row"><input class="input code grow" readonly :value="shareLink"><button class="btn" @click="copy">📋 نسخ</button></div>
        </div>
        <div class="card" v-if="T.isRemote()">
          <h3>🛠️ أدوات الخادم</h3>
          <div class="row">
            <button class="btn" @click="info">ℹ️ معلومات الخادم</button>
            <button class="btn" @click="views">📗 تحديث جداول العرض في Google Sheets</button>
            <button class="btn" @click="compact">🗜️ ضغط قاعدة البيانات</button>
          </div>
          <pre v-if="infoText" class="small code" style="white-space:pre-wrap;background:var(--surface2);padding:.8rem;border-radius:10px">{{ infoText }}</pre>
        </div>
        <div class="card">
          <h3>📖 خطوات الربط (مختصرة)</h3>
          <ol class="small">
            <li>أنشئ ملف Google Sheets جديد ← الإضافات ← Apps Script ← الصق ملف <span class="code">server/Code.gs</span>.</li>
            <li>نشر ← نشر جديد ← تطبيق ويب ← التنفيذ بصفتي ← الوصول: أي شخص ← انسخ الرابط.</li>
            <li>الصق الرابط هنا في «تغيير رابط الخادم» على جهاز المدير، وسجّل الدخول BADER.</li>
            <li>انسخ «رابط الربط» أعلاه وأرسله لكل الأجهزة، أو ضع الرابط في ملف <span class="code">config.js</span> لتُربط كل الأجهزة تلقائياً.</li>
          </ol>
          <p class="small">الدليل الكامل بالصور في ملف <span class="code">docs/دليل-التشغيل.md</span>.</p>
        </div>
        <ConnectSettings v-if="showConnect" @close="showConnect=false"></ConnectSettings>
      </div>`,
    setup() {
      const showConnect = ref(false);
      const showReport = ref(false);
      const infoText = ref('');
      const shareLink = computed(() => location.href.split('#')[0] + '#link=' + encodeURIComponent(T.device.serverUrl));
      const copy = async () => { try { await navigator.clipboard.writeText(shareLink.value); T.toast('تم النسخ'); } catch (e) { T.prompt('انسخ الرابط:', shareLink.value); } };
      const tok = () => T.auth.tokenFor(T.session.user.username);
      const info = async () => { try { const r = await T.backend().info(tok()); infoText.value = JSON.stringify(r.info, null, 2); } catch (e) { T.toast(e.message, 'bad'); } };
      const views = async () => { T.toast('جارٍ التحديث… قد يستغرق دقيقة', 'info'); try { const mods = {}; for (const m of Object.values(T.cfg.value.modules)) mods[m.key] = { name: m.name, layout: m.layout, fields: (m.layout === 'attendance' ? T.att.shifts().flatMap((sh) => [{ key: sh.key + '_in', label: sh.name + ' من' }, { key: sh.key + '_out', label: sh.name + ' إلى' }]) : []).concat((m.fields || []).map((f) => ({ key: f.key, label: f.label, type: f.type }))) };
          const staff = {}; for (const s of T.auth.staff()) staff[U.normalizeUser(s.username)] = s.name;
          const r = await T.backend().buildViews(tok(), mods, staff); T.toast('تم تحديث ' + r.sheets + ' جدول في Google Sheets ✓'); } catch (e) { T.toast(e.message, 'bad'); } };
      const compact = async () => {
        if (!(await T.confirm('ضغط قاعدة البيانات يحذف النسخ القديمة من التعديلات ويبقي آخر نسخة من كل سجل. ستقوم كل الأجهزة بمزامنة كاملة بعدها. متابعة؟'))) return;
        try { const r = await T.backend().compact(tok()); T.toast('تم الضغط: ' + r.before + ' ← ' + r.after + ' صف'); T.sync.now('compact'); } catch (e) { T.toast(e.message, 'bad'); }
      };
      return { showConnect, showReport, shareLink, copy, info, infoText, views, compact, U, T };
    },
  };

  // ---------------- النسخ الاحتياطي ----------------
  C.BackupSettings = {
    template: `
      <div style="max-width:900px">
        <div class="card">
          <h3>💾 نسخة احتياطية كاملة</h3>
          <p class="small muted">ملف واحد يحتوي كل البيانات والإعدادات — احفظه في مكان آمن (فلاش، Google Drive).</p>
          <div class="row"><button class="btn primary" @click="exportJson">⬇️ تنزيل نسخة احتياطية</button>
            <label class="btn">⬆️ استعادة / استيراد ملف<input type="file" accept=".json,application/json" class="hide" @change="importJson"></label>
            <button v-if="T.isDesktop" class="btn" @click="window.desktop.openBackups()">📂 فتح مجلد النسخ التلقائية</button></div>
          <p v-if="T.isDesktop" class="small ok">✓ برنامج الكمبيوتر يحفظ نسخة احتياطية تلقائياً كل ساعة في مجلد المستندات، ويحفظ تقرير كل شهر PDF تلقائياً.</p>
          <p class="small muted">الاستيراد يدمج البيانات (لا يحذف الموجود). يصلح أيضاً لملف «البيانات الأولية» المستخرج من ملفات Excel القديمة.</p>
        </div>
        <div class="card">
          <h3>📊 تصدير كل البيانات إلى Excel</h3>
          <div class="row"><PeriodNav v-model="year" period="year"></PeriodNav><button class="btn" @click="exportYear">📊 كل جداول سنة {{ year }}</button></div>
        </div>
        <div class="card">
          <h3>⚠️ منطقة الخطر</h3>
          <p class="small muted">مسح البيانات من هذا الجهاز فقط (لا يمس الخادم). استخدمه عند تسليم الجهاز أو لإعادة المزامنة من الصفر.</p>
          <button class="btn danger" @click="wipe">🧹 مسح بيانات هذا الجهاز</button>
        </div>
      </div>`,
    setup() {
      const year = ref(U.today().slice(0, 4));
      const exportJson = () => {
        const data = { app: 'taj-health', version: T.APP_VERSION, exportedAt: new Date().toISOString(), records: T.db.exportAll().filter((r) => !r.del).map((r) => ({ id: r.id, c: r.c, d: r.d, u: r.u, by: r.by })) };
        U.download('نسخة احتياطية ' + T.cfg.value.general.orgName + ' ' + U.today() + '.json', JSON.stringify(data), 'application/json');
      };
      const importJson = async (e) => {
        const f = e.target.files[0]; if (!f) return;
        try {
          const data = JSON.parse(await U.readFile(f));
          // نسخ الإصدار 1.0 تحمل حساب المدير باسمه القديم (DADER) — الحساب الحالي BADER
          const renamed = (id) => { const m = /^sys\.staff:(.+)$/.exec(id || ''); return !!(m && T.RENAMED_USERS[m[1]]); };
          const recs = (data.records || []).filter((r) => !renamed(r.id));
          const users = (data.users || []).filter((u) => !T.RENAMED_USERS[U.normalizeUser(u.username)]);
          if (!(await T.confirm('استيراد ' + recs.length + ' سجل' + (users.length ? ' و ' + users.length + ' مستخدم' : '') + '؟'))) return;
          const n = T.db.importRecords(recs, T.session.user.username);
          let nu = 0;
          if (users.length) {
            const tok = T.auth.tokenFor(T.session.user.username);
            const existing = new Set((await T.backend().listUsers(tok).catch(() => [])).map((x) => U.normalizeUser(x.username)));
            const fresh = users.filter((u) => !existing.has(U.normalizeUser(u.username)));
            if (fresh.length) {
              const pw = await T.prompt('كلمة مرور مبدئية للمستخدمين الجدد (' + fresh.map((u) => u.name || u.username).join('، ') + ') — يمكن تغييرها لاحقاً:', '1234');
              for (const u of fresh) { try { await T.backend().saveUser(tok, u, pw || '1234'); nu++; } catch (err) { console.warn(err); T.toast(u.username + ': ' + err.message, 'warn'); } }
            }
          }
          T.toast('تم استيراد ' + n + ' سجل' + (nu ? ' و ' + nu + ' مستخدم' : '') + ' ✓', 'ok', 5000);
          T.kickSync();
        } catch (err) { T.toast('ملف غير صالح: ' + err.message, 'bad'); }
        e.target.value = '';
      };
      const exportYear = () => {
        const sheets = [];
        for (const m of Object.values(T.cfg.value.modules)) {
          if (!T.auth.can('view', m)) continue;
          if (m.layout === 'catalog') { const rows = T.calc.listRows(m, 'all'); const fs = m.fields.filter((f) => !f.hidden); sheets.push({ title: m.name, columns: fs.map((f) => ({ label: f.label, type: T.expType(f) })), rows: rows.map((r) => fs.map((f) => T.expVal(f, m.stock && f.key === m.stock.qtyField ? T.stock.current(r.rec) : r.vals[f.key]))) }); continue; }
          if (m.layout === 'attendance') {
            const fs = T.att.shifts();
            const rows = T.db.list('att.days').filter((r) => (r.d.date || '').startsWith(year.value)).sort((a, b) => (a.d.date < b.d.date ? -1 : 1));
            sheets.push({ title: m.name, columns: [{ label: 'الموظف' }, { label: 'التاريخ', type: 'date' }, { label: 'اليوم' }].concat(fs.flatMap((s) => [{ label: s.name + ' من', type: 'time' }, { label: s.name + ' إلى', type: 'time' }])).concat([{ label: 'المجموع', type: 'duration' }]), rows: rows.map((r) => [T.auth.staffName(r.d.emp), r.d.date, U.dayName(r.d.date)].concat(fs.flatMap((s) => [r.d[s.key + '_in'], r.d[s.key + '_out']])).concat([T.att.minutes(r.d)])) });
            continue;
          }
          const rows = U.sortBy(T.calc.listRows(m, 'year', year.value).concat(m.layout === 'daily' ? [] : []), 'date');
          const drows = m.layout === 'daily' ? T.db.list(m.key).filter((r) => (r.d.date || '').startsWith(year.value)).map((rec) => ({ date: rec.d.date, vals: T.calc.row(m, rec.d, { aggs: T.calc.aggsFor(m), date: rec.d.date }) })).sort((a, b) => (a.date < b.date ? -1 : 1)) : rows;
          const fs = m.fields.filter((f) => !f.hidden && f.key !== 'date');
          sheets.push({ title: m.name, subtitle: 'سنة ' + year.value, columns: [{ label: 'التاريخ', type: 'date' }, { label: 'اليوم' }].concat(fs.map((f) => ({ label: f.label, type: T.expType(f) }))), rows: drows.map((r) => [r.date, U.dayName(r.date)].concat(fs.map((f) => T.expVal(f, r.vals[f.key])))) });
        }
        T.exporter.xlsx(sheets, 'كل البيانات ' + year.value);
      };
      const wipe = async () => {
        if (T.pending.value && !(await T.confirm('يوجد ' + T.pending.value + ' تغيير لم يرفع للخادم وسيضيع! متابعة؟', { danger: true }))) return;
        const v = await T.prompt('اكتب كلمة «مسح» للتأكيد:');
        if (v !== 'مسح') return;
        await T.db.clearAll();
        localStorage.removeItem('taj_tokens'); localStorage.removeItem('taj_cred');
        location.reload();
      };
      return { year, exportJson, importJson, exportYear, wipe, T, window };
    },
  };

  // ---------------- حسابي ----------------
  C.AccountView = {
    template: `
      <div style="max-width:760px">
        <div class="page-head"><div class="title">👤 حسابي وإعدادات الجهاز</div></div>
        <div class="card">
          <h3>🔑 تغيير كلمة المرور</h3>
          <div class="form-grid">
            <label class="field">كلمة المرور الحالية<input class="input" type="password" v-model="pw.old" autocomplete="current-password"></label>
            <label class="field">كلمة المرور الجديدة<input class="input" type="password" v-model="pw.new1" autocomplete="new-password"></label>
            <label class="field">تأكيد كلمة المرور<input class="input" type="password" v-model="pw.new2" autocomplete="new-password"></label>
          </div>
          <button class="btn primary" style="margin-top:.8rem" @click="change">حفظ كلمة المرور</button>
        </div>
        <div class="card">
          <h3>📱 إعدادات هذا الجهاز</h3>
          <div class="form-grid">
            <label class="field">المظهر<select class="input" v-model="T.device.theme" @change="T.applyTheme()"><option value="">حسب إعداد النظام</option><option value="light">فاتح</option><option value="dark">داكن</option><option value="auto">تلقائي</option></select></label>
            <label class="field">حجم الخط %<input class="input num" type="number" v-model.number="T.device.fontScale" @change="T.applyTheme()" placeholder="100"></label>
            <label class="field">القفل التلقائي (دقائق)<input class="input num" type="number" v-model.number="T.device.autoLockMin" placeholder="حسب الإعداد العام"></label>
          </div>
          <button class="btn" style="margin-top:.8rem" @click="showConnect=true">🔗 الربط ونوع الجهاز</button>
          <button v-if="T.isRemote()" class="btn ghost" style="margin-top:.8rem" @click="showReport=true">🩺 تقرير المزامنة</button>
          <SyncReport v-if="showReport" @close="showReport=false"></SyncReport>
          <button class="btn" style="margin-top:.8rem" @click="showInstall=true">📲 تثبيت كتطبيق</button>
        </div>
        <button class="btn danger" @click="T.auth.logout()">🚪 تسجيل الخروج</button>
        <ConnectSettings v-if="showConnect" @close="showConnect=false"></ConnectSettings>
        <InstallHelp v-if="showInstall" @close="showInstall=false"></InstallHelp>
      </div>`,
    setup() {
      const pw = reactive({ old: '', new1: '', new2: '' });
      const showConnect = ref(false);
      const showReport = ref(false);
      const showInstall = ref(false);
      const change = async () => {
        if (U.normPw(pw.new1) !== U.normPw(pw.new2)) return T.toast('كلمتا المرور غير متطابقتين', 'warn');
        if (String(pw.new1).length < 4) return T.toast('كلمة المرور قصيرة', 'warn');
        try {
          const be = T.backend();
          if (be.kind === 'remote') await be.changePassword(T.auth.tokenFor(T.session.user.username), pw.old, pw.new1);
          else await be.changePassword(null, pw.old, pw.new1, T.session.user.username);
          T.session.mustChange = false;
          try { const cr = JSON.parse(localStorage.getItem('taj_cred') || '{}'); delete cr[U.normalizeUser(T.session.user.username)]; localStorage.setItem('taj_cred', JSON.stringify(cr)); } catch (e) { /* */ }
          Object.assign(pw, { old: '', new1: '', new2: '' });
          T.toast('تم تغيير كلمة المرور ✓');
        } catch (e) { T.toast(e.message, 'bad'); }
      };
      return { pw, change, showConnect, showInstall, showReport, T };
    },
  };
})();
