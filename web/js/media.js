/* مرفقات الدردشة: صور وفيديو
 * - الصورة تُصغّر وتُضغط على الجهاز قبل الإرسال، ومعها صورة مصغرة صغيرة داخل الرسالة نفسها (تظهر فوراً للجميع).
 * - الملف الكامل يُرفع إلى Google Drive عبر الخادم على أجزاء (2 ميجابايت)، ويستأنف الرفع بعد انقطاع الإنترنت.
 * - الملفات تُحفظ على الجهاز في قاعدة مستقلة (taj-health-media) للعرض بدون إنترنت، مع حد أقصى للحجم.
 */
(function () {
  'use strict';
  const T = window.T;
  const U = T.U;
  const { reactive } = Vue;

  const DBN = 'taj-health-media';
  const PART = 2 * 1024 * 1024;
  const MAX_VIDEO = 50 * 1024 * 1024;
  const MAX_IMAGE_IN = 40 * 1024 * 1024;
  const CACHE_MAX = 400 * 1024 * 1024;
  const THUMB_MAX = 24000; // حجم الصورة المصغرة داخل الرسالة (حرف)

  const state = reactive({ up: {}, down: {}, urls: {}, err: {} });
  const mem = new Map(); // بديل عند عدم توفر IndexedDB

  // ---------------- التخزين على الجهاز ----------------
  let dbp = null;
  function idb() {
    if (!dbp) {
      dbp = new Promise((res) => {
        if (!window.indexedDB) return res(null);
        let r;
        try { r = indexedDB.open(DBN, 1); } catch (e) { return res(null); }
        r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('m')) r.result.createObjectStore('m', { keyPath: 'id' }); };
        r.onsuccess = () => res(r.result);
        r.onerror = () => res(null);
        r.onblocked = () => res(null);
      });
    }
    return dbp;
  }
  async function op(mode, fn) {
    const d = await idb();
    if (!d) { const o = fn(null); return o && typeof o === 'object' && !(o instanceof Map) && 'result' in o ? o.result : o; }
    return new Promise((res) => {
      try {
        const tx = d.transaction('m', mode);
        const out = fn(tx.objectStore('m'));
        tx.oncomplete = () => res(out && 'result' in out ? out.result : out);
        tx.onerror = () => res(null);
        tx.onabort = () => res(null);
      } catch (e) { res(null); }
    });
  }
  const getRec = (id) => op('readonly', (s) => (s ? s.get(id) : { result: mem.get(id) || null }));
  const putRec = (r) => op('readwrite', (s) => (s ? s.put(r) : mem.set(r.id, r)));
  const delRec = (id) => op('readwrite', (s) => (s ? s.delete(id) : mem.delete(id)));
  const allRecs = () => op('readonly', (s) => (s ? s.getAll() : { result: Array.from(mem.values()) })).then((x) => x || []);

  async function evict() {
    const all = (await allRecs()).filter((r) => !r.pending);
    let total = U.sum(all, (r) => r.size || 0);
    if (total <= CACHE_MAX) return;
    all.sort((a, b) => (a.at || 0) - (b.at || 0));
    for (const r of all) {
      if (total <= CACHE_MAX * 0.8) break;
      if (r.mine) continue; // ما أرسلته أنت يبقى (قد لا يكون على جهاز آخر)
      await delRec(r.id);
      total -= r.size || 0;
      if (state.urls[r.id]) { URL.revokeObjectURL(state.urls[r.id]); delete state.urls[r.id]; }
    }
  }

  // ---------------- تجهيز الملفات ----------------
  const kindOf = (f) => (/^image\//.test(f.type) ? 'image' : /^video\//.test(f.type) ? 'video' : /\.(jpe?g|png|gif|webp|heic|heif)$/i.test(f.name || '') ? 'image' : /\.(mp4|mov|m4v|webm|3gp)$/i.test(f.name || '') ? 'video' : null);
  const wait = (el, ev, ms) => new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('timeout')), ms); el.addEventListener(ev, () => { clearTimeout(t); res(); }, { once: true }); el.addEventListener('error', () => { clearTimeout(t); rej(new Error('load')); }, { once: true }); });
  async function loadImage(file) {
    if (window.createImageBitmap) {
      try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { /* نجرب الطريقة الأخرى */ }
    }
    const url = URL.createObjectURL(file);
    try { const img = new Image(); img.src = url; await wait(img, 'load', 20000); return img; } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  }
  const dims = (src) => ({ w: src.videoWidth || src.naturalWidth || src.width, h: src.videoHeight || src.naturalHeight || src.height });
  function canvasOf(src, max) {
    const { w, h } = dims(src);
    const k = Math.min(1, max / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(src, 0, 0, c.width, c.height);
    return c;
  }
  const toBlob = (c, type, q) => new Promise((res) => c.toBlob(res, type, q));
  function thumbOf(src) {
    for (const [max, q] of [[320, 0.62], [260, 0.5], [200, 0.45], [140, 0.4]]) {
      const d = canvasOf(src, max).toDataURL('image/jpeg', q);
      if (d.length <= THUMB_MAX) return d;
    }
    return '';
  }
  async function prepImage(file) {
    if (file.size > MAX_IMAGE_IN) throw new Error('الصورة كبيرة جداً');
    const img = await loadImage(file);
    const { w, h } = dims(img);
    let blob = file;
    const keep = (file.type === 'image/gif' && file.size < 8e6) || (/^image\/(jpeg|png|webp)$/.test(file.type) && file.size < 700 * 1024 && Math.max(w, h) <= 2048);
    if (!keep) blob = (await toBlob(canvasOf(img, 1920), 'image/jpeg', 0.85)) || file;
    const thumb = thumbOf(img);
    if (img.close) img.close();
    return { kind: 'image', blob, mime: blob.type || 'image/jpeg', w, h, thumb };
  }
  async function prepVideo(file) {
    if (file.size > MAX_VIDEO) throw new Error('الفيديو أكبر من 50 ميجابايت — صوّر مقطعاً أقصر');
    const out = { kind: 'video', blob: file, mime: file.type || 'video/mp4', w: 0, h: 0, dur: 0, thumb: '' };
    const url = URL.createObjectURL(file);
    try {
      const v = document.createElement('video');
      v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
      await wait(v, 'loadeddata', 10000);
      out.dur = isFinite(v.duration) ? Math.round(v.duration) : 0;
      Object.assign(out, dims(v));
      try { v.currentTime = Math.min(0.5, (v.duration || 1) / 3); await wait(v, 'seeked', 5000); } catch (e) { /* أول إطار */ }
      out.thumb = thumbOf(v);
    } catch (e) { /* بعض الصيغ لا يمكن معاينتها في المتصفح — يرسل بدون صورة مصغرة */ } finally { URL.revokeObjectURL(url); }
    return out;
  }
  const blobToB64 = (b) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
  const b64ToBytes = (s) => { const bin = atob(s); const a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return a; };
  const me = () => (T.session.user ? U.normalizeUser(T.session.user.username) : '');

  // ---------------- الرفع ----------------
  let pumping = false;
  const media = {
    state, PART, MAX_VIDEO,
    kindOf,
    fmtSize(n) { return n >= 1048576 ? U.fmtNum(n / 1048576, 1) + ' ميجابايت' : Math.max(1, Math.round(n / 1024)) + ' كيلوبايت'; },
    fmtDur(s) { s = Math.round(s || 0); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); },

    /** تجهيز ملف وحفظه محلياً — يرجع بيانات المرفق التي توضع في الرسالة */
    async prepare(file, room) {
      const kind = kindOf(file);
      if (!kind) throw new Error('يمكن إرسال الصور والفيديو فقط');
      const p = kind === 'image' ? await prepImage(file) : await prepVideo(file);
      const id = room + ':' + me() + ':' + Date.now().toString(36) + U.uid().slice(-6).toLowerCase().replace(/[^a-z0-9]/g, 'x');
      const parts = Math.max(1, Math.ceil(p.blob.size / PART));
      const remote = T.isRemote();
      await putRec({ id, blob: p.blob, mime: p.mime, size: p.blob.size, room, parts, done: 0, pending: remote, owner: me(), mine: true, at: Date.now() });
      state.urls[id] = URL.createObjectURL(p.blob);
      const m = { id, kind, mime: p.mime, size: p.blob.size, parts, w: p.w || 0, h: p.h || 0, thumb: p.thumb, ready: !remote };
      if (p.dur) m.dur = p.dur;
      if (file.name) m.name = String(file.name).slice(0, 80);
      return m;
    },

    /** رفع المرفقات المنتظرة (يستأنف من آخر جزء) */
    async pump() {
      if (pumping || !T.isRemote()) return;
      pumping = true;
      try {
        const list = (await allRecs()).filter((r) => r.pending && !state.err[r.id]).sort((a, b) => a.at - b.at);
        for (const r of list) {
          const token = T.auth.tokenFor(r.owner);
          if (!token) continue; // ينتظر دخول صاحب المرفق على هذا الجهاز
          const be = T.backend();
          try {
            for (let i = r.done || 0; i < r.parts; i++) {
              state.up[r.id] = i / r.parts;
              const data = await blobToB64(r.blob.slice(i * PART, (i + 1) * PART));
              await be.mediaPut(token, { id: r.id, part: i, parts: r.parts, mime: r.mime, data });
              r.done = i + 1;
              await putRec(r);
            }
            r.pending = false;
            await putRec(r);
            delete state.up[r.id];
            media.markReady(r.id, r.owner);
          } catch (e) {
            delete state.up[r.id];
            if (e && e.code === 'network') break; // نعيد المحاولة لاحقاً
            const msg = media.friendly(e);
            state.err[r.id] = msg;
            T.toast('⚠️ تعذر رفع المرفق: ' + msg, 'error', 9000);
          }
        }
      } finally { pumping = false; }
    },
    markReady(id, owner) {
      for (const rec of T.db.list('chat.msg')) {
        const m = rec.d.media;
        if (m && m.id === id && !m.ready) T.db.put('chat.msg', rec.id, Object.assign({}, rec.d, { media: Object.assign({}, m, { ready: true }) }), owner || (T.session.user && T.session.user.username));
      }
      setTimeout(() => T.sync.now('chat'), 50);
    },
    retry(id) { delete state.err[id]; media.pump(); },
    friendly(e) {
      const m = String((e && e.message) || e || '');
      if (/DriveApp|permission|authoriz|Required permissions|صلاحية الوصول/i.test(m)) return 'الخادم يحتاج إذن Google Drive — على المدير فتح Apps Script وتشغيل الدالة setup مرة واحدة والموافقة';
      if ((e && e.code === 'badaction') || /عملية غير معروفة/.test(m)) return 'كود الخادم قديم — حدّث Code.gs وانشر نسخة جديدة';
      return m || 'تعذر رفع المرفق';
    },

    /** هل الملف الكامل موجود على الجهاز؟ (يعرض الصورة بجودتها الكاملة) */
    async peek(id) {
      if (state.urls[id]) return state.urls[id];
      const r = await getRec(id);
      if (r && r.blob && !state.urls[id]) state.urls[id] = URL.createObjectURL(r.blob);
      return state.urls[id] || null;
    },
    /** تنزيل الملف الكامل (من الجهاز أو الخادم) */
    async load(m, room) {
      const have = await media.peek(m.id);
      if (have) return have;
      if (!T.isRemote()) throw new Error('الملف غير موجود على هذا الجهاز');
      if (!m.ready) throw new Error('المرسل لم يكمل رفع الملف بعد — حاول بعد قليل');
      if (state.down[m.id] != null) throw new Error('جارٍ التنزيل…');
      const token = T.auth.syncToken();
      if (!token) throw new Error('سجّل الدخول أولاً');
      const be = T.backend();
      state.down[m.id] = 0;
      try {
        const chunks = [];
        for (let i = 0; i < (m.parts || 1); i++) {
          const res = await be.mediaGet(token, m.id, i);
          chunks.push(b64ToBytes(res.data));
          state.down[m.id] = (i + 1) / (m.parts || 1);
        }
        const blob = new Blob(chunks, { type: m.mime });
        await putRec({ id: m.id, blob, mime: m.mime, size: blob.size, room: room || m.id.split(':')[0], parts: m.parts, done: m.parts, pending: false, owner: '', mine: false, at: Date.now() });
        state.urls[m.id] = URL.createObjectURL(blob);
        evict();
        return state.urls[m.id];
      } finally { delete state.down[m.id]; }
    },
    /** حذف المرفق (من الجهاز ومن Drive) */
    async drop(m) {
      if (!m || !m.id) return;
      const r = await getRec(m.id);
      await delRec(m.id);
      if (state.urls[m.id]) { URL.revokeObjectURL(state.urls[m.id]); delete state.urls[m.id]; }
      delete state.err[m.id]; delete state.up[m.id];
      if (T.isRemote() && !(r && r.pending && !r.done)) {
        const token = T.auth.syncToken();
        if (token) T.backend().mediaDel(token, m.id, m.parts || 1).catch(() => null);
      }
    },
    /** عند خروج المدير من جهاز مشترك: حذف مرفقات غرفة الإدارة المحفوظة */
    async purgeRoom(room) {
      for (const r of await allRecs()) if (r.room === room && !r.pending) { await delRec(r.id); if (state.urls[r.id]) { URL.revokeObjectURL(state.urls[r.id]); delete state.urls[r.id]; } }
    },
  };
  T.media = media;

  // استئناف الرفع: عند عودة الإنترنت وبعد كل مزامنة ناجحة وكل دقيقة
  window.addEventListener('online', () => setTimeout(() => media.pump(), 1500));
  setInterval(() => { if (T.session.user) media.pump(); }, 60000);
  setTimeout(() => media.pump(), 5000);
})();
