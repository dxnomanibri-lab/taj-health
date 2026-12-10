/* الإطار العام: التوجيه، الهيكل، التشغيل */
(function () {
  'use strict';
  const T = window.T;
  const U = T.U;
  const { createApp, reactive, ref, computed, watch } = Vue;
  const C = T.components;

  // ---------------- التوجيه ----------------
  const route = reactive({ path: '/', parts: [], query: {} });
  T.route = route;
  function parseHash() {
    const h = location.hash.replace(/^#/, '') || '/';
    const [p, qs] = h.split('?');
    route.path = p;
    route.parts = p.split('/').filter(Boolean);
    route.query = Object.fromEntries(new URLSearchParams(qs || ''));
  }
  window.addEventListener('hashchange', parseHash);
  parseHash();

  // ---------------- الهيكل ----------------
  C.Shell = {
    template: `
      <div class="shell" :style="{'--ws': color}">
        <div class="drawer-bg" :class="{open: drawer}" @click="drawer=false"></div>
        <aside class="side" :class="{open: drawer}" @click="onNav">
          <div class="brand"><img :src="T.cfg.value.logo" alt=""><div><div class="t">{{ g.orgName }}</div><div class="muted tiny">{{ g.orgSubtitle }}</div></div></div>
          <div v-if="ws" class="wsname" @click="switchWs" :title="wsCount > 1 ? 'تبديل الواجهة' : ''"><span>{{ ws.icon }}</span><span class="grow">{{ ws.name }}</span><span v-if="wsCount > 1" class="tiny">⇄</span></div>
          <nav class="nav">
            <template v-if="ws">
              <a :href="'#/ws/' + ws.key" :class="{active: route.parts.length===2}"><span class="ic">🏠</span>الرئيسية</a>
              <a v-for="it in items" :key="it.key" :href="it.href" :class="{active: it.active}"><span class="ic">{{ it.icon }}</span><span class="grow">{{ it.name }}</span></a>
            </template>
            <div class="sep"></div>
            <a href="#/me" :class="{active: route.path==='/me'}"><span class="ic">🙋</span>صفحتي وساعاتي</a>
            <a v-if="wsCount > 1" href="#/pick" :class="{active: route.path==='/pick'}"><span class="ic">🧭</span>كل الواجهات</a>
            <a href="#/account" :class="{active: route.path==='/account'}"><span class="ic">👤</span>حسابي</a>
          </nav>
          <div class="foot">
            <div class="row nowrap"><Avatar :name="user.name" :color="user.color" sm></Avatar><div class="grow"><div class="bold small">{{ user.name }}</div><div class="muted tiny">{{ g.roles[user.role] || user.role }}{{ T.session.offline ? ' — بدون إنترنت' : '' }}</div></div></div>
            <div class="row" style="margin-top:.6rem">
              <SyncPill></SyncPill>
              <button class="btn sm ghost right" title="قفل" @click="T.auth.lock()" v-if="T.device.mode!=='shared'">🔒</button>
              <button class="btn sm ghost" title="خروج" @click="T.auth.logout()">🚪</button>
            </div>
          </div>
        </aside>
        <div class="main">
          <header class="topbar">
            <button class="btn ghost icon menu-btn" @click="drawer=!drawer" aria-label="القائمة">☰</button>
            <h1>{{ title }}</h1>
            <span class="right row nowrap">
              <span class="muted small hide-sm" v-if="T.device.mode==='shared'">{{ clock.time }}</span>
              <SyncPill></SyncPill>
              <button v-if="T.device.mode==='shared'" class="btn sm" @click="T.auth.logout()" title="إنهاء الجلسة ليدخل موظف آخر">🔄 تبديل المستخدم</button>
            </span>
          </header>
          <main class="content">
            <component :is="view.c" v-bind="view.props" :key="route.path + '?' + JSON.stringify(route.query)"></component>
          </main>
        </div>
        <nav class="bottom-nav" v-if="ws">
          <a :href="'#/ws/' + ws.key" :class="{active: route.parts.length===2}"><span class="ic">🏠</span>الرئيسية</a>
          <a v-for="it in items.slice(0, 3)" :key="it.key" :href="it.href" :class="{active: it.active}"><span class="ic">{{ it.icon }}</span>{{ it.short }}</a>
          <a href="#/me" :class="{active: route.path==='/me'}"><span class="ic">🙋</span>صفحتي</a>
        </nav>
        <nav class="bottom-nav" v-else>
          <a href="#/me" :class="{active: route.path==='/me'}"><span class="ic">🙋</span>صفحتي</a>
          <a v-if="wsCount" href="#/pick"><span class="ic">🧭</span>الواجهات</a>
          <a href="#/account" :class="{active: route.path==='/account'}"><span class="ic">👤</span>حسابي</a>
        </nav>
        <LockOverlay v-if="T.session.locked"></LockOverlay>
      </div>`,
    setup() {
      const drawer = ref(false);
      const g = computed(() => T.cfg.value.general);
      const user = computed(() => T.session.user || {});
      const ws = computed(() => (route.parts[0] === 'ws' ? T.ws(route.parts[1]) : null));
      const wsCount = computed(() => T.cfg.value.workspaces.filter((w) => T.auth.hasWs(w.key)).length);
      const color = computed(() => (ws.value ? ws.value.color : T.cfg.value.general.primary));
      const items = computed(() => {
        if (!ws.value) return [];
        const out = [];
        for (const k of ws.value.items || []) {
          if (k.startsWith('page.')) {
            const p = T.PAGES[k];
            if (!p || !T.auth.canPage(k)) continue;
            out.push({ key: k, name: p.name, short: p.name.split(' ')[0], icon: p.icon, href: '#/ws/' + ws.value.key + '/p/' + k, active: route.parts[3] === k });
          } else {
            const m = T.mod(k);
            if (!m || m.enabled === false || !T.auth.can('view', m)) continue;
            out.push({ key: k, name: m.name, short: m.name.split(' ').slice(0, 2).join(' '), icon: m.icon, href: '#/ws/' + ws.value.key + '/m/' + k, active: route.parts[3] === k });
          }
        }
        return out;
      });
      const PAGE_VIEWS = { 'page.dashboard': 'DashboardView', 'page.reports': 'ReportsView', 'page.archive': 'ArchiveView', 'page.hours': 'HoursOverview', 'page.notes': 'NotesView', 'page.users': 'UsersView', 'page.activity': 'ActivityView', 'page.settings': 'SettingsView' };
      const deny = { template: '<div class="empty"><div class="big">🔒</div>ليست لديك صلاحية لهذه الصفحة</div>' };
      const notFound = { template: '<div class="empty"><div class="big">🤷</div>الصفحة غير موجودة — <a href="#/">العودة</a></div>' };
      const view = computed(() => {
        const p = route.parts;
        if (!p.length) return { c: notFound, props: {} };
        if (p[0] === 'me') return { c: 'MyView', props: {} };
        if (p[0] === 'account') return { c: 'AccountView', props: {} };
        if (p[0] === 'pick') return { c: 'WorkspacePicker', props: {} };
        if (p[0] === 'ws') {
          const w = T.ws(p[1]);
          if (!w) return { c: notFound, props: {} };
          if (!T.auth.hasWs(w.key)) return { c: deny, props: {} };
          if (p.length === 2) return { c: 'WorkspaceHome', props: { ws: w } };
          if (p[2] === 'm') return { c: 'ModuleView', props: { modKey: p[3], ws: w } };
          if (p[2] === 'p') {
            if (!T.auth.canPage(p[3])) return { c: deny, props: {} };
            return { c: PAGE_VIEWS[p[3]] || notFound, props: p[3] === 'page.archive' ? { ws: w } : {} };
          }
        }
        return { c: notFound, props: {} };
      });
      const title = computed(() => {
        const p = route.parts;
        if (p[0] === 'me') return '🙋 صفحتي';
        if (p[0] === 'account') return '👤 حسابي';
        if (p[0] === 'pick') return '🧭 الواجهات';
        return ws.value ? ws.value.icon + ' ' + ws.value.name : g.value.orgName;
      });
      const switchWs = () => { if (wsCount.value > 1) location.hash = '#/pick'; };
      const onNav = (e) => { if (e.target.closest('a')) drawer.value = false; };
      return { drawer, g, user, ws, wsCount, color, items, view, title, switchWs, onNav, route, clock: T.useClock(), T };
    },
  };

  const Root = {
    template: `
      <template v-if="ready">
        <LoginView v-if="!T.session.user"></LoginView>
        <Shell v-else></Shell>
      </template>
      <div v-else class="empty" style="padding-top:30vh"><div class="big">⏳</div>جارٍ التحميل…</div>
      <Dialogs></Dialogs>`,
    setup() {
      const ready = ref(false);
      T._setReady = () => (ready.value = true);
      return { ready, T };
    },
  };

  // ---------------- التشغيل ----------------
  async function boot() {
    await T.db.init();
    if (!T.isRemote()) new T.LocalBackend().ensureDefault();
    T.applyTheme();
    watch(() => [T.cfg.value.general.theme, T.cfg.value.general.primary, T.cfg.value.general.fontScale, T.cfg.value.general.orgName], T.applyTheme);

    const app = createApp(Root);
    for (const [name, def] of Object.entries(C)) app.component(name, def);
    app.config.errorHandler = (err, inst, info) => { console.error(err, info); T.toast('حدث خطأ: ' + (err && err.message), 'bad', 6000); };
    app.mount('#app');
    T._setReady();

    // التوجيه بعد الدخول
    watch(() => T.session.user, (u) => { if (u && (route.path === '/' || !route.parts.length)) location.hash = T.homeRoute(u); });
    watch(() => route.path, () => { if (T.session.user && (route.path === '/' || !route.parts.length)) location.hash = T.homeRoute(); });

    T.startSync();

    // خدمات برنامج الكمبيوتر: نسخ احتياطي تلقائي + تقرير الشهر
    if (window.desktop) {
      const backup = () => {
        try {
          const data = { app: 'taj-health', version: T.APP_VERSION, exportedAt: new Date().toISOString(), records: T.db.exportAll().filter((r) => !r.del).map((r) => ({ id: r.id, c: r.c, d: r.d, u: r.u, by: r.by })) };
          window.desktop.autoBackup(JSON.stringify(data));
        } catch (e) { console.warn(e); }
      };
      setTimeout(backup, 60 * 1000);
      setInterval(backup, 60 * 60 * 1000);
      setInterval(() => T.reports.autoSave(), 30 * 60 * 1000);
      watch(() => T.session.user, (u) => { if (u) setTimeout(() => T.reports.autoSave(), 20000); });
      if (window.desktop.onBeforeQuit) window.desktop.onBeforeQuit(async () => { await T.db.flush(); backup(); });
    }

    // تطبيق الهاتف (PWA)
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !window.desktop) {
      navigator.serviceWorker.register('sw.js').then((reg) => {
        reg.addEventListener('updatefound', () => {
          const w = reg.installing;
          w && w.addEventListener('statechange', () => {
            if (w.state === 'installed' && navigator.serviceWorker.controller) T.toast('🔄 يوجد تحديث جديد للنظام — أعد فتح التطبيق لتطبيقه', 'info', 8000);
          });
        });
      }).catch(() => {});
    }
  }

  boot().catch((e) => {
    console.error(e);
    document.getElementById('app').innerHTML = '<div style="padding:2rem;font-family:sans-serif">تعذر تشغيل النظام: ' + (e && e.message) + '</div>';
  });
})();
