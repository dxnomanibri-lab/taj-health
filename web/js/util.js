/* أدوات عامة مشتركة — تاج الصحة */
(function () {
  'use strict';
  const T = (window.T = window.T || {});

  const DAY_NAMES = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  const MONTH_NAMES = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

  const pad = (n, w = 2) => String(n).padStart(w, '0');

  const U = {
    DAY_NAMES,
    MONTH_NAMES,
    pad,

    uid(prefix) {
      const a = new Uint8Array(9);
      (window.crypto || window.msCrypto).getRandomValues(a);
      const s = Array.from(a, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 14);
      return (prefix ? prefix + '_' : '') + Date.now().toString(36) + s;
    },

    clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); },

    // ---------- التواريخ ----------
    dateKey(d) {
      d = d || new Date();
      return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    },
    today() { return U.dateKey(new Date()); },
    parseDate(s) {
      if (!s) return null;
      const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
      if (!m) return null;
      return new Date(+m[1], +m[2] - 1, +m[3]);
    },
    addDays(s, n) {
      const d = U.parseDate(s);
      d.setDate(d.getDate() + n);
      return U.dateKey(d);
    },
    diffDays(a, b) { // b - a
      return Math.round((U.parseDate(b) - U.parseDate(a)) / 86400000);
    },
    monthKey(s) { return (s || U.today()).slice(0, 7); },
    thisMonth() { return U.today().slice(0, 7); },
    addMonths(ym, n) {
      let [y, m] = ym.split('-').map(Number);
      m += n;
      while (m > 12) { m -= 12; y++; }
      while (m < 1) { m += 12; y--; }
      return y + '-' + pad(m);
    },
    daysInMonth(ym) {
      const [y, m] = ym.split('-').map(Number);
      return new Date(y, m, 0).getDate();
    },
    monthDays(ym) {
      const n = U.daysInMonth(ym);
      const out = [];
      for (let i = 1; i <= n; i++) out.push(ym + '-' + pad(i));
      return out;
    },
    dayName(s) { const d = U.parseDate(s); return d ? DAY_NAMES[d.getDay()] : ''; },
    weekday(s) { const d = U.parseDate(s); return d ? d.getDay() : -1; },
    monthLabel(ym) {
      if (!ym) return '';
      const [y, m] = ym.split('-').map(Number);
      return MONTH_NAMES[m - 1] + ' ' + y;
    },
    quarterOf(s) { return Math.floor((+s.slice(5, 7) - 1) / 3) + 1; },
    fmtDate(s, withDay) {
      if (!s) return '';
      const [y, m, d] = s.split('-');
      const t = +d + '/' + +m + '/' + y;
      return withDay ? U.dayName(s) + ' ' + t : t;
    },
    fmtDateTime(ms) {
      if (!ms) return '';
      const d = new Date(ms);
      return U.fmtDate(U.dateKey(d)) + ' ' + U.fmtTime(pad(d.getHours()) + ':' + pad(d.getMinutes()));
    },
    nowTime() {
      const d = new Date();
      return pad(d.getHours()) + ':' + pad(d.getMinutes());
    },
    relTime(ms) {
      if (!ms) return '—';
      const s = Math.round((Date.now() - ms) / 1000);
      if (s < 10) return 'الآن';
      if (s < 60) return 'قبل ' + s + ' ثانية';
      const m = Math.round(s / 60);
      if (m < 60) return 'قبل ' + m + ' دقيقة';
      const h = Math.round(m / 60);
      if (h < 24) return 'قبل ' + h + ' ساعة';
      return U.fmtDateTime(ms);
    },

    // ---------- الأوقات ----------
    toMin(t) {
      if (!t) return null;
      const m = /^(\d{1,2}):(\d{2})$/.exec(t);
      if (!m) return null;
      return +m[1] * 60 + +m[2];
    },
    fromMin(n) {
      n = ((n % 1440) + 1440) % 1440;
      return pad(Math.floor(n / 60)) + ':' + pad(n % 60);
    },
    /** المدة بين وقتين بالدقائق (يدعم تجاوز منتصف الليل) */
    span(a, b) {
      const x = U.toMin(a), y = U.toMin(b);
      if (x == null || y == null) return 0;
      let d = y - x;
      if (d < 0) d += 1440;
      return d;
    },
    fmtTime(t, h24) {
      if (!t) return '';
      const fmt = h24 != null ? h24 : (T.cfgGeneral && T.cfgGeneral().timeFormat === '24');
      const m = U.toMin(t);
      if (m == null) return t;
      const h = Math.floor(m / 60), mi = m % 60;
      if (fmt) return pad(h) + ':' + pad(mi);
      const h12 = h % 12 === 0 ? 12 : h % 12;
      return h12 + ':' + pad(mi) + (h < 12 ? ' ص' : ' م');
    },
    fmtDuration(min) {
      if (!min) return '0:00';
      const neg = min < 0;
      min = Math.abs(Math.round(min));
      return (neg ? '-' : '') + Math.floor(min / 60) + ':' + pad(min % 60);
    },
    fmtHours(min) {
      if (!min) return '0 ساعة';
      const h = Math.floor(min / 60), m = Math.round(min % 60);
      return h + ' ساعة' + (m ? ' و ' + m + ' دقيقة' : '');
    },
    /**
     * تحويل وقت مكتوب بأي صيغة إلى HH:MM (24 ساعة)
     * hint = {start:'HH:MM', end:'HH:MM'} نافذة الفترة لحسم ص/م عند الغموض
     */
    parseTime(raw, hint) {
      if (raw == null) return null;
      let s = String(raw).trim().toLowerCase();
      if (!s) return null;
      s = U.latinDigits(s).replace(/\s+/g, '');
      let ap = null;
      if (/(pm|م|مساء)$/.test(s)) { ap = 'pm'; s = s.replace(/(pm|م|مساء)$/, ''); }
      else if (/(am|ص|صباح)$/.test(s)) { ap = 'am'; s = s.replace(/(am|ص|صباح)$/, ''); }
      s = s.replace(/[.,٫؛;]/g, ':');
      let h, mi;
      let m = /^(\d{1,2}):(\d{1,2})$/.exec(s);
      if (m) { h = +m[1]; mi = +m[2]; }
      else if ((m = /^(\d{1,2})$/.exec(s))) { h = +m[1]; mi = 0; }
      else if ((m = /^(\d{1,2})(\d{2})$/.exec(s))) { h = +m[1]; mi = +m[2]; }
      else return null;
      if (mi > 59 || h > 24) return null;
      if (h === 24) h = 0;
      if (ap === 'pm' && h < 12) h += 12;
      if (ap === 'am' && h === 12) h = 0;
      if (!ap && h >= 1 && h <= 12 && hint && hint.start && hint.end) {
        const a = h % 12, b = (h % 12) + 12;
        const st = U.toMin(hint.start), en = U.toMin(hint.end);
        let center = st + U.span(hint.start, hint.end) / 2;
        const dist = (x) => { const d = Math.abs(((x * 60 + mi) - center) % 1440); return Math.min(d, 1440 - d); };
        h = dist(a) <= dist(b) ? a : b;
      }
      return pad(h) + ':' + pad(mi);
    },

    // ---------- الأرقام ----------
    latinDigits(s) {
      return String(s).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
    },
    toNum(v) {
      if (v === '' || v == null) return null;
      if (typeof v === 'number') return isFinite(v) ? v : null;
      const s = U.latinDigits(String(v)).replace(/[,،\s]/g, '').replace('٫', '.');
      if (s === '' || s === '-' || s === '.') return null;
      const n = Number(s);
      return isFinite(n) ? n : null;
    },
    round(n, d = 3) { const p = Math.pow(10, d); return Math.round((n + Number.EPSILON) * p) / p; },
    fmtNum(v, dec) {
      if (v === '' || v == null || !isFinite(v)) return '';
      const g = T.cfgGeneral ? T.cfgGeneral() : {};
      if (dec == null) dec = 2;
      let s = Number(U.round(v, dec)).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: dec });
      if (g.arabicDigits) s = s.replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
      return s;
    },
    fmtMoney(v, withCur) {
      if (v === '' || v == null || !isFinite(v)) return '';
      const g = T.cfgGeneral ? T.cfgGeneral() : {};
      const dec = g.decimals != null ? g.decimals : 3;
      let s = Number(U.round(v, dec)).toLocaleString('en-US', { minimumFractionDigits: g.fixedDecimals ? dec : 0, maximumFractionDigits: dec });
      if (g.arabicDigits) s = s.replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
      return withCur ? s + ' ' + (g.currency || 'ر.ع') : s;
    },

    // ---------- متفرقات ----------
    debounce(fn, ms) {
      let t;
      const f = function (...a) { clearTimeout(t); t = setTimeout(() => fn.apply(this, a), ms); };
      f.flush = function (...a) { clearTimeout(t); fn.apply(this, a); };
      f.cancel = () => clearTimeout(t);
      return f;
    },
    download(name, data, mime) {
      const blob = data instanceof Blob ? data : new Blob([data], { type: mime || 'application/octet-stream' });
      if (window.desktop && window.desktop.saveFile && !(data instanceof Blob && data.size > 30e6)) {
        blob.arrayBuffer().then((buf) => window.desktop.saveFile(name, new Uint8Array(buf)));
        return;
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    },
    readFile(file, as) {
      return new Promise((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(r.result);
        r.onerror = rej;
        if (as === 'dataurl') r.readAsDataURL(file); else if (as === 'buffer') r.readAsArrayBuffer(file); else r.readAsText(file);
      });
    },
    slug(s) {
      return String(s || '').toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30);
    },
    normalizeUser(u) { return U.latinDigits(String(u || '')).trim().toLowerCase(); },
    /** كلمة المرور: لوحة المفاتيح العربية تكتب ١٢٣ بدل 123 — نوحدها */
    normPw(p) { return U.latinDigits(p == null ? '' : String(p)); },
    sortBy(arr, key, dir = 1) {
      return arr.slice().sort((a, b) => {
        const x = typeof key === 'function' ? key(a) : a[key];
        const y = typeof key === 'function' ? key(b) : b[key];
        if (x == null && y == null) return 0;
        if (x == null) return 1;
        if (y == null) return -1;
        return (x < y ? -1 : x > y ? 1 : 0) * dir;
      });
    },
    sum(arr, f) { let s = 0; for (const x of arr) { const v = f ? f(x) : x; if (typeof v === 'number' && isFinite(v)) s += v; } return s; },
    textMatch(hay, needle) {
      if (!needle) return true;
      const n = U.normAr(needle);
      return U.normAr(hay).includes(n);
    },
    normAr(s) {
      return String(s || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[ً-ْ]/g, '').trim();
    },
  };

  // ---------- SHA-256 (تنفيذ JS خالص يعمل في كل البيئات) ----------
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
    0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
    0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
  function sha256Bytes(bytes) {
    const l = bytes.length;
    const withPad = ((l + 9 + 63) >> 6) << 6;
    const buf = new Uint8Array(withPad);
    buf.set(bytes);
    buf[l] = 0x80;
    const bits = l * 8;
    const dv = new DataView(buf.buffer);
    dv.setUint32(withPad - 4, bits >>> 0);
    dv.setUint32(withPad - 8, Math.floor(bits / 0x100000000));
    const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    const W = new Uint32Array(64);
    for (let o = 0; o < withPad; o += 64) {
      for (let i = 0; i < 16; i++) W[i] = dv.getUint32(o + i * 4);
      for (let i = 16; i < 64; i++) {
        const a = W[i - 15], b = W[i - 2];
        const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
        const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
        W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
      }
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        const ch = (e & f) ^ (~e & g);
        const t1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
        const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        const mj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + mj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
    }
    let hex = '';
    for (let i = 0; i < 8; i++) hex += (H[i] >>> 0).toString(16).padStart(8, '0');
    return hex;
  }
  U.sha256 = (str) => sha256Bytes(new TextEncoder().encode(str));
  /** تجزئة كلمة المرور (نفس الخوارزمية في الخادم Code.gs) */
  U.hashPassword = (pw, salt, rounds = 300) => {
    let h = U.sha256(salt + '|' + U.normPw(pw));
    for (let i = 0; i < rounds; i++) h = U.sha256(h + salt);
    return h;
  };

  T.U = U;
})();
