/* قلب النظام: إعدادات الجهاز، الإعدادات المركزية، الجلسة والصلاحيات، المزامنة، والحسابات */
(function () {
  'use strict';
  const T = (window.T = window.T || {});
  const { reactive, computed, watch } = Vue;
  const U = T.U, F = T.F, db = T.db;
  const APP_VERSION = '1.1.4';
  T.APP_VERSION = APP_VERSION;

  // ============================== إعدادات هذا الجهاز ==============================
  const isDesktop = !!(window.desktop && window.desktop.isDesktop);
  const deviceDefaults = {
    serverUrl: (window.APP_CONFIG && window.APP_CONFIG.serverUrl) || '',
    mode: isDesktop ? 'shared' : 'personal',
    defaultWs: isDesktop ? 'dxn' : '',
    autoLockMin: null,
    theme: '',
    fontScale: null,
    deviceName: isDesktop ? 'جهاز محل DXN' : '',
    id: '',
  };
  function loadDevice() {
    let d = {};
    try { d = JSON.parse(localStorage.getItem('taj_device') || '{}'); } catch (e) { d = {}; }
    const out = Object.assign({}, deviceDefaults, d);
    const used = !!d.id;
    if (!out.id) out.id = U.uid('dev');
    // رابط الخادم الثابت في config.js: يُطبق تلقائياً على كل جهاز بدون أي إعداد
    const cfgUrl = deviceDefaults.serverUrl;
    if (cfgUrl) {
      if (!d.serverUrl) {
        out.serverUrl = cfgUrl;
        if (used) T._localToRemote = true; // جهاز كان يعمل محلياً: نرفع بياناته للخادم مرة واحدة
      } else if (d.cfgUrl && d.serverUrl === d.cfgUrl && d.cfgUrl !== cfgUrl) {
        out.serverUrl = cfgUrl; // تغيّر الرابط في config.js والجهاز كان يتبعه
      }
      out.cfgUrl = cfgUrl;
    }
    return out;
  }
  const device = reactive(loadDevice());
  watch(device, () => localStorage.setItem('taj_device', JSON.stringify(device)), { deep: true });
  localStorage.setItem('taj_device', JSON.stringify(device));
  T.device = device;
  T.isDesktop = isDesktop;

  // ربط الجهاز عبر رابط مشاركة: ...#link=<serverUrl>
  (function readLinkFromHash() {
    const m = /[#&?]link=([^&]+)/.exec(location.hash || '');
    if (m) {
      try {
        const url = decodeURIComponent(m[1]);
        if (/^https:\/\//.test(url)) { device.serverUrl = url; T.linkedFromHash = true; }
      } catch (e) { /* تجاهل */ }
      history.replaceState(null, '', location.pathname + location.search + '#/');
    }
  })();

  // ============================== الإعدادات المركزية (مزامنة) ==============================
  const D = T.DEFAULTS;
  function mergeDeep(base, over) {
    if (over == null) return U.clone(base);
    if (typeof over !== 'object' || Array.isArray(over)) return U.clone(over);
    const out = U.clone(base) || {};
    for (const k of Object.keys(over)) {
      const v = over[k];
      if (v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) out[k] = mergeDeep(out[k], v);
      else out[k] = U.clone(v);
    }
    return out;
  }

  // صفحات أُلغيت من الواجهات في الإصدار 1.1 (تبقى بياناتها في الأرشيف)
  const LEGACY_ITEMS = ['dxn.cupping', 'dxn.herbs'];
  const CFG_V = 2;
  const cfg = computed(() => {
    const gRec = db.get('sys.settings:general');
    const general = mergeDeep(D.general, gRec ? gRec.d : null);
    const modules = {};
    for (const k of Object.keys(D.modules)) modules[k] = U.clone(D.modules[k]);
    for (const r of db.list('sys.modules')) {
      const k = r.d.key;
      if (!k) continue;
      if (r.d.removed) { delete modules[k]; continue; }
      if (modules[k] && (modules[k].v || 0) > (r.d.v || 0)) {
        // تخصيص قديم لصفحة أُعيد تصميمها: نحتفظ بالصلاحيات والتفعيل فقط
        for (const x of ['enabled', 'perms', 'lockDays', 'color', 'icon']) if (r.d[x] !== undefined) modules[k][x] = U.clone(r.d[x]);
        continue;
      }
      modules[k] = Object.assign({}, modules[k] || { builtin: false, enabled: true, perms: { employee: ['view', 'add', 'edit'], supervisor: ['view', 'add', 'edit', 'delete'] }, constants: {}, constLabels: {} }, U.clone(r.d));
    }
    const wsMap = {};
    D.workspaces.forEach((w, i) => (wsMap[w.key] = Object.assign({ order: i }, U.clone(w))));
    for (const r of db.list('sys.workspaces')) {
      if (!r.d.key) continue;
      const w = U.clone(r.d);
      if (!(w.v >= CFG_V) && Array.isArray(w.items)) w.items = w.items.filter((k) => !LEGACY_ITEMS.includes(k));
      wsMap[r.d.key] = Object.assign({}, wsMap[r.d.key] || {}, w);
    }
    const workspaces = Object.values(wsMap).filter((w) => !w.removed).sort((a, b) => (a.order || 0) - (b.order || 0));
    const dRec = db.get('sys.settings:dashboard');
    const dashboard = dRec ? Object.assign(U.clone(D.dashboard), U.clone(dRec.d)) : U.clone(D.dashboard);
    const logoRec = db.get('sys.settings:logo');
    const logo = (logoRec && logoRec.d.dataUrl) || 'icons/logo.png';
    return { general, modules, workspaces, dashboard, logo };
  });
  T.cfg = cfg;
  T.cfgGeneral = () => cfg.value.general;
  T.mod = (k) => cfg.value.modules[k];
  T.ws = (k) => cfg.value.workspaces.find((w) => w.key === k);

  T.saveSetting = (id, data) => db.put(id.split(':')[0], id, data, T.session.user && T.session.user.username);
  T.saveModule = (m) => db.put('sys.modules', 'sys.modules:' + m.key, Object.assign(U.clone(m), { v: Math.max(m.v || 0, (D.modules[m.key] || {}).v || 0) }), T.session.user && T.session.user.username);
  T.resetModule = (k) => {
    const r = db.get('sys.modules:' + k);
    if (r) db.remove(r.id, T.session.user && T.session.user.username);
  };
  T.saveWorkspace = (w) => db.put('sys.workspaces', 'sys.workspaces:' + w.key, Object.assign(U.clone(w), { v: CFG_V }), T.session.user && T.session.user.username);

  // ============================== التنبيهات والحوارات ==============================
  const ui = reactive({ toasts: [], dialog: null, busy: 0 });
  T.ui = ui;
  T.toast = (msg, type = 'ok', ms = 3200) => {
    const t = { id: U.uid(), msg, type };
    ui.toasts.push(t);
    setTimeout(() => { const i = ui.toasts.indexOf(t); if (i >= 0) ui.toasts.splice(i, 1); }, ms);
  };
  T.confirm = (msg, opts = {}) => new Promise((res) => { ui.dialog = Object.assign({ kind: 'confirm', msg, resolve: res }, opts); });
  T.prompt = (msg, def = '', opts = {}) => new Promise((res) => { ui.dialog = Object.assign({ kind: 'prompt', msg, value: def, resolve: res }, opts); });
  T.alert = (msg, opts = {}) => new Promise((res) => { ui.dialog = Object.assign({ kind: 'alert', msg, resolve: res }, opts); });

  // ============================== الجلسة والدخول ==============================
  const session = reactive({ user: null, offline: false, locked: false, loginAt: 0 });
  T.session = session;
  const LS_TOKENS = 'taj_tokens', LS_CRED = 'taj_cred';
  const readLS = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || 'null') || d; } catch (e) { return d; } };
  const writeLS = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  // توكنات الدخول المحفوظة على الجهاز (لكل مستخدم دخل منه). tokVer تفاعلي حتى تتحدث الواجهة عند حفظ/حذف توكن
  const tokVer = reactive({ n: 0 });
  const readTokens = () => { void tokVer.n; return readLS(LS_TOKENS, {}); };
  const writeTokens = (v) => { writeLS(LS_TOKENS, v); tokVer.n++; };

  T.backend = () => (device.serverUrl ? new T.RemoteBackend(device.serverUrl) : (T._local || (T._local = new T.LocalBackend())));
  T.isRemote = () => !!device.serverUrl;

  function hasMgr(u) { return u && (u.role === 'admin' || (u.ws || []).includes('mgr')); }

  // حساب المدير الافتراضي BADER (كان DADER خطأً في الإصدار 1.0 — يعاد تسميته تلقائياً مع الإبقاء على كلمة المرور)
  T.ADMIN_KEY = 'bader';
  T.RENAMED_USERS = { dader: 'bader' };
  /** المفتاح الحالي لمستخدم (السجلات القديمة قد تحمل الاسم السابق) */
  const userKey = (k) => { k = U.normalizeUser(k); return T.RENAMED_USERS[k] || k; };

  const auth = {
    isAdmin() { return !!(session.user && session.user.role === 'admin'); },
    isSup() { return !!(session.user && (session.user.role === 'admin' || session.user.role === 'supervisor')); },
    hasWs(k) {
      const u = session.user;
      if (!u) return false;
      if (u.role === 'admin') return true;
      return (u.ws || []).includes(k);
    },
    staff() {
      return db.list('sys.staff').map((r) => Object.assign({ id: r.id }, r.d)).filter((s) => s.username);
    },
    userKey,
    staffName(username) {
      if (!username) return '';
      const r = db.get('sys.staff:' + U.normalizeUser(username)) || db.get('sys.staff:' + userKey(username));
      return r ? r.d.name || r.d.username : username;
    },
    tokenFor(username) {
      if (!username) return null;
      const toks = readTokens();
      const t = toks[U.normalizeUser(username)] || toks[userKey(username)];
      return t && t.token;
    },
    /** التوكن المستخدم للمزامنة: توكن المستخدم الحالي، أو آخر توكن صالح على الجهاز */
    syncToken() {
      const toks = readTokens();
      if (session.user) {
        const t = toks[U.normalizeUser(session.user.username)];
        if (t) return t.token;
      }
      const list = Object.values(toks).sort((a, b) => b.at - a.at);
      const pick = device.mode === 'shared' ? list.find((t) => !t.mgr) || null : list[0];
      return pick ? pick.token : null;
    },
    dropToken(token) {
      const toks = readTokens();
      for (const k of Object.keys(toks)) if (toks[k].token === token) delete toks[k];
      writeTokens(toks);
    },

    /** opts.verifyOnly: تحقق من كلمة المرور فقط بدون فتح جلسة (للحضور السريع على جهاز المحل) */
    async login(username, password, opts) {
      opts = opts || {};
      username = String(username || '').trim();
      if (!username || !password) throw new T.ApiError('invalid', 'أدخل اسم المستخدم وكلمة المرور');
      const key = U.normalizeUser(username);
      const be = T.backend();
      let res = null;
      try {
        res = await be.login(username, password, device.deviceName || device.id);
      } catch (e) {
        // خادم لم يُحدَّث بعد (1.0): حساب BADER ما زال باسمه القديم DADER — ندخل به حتى يُحدَّث الخادم
        const prev = be.kind === 'remote' && e.code === 'badlogin' && Object.keys(T.RENAMED_USERS).find((o) => T.RENAMED_USERS[o] === key);
        if (prev) res = await be.login(prev.toUpperCase(), password, device.deviceName || device.id).catch(() => null);
        if (res) { /* نجح بالاسم القديم */ } else if (e.code === 'network' && be.kind === 'remote') {
          // دخول بدون إنترنت لمن سجل دخوله سابقاً على هذا الجهاز
          const creds = readLS(LS_CRED, {});
          const old = Object.keys(T.RENAMED_USERS).find((o) => T.RENAMED_USERS[o] === key && creds[o]);
          const c = creds[key] || (old && creds[old]);
          if (c && c.hash === U.hashPassword(password, c.salt, 120)) {
            const staff = db.get('sys.staff:' + key);
            if (staff && staff.d.active === false) throw new T.ApiError('disabled', 'هذا الحساب موقوف');
            const user = Object.assign({}, c.user, staff ? staff.d : {}, creds[key] ? {} : { username: username.toUpperCase() });
            return opts.verifyOnly ? user : auth.startSession(user, true);
          }
          throw new T.ApiError('network', 'لا يوجد اتصال بالإنترنت، ولم يسبق لهذا المستخدم الدخول من هذا الجهاز');
        } else throw e;
      }
      if (be.kind === 'remote') {
        const rkey = U.normalizeUser(res.user.username) || key; // قد يختلف عن المكتوب (الاسم القديم على خادم قديم)
        const toks = readTokens();
        toks[rkey] = { token: res.token, at: Date.now(), mgr: hasMgr(res.user) };
        writeTokens(toks);
        const creds = readLS(LS_CRED, {});
        const salt = U.uid();
        creds[rkey] = { salt, hash: U.hashPassword(password, salt, 120), user: res.user, at: Date.now() };
        writeLS(LS_CRED, creds);
      }
      if (!opts.verifyOnly) auth.startSession(res.user, false, res.mustChange);
      if (be.kind === 'remote') {
        db.clearRejected(); // دخول جديد: ما رُفض سابقاً (جلسة منتهية أو دخول شخص آخر) يُعاد رفعه
        T.sync.now('login');
      }
      return res.user;
    },

    startSession(user, offline, mustChange) {
      session.user = user;
      session.offline = !!offline;
      session.locked = false;
      session.loginAt = Date.now();
      session.mustChange = !!mustChange;
      T.idle.reset();
      return user;
    },

    async logout() {
      const u = session.user;
      if (!u) return;
      if (T.isRemote() && device.mode === 'shared' && hasMgr(u)) {
        // جهاز مشترك: نلغي جلسة المدير ونحذف بيانات الإدارة من الجهاز
        const tok = auth.tokenFor(u.username);
        try { await T.sync.now('logout'); } catch (e) { /* */ }
        if (tok) { T.backend().logout(tok); auth.dropToken(tok); }
        db.purgeScope('mgr');
        db.purgeWhere((r) => r.c === 'chat.msg' && r.d && r.d.room === 'mgr');
        if (T.media) T.media.purgeRoom('mgr');
        const since = db.getMeta('since', {});
        delete since.mgr;
        db.setMeta('since', since);
      }
      session.user = null;
      session.locked = false;
      location.hash = '#/';
    },

    lock() { if (session.user) session.locked = true; },

    /** الصلاحية على صفحة/سجل */
    can(action, mod, rec) {
      const u = session.user;
      if (!u || !mod) return false;
      if (u.role === 'admin') return true;
      const scope = (mod.scope || mod.key.split('.')[0]);
      if (scope !== 'att' && scope !== 'sys' && !(u.ws || []).includes(scope)) return false;
      const perms = (mod.perms && mod.perms[u.role]) || [];
      if (!perms.includes(action)) return false;
      if (rec && (action === 'edit' || action === 'delete') && u.role === 'employee') {
        const lock = mod.lockDays != null && mod.lockDays !== '' ? +mod.lockDays : +cfg.value.general.lockDays;
        const date = (rec.d && rec.d.date) || rec.date;
        if (lock > 0 && date && U.diffDays(date, U.today()) > lock) return false;
      }
      return true;
    },
    lockReason(mod) {
      const lock = mod.lockDays != null && mod.lockDays !== '' ? +mod.lockDays : +cfg.value.general.lockDays;
      return 'لا يمكن تعديل السجلات الأقدم من ' + lock + ' أيام إلا من المدير أو المشرف';
    },
    canPage(key) {
      const p = T.PAGES[key];
      if (!p || !session.user) return false;
      if (p.admin) return auth.isAdmin();
      if (p.mgr) return auth.isAdmin() || auth.hasWs('mgr');
      return true;
    },
  };
  T.auth = auth;

  // ============================== القفل التلقائي عند الخمول ==============================
  T.idle = {
    last: Date.now(),
    reset() { T.idle.last = Date.now(); },
    minutes() {
      const v = device.autoLockMin != null && device.autoLockMin !== '' ? +device.autoLockMin : (device.mode === 'shared' ? +cfg.value.general.autoLockMin : 0);
      return v || 0;
    },
  };
  ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach((ev) => window.addEventListener(ev, () => T.idle.reset(), { passive: true }));
  setInterval(() => {
    const m = T.idle.minutes();
    if (m > 0 && session.user && !session.locked && Date.now() - T.idle.last > m * 60000) {
      if (device.mode === 'shared') { session.user = null; location.hash = '#/'; } else session.locked = true;
    }
  }, 15000);

  // ============================== المزامنة ==============================
  const sync = reactive({
    status: 'idle', // idle | syncing | ok | offline | error | auth | local
    lastOk: db.getMeta ? 0 : 0,
    lastTry: 0,
    startedAt: 0, // بداية المزامنة الجارية (لاكتشاف مزامنة عالقة)
    error: '',
    running: false,
    pulled: 0,
    pushed: 0,
    rejected: [],
    held: [], // مستخدمون رسائلهم تنتظر دخولهم من جديد على هذا الجهاز (لا توجد جلسة صالحة لهم)
    scopes: null, // النطاقات التي يسمح بها الخادم لهذا المستخدم (تفاعلية للواجهة)
    server: null, // { version, chat } من ping — يُطلب عندما لا يدعم الخادم الدردشة لمعرفة السبب
  });
  T.sync = sync;
  T.pending = computed(() => db.dirtyCount());

  // سجل مختصر لآخر عمليات المزامنة — يظهر في «تقرير الإرسال» لمعرفة سبب أي تأخير على جهاز بعينه
  const slog = [];
  const hhmmss = (t) => { const d = new Date(t); return [d.getHours(), d.getMinutes(), d.getSeconds()].map((x) => String(x).padStart(2, '0')).join(':'); };
  const log = (m) => { slog.push(hhmmss(Date.now()) + ' ' + m); if (slog.length > 80) slog.splice(0, slog.length - 80); };
  T.syncLog = slog;
  const STUCK_MS = 120000; // مزامنة لم تنتهِ خلال دقيقتين تُعتبر عالقة (كل طلب له مهلة 45 ثانية)

  const ownerOf = (r) => userKey(r.by || (r.c === 'chat.msg' ? r.id.split(':')[2] : '') || '');
  const whoOf = (tok) => { const toks = readTokens(); return Object.keys(toks).find((k) => toks[k].token === tok) || '?'; };

  /** رفع السجلات المعدّلة. كل سجل يُرفع بدخول صاحبه: الخادم يقبل رسالة الدردشة من مرسلها فقط، ويسجّل من عدّل كل سجل.
   * سجل ليس لصاحبه دخول صالح على هذا الجهاز يُرفع بدخول الجهاز — عدا رسائل الدردشة:
   * تنتظر (🕓) حتى يدخل صاحبها من جديد، بدل أن تُرفض لأنها أُرسلت باسم شخص آخر.
   * خادم قديم بدون الدردشة: رسائل الدردشة تنتظر حتى يُحدَّث الخادم بدل أن تُرفض. */
  async function pushDirty(be, token, onlyChat) {
    const chatOk = !sync.scopes || sync.scopes.includes('chat');
    const held = new Set();
    const groups = new Map(); // التوكن ← السجلات
    const add = (tok, r) => { if (!groups.has(tok)) groups.set(tok, []); groups.get(tok).push(r); };
    // رسائل الدردشة أولاً: لا تتأخر خلف دفعات كبيرة من البيانات الأخرى
    const isMsg = (r) => (r.c === 'chat.msg' ? 1 : 0);
    let waitingChat = 0;
    for (const r of db.dirtyList().sort((a, b) => isMsg(b) - isMsg(a))) {
      if (r.rejected || (onlyChat && r.c !== 'chat.msg')) continue;
      if (!chatOk && r.c === 'chat.msg') { waitingChat++; continue; }
      const owner = ownerOf(r);
      const tok = auth.tokenFor(owner);
      if (tok) add(tok, r);
      else if (r.c === 'chat.msg') held.add(owner);
      else add(token, r);
    }
    if (waitingChat) log('دردشة تنتظر تحديث الخادم: ' + waitingChat);
    if (held.size) log('دردشة بانتظار دخول: ' + [...held].join('، '));
    // دخول الجهاز آخراً: يُعاد معه ما تعذّر رفعه بدخول صاحبه (جلسة منتهية أو صلاحيات تغيّرت)
    const order = [...groups.keys()].filter((t) => t !== token).concat([token]);
    for (const tok of order) {
      const list = groups.get(tok) || [];
      while (list.length) {
        const batch = list.splice(0, 300);
        const payload = batch.map((r) => ({ id: r.id, c: r.c, d: r.d, u: r.u, del: r.del ? 1 : 0, by: r.by }));
        const t0 = Date.now();
        let res;
        try {
          res = await be.push(tok, payload);
        } catch (e) {
          log('رفع ' + payload.length + ' باسم ' + whoOf(tok) + ' ✗ ' + (e.code || '') + ' ' + (e.message || e) + ' (' + (Date.now() - t0) + 'ms)');
          if (e.code !== 'auth' || tok === token) throw e;
          auth.dropToken(tok); // انتهت جلسة صاحب هذه السجلات على هذا الجهاز
          for (const r of batch.concat(list.splice(0))) { if (r.c === 'chat.msg') held.add(ownerOf(r)); else add(token, r); }
          break;
        }
        const byId = new Map(payload.map((p) => [p.id, p]));
        let ok = 0, bad = 0, again = 0, unknown = 0;
        for (const x of res.results || []) {
          const p = byId.get(x.id);
          if (!p) { unknown++; continue; }
          if (x.ok) { db.markClean(x.id, p.u, x.rev); ok++; }
          else if (tok !== token && x.code === 'forbidden' && p.c !== 'chat.msg' && db.raw(x.id)) { add(token, db.raw(x.id)); again++; }
          else {
            db.markRejected(x.id, x.error || x.code);
            sync.rejected.push({ id: x.id, error: x.error });
            if (bad < 3) log('رفض: ' + x.id.split(':').slice(0, 3).join(':') + ' — ' + (x.error || x.code));
            bad++;
          }
        }
        log('رفع ' + payload.length + (onlyChat ? ' رسالة' : '') + ' باسم ' + whoOf(tok) + ' ✓' + ok + (bad ? ' ✗' + bad : '') + (again ? ' ↻' + again : '') + (unknown ? ' ?' + unknown : '') + ' (' + (Date.now() - t0) + 'ms)');
        sync.pushed += batch.length;
      }
    }
    return held;
  }

  let pendingAgain = false;
  let runSeq = 0;
  sync.now = async function (reason) {
    if (!T.isRemote()) { sync.status = 'local'; return; }
    const token = auth.syncToken();
    if (!token) { sync.status = 'auth'; sync.error = 'سجّل الدخول لاستئناف المزامنة'; log('مزامنة (' + reason + '): لا يوجد دخول صالح على الجهاز'); return; }
    if (sync.running) {
      if (Date.now() - sync.startedAt < STUCK_MS) { pendingAgain = true; return; }
      log('المزامنة السابقة عالقة منذ ' + Math.round((Date.now() - sync.startedAt) / 1000) + ' ث — بدء من جديد');
    }
    const run = ++runSeq;
    sync.running = true;
    sync.status = 'syncing';
    sync.lastTry = sync.startedAt = Date.now();
    log('مزامنة (' + reason + ') باسم ' + whoOf(token));
    const be = T.backend();
    try {
      // ---------- 0) رسائل الدردشة أولاً: لا تنتظر تنزيل التغييرات ----------
      if (db.dirtyList().some((r) => r.c === 'chat.msg' && !r.rejected)) await pushDirty(be, token, true);
      // ---------- 1) سحب التغييرات من الخادم ----------
      let since = Object.assign({}, db.getMeta('since', {}));
      const epoch = db.getMeta('epoch', null);
      let full = false;
      let seen = null;
      for (let guard = 0; guard < 200; guard++) {
        const t0 = Date.now();
        const res = await be.pull(token, since, 2500);
        log('تنزيل ' + res.records.length + (res.more ? ' (+المزيد)' : '') + ' (' + (Date.now() - t0) + 'ms)');
        if (epoch != null && res.epoch !== epoch && !full) {
          // تم ضغط قاعدة البيانات على الخادم: مزامنة كاملة
          full = true; seen = new Set(); since = {};
          db.setMeta('epoch', res.epoch);
          continue;
        }
        if (epoch == null) db.setMeta('epoch', res.epoch);
        for (const r of res.records) { db.applyRemote(r, full); if (seen) seen.add(r.id); }
        sync.pulled += res.records.length;
        since = Object.assign(since, res.since);
        db.setMeta('since', since);
        if (res.scopes && String((db.getMeta('scopes', []) || []).slice().sort()) !== String(res.scopes.slice().sort())) {
          // تحديث الخادم أو تغيّر صلاحيات المستخدم: ما رُفض سابقاً يُعاد رفعه تلقائياً
          db.clearRejected();
        }
        db.setMeta('scopes', res.scopes);
        sync.scopes = res.scopes;
        if (res.user) refreshUser(res.user);
        if (!res.more) {
          if (full && seen) db.dropUnseen(seen, res.scopes || []);
          break;
        }
      }
      // الخادم لا يدعم الدردشة: هل هو قديم (1.0) أم كود جديد اختلط به جزء قديم؟
      if (sync.scopes && !sync.scopes.includes('chat') && !sync.server) await T.checkServer(be);
      // ---------- 2) رفع التغييرات المحلية ----------
      sync.held = [...(await pushDirty(be, token, false))];
      if (run !== runSeq) return; // بدأت مزامنة أحدث
      sync.status = 'ok';
      sync.error = '';
      sync.lastOk = Date.now();
      db.setMeta('lastSync', sync.lastOk);
    } catch (e) {
      log('خطأ: ' + (e.code || '') + ' ' + (e.message || String(e)));
      if (run !== runSeq) return;
      if (e.code === 'network') { sync.status = 'offline'; sync.error = 'لا يوجد اتصال — البيانات محفوظة على الجهاز وسترفع تلقائياً'; }
      else if (e.code === 'auth') {
        auth.dropToken(token);
        sync.status = 'auth';
        sync.error = 'انتهت الجلسة — سجّل الدخول مرة أخرى للمزامنة';
      } else { sync.status = 'error'; sync.error = e.message || String(e); }
    } finally {
      if (run === runSeq) {
        sync.running = false;
        if (pendingAgain) { pendingAgain = false; setTimeout(() => sync.now('again'), 300); }
      }
    }
  };

  /** إصدار الخادم وهل الدردشة مفعّلة في كوده (للتنبيهات والتقرير) */
  T.checkServer = async function (be) {
    try {
      const r = await (be || T.backend()).ping();
      sync.server = { version: r.version || '', chat: r.chat };
      log('إصدار الخادم ' + r.version + (r.chat === true ? ' — الدردشة مفعّلة' : ' — الدردشة غير مفعّلة'));
    } catch (e) { /* يُعاد لاحقاً */ }
    return sync.server;
  };
  /** حالة كود الخادم: ok | old (إصدار 1.0) | mixed (إصدار جديد لكن بقي جزء من الكود القديم) | null (غير معروف) */
  T.serverCode = function () {
    if (sync.scopes && sync.scopes.includes('chat')) return 'ok';
    const sv = sync.server;
    if (!sync.scopes || !sv) return null;
    const [a, b] = String(sv.version || '0').split('.').map(Number);
    return a > 1 || (a === 1 && b >= 1) ? 'mixed' : 'old';
  };
  T.SERVER_FIX = 'افتح ملف Google Sheets ← الإضافات ← Apps Script ← اضغط داخل الكود ← Ctrl+A ← Delete حتى يصبح فارغاً تماماً ← الصق Code.gs الجديد ← 💾 حفظ ← شغّل setup (يجب أن تظهر «الدردشة مفعّلة ✓») ← نشر ← إدارة عمليات النشر ← ✏️ تعديل ← إصدار جديد ← نشر.';

  /** تقرير نصي عن حالة الإرسال على هذا الجهاز (يُنسخ ويُرسل للمساعدة عند أي مشكلة) */
  T.syncReport = function () {
    const u = session.user;
    const me = u ? userKey(u.username) : '';
    const url = device.serverUrl || '';
    const st = sync.running ? sync.status + ' (جارية منذ ' + Math.round((Date.now() - sync.startedAt) / 1000) + ' ث)' : sync.status;
    const dirty = db.dirtyList();
    const msgs = dirty.filter((r) => r.c === 'chat.msg');
    const ua = navigator.userAgent || '';
    const os = (/Android [\d.]+|iPhone OS [\d_]+|iPad|Windows NT [\d.]+|Mac OS X [\d_]+|Linux/.exec(ua) || ['?'])[0].replace(/_/g, '.');
    const br = (/(Edg|SamsungBrowser|CriOS|FxiOS|Firefox|Chrome|Version)\/[\d.]+/.exec(ua) || ['?'])[0];
    const lines = [
      'تقرير الإرسال — تاج الصحة ' + APP_VERSION,
      'الوقت: ' + new Date().toLocaleString('en-GB') + ' | ' + os + ' | ' + br + (isDesktop ? ' | برنامج الكمبيوتر' : '') + ' | ' + (navigator.onLine ? 'متصل بالإنترنت' : 'بدون إنترنت'),
      'الجهاز: ' + (device.mode === 'shared' ? 'مشترك' : 'شخصي') + ' — ' + (device.deviceName || '-'),
      'الخادم: ' + (url ? '…' + url.slice(-12) : 'محلي') + (url && url === device.cfgUrl ? ' (الثابت)' : url ? ' (مخصص)' : '') + (sync.server ? ' | الإصدار ' + sync.server.version + ' | الدردشة في كود الخادم: ' + (sync.server.chat === true ? 'مفعّلة' : 'غير مفعّلة') : '') + ({ mixed: ' | ⚠️ كود الخادم مختلط بكود قديم', old: ' | ⚠️ كود الخادم قديم' }[T.serverCode()] || ''),
      'المستخدم: ' + (u ? JSON.stringify(u.username) + (session.offline ? ' (دخول بدون إنترنت)' : '') : '-') + ' | دخول صالح على الجهاز: ' + (me && auth.tokenFor(me) ? 'نعم' : 'لا') + ' | دخولات محفوظة: ' + Object.keys(readTokens()).join('، '),
      'المزامنة: ' + st + ' | آخر نجاح: ' + (sync.lastOk ? hhmmss(sync.lastOk) : '-') + (sync.error ? ' | ' + sync.error : ''),
      'نطاقات الخادم: ' + (sync.scopes ? sync.scopes.join(',') : '-') + ' | بانتظار الرفع: ' + dirty.length + ' (دردشة ' + msgs.length + '، مرفوضة ' + dirty.filter((r) => r.rejected).length + ')' + (sync.held.length ? ' | بانتظار دخول: ' + sync.held.join('، ') : ''),
    ];
    for (const r of msgs.slice(-5)) {
      const own = ownerOf(r);
      lines.push('• ' + r.id.split(':').slice(1, 3).join(':') + ' ' + hhmmss(r.u) + ' صاحبها=' + (own || '؟') + ' دخوله=' + (auth.tokenFor(own) ? 'نعم' : 'لا') + (r.rejected ? ' رُفضت: ' + r.rejected : ''));
    }
    lines.push('— آخر العمليات —');
    for (const l of slog.slice(-25)) lines.push(l);
    return lines.join('\n');
  };

  function refreshUser(u) {
    if (session.user && U.normalizeUser(session.user.username) === U.normalizeUser(u.username)) {
      Object.assign(session.user, u);
    }
  }

  const kick = U.debounce(() => sync.now('change'), 1500);
  T.kickSync = kick;
  let syncTimer = null;
  T.startSync = function () {
    sync.lastOk = db.getMeta('lastSync', 0);
    sync.scopes = db.getMeta('scopes', null);
    clearInterval(syncTimer);
    const loop = () => {
      const sec = Math.max(5, +cfg.value.general.syncSeconds || 15);
      // لا ننتظر انتهاء المزامنة: إن علِقت تُعاد بعد مهلة بدل أن يتوقف المؤقت للأبد
      syncTimer = setTimeout(() => { if (!document.hidden || isDesktop) sync.now('timer'); loop(); }, sec * 1000);
    };
    loop();
    watch(() => db.ver.__dirty, () => { if (T.pending.value > 0) kick(); });
    window.addEventListener('online', () => sync.now('online'));
    window.addEventListener('focus', () => { if (Date.now() - sync.lastTry > 5000) sync.now('focus'); });
    sync.now('start');
  };

  // ============================== الحسابات ==============================
  const calc = {};
  T.calc = calc;

  calc.dateOf = (rec) => (rec.d && rec.d.date) || (rec.id.match(/(\d{4}-\d{2}-\d{2})$/) || [])[1] || null;

  /** خريطة تاريخ ← مجموع لحقل في صفحة أخرى */
  calc.aggMap = function (agg) {
    const src = T.mod(agg.module);
    const map = new Map();
    if (!src) return map;
    const f = (src.fields || []).find((x) => x.key === agg.field);
    for (const r of db.list(agg.module)) {
      const date = calc.dateOf(r);
      if (!date) continue;
      let v;
      if (f && f.type === 'formula') v = calc.row(src, r.d, { noAgg: true })[f.key];
      else v = agg.op === 'count' ? 1 : U.toNum(r.d[agg.field]);
      if (agg.op === 'count') v = 1;
      if (v == null) continue;
      map.set(date, (map.get(date) || 0) + v);
    }
    return map;
  };

  /** حساب الحقول المحسوبة لسجل */
  calc.row = function (mod, data, ctx) {
    ctx = ctx || {};
    const out = Object.assign({}, data);
    const consts = mod.constants || {};
    if (Array.isArray(data.items)) {
      out.items_count = data.items.reduce((s, it) => s + (U.toNum(it.qty) || 0), 0);
      out.items_total = data.items.reduce((s, it) => s + (U.toNum(it.qty) || 0) * (U.toNum(it.price) || 0), 0);
    }
    // عدد المنتجات المكتوب يدوياً (البيع بالمبلغ فقط أو تسجيل اليوم كاملاً) يغلب على مجموع الأصناف
    if (mod.layout === 'sales' && data.qty != null && data.qty !== '' && U.toNum(data.qty) != null) out.items_count = U.toNum(data.qty);
    for (const f of mod.fields || []) {
      if (f.type === 'agg' && !ctx.noAgg) {
        const m = ctx.aggs && ctx.aggs[f.key];
        const date = ctx.date || data.date;
        out[f.key] = m && date ? (m.get(date) != null ? m.get(date) : null) : null;
      }
    }
    for (let pass = 0; pass < 3; pass++) {
      for (const f of mod.fields || []) {
        if (f.type !== 'formula' || !f.formula) continue;
        out[f.key] = F.evaluate(f.formula, (k) => (k in out ? out[k] : consts[k]), { constants: consts });
      }
    }
    return out;
  };

  calc.aggsFor = function (mod) {
    const aggs = {};
    for (const f of mod.fields || []) if (f.type === 'agg' && f.agg) aggs[f.key] = calc.aggMap(f.agg);
    return aggs;
  };

  calc.inPeriod = (date, period, key) => {
    if (!date) return false;
    if (period === 'year') return date.slice(0, 4) === key;
    if (period === 'day') return date === key;
    if (period === 'all') return true;
    if (period === 'range') { const i = key.indexOf('..'); return date >= key.slice(0, i) && date <= key.slice(i + 2); } // 'من..إلى'
    return date.slice(0, 7) === key;
  };

  /** صفوف جدول يومي لشهر */
  calc.dailyRows = function (mod, ym) {
    const aggs = calc.aggsFor(mod);
    return U.monthDays(ym).map((date) => {
      const rec = db.get(mod.key + ':' + date);
      const vals = calc.row(mod, rec ? rec.d : {}, { aggs, date });
      return { date, day: U.dayName(date), rec, vals, id: mod.key + ':' + date };
    });
  };

  /** صفوف سجل القيود ضمن فترة */
  calc.listRows = function (mod, period, key) {
    const aggs = calc.aggsFor(mod);
    const rows = [];
    for (const rec of db.list(mod.key)) {
      if (mod.layout !== 'catalog' && !calc.inPeriod(rec.d.date, period, key)) continue;
      rows.push({ rec, id: rec.id, date: rec.d.date, vals: calc.row(mod, rec.d, { aggs, date: rec.d.date }) });
    }
    return rows;
  };

  calc.totals = function (mod, rows) {
    const t = {};
    for (const f of mod.fields || []) {
      if (!f.total) continue;
      t[f.key] = U.sum(rows, (r) => U.toNum(r.vals[f.key]));
    }
    return t;
  };

  /** القيمة السابقة لحقل (مثل الكاش قبل = الكاش بعد لآخر يوم مسجل) */
  calc.prevValue = function (mod, date, field) {
    for (let i = 1; i <= 31; i++) {
      const d = U.addDays(date, -i);
      const r = db.get(mod.key + ':' + d);
      if (r && r.d[field] != null && r.d[field] !== '') return r.d[field];
    }
    return null;
  };

  /** عدد القيود في فترة (السجل اليومي القديم يحمل عدد الحالات في حقل cases) */
  calc.countOf = function (modKey, period, key) {
    let n = 0;
    for (const rec of db.list(modKey)) if (calc.inPeriod(calc.dateOf(rec), period, key)) n += U.toNum(rec.d.cases) || 1;
    return n;
  };
  calc.hasData = function (modKey, period, key) {
    for (const rec of db.list(modKey)) if (calc.inPeriod(calc.dateOf(rec), period, key)) return true;
    return false;
  };

  /** اقتراحات للحقل النصي: الخيارات الثابتة + القيم المستخدمة سابقاً (الأكثر استخداماً أولاً) */
  const sugCache = new Map();
  calc.suggestions = function (mod, f) {
    const v = db.ver[mod.key] || 0;
    const ck = mod.key + '|' + f.key;
    const hit = sugCache.get(ck);
    if (hit && hit.v === v && hit.o === f.options) return hit.list;
    const cnt = new Map();
    for (const r of db.list(mod.key)) {
      const x = r.d[f.key];
      if (x == null || x === '' || typeof x === 'object') continue;
      const s = String(x).trim();
      cnt.set(s, (cnt.get(s) || 0) + 1);
    }
    const used = Array.from(cnt.entries()).sort((a, b) => b[1] - a[1]).map((e) => e[0]);
    const list = Array.from(new Set([...(f.options || []), ...used])).slice(0, 80);
    sugCache.set(ck, { v, o: f.options, list });
    return list;
  };

  /** آخر سجل سابق بنفس القيمة (مثلاً مريض زار سابقاً) */
  calc.findPrevious = function (mod, key, value, exceptId) {
    const want = U.normAr(String(value || '').trim());
    if (!want) return null;
    let best = null;
    for (const r of db.list(mod.key)) {
      if (r.id === exceptId || U.normAr(String(r.d[key] || '').trim()) !== want) continue;
      if (!best || (r.d.date || '') + (r.d._ts || 0) > (best.d.date || '') + (best.d._ts || 0)) best = r;
    }
    return best;
  };

  /** مجموع قيمة (للوحة المعلومات والتقارير) */
  calc.sumOf = function (modKey, field, period, key) {
    if (field === '__hours') return T.att.totalAll(period, key) / 60;
    if (field === '__count') return calc.countOf(modKey, period, key);
    const mod = T.mod(modKey);
    if (!mod) return 0;
    if (mod.layout === 'daily') {
      const aggs = calc.aggsFor(mod);
      let s = 0;
      for (const rec of db.list(mod.key)) {
        const date = calc.dateOf(rec);
        if (!calc.inPeriod(date, period, key)) continue;
        const v = U.toNum(calc.row(mod, rec.d, { aggs, date })[field]);
        if (v != null) s += v;
      }
      return s;
    }
    return U.sum(calc.listRows(mod, period, key), (r) => U.toNum(r.vals[field]));
  };

  calc.byDay = function (modKey, field, ym) {
    const mod = T.mod(modKey);
    const map = new Map();
    if (!mod) return map;
    const rows = mod.layout === 'daily' ? calc.dailyRows(mod, ym) : calc.listRows(mod, 'month', ym);
    for (const r of rows) {
      const v = U.toNum(r.vals[field]);
      if (v != null) map.set(r.date, (map.get(r.date) || 0) + v);
    }
    return map;
  };

  // ============================== المخزون ==============================
  const stockIndex = computed(() => {
    const idx = new Map(); // productId -> [{ts, qty}]
    const push = (pid, ts, qty) => {
      if (!pid || !qty) return;
      let a = idx.get(pid);
      if (!a) idx.set(pid, (a = []));
      a.push({ ts: ts || 0, qty });
    };
    for (const r of db.list('herbs.sales')) for (const it of r.d.items || []) push(it.pid, r.d._ts, U.toNum(it.qty));
    for (const r of db.list('herbs.expired')) if (r.d.pid && r.d.deduct !== false) push(r.d.pid, r.d._ts, U.toNum(r.d.qty) || 1);
    return idx;
  });
  T.stock = {
    current(rec) {
      const base = U.toNum(rec.d.qty) || 0;
      const at = rec.d.qtyAt || 0;
      let used = 0;
      for (const x of stockIndex.value.get(rec.id) || []) if (x.ts >= at) used += x.qty;
      return U.round(base - used, 3);
    },
    sold(pid, sinceTs) {
      let n = 0;
      for (const x of stockIndex.value.get(pid) || []) if (x.ts >= (sinceTs || 0)) n += x.qty;
      return n;
    },
    expiryState(exp) {
      if (!exp) return null;
      const m = /^(\d{4})-(\d{2})/.exec(exp);
      if (!m) return null;
      const end = U.dateKey(new Date(+m[1], +m[2], 0));
      const days = U.diffDays(U.today(), end);
      if (days < 0) return { state: 'expired', days };
      if (days <= +cfg.value.general.expiryAlertDays) return { state: 'soon', days };
      return { state: 'ok', days };
    },
    products() {
      return db.list('herbs.products').map((r) => ({ id: r.id, rec: r, name: r.d.name, price: U.toNum(r.d.price), stock: T.stock.current(r), expiry: r.d.expiry }));
    },
  };

  // ============================== الحضور وساعات العمل ==============================
  const att = {
    shifts() { return cfg.value.general.shifts || []; },
    id(user, date) { return 'att.days:' + U.normalizeUser(user) + ':' + date; },
    get(user, date) { return db.get(att.id(user, date)); },
    minutes(d) {
      if (!d) return 0;
      let t = 0;
      for (const s of att.shifts()) t += U.span(d[s.key + '_in'], d[s.key + '_out']);
      return t;
    },
    records(user, period, key) {
      const pre = 'att.days:' + U.normalizeUser(user) + ':';
      return db.list('att.days').filter((r) => r.id.startsWith(pre) && calc.inPeriod(r.d.date, period, key));
    },
    total(user, period, key) { return U.sum(att.records(user, period, key), (r) => att.minutes(r.d)); },
    totalAll(period, key) { return U.sum(db.list('att.days').filter((r) => calc.inPeriod(r.d.date, period, key)), (r) => att.minutes(r.d)); },
    daysWorked(user, period, key) { return att.records(user, period, key).filter((r) => att.minutes(r.d) > 0).length; },
    /** الفترة المفتوحة حالياً (دخول بدون خروج) اليوم أو أمس */
    open(user) {
      for (const date of [U.today(), U.addDays(U.today(), -1)]) {
        const r = att.get(user, date);
        if (!r) continue;
        for (const s of att.shifts().slice().reverse()) {
          if (r.d[s.key + '_in'] && !r.d[s.key + '_out']) {
            const mins = date === U.today() ? U.span(r.d[s.key + '_in'], U.nowTime()) : 1440 - U.toMin(r.d[s.key + '_in']) + U.toMin(U.nowTime());
            if (mins < 16 * 60) return { date, shift: s, since: r.d[s.key + '_in'], rec: r };
          }
        }
      }
      return null;
    },
    /** اقتراح الحركة التالية: دخول (لأقرب فترة) أو خروج */
    nextAction(user) {
      const o = att.open(user);
      if (o) return { type: 'out', date: o.date, shift: o.shift, time: U.nowTime(), since: o.since };
      const now = U.toMin(U.nowTime());
      const today = att.get(user, U.today());
      let best = null, bestD = 1e9;
      for (const s of att.shifts()) {
        if (today && today.d[s.key + '_in']) continue;
        const st = U.toMin(s.start), en = U.toMin(s.end);
        let d = now < st ? st - now : now > en ? now - en : 0;
        if (d < bestD) { bestD = d; best = s; }
      }
      if (!best) return { type: 'done' };
      return { type: 'in', date: U.today(), shift: best, time: U.nowTime() };
    },
    apply(user, action, shop) {
      const id = att.id(user, action.date);
      const cur = db.get(id);
      const d = Object.assign({ emp: U.normalizeUser(user), date: action.date, shop: shop || '' }, cur ? cur.d : {});
      d[action.shift.key + (action.type === 'in' ? '_in' : '_out')] = action.time;
      d.src = Object.assign({}, d.src || {}, { [action.shift.key + '_' + action.type]: device.mode === 'shared' ? 'device' : 'phone' });
      db.put('att.days', id, d, session.user ? session.user.username : user);
    },
    setTime(user, date, field, value, shop) {
      const id = att.id(user, date);
      const cur = db.get(id);
      const d = Object.assign({ emp: U.normalizeUser(user), date, shop: shop || '' }, cur ? cur.d : {});
      if (value) d[field] = value; else delete d[field];
      d.manual = true;
      const hasAny = att.shifts().some((s) => d[s.key + '_in'] || d[s.key + '_out']) || d.note;
      if (!hasAny && cur) db.remove(id, session.user.username);
      else if (hasAny) db.put('att.days', id, d, session.user.username);
    },
    onShiftNow() {
      const out = [];
      for (const s of auth.staff()) { const o = att.open(s.username); if (o) out.push({ staff: s, open: o }); }
      return out;
    },
  };
  T.att = att;

  // ============================== التطبيق والمظهر ==============================
  T.applyTheme = function () {
    const g = cfg.value.general;
    const theme = device.theme || g.theme || 'light';
    const dark = theme === 'dark' || (theme === 'auto' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.style.setProperty('--primary', g.primary || '#5b7f1f');
    const fs = (device.fontScale || g.fontScale || 100) / 100;
    document.documentElement.style.fontSize = 16 * fs + 'px';
    document.title = g.orgName || 'تاج الصحة';
  };
})();
