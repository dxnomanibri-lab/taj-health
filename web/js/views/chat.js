/* الدردشة: غرفة عامة للجميع + غرفة لكل واجهة (DXN، الأعشاب، الإدارة)
 * الرسائل سجلات عادية تُزامن مع الخادم (النطاق chat) وتعمل بدون إنترنت ثم ترسل تلقائياً.
 * معرّف الرسالة: chat.msg:<الغرفة>:<المرسل>:<الوقت> — يسمح للخادم بالتحقق من المرسل والغرفة.
 */
(function () {
  'use strict';
  const T = window.T;
  const U = T.U;
  const { ref, reactive, computed, watch, nextTick, onMounted, onBeforeUnmount } = Vue;
  const C = T.components;

  const COL = 'chat.msg';
  const MAX_LEN = 2000;
  const me = () => (T.session.user ? U.normalizeUser(T.session.user.username) : '');

  // ---------------- حالة القراءة (لكل مستخدم على هذا الجهاز) ----------------
  const read = reactive({ user: '', at: {} });
  const loadRead = () => {
    read.user = me();
    try { read.at = JSON.parse(localStorage.getItem('taj_chat_read:' + read.user) || '{}') || {}; } catch (e) { read.at = {}; }
  };
  watch(() => T.session.user && T.session.user.username, loadRead, { immediate: true });

  const open = reactive({ rooms: {} }); // الغرف المعروضة الآن على الشاشة (لا ننبه عنها)

  const chat = {
    COL,
    rooms() {
      const g = T.cfg.value.general;
      const out = [{ key: 'all', name: 'الجميع', icon: '💬', color: g.primary || '#5b7f1f' }];
      for (const w of T.cfg.value.workspaces) if (T.auth.hasWs(w.key)) out.push({ key: w.key, name: w.name, icon: w.icon, color: w.color });
      return out;
    },
    canRoom(room) { return room === 'all' || T.auth.hasWs(room); },
    /** الرسائل مرتبة زمنياً */
    messages(room) {
      const u = me();
      const out = [];
      for (const r of T.db.list(COL)) {
        if (r.d.room !== room) continue;
        out.push({ id: r.id, room, text: r.d.text || '', at: r.d.at || r.u, by: r.by, author: T.auth.userKey(r.id.split(':')[2] || ''), name: r.d.name || T.auth.staffName(r.by), mine: T.auth.userKey(r.id.split(':')[2] || '') === u, pending: !!r.dirty, rejected: r.rejected, deleted: !!r.d.deleted, edited: r.d.edited, media: r.d.deleted ? null : r.d.media || null });
      }
      return out.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
    },
    unread(room) {
      const since = read.at[room] || 0;
      let n = 0;
      for (const r of T.db.list(COL)) if (r.d.room === room && !r.d.deleted && (r.d.at || 0) > since && (r.id.split(':')[2] || '') !== me()) n++;
      return n;
    },
    totalUnread() { return U.sum(chat.rooms(), (r) => chat.unread(r.key)); },
    markRead(room) {
      if (!me()) return;
      if (read.user !== me()) loadRead();
      let last = read.at[room] || 0;
      for (const r of T.db.list(COL)) if (r.d.room === room) last = Math.max(last, r.d.at || 0);
      if (last === (read.at[room] || 0)) return;
      read.at = Object.assign({}, read.at, { [room]: last });
      localStorage.setItem('taj_chat_read:' + read.user, JSON.stringify(read.at));
    },
    /** هل الدردشة تعمل بين الأجهزة؟ */
    status() {
      if (!T.isRemote()) return 'local';
      const scopes = T.sync.scopes || T.db.getMeta('scopes', null); // T.sync.scopes تفاعلية: يختفي التنبيه فور تحديث الخادم
      if (scopes && !scopes.includes('chat')) return 'old-server';
      return 'ok';
    },
    send(room, text, mediaInfo) {
      text = String(text || '').trim().slice(0, MAX_LEN);
      if ((!text && !mediaInfo) || !T.session.user || !chat.canRoom(room)) return null;
      if (!me()) { T.toast('تعذّر تحديد اسم المستخدم — سجّل الخروج ثم الدخول مرة أخرى', 'bad', 6000); return null; }
      const id = COL + ':' + room + ':' + me() + ':' + Date.now().toString(36) + U.uid().slice(-5);
      const d = { room, text, at: Date.now(), name: T.session.user.name || T.session.user.username };
      if (mediaInfo) d.media = mediaInfo;
      T.db.put(COL, id, d, T.session.user.username);
      if (T.isRemote()) setTimeout(() => T.sync.now('chat'), 50);
      return id;
    },
    /** إرسال صورة أو فيديو (التعليق اختياري) */
    async sendMedia(room, file, caption) {
      if (!T.session.user || !chat.canRoom(room)) return null;
      const info = await T.media.prepare(file, room);
      const id = chat.send(room, caption || '', info);
      if (T.isRemote()) T.media.pump();
      return id;
    },
    edit(id, text) {
      const r = T.db.get(id);
      text = String(text || '').trim().slice(0, MAX_LEN);
      if (!r || (!text && !r.d.media)) return;
      T.db.put(COL, id, Object.assign({}, r.d, { text, edited: Date.now() }), T.session.user.username);
      if (T.isRemote()) setTimeout(() => T.sync.now('chat'), 50);
    },
    remove(id) {
      const r = T.db.get(id);
      if (!r) return;
      if (r.d.media && T.media) T.media.drop(r.d.media);
      T.db.put(COL, id, { room: r.d.room, at: r.d.at, name: r.d.name, deleted: true, text: '' }, T.session.user.username);
      if (T.isRemote()) setTimeout(() => T.sync.now('chat'), 50);
    },
    setOpen(room, on) { open.rooms = Object.assign({}, open.rooms, { [room]: Math.max(0, (open.rooms[room] || 0) + (on ? 1 : -1)) }); },
    isOpen(room) { return (open.rooms[room] || 0) > 0 && !document.hidden; },
  };
  T.chat = chat;

  // ---------------- تنبيه بالرسائل الجديدة ----------------
  let notifiedAt = Date.now();
  watch(() => T.db.ver[COL], () => {
    if (!T.session.user) return;
    const fresh = [];
    let maxAt = notifiedAt;
    for (const r of T.db.list(COL)) {
      const at = r.d.at || 0;
      if (at <= notifiedAt) continue;
      maxAt = Math.max(maxAt, at);
      if ((r.id.split(':')[2] || '') === me() || r.d.deleted || !chat.canRoom(r.d.room) || chat.isOpen(r.d.room)) continue;
      fresh.push(r);
    }
    notifiedAt = maxAt;
    if (!fresh.length) return;
    const r = fresh[fresh.length - 1];
    const txt = String(r.d.text || '') || (r.d.media ? (r.d.media.kind === 'video' ? '🎬 فيديو' : '📷 صورة') : '');
    T.toast('💬 ' + (r.d.name || T.auth.staffName(r.by)) + ': ' + (txt.length > 60 ? txt.slice(0, 60) + '…' : txt) + (fresh.length > 1 ? ' (+' + (fresh.length - 1) + ')' : ''), 'info', 5000);
    try { if (navigator.vibrate) navigator.vibrate(80); } catch (e) { /* */ }
  });
  watch(() => T.session.user && T.session.user.username, () => (notifiedAt = Date.now()));

  // ---------------- لوحة الدردشة ----------------
  C.ChatPanel = {
    props: { room: String, embed: Boolean, height: String },
    template: `
      <div class="chat" :class="{embed}" :style="height ? {height} : null">
        <div class="chat-head">
          <div class="chat-rooms">
            <button v-for="r in rooms" :key="r.key" type="button" class="chip" :class="{active: r.key === cur}" :style="{'--ws': r.color}" @click="cur = r.key">
              {{ r.icon }} {{ r.name }} <span v-if="r.key !== cur && unread(r.key)" class="badge bad">{{ unread(r.key) }}</span>
            </button>
          </div>
          <slot name="head"></slot>
        </div>
        <div v-if="notice" class="chat-notice" :class="{ tap: noticeTap }" @click="noticeTap && (report = true)">{{ notice }}</div>
        <div class="chat-body" ref="body" @scroll="onScroll">
          <div v-if="!items.length" class="empty small">لا توجد رسائل في «{{ roomName }}» بعد — ابدأ المحادثة 👋</div>
          <template v-for="m in items" :key="m.key">
            <div v-if="m.sep" class="chat-sep"><span>{{ m.sep }}</span></div>
            <div v-else class="msg" :class="{mine: m.mine, cont: m.cont, deleted: m.deleted}">
              <Avatar v-if="!m.mine" :name="m.name" :color="colorOf(m)" sm :style="{visibility: m.cont ? 'hidden' : 'visible'}"></Avatar>
              <div class="bubble" @click="act = act === m.id ? null : m.id">
                <div v-if="!m.mine && !m.cont" class="who" :style="{color: colorOf(m)}">{{ m.name }}</div>
                <div v-if="m.media" class="msg-media" :class="m.media.kind" :style="mediaBox(m.media)" @click.stop="openMedia(m)">
                  <img v-if="mediaSrc(m.media)" :src="mediaSrc(m.media)" alt="" loading="lazy" @load="onMediaLoad">
                  <span v-else class="media-ph">{{ m.media.kind === 'video' ? '🎬' : '📷' }}</span>
                  <span v-if="m.media.kind === 'video'" class="play">▶</span>
                  <span v-if="m.media.kind === 'video'" class="media-tag">{{ m.media.dur ? T.media.fmtDur(m.media.dur) + ' • ' : '' }}{{ T.media.fmtSize(m.media.size) }}</span>
                  <span v-if="mst(m.media)" class="media-status" :class="mst(m.media).cls" @click.stop="mediaRetry(m)">{{ mst(m.media).text }}</span>
                  <span v-if="prog(m.media) != null" class="media-prog"><i :style="{width: Math.round(prog(m.media) * 100) + '%'}"></i></span>
                </div>
                <div v-if="m.deleted || m.text" class="txt">{{ m.deleted ? '🚫 تم حذف هذه الرسالة' : m.text }}</div>
                <div class="meta"><span class="num">{{ U.fmtTime(hm(m.at)) }}</span><span v-if="m.edited && !m.deleted"> • معدّلة</span>
                  <span v-if="m.mine && !m.deleted" :class="{ 'msg-retry': m.rejected, 'msg-wait': m.pending && !m.rejected }" :title="m.rejected ? 'لم تُرسل' + (typeof m.rejected === 'string' && m.rejected !== 'rejected' ? ': ' + m.rejected : '') + ' — اضغط لإعادة المحاولة' : m.pending ? 'بانتظار الإرسال — اضغط لعرض تقرير الإرسال' : 'أرسلت'" @click.stop="m.rejected ? retry(m) : m.pending ? (report = true) : null">{{ m.rejected ? '⚠️ لم تُرسل — إعادة' : m.pending ? '🕓' : '✓' }}</span></div>
                <div v-if="act === m.id && canManage(m)" class="msg-actions" @click.stop>
                  <button v-if="m.mine" class="btn sm ghost" type="button" @click="edit(m)">✏️ تعديل</button>
                  <button class="btn sm ghost" type="button" @click="del(m)">🗑️ حذف</button>
                </div>
              </div>
            </div>
          </template>
        </div>
        <button v-if="newBelow" type="button" class="chat-new" @click="toBottom(true)">⬇ رسائل جديدة</button>
        <Teleport to="body"><MediaViewer v-if="viewing" :msg="viewing" @close="viewing = null"></MediaViewer></Teleport>
        <Teleport to="body"><SyncReport v-if="report" @close="report = false"></SyncReport></Teleport>
        <form class="chat-input" @submit.prevent="send">
          <button type="button" class="btn ghost icon attach" :disabled="!canSend || busy" title="إرسال صورة أو فيديو" @click="pick">{{ busy ? '⏳' : '📎' }}</button>
          <input ref="file" type="file" accept="image/*,video/*" multiple hidden @change="onFiles">
          <textarea ref="inp" v-model="text" rows="1" :maxlength="MAX" :placeholder="canSend ? 'اكتب رسالة إلى «' + roomName + '»…' : 'سجّل الدخول للمراسلة'" :disabled="!canSend" @keydown.enter="onEnter" @input="grow" @paste="onPaste"></textarea>
          <button class="btn primary" :disabled="!text.trim() || !canSend" title="إرسال">➤</button>
        </form>
      </div>`,
    setup(p) {
      const rooms = computed(() => chat.rooms());
      const cur = ref(p.room && chat.canRoom(p.room) ? p.room : 'all');
      const text = ref('');
      const act = ref(null);
      const body = ref(null);
      const inp = ref(null);
      const newBelow = ref(false);
      const roomName = computed(() => (rooms.value.find((r) => r.key === cur.value) || {}).name || '');
      const msgs = computed(() => { void T.db.ver[COL]; return chat.messages(cur.value); });
      const unread = (k) => { void T.db.ver[COL]; void read.at; return chat.unread(k); };
      const hm = (ms) => { const d = new Date(ms); return U.pad(d.getHours()) + ':' + U.pad(d.getMinutes()); };
      const dayLabel = (ms) => {
        const k = U.dateKey(new Date(ms));
        if (k === U.today()) return 'اليوم';
        if (k === U.addDays(U.today(), -1)) return 'أمس';
        return U.fmtDate(k, true);
      };
      const items = computed(() => {
        const out = [];
        let lastDay = null, last = null;
        for (const m of msgs.value) {
          const day = U.dateKey(new Date(m.at));
          if (day !== lastDay) { out.push({ key: 'sep-' + day, sep: dayLabel(m.at) }); lastDay = day; last = null; }
          const cont = !!(last && last.author === m.author && m.at - last.at < 5 * 60000);
          out.push(Object.assign({ key: m.id, cont }, m));
          last = m;
        }
        return out;
      });
      const colorOf = (m) => { const s = T.db.get('sys.staff:' + m.author); return (s && s.d.color) || T.colorFor(m.name); };
      const canSend = computed(() => !!T.session.user && chat.canRoom(cur.value));
      const retry = (m) => {
        const why = typeof m.rejected === 'string' && m.rejected !== 'rejected' ? m.rejected : '';
        T.db.clearRejected(m.id);
        T.toast((why ? 'لم تُرسل: ' + why + ' — ' : '') + 'جارٍ إعادة إرسال الرسالة…', 'info', why ? 6000 : undefined);
        T.sync.now('retry');
      };
      // رسائلي التي لم تصل الخادم بعد (في كل الغرف): وقت أقدمها، أو 0
      const myWaiting = computed(() => {
        const u = me();
        if (!u) return 0;
        let oldest = 0;
        for (const r of T.db.list(COL)) if (r.dirty && !r.rejected && T.auth.userKey(r.id.split(':')[2] || '') === u) oldest = Math.min(oldest || Infinity, r.d.at || r.u);
        return oldest;
      });
      const report = ref(false);
      const now = ref(Date.now());

      const canManage = (m) => !m.deleted && (m.mine || T.auth.isAdmin());
      const notice = computed(() => {
        const st = chat.status();
        if (st === 'local') return 'وضع محلي: الرسائل تحفظ على هذا الجهاز فقط — تعمل الدردشة بين الأجهزة بعد ربط الخادم.';
        if (st === 'old-server') {
          const code = T.serverCode();
          if (!T.auth.isAdmin()) return code === 'mixed' ? '⚠️ الدردشة متوقفة حتى يصلح المدير كود الخادم (رسائلك محفوظة وستُرسل بعدها تلقائياً).' : '⚠️ الدردشة بانتظار تحديث الخادم من المدير (رسائلك محفوظة وستُرسل بعدها تلقائياً).';
          if (code === 'mixed') return '⚠️ كود الخادم مختلط: يظهر الإصدار ' + T.sync.server.version + ' لكن جزءاً من الكود القديم ما زال في Apps Script فالدردشة لا تعمل. الحل: ' + T.SERVER_FIX;
          return '⚠️ لتفعيل الدردشة بين الأجهزة حدّث كود الخادم: ' + T.SERVER_FIX;
        }
        if (!myWaiting.value) return '';
        const s = T.sync.status;
        if (!T.auth.tokenFor(me())) return '⚠️ رسائلك لم تُرسل بعد لأن دخولك على هذا الجهاز تمّ بدون إنترنت أو انتهت جلستك: سجّل الخروج ثم ادخل باسمك وكلمة المرور والإنترنت متصل، وستُرسل تلقائياً.';
        if (s === 'offline') return '📶 لا يوجد اتصال بالإنترنت — ستُرسل رسائلك تلقائياً عند عودة الاتصال.';
        if (s === 'auth') return '⚠️ انتهت الجلسة — سجّل الخروج ثم الدخول مرة أخرى لإرسال الرسائل.';
        if (s === 'error') return '⚠️ تعذّر الإرسال: ' + (T.sync.error || 'خطأ من الخادم') + ' — ستُعاد المحاولة تلقائياً.';
        // لا يوجد سبب معروف بعد: بعد 20 ثانية نوضح ما يجري ونعرض «تقرير الإرسال»
        const t = now.value;
        if (T.sync.running && t - T.sync.startedAt > 20000) return '🕓 جارٍ الاتصال بالخادم منذ ' + Math.round((t - T.sync.startedAt) / 1000) + ' ثانية… اضغط هنا لعرض تقرير الإرسال.';
        if (t - myWaiting.value > 20000) return '🕓 رسالتك لم تُرسل بعد — اضغط هنا لعرض «تقرير الإرسال» وأرسله للدعم.';
        return '';
      });
      // تنبيه عن رسائلي المنتظرة: الضغط عليه يعرض «تقرير الإرسال»
      const noticeTap = computed(() => !!notice.value && !!myWaiting.value && chat.status() === 'ok');

      const nearBottom = () => { const el = body.value; return !el || el.scrollHeight - el.scrollTop - el.clientHeight < 80; };
      const toBottom = (smooth) => nextTick(() => { const el = body.value; if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' }); newBelow.value = false; });
      const onScroll = () => { if (nearBottom()) { newBelow.value = false; mark(); } };
      const mark = () => { if (!document.hidden) chat.markRead(cur.value); };
      watch(() => msgs.value.length, (n, o) => {
        const last = msgs.value[msgs.value.length - 1];
        if (nearBottom() || (last && last.mine)) { toBottom(o > 0); mark(); } else if (n > o) newBelow.value = true;
      });
      watch(cur, (n, o) => { chat.setOpen(o, false); chat.setOpen(n, true); act.value = null; toBottom(false); mark(); });

      // ---------- المرفقات ----------
      const file = ref(null);
      const busy = ref(false);
      const viewing = ref(null);
      const ms = T.media.state;
      const mediaSrc = (md) => (md.kind === 'image' && ms.urls[md.id]) || md.thumb || '';
      const mediaBox = (md) => {
        const w = md.w || 4, h = md.h || 3, max = 240;
        const k = Math.min(1, max / Math.max(w, h));
        return { width: Math.max(120, Math.round(w * k)) + 'px', aspectRatio: w + ' / ' + h };
      };
      const prog = (md) => (ms.up[md.id] != null ? ms.up[md.id] : ms.down[md.id] != null ? ms.down[md.id] : null);
      const mst = (md) => {
        if (ms.err[md.id]) return { cls: 'bad', text: '⚠️ لم يُرفع — اضغط لإعادة المحاولة' };
        if (ms.up[md.id] != null) return { cls: '', text: '⬆ جارٍ الرفع ' + Math.round(ms.up[md.id] * 100) + '%' };
        if (ms.down[md.id] != null) return { cls: '', text: '⬇ ' + Math.round(ms.down[md.id] * 100) + '%' };
        if (!md.ready && T.isRemote()) return { cls: '', text: '🕓 بانتظار الرفع' };
        return null;
      };
      const mediaRetry = (m) => { if (T.media.state.err[m.media.id]) T.media.retry(m.media.id); else openMedia(m); };
      const openMedia = (m) => { if (!m.deleted) viewing.value = m; };
      const onMediaLoad = () => { if (nearBottom()) toBottom(false); };
      // الصور المحفوظة على الجهاز تعرض بجودتها الكاملة
      watch(() => msgs.value.map((m) => (m.media && m.media.kind === 'image' ? m.media.id : '')).join(','), (ids) => {
        for (const id of ids.split(',')) if (id) T.media.peek(id);
      }, { immediate: true });
      const pick = () => { if (file.value) { file.value.value = ''; file.value.click(); } };
      const sendFiles = async (files) => {
        files = Array.from(files || []).filter((f) => T.media.kindOf(f));
        if (!files.length) return T.toast('يمكن إرسال الصور والفيديو فقط', 'warn');
        busy.value = true;
        try {
          let cap = text.value.trim();
          for (const f of files) {
            try { await chat.sendMedia(cur.value, f, cap); cap = ''; text.value = ''; }
            catch (e) { T.toast((f.name ? f.name + ': ' : '') + (e.message || 'تعذر تجهيز الملف'), 'error', 6000); }
          }
          nextTick(grow);
          toBottom(true);
        } finally { busy.value = false; }
      };
      const onFiles = (e) => sendFiles(e.target.files);
      const onPaste = (e) => {
        const fs = Array.from((e.clipboardData && e.clipboardData.files) || []).filter((f) => T.media.kindOf(f));
        if (fs.length) { e.preventDefault(); sendFiles(fs); }
      };

      const send = () => {
        if (!text.value.trim()) return;
        chat.send(cur.value, text.value);
        text.value = '';
        nextTick(() => { grow(); inp.value && inp.value.focus(); });
        toBottom(true);
      };
      const onEnter = (e) => {
        // على الكمبيوتر: Enter يرسل و Shift+Enter سطر جديد. على الهاتف: Enter سطر جديد والإرسال بالزر
        if (e.shiftKey || T.isNarrow.value) return;
        e.preventDefault();
        send();
      };
      const grow = () => { const el = inp.value; if (!el) return; el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight, 140) + 'px'; };
      const edit = async (m) => {
        act.value = null;
        const v = await T.prompt('تعديل الرسالة:', m.text, { title: '✏️ تعديل رسالة' });
        if (v != null && (v.trim() || m.media) && v.trim() !== m.text) chat.edit(m.id, v);
      };
      const del = async (m) => {
        act.value = null;
        if (await T.confirm('حذف هذه الرسالة عند الجميع؟', { danger: true, okText: 'حذف' })) chat.remove(m.id);
      };

      // مزامنة أسرع أثناء فتح الدردشة
      let timer = null;
      const onVis = () => { if (!document.hidden) mark(); };
      onMounted(() => {
        chat.setOpen(cur.value, true);
        toBottom(false);
        mark();
        document.addEventListener('visibilitychange', onVis);
        timer = setInterval(() => {
          now.value = Date.now();
          if (T.isRemote() && !document.hidden && T.session.user && (!T.sync.running || Date.now() - T.sync.startedAt > 120000)) T.sync.now('chat');
        }, 5000);
      });
      onBeforeUnmount(() => { chat.setOpen(cur.value, false); clearInterval(timer); document.removeEventListener('visibilitychange', onVis); });
      return { rooms, cur, text, act, body, inp, newBelow, roomName, items, unread, hm, colorOf, canSend, canManage, notice, toBottom, onScroll, send, onEnter, grow, edit, del, retry, report, noticeTap, MAX: MAX_LEN, U, T,
        file, busy, viewing, mediaSrc, mediaBox, prog, mst, mediaRetry, openMedia, onMediaLoad, pick, onFiles, onPaste };
    },
  };

  // ---------------- تقرير الإرسال (لمعرفة سبب تأخر الرسائل على جهاز بعينه) ----------------
  C.SyncReport = {
    emits: ['close'],
    template: `
      <Modal title="🩺 تقرير الإرسال" @close="$emit('close')">
        <p class="muted small" style="margin-top:0">يوضح حالة الإرسال على هذا الجهاز. إذا بقيت الرسائل 🕓 اضغط «نسخ التقرير» وأرسله للدعم.</p>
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

  // ---------------- عارض الصور والفيديو ----------------
  C.MediaViewer = {
    props: { msg: Object },
    emits: ['close'],
    template: `
      <div class="overlay media-viewer" @mousedown.self="$emit('close')">
        <div class="mv-top">
          <span class="grow ellipsis">{{ msg.name }} • {{ U.fmtTime(hm) }}<template v-if="msg.text"> — {{ msg.text }}</template></span>
          <a v-if="url" class="btn sm" :href="url" :download="fname">⬇ حفظ</a>
          <button class="btn sm ghost icon" type="button" @click="$emit('close')" aria-label="إغلاق">✕</button>
        </div>
        <div class="mv-body" @mousedown.self="$emit('close')">
          <img v-if="url && md.kind === 'image'" :src="url" alt="">
          <video v-else-if="url" :src="url" controls autoplay playsinline></video>
          <div v-else class="mv-wait">
            <img v-if="md.thumb" :src="md.thumb" alt="" class="mv-thumb">
            <div v-if="error" class="mv-msg bad">⚠️ {{ error }} <button class="btn sm" type="button" @click="load">إعادة المحاولة</button></div>
            <div v-else class="mv-msg">⬇ جارٍ التنزيل {{ pct }}% <span class="muted">({{ T.media.fmtSize(md.size) }})</span></div>
          </div>
        </div>
      </div>`,
    setup(p, { emit }) {
      const md = p.msg.media;
      const url = ref(null);
      const error = ref('');
      const pct = computed(() => Math.round((T.media.state.down[md.id] || 0) * 100));
      const d = new Date(p.msg.at);
      const hm = U.pad(d.getHours()) + ':' + U.pad(d.getMinutes());
      const ext = (md.mime.split('/')[1] || 'bin').replace('jpeg', 'jpg').replace('quicktime', 'mov').split(/[;+]/)[0];
      const fname = 'taj-' + U.dateKey(d) + '-' + md.id.split(':')[2] + '.' + ext;
      const load = async () => {
        error.value = '';
        try { url.value = await T.media.load(md, p.msg.room); } catch (e) { error.value = e.message || 'تعذر التنزيل'; }
      };
      const onKey = (e) => { if (e.key === 'Escape') emit('close'); };
      onMounted(() => { load(); document.addEventListener('keydown', onKey); });
      onBeforeUnmount(() => document.removeEventListener('keydown', onKey));
      return { md, url, error, pct, hm, fname, load, U, T };
    },
  };

  // ---------------- صفحة الدردشة الكاملة ----------------
  C.ChatPage = {
    template: `
      <div class="chat-page">
        <ChatPanel :room="T.route.query.room || 'all'"></ChatPanel>
      </div>`,
    setup() { return { T }; },
  };

  // ---------------- نافذة جانبية (من الشريط العلوي على الكمبيوتر) ----------------
  C.ChatDrawer = {
    emits: ['close'],
    template: `
      <div class="overlay chat-overlay" @mousedown.self="$emit('close')">
        <div class="chat-drawer">
          <ChatPanel :room="room">
            <template #head><button class="btn ghost icon" type="button" @click="$emit('close')" aria-label="إغلاق">✕</button></template>
          </ChatPanel>
        </div>
      </div>`,
    setup(p, { emit }) {
      const ws = T.route.parts[0] === 'ws' ? T.route.parts[1] : null;
      // افتح الغرفة التي فيها رسائل غير مقروءة أولاً
      const withUnread = chat.rooms().find((r) => chat.unread(r.key) > 0);
      const room = withUnread ? withUnread.key : 'all';
      void ws;
      const onKey = (e) => { if (e.key === 'Escape') emit('close'); };
      onMounted(() => window.addEventListener('keydown', onKey));
      onBeforeUnmount(() => window.removeEventListener('keydown', onKey));
      return { room };
    },
  };
})();
