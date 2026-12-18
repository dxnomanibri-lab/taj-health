/* شاشة الدخول، القفل، اختيار مساحة العمل، إعدادات الربط */
(function () {
  'use strict';
  const T = window.T;
  const U = T.U;
  const { ref, reactive, computed, onMounted, onBeforeUnmount } = Vue;
  const C = T.components;

  T.homeRoute = function (user) {
    user = user || T.session.user;
    if (!user) return '#/';
    const wss = T.cfg.value.workspaces.filter((w) => T.auth.hasWs(w.key));
    if (!wss.length) return '#/me';
    if (T.device.defaultWs && wss.some((w) => w.key === T.device.defaultWs)) return '#/ws/' + T.device.defaultWs;
    if (wss.length === 1) return '#/ws/' + wss[0].key;
    return '#/pick';
  };

  function useClock() {
    const now = ref(new Date());
    let t;
    onMounted(() => (t = setInterval(() => (now.value = new Date()), 1000)));
    onBeforeUnmount(() => clearInterval(t));
    const time = computed(() => U.fmtTime(U.pad(now.value.getHours()) + ':' + U.pad(now.value.getMinutes())));
    const date = computed(() => U.fmtDate(U.dateKey(now.value), true));
    return { time, date };
  }
  T.useClock = useClock;

  // ---------------- إعدادات الربط ----------------
  C.ConnectSettings = {
    emits: ['close'],
    template: `
      <Modal title="⚙️ إعدادات هذا الجهاز" @close="$emit('close')">
        <div v-if="fixed && !advanced" class="card" style="background:var(--surface2)">
          <div class="row"><span class="bold grow">🌐 الربط بالخادم مثبت في النظام ✓</span><button class="btn sm ghost" @click="advanced=true">تغيير (متقدم)</button></div>
          <div class="muted small">كل الأجهزة تتصل تلقائياً بخادم المؤسسة بدون أي إعداد.</div>
        </div>
        <template v-else>
          <p class="muted small" style="margin-top:0">الصق رابط الخادم (Google Apps Script) الذي أنشأه المدير. كل الأجهزة المرتبطة بنفس الرابط تتزامن تلقائياً. اتركه فارغاً للعمل محلياً على هذا الجهاز فقط.</p>
          <label class="field">رابط الخادم
            <input class="input code" v-model.trim="url" placeholder="https://script.google.com/macros/s/.../exec">
          </label>
        </template>
        <div class="row" style="margin:.6rem 0">
          <button class="btn" @click="test" :disabled="!url || testing">{{ testing ? 'جارٍ الاختبار…' : '🧪 اختبار الاتصال' }}</button>
          <span v-if="result" :class="result.ok ? 'ok' : 'bad'" class="small bold">{{ result.msg }}</span>
        </div>
        <div class="form-grid" style="margin-top:.6rem">
          <label class="field">نوع الجهاز
            <select class="input" v-model="mode">
              <option value="shared">جهاز مشترك في المحل (يعرض أسماء الموظفين + قفل تلقائي)</option>
              <option value="personal">جهاز شخصي (هاتف / كمبيوتر المدير)</option>
            </select>
          </label>
          <label class="field">اسم الجهاز
            <input class="input" v-model="name" placeholder="مثال: كمبيوتر محل DXN">
          </label>
          <label class="field">المساحة الافتراضية لهذا الجهاز
            <select class="input" v-model="ws"><option value="">— يسأل المستخدم —</option><option v-for="w in T.cfg.value.workspaces" :key="w.key" :value="w.key">{{ w.name }}</option></select>
          </label>
        </div>
        <template #foot>
          <button class="btn primary" @click="save">💾 حفظ</button>
          <button class="btn" @click="$emit('close')">إلغاء</button>
        </template>
      </Modal>`,
    setup(p, { emit }) {
      const d = T.device;
      const url = ref(d.serverUrl);
      const mode = ref(d.mode);
      const name = ref(d.deviceName);
      const ws = ref(d.defaultWs);
      const testing = ref(false);
      const result = ref(null);
      const fixed = computed(() => !!d.cfgUrl && d.serverUrl === d.cfgUrl);
      const advanced = ref(false);
      const test = async () => {
        testing.value = true; result.value = null;
        try {
          const r = await new T.RemoteBackend(url.value).ping();
          const [a, b] = String(r.version || '0').split('.').map(Number);
          if (r.chat === true || !(a > 1 || (a === 1 && b >= 1))) result.value = { ok: r.chat === true, msg: (r.chat === true ? '✓ متصل — ' : '⚠️ متصل لكن الخادم قديم (لا يدعم الدردشة) — ') + (r.name || 'الخادم') + ' (الإصدار ' + r.version + ')' + (r.chat === true ? ' — الدردشة مفعّلة ✓' : '') };
          else result.value = { ok: false, msg: '⚠️ متصل (الإصدار ' + r.version + ') لكن الدردشة غير مفعّلة: ما زال جزء من الكود القديم في Apps Script — احذف كل الكود والصق Code.gs الجديد' };
        } catch (e) { result.value = { ok: false, msg: '✗ ' + e.message }; }
        testing.value = false;
      };
      const save = async () => {
        const changed = url.value !== d.serverUrl;
        if (url.value && !/^https:\/\/script\.google(usercontent)?\.com\//.test(url.value) && !/^https?:\/\/(localhost|127\.0\.0\.1)/.test(url.value)) {
          if (!(await T.confirm('الرابط لا يبدو رابط Google Apps Script. هل تريد حفظه على أي حال؟'))) return;
        }
        d.serverUrl = url.value; d.mode = mode.value; d.deviceName = name.value; d.defaultWs = ws.value;
        if (changed) {
          // أي بيانات محلية سترفع للخادم الجديد
          T.db.setMeta('since', {}); T.db.delMeta('epoch');
          if (url.value) T.db.markAllDirty();
          localStorage.removeItem('taj_tokens');
          T.session.user = null;
          T.toast(url.value ? 'تم ربط الجهاز — سجّل الدخول بحساب الخادم' : 'تم التحويل للوضع المحلي');
          location.hash = '#/';
        } else T.toast('تم الحفظ');
        emit('close');
      };
      return { url, mode, name, ws, test, testing, result, save, fixed, advanced, T };
    },
  };

  // ---------------- شاشة الدخول ----------------
  C.LoginView = {
    template: `
      <div class="login-page">
        <div class="login-art">
          <img :src="cfg.logo" alt="">
          <div style="font-size:1.6rem;font-weight:700;color:#fff">{{ g.orgName }}</div>
          <div style="opacity:.85">{{ g.orgSubtitle }}</div>
          <div class="clock">{{ clock.time }}</div>
          <div class="date">{{ clock.date }}</div>
          <div v-if="onShift.length" class="small" style="opacity:.9">في الدوام الآن: {{ onShift.map(x => x.staff.name).join('، ') }}</div>
        </div>
        <div class="login-box">
          <div>
            <h2>{{ g.welcome }}</h2>
            <div class="row small" style="margin-top:.3rem">
              <span class="badge" :class="remote ? 'ok' : 'info'">{{ remote ? '🌐 متصل بالخادم' : '💻 وضع محلي' }}</span>
              <span v-if="T.device.deviceName" class="badge">{{ T.device.deviceName }}</span>
              <SyncPill v-if="remote"></SyncPill>
            </div>
          </div>
          <div v-if="g.loginNote" class="card small" style="white-space:pre-wrap">{{ g.loginNote }}</div>

          <div v-if="showTiles">
            <div class="muted small" style="margin-bottom:.4rem">اختر اسمك:</div>
            <div class="staff-tiles">
              <button v-for="s in staffList" :key="s.username" class="staff-tile" :class="{sel: norm(form.username) === norm(s.username)}" @click="pick(s)">
                <Avatar :name="s.name" :color="s.color"></Avatar>
                <span>{{ s.name }}</span>
                <span v-if="isOn(s)" class="badge ok tiny">في الدوام</span>
              </button>
            </div>
          </div>

          <form @submit.prevent="submit" style="display:flex;flex-direction:column;gap:.8rem">
            <label class="field">اسم المستخدم
              <input ref="userInp" class="input" v-model="form.username" autocomplete="username" autocapitalize="off" spellcheck="false" dir="ltr" style="text-align:right">
            </label>
            <label class="field">كلمة المرور
              <input ref="passInp" class="input" type="password" v-model="form.password" autocomplete="current-password" dir="ltr" style="text-align:right">
            </label>
            <div v-if="err" class="badge bad" style="padding:.5rem .8rem;font-size:.9rem;white-space:normal">{{ err }}</div>
            <div class="row">
              <button class="btn primary lg grow" type="submit" :disabled="busy">{{ busy ? 'جارٍ الدخول…' : 'دخول' }}</button>
              <button class="btn lg" type="button" :disabled="busy" @click="quick" title="تسجيل حضور أو انصراف سريع بدون الدخول للنظام">🕘 حضور / انصراف</button>
            </div>
          </form>
          <div class="row small muted">
            <button class="btn ghost sm" @click="showConnect=true">{{ fixedUrl ? '⚙️ إعدادات الجهاز' : '🔗 إعدادات الربط' }}</button>
            <button v-if="!T.isDesktop" class="btn ghost sm" @click="showInstall=true">📲 تثبيت كتطبيق</button>
            <span class="right tiny">الإصدار {{ T.APP_VERSION }}</span>
          </div>
        </div>
        <ConnectSettings v-if="showConnect" @close="showConnect=false"></ConnectSettings>
        <InstallHelp v-if="showInstall" @close="showInstall=false"></InstallHelp>
      </div>`,
    setup() {
      const cfg = T.cfg;
      const g = computed(() => cfg.value.general);
      const form = reactive({ username: '', password: '' });
      const err = ref('');
      const busy = ref(false);
      const showConnect = ref(false);
      const showInstall = ref(false);
      const passInp = ref(null);
      const userInp = ref(null);
      const remote = computed(() => T.isRemote());
      const fixedUrl = computed(() => !!T.device.cfgUrl && T.device.serverUrl === T.device.cfgUrl);
      const staffList = computed(() => {
        const ws = T.device.defaultWs;
        return U.sortBy(T.auth.staff().filter((s) => s.active !== false && s.role !== 'admin' && (!ws || (s.ws || []).includes(ws) || s.shop === ws)), 'name');
      });
      const showTiles = computed(() => T.device.mode === 'shared' && staffList.value.length > 0);
      const onShift = computed(() => (T.device.mode === 'shared' ? T.att.onShiftNow() : []));
      const isOn = (s) => onShift.value.some((x) => x.staff.username === s.username);
      const norm = U.normalizeUser;
      const pick = (s) => { form.username = s.username; err.value = ''; Vue.nextTick(() => passInp.value && passInp.value.focus()); };
      onMounted(() => {
        if (T.linkedFromHash) { T.toast('تم ربط هذا الجهاز بالخادم ✓ سجّل الدخول الآن'); T.linkedFromHash = false; }
        if (!showTiles.value) userInp.value && userInp.value.focus();
      });

      const doLogin = async (opts) => {
        err.value = '';
        busy.value = true;
        try { return await T.auth.login(form.username, form.password, opts); }
        catch (e) { err.value = e.message || 'تعذر الدخول'; return null; }
        finally { busy.value = false; }
      };
      const submit = async () => {
        const u = await doLogin();
        if (!u) return;
        form.password = '';
        location.hash = T.homeRoute(u);
        T.toast('أهلاً ' + (u.name || u.username) + ' 👋');
      };
      const quick = async () => {
        const u = await doLogin({ verifyOnly: true });
        if (!u) return;
        form.password = '';
        const a = T.att.nextAction(u.username);
        if (a.type === 'done') {
          await T.alert('تم تسجيل كل فترات اليوم مسبقاً. لتعديل الأوقات ادخل إلى صفحة الحضور.');
        } else {
          const msg = (a.type === 'in' ? 'تسجيل حضور ' : 'تسجيل انصراف ') + a.shift.name + '\nالساعة ' + U.fmtTime(a.time) + (a.since ? '\n(الحضور كان ' + U.fmtTime(a.since) + ')' : '');
          if (await T.confirm(msg, { title: u.name, okText: a.type === 'in' ? '✅ تسجيل الحضور' : '👋 تسجيل الانصراف' })) {
            T.att.apply(u.username, a, T.device.defaultWs || u.shop);
            T.toast((a.type === 'in' ? 'تم تسجيل حضورك ' : 'تم تسجيل انصرافك ') + U.fmtTime(a.time) + ' ✓');
          }
        }
        form.username = '';
      };
      return { cfg, g, form, err, busy, submit, quick, showConnect, showInstall, remote, fixedUrl, staffList, showTiles, pick, passInp, userInp, onShift, isOn, norm, clock: useClock(), T };
    },
  };

  // ---------------- القفل ----------------
  C.LockOverlay = {
    template: `
      <div class="lock-screen">
        <div class="card" style="width:min(400px,100%);text-align:center">
          <Avatar :name="user.name" :color="user.color"></Avatar>
          <h3 style="margin:.5rem 0 0">{{ user.name }}</h3>
          <p class="muted small">تم قفل الشاشة تلقائياً — أدخل كلمة المرور للمتابعة</p>
          <form @submit.prevent="unlock" style="display:flex;flex-direction:column;gap:.6rem">
            <input ref="inp" class="input" type="password" v-model="pw" placeholder="كلمة المرور" dir="ltr">
            <div v-if="err" class="bad small">{{ err }}</div>
            <button class="btn primary" type="submit">فتح</button>
            <button class="btn ghost" type="button" @click="T.auth.logout()">تبديل المستخدم / خروج</button>
          </form>
        </div>
      </div>`,
    setup() {
      const pw = ref('');
      const err = ref('');
      const inp = ref(null);
      const user = computed(() => T.session.user || {});
      onMounted(() => inp.value && inp.value.focus());
      const unlock = async () => {
        try { await T.auth.login(user.value.username, pw.value); pw.value = ''; }
        catch (e) { err.value = e.message; }
      };
      return { pw, err, inp, user, unlock, T };
    },
  };

  // ---------------- اختيار المساحة ----------------
  C.WorkspacePicker = {
    template: `
      <div class="content" style="max-width:1000px">
        <div class="page-head"><div class="title">مرحباً {{ user.name }} 👋</div><div class="desc">اختر الواجهة التي تريد العمل عليها</div></div>
        <div class="ws-cards">
          <a v-for="w in list" :key="w.key" class="tile" :style="{'--c': w.color, minHeight:'160px'}" :href="'#/ws/' + w.key">
            <span class="ic">{{ w.icon }}</span><span class="nm" style="font-size:1.4rem">{{ w.name }}</span><span class="sub">{{ w.desc }}</span>
          </a>
          <a class="tile" style="--c:#0e7490;min-height:160px" href="#/me"><span class="ic">🙋</span><span class="nm" style="font-size:1.4rem">صفحتي</span><span class="sub">ساعات عملي، الحضور، التعليمات</span></a>
        </div>
      </div>`,
    setup() {
      const user = computed(() => T.session.user || {});
      const list = computed(() => T.cfg.value.workspaces.filter((w) => T.auth.hasWs(w.key)));
      return { user, list };
    },
  };

  // ---------------- مساعدة التثبيت على الهاتف ----------------
  C.InstallHelp = {
    emits: ['close'],
    template: `
      <Modal title="📲 تثبيت النظام كتطبيق على الهاتف" @close="$emit('close')">
        <button v-if="canPrompt" class="btn primary" style="margin-bottom:1rem" @click="prompt">تثبيت الآن</button>
        <h3>آيفون (iPhone / iPad)</h3>
        <ol><li>افتح هذا الرابط في متصفح <b>Safari</b>.</li><li>اضغط زر المشاركة <span class="kbd">⬆︎</span> أسفل الشاشة.</li><li>اختر <b>«إضافة إلى الشاشة الرئيسية»</b> ثم «إضافة».</li><li>سيظهر التطبيق بشعار المحل ويفتح بملء الشاشة.</li></ol>
        <h3>أندرويد (Android)</h3>
        <ol><li>افتح الرابط في <b>Chrome</b>.</li><li>اضغط القائمة <span class="kbd">⋮</span> ثم <b>«تثبيت التطبيق»</b> أو «إضافة للشاشة الرئيسية».</li></ol>
        <h3>كمبيوتر</h3>
        <p>في Chrome أو Edge اضغط أيقونة التثبيت في شريط العنوان، أو استخدم برنامج سطح المكتب (exe).</p>
        <p class="muted small">رابط هذا النظام: <span class="code">{{ link }}</span></p>
      </Modal>`,
    setup() {
      const canPrompt = computed(() => !!T.installPrompt.value);
      const prompt = async () => { const e = T.installPrompt.value; if (!e) return; e.prompt(); await e.userChoice; T.installPrompt.value = null; };
      const link = location.href.split('#')[0];
      return { canPrompt, prompt, link };
    },
  };
  T.installPrompt = ref(null);
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); T.installPrompt.value = e; });
})();
