/* قاعدة البيانات المحلية — IndexedDB مع نسخة في الذاكرة.
 * كل تعديل يحفظ فوراً على الجهاز (حفظ تلقائي)، ويعلَّم «بانتظار المزامنة» حتى يرفع للخادم.
 */
(function () {
  'use strict';
  const T = (window.T = window.T || {});
  const { reactive } = Vue;

  const DB_NAME = 'taj-health-db';
  const map = new Map(); // id -> rec
  const byCol = new Map(); // c -> Set(id)
  const meta = new Map();
  const ver = reactive({ __all: 0, __dirty: 0 });
  let idb = null;
  let queue = new Map();
  let metaQueue = new Map();
  let flushTimer = null;
  let memoryOnly = false;

  function bump(c) {
    ver[c] = (ver[c] || 0) + 1;
    ver.__all++;
  }

  function index(rec) {
    let s = byCol.get(rec.c);
    if (!s) byCol.set(rec.c, (s = new Set()));
    s.add(rec.id);
  }

  function openIDB() {
    return new Promise((res) => {
      if (!window.indexedDB) return res(null);
      let req;
      try { req = indexedDB.open(DB_NAME, 1); } catch (e) { return res(null); }
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains('rec')) d.createObjectStore('rec', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'k' });
      };
      req.onsuccess = () => res(req.result);
      req.onerror = () => res(null);
      req.onblocked = () => res(null);
    });
  }

  function readAll(store) {
    return new Promise((res) => {
      try {
        const tx = idb.transaction(store, 'readonly');
        const r = tx.objectStore(store).getAll();
        r.onsuccess = () => res(r.result || []);
        r.onerror = () => res([]);
      } catch (e) { res([]); }
    });
  }

  function scheduleFlush() {
    if (flushTimer) return;
    flushTimer = setTimeout(flush, 200);
  }

  function flush() {
    flushTimer = null;
    if (memoryOnly || !idb) {
      if (memoryOnly) saveLocalFallback();
      queue.clear(); metaQueue.clear();
      return Promise.resolve();
    }
    if (!queue.size && !metaQueue.size) return Promise.resolve();
    const recs = Array.from(queue.values());
    const metas = Array.from(metaQueue.entries());
    queue = new Map();
    metaQueue = new Map();
    return new Promise((res) => {
      try {
        const tx = idb.transaction(['rec', 'meta'], 'readwrite');
        const rs = tx.objectStore('rec');
        const ms = tx.objectStore('meta');
        for (const r of recs) {
          if (r.__purge) rs.delete(r.id); else rs.put(stripRec(r));
        }
        for (const [k, v] of metas) {
          if (v === undefined) ms.delete(k); else ms.put({ k, v });
        }
        tx.oncomplete = () => { DB.lastSaved = Date.now(); res(); };
        tx.onerror = () => { console.warn('IDB write error', tx.error); res(); };
      } catch (e) {
        console.warn('IDB flush failed', e);
        res();
      }
    });
  }

  function stripRec(r) {
    return { id: r.id, c: r.c, d: r.d, u: r.u, by: r.by, del: r.del || 0, rev: r.rev || 0, dirty: r.dirty ? 1 : 0, df: r.df || [], t0: r.t0 || r.u };
  }

  function saveLocalFallback() {
    try {
      localStorage.setItem('taj_fallback_db', JSON.stringify({ recs: Array.from(map.values()).map(stripRec), meta: Array.from(meta.entries()) }));
    } catch (e) { /* ممتلئ */ }
  }

  function persist(rec) { queue.set(rec.id, rec); scheduleFlush(); }

  const DB = {
    ver,
    lastSaved: 0,
    ready: null,

    async init() {
      idb = await openIDB();
      if (!idb) {
        memoryOnly = true;
        try {
          const raw = JSON.parse(localStorage.getItem('taj_fallback_db') || 'null');
          if (raw) {
            raw.recs.forEach((r) => { map.set(r.id, r); index(r); });
            raw.meta.forEach(([k, v]) => meta.set(k, v));
          }
        } catch (e) { /* تجاهل */ }
      } else {
        const [recs, metas] = await Promise.all([readAll('rec'), readAll('meta')]);
        for (const r of recs) { map.set(r.id, r); index(r); }
        for (const m of metas) meta.set(m.k, m.v);
      }
      ver.__all++;
      ver.__dirty++;
      window.addEventListener('beforeunload', () => { flush(); });
      document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
    },

    flush,
    isPersistent() { return !memoryOnly; },

    getMeta(k, def) { return meta.has(k) ? meta.get(k) : def; },
    setMeta(k, v) { meta.set(k, v); metaQueue.set(k, v); scheduleFlush(); },
    delMeta(k) { meta.delete(k); metaQueue.set(k, undefined); scheduleFlush(); },

    /** سجل غير محذوف */
    get(id) {
      const i = String(id).indexOf(':');
      if (i > 0) void ver[id.slice(0, i)]; // تتبع التغيير لواجهة Vue
      const r = map.get(id);
      return r && !r.del ? r : undefined;
    },
    raw(id) { return map.get(id); },

    /** كل السجلات غير المحذوفة في مجموعة (مع تتبع التغيير لواجهة Vue) */
    list(c) {
      void ver[c];
      const s = byCol.get(c);
      if (!s) return [];
      const out = [];
      for (const id of s) { const r = map.get(id); if (r && !r.del) out.push(r); }
      return out;
    },
    collections() { void ver.__all; return Array.from(byCol.keys()); },
    count() { return map.size; },
    all() { void ver.__all; return Array.from(map.values()); },

    /**
     * حفظ سجل (إنشاء أو استبدال البيانات بالكامل)
     */
    put(c, id, data, by) {
      const now = Date.now();
      let r = map.get(id);
      if (!r) {
        r = { id, c, d: {}, u: now, by, del: 0, rev: 0, dirty: true, df: '*', t0: now };
        map.set(id, r);
        index(r);
        r.d = Object.assign({}, data);
      } else {
        const changed = [];
        const keys = new Set([...Object.keys(r.d || {}), ...Object.keys(data || {})]);
        for (const k of keys) if (JSON.stringify(r.d[k]) !== JSON.stringify(data[k])) changed.push(k);
        if (!changed.length && !r.del) return r;
        if (r.del || r.df === '*') r.df = '*';
        else r.df = Array.from(new Set([...(r.df || []), ...changed]));
        r.d = Object.assign({}, data);
        r.del = 0;
        r.u = Math.max(now, (r.u || 0) + 1);
        r.by = by;
        r.dirty = true;
        delete r.rejected; // تعديل جديد = محاولة رفع جديدة
      }
      persist(r);
      bump(c);
      ver.__dirty++;
      return r;
    },

    patch(id, partial, by) {
      const r = map.get(id);
      if (!r) return null;
      return DB.put(r.c, id, Object.assign({}, r.d, partial), by);
    },

    remove(id, by) {
      const r = map.get(id);
      if (!r || r.del) return;
      r.del = 1;
      r.df = '*';
      r.u = Math.max(Date.now(), (r.u || 0) + 1);
      r.by = by;
      r.dirty = true;
      delete r.rejected;
      persist(r);
      bump(r.c);
      ver.__dirty++;
    },

    /** دمج سجل قادم من الخادم (force: بعد ضغط قاعدة الخادم تتغير أرقام النسخ فنقبل الرقم الجديد) */
    applyRemote(x, force) {
      const local = map.get(x.id);
      if (!local) {
        const r = { id: x.id, c: x.c, d: x.d || {}, u: x.u, by: x.by, del: x.del ? 1 : 0, rev: x.rev, dirty: false, df: [], t0: x.u };
        map.set(r.id, r);
        index(r);
        persist(r);
        bump(r.c);
        return;
      }
      if (!force && (local.rev || 0) >= x.rev) return;
      if (!local.dirty) {
        local.d = x.d || {};
        local.u = x.u;
        local.by = x.by;
        local.del = x.del ? 1 : 0;
        local.rev = x.rev;
        local.c = x.c;
      } else {
        // تعديل محلي لم يرفع بعد: نحتفظ بالحقول المعدلة محلياً ونأخذ الباقي من الخادم
        if (local.df !== '*' && !local.del) {
          const merged = Object.assign({}, x.d || {});
          for (const k of local.df || []) merged[k] = local.d[k];
          local.d = merged;
        }
        local.rev = x.rev;
      }
      persist(local);
      bump(local.c);
    },

    dirtyList() {
      void ver.__dirty;
      const out = [];
      for (const r of map.values()) if (r.dirty) out.push(r);
      return out;
    },
    dirtyCount() {
      void ver.__dirty;
      let n = 0;
      for (const r of map.values()) if (r.dirty) n++;
      return n;
    },
    markClean(id, u, rev) {
      const r = map.get(id);
      if (!r) return;
      if (rev) r.rev = Math.max(r.rev || 0, rev);
      if (r.u === u) { r.dirty = false; r.df = []; }
      persist(r);
      ver.__dirty++;
      ver[r.c] = (ver[r.c] || 0) + 1; // لتحديث علامة «أرسلت ✓» في الواجهة (بدون إعادة حساب كل اللوحات)
    },
    /** رفض الخادم للسجل (صلاحية مثلاً) — يظهر للمستخدم */
    markRejected(id, why) {
      const r = map.get(id);
      if (!r) return;
      r.rejected = why || 'rejected';
      ver[r.c] = (ver[r.c] || 0) + 1;
    },
    /** إعادة محاولة رفع ما رفضه الخادم (بعد تحديث الخادم أو تغيّر الصلاحيات، أو بطلب المستخدم لسجل واحد) */
    clearRejected(id) {
      let n = 0;
      for (const r of id ? [map.get(id)] : map.values()) {
        if (!r || !r.rejected) continue;
        delete r.rejected;
        ver[r.c] = (ver[r.c] || 0) + 1;
        n++;
      }
      return n;
    },
    /** عند ربط الجهاز بخادم جديد: كل البيانات المحلية ترفع، ما عدا المستخدمين (يديرهم الخادم) */
    markAllDirty() {
      for (const [id, r] of Array.from(map.entries())) {
        if (r.c === 'sys.staff') {
          map.delete(id);
          const s = byCol.get(r.c);
          if (s) s.delete(id);
          queue.set(id, { id, __purge: true });
          bump(r.c);
          continue;
        }
        r.dirty = true; r.df = '*'; r.rev = 0; persist(r);
      }
      scheduleFlush();
      ver.__dirty++;
    },

    /** حذف بيانات نطاق معين من هذا الجهاز (مثلاً بيانات المدير من جهاز مشترك) */
    purgeScope(scope) { DB.purgeWhere((r) => r.c.split('.')[0] === scope); },
    /** حذف سجلات من هذا الجهاز فقط (لا يُرسل للخادم). المعلقة للرفع تبقى إلا مع force */
    purgeWhere(fn, force) {
      let n = 0;
      for (const [id, r] of Array.from(map.entries())) {
        if (fn(r) && (force || !r.dirty)) {
          if (r.dirty) ver.__dirty++;
          map.delete(id);
          const s = byCol.get(r.c);
          if (s) s.delete(id);
          queue.set(id, { id, __purge: true });
          bump(r.c);
          n++;
        }
      }
      if (n) scheduleFlush();
      return n;
    },
    /** إزالة السجلات التي لم تعد موجودة على الخادم بعد مزامنة كاملة */
    dropUnseen(seen, scopes) {
      for (const [id, r] of Array.from(map.entries())) {
        if (!seen.has(id) && !r.dirty && r.rev && scopes.includes(r.c.split('.')[0])) {
          map.delete(id);
          const s = byCol.get(r.c);
          if (s) s.delete(id);
          queue.set(id, { id, __purge: true });
          bump(r.c);
        }
      }
      scheduleFlush();
    },
    async clearAll() {
      map.clear(); byCol.clear(); meta.clear();
      if (idb) {
        await new Promise((res) => {
          const tx = idb.transaction(['rec', 'meta'], 'readwrite');
          tx.objectStore('rec').clear();
          tx.objectStore('meta').clear();
          tx.oncomplete = res; tx.onerror = res;
        });
      }
      localStorage.removeItem('taj_fallback_db');
      ver.__all++;
    },

    exportAll() {
      return Array.from(map.values()).map(stripRec);
    },
    /** استيراد سجلات (من نسخة احتياطية أو ملف بيانات أولية) */
    importRecords(list, by) {
      let n = 0;
      for (const x of list) {
        if (!x || !x.id || !x.c) continue;
        const cur = map.get(x.id);
        if (x.del) { if (cur && !cur.del) { DB.remove(x.id, by); n++; } continue; }
        if (cur && !cur.del && JSON.stringify(cur.d) === JSON.stringify(x.d)) continue;
        DB.put(x.c, x.id, x.d || {}, x.by || by);
        n++;
      }
      return n;
    },
  };

  T.db = DB;
})();
