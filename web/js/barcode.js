/* الباركود: توليد أرقام المحل، رسم الرمز (EAN-13 / Code 128)، والتقاط قارئ الباركود */
(function () {
  'use strict';
  const T = window.T;

  const COL = 'herbs.products';
  const PREFIX = '200'; // 200–299 مخصص للاستخدام داخل المحل (لا يتعارض مع باركود المصانع)
  const SEQ_LEN = 9;

  // ---------- تنظيف الأرقام ----------
  const latin = (s) => String(s == null ? '' : s)
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0));
  /** الشكل المحفوظ: بدون مسافات وبالأرقام اللاتينية */
  const clean = (s) => latin(s).replace(/[\s\u200e\u200f\u202a-\u202e]+/g, '').trim();
  /** مفتاح المطابقة: UPC-A (12 رقم) = EAN-13 بصفر في البداية، والحروف بلا تفريق بين الكبيرة والصغيرة */
  const key = (s) => {
    let c = clean(s).toUpperCase();
    if (/^\d{12}$/.test(c)) c = '0' + c;
    return c;
  };

  // ---------- خانة التحقق ----------
  const eanCheck = (body) => {
    // body: 12 رقم لـ EAN-13 أو 7 لـ EAN-8؛ الوزن 3 لأقرب خانة لخانة التحقق
    let s = 0;
    for (let i = 0; i < body.length; i++) s += +body[body.length - 1 - i] * (i % 2 === 0 ? 3 : 1);
    return String((10 - (s % 10)) % 10);
  };
  const validEan = (c) => /^(\d{8}|\d{12}|\d{13})$/.test(c) && eanCheck(c.slice(0, -1)) === c.slice(-1);

  /** فحص الرمز قبل الحفظ: يعيد رسالة الخطأ أو '' */
  function problem(code) {
    const c = clean(code);
    if (!c) return '';
    if (c.length > 32) return 'الباركود طويل جداً';
    if (!/^[\x21-\x7e]+$/.test(c)) return 'الباركود يجب أن يكون أرقاماً أو حروفاً إنجليزية فقط';
    if (/^\d{8}$|^\d{12,13}$/.test(c) && !validEan(c)) return 'رقم الباركود غير صحيح (خانة التحقق الأخيرة لا تطابق) — تأكد من الرقم أو امسحه بالجهاز';
    return '';
  }

  // ---------- أرقام المحل المتسلسلة ----------
  const isStore = (c) => /^\d{13}$/.test(c) && c.startsWith(PREFIX);
  const make = (n) => { const body = PREFIX + String(n).padStart(SEQ_LEN, '0'); return body + eanCheck(body); };
  const seqOf = (c) => (isStore(c) && validEan(c) ? +c.slice(PREFIX.length, 12) : 0);
  /** أكبر رقم مستخدم (يشمل المنتجات المحذوفة حتى لا يتكرر رقم قديم مطبوع على ملصق) */
  function maxSeq() {
    let m = 0;
    for (const r of T.db.all()) if (r.c === COL && r.d && r.d.barcode) m = Math.max(m, seqOf(clean(r.d.barcode)));
    return m;
  }
  /** الرقم التالي؛ skip: أرقام محجوزة في نفس العملية */
  function next(skip) {
    let n = maxSeq() + 1;
    const taken = new Set((skip || []).map(key));
    while (taken.has(make(n)) || find(make(n))) n++;
    return make(n);
  }

  // ---------- البحث ----------
  function find(code, exceptId) {
    const k = key(code);
    if (!k) return null;
    for (const r of T.db.list(COL)) if (r.id !== exceptId && r.d.barcode && key(r.d.barcode) === k) return r;
    return null;
  }
  /** مجموعات الباركود المكرر بين المنتجات */
  function duplicates() {
    const m = new Map();
    for (const r of T.db.list(COL)) {
      if (!r.d.barcode) continue;
      const k = key(r.d.barcode);
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(r);
    }
    return Array.from(m.values()).filter((g) => g.length > 1)
      .map((g) => g.sort((a, b) => (a.d._ts || a.u || 0) - (b.d._ts || b.u || 0) || (a.id < b.id ? -1 : 1)));
  }

  // ---------- الرسم ----------
  const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
  const G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
  const R = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100'];
  const PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

  function ean13Modules(c) {
    const par = PARITY[+c[0]];
    let s = '101';
    for (let i = 1; i <= 6; i++) s += (par[i - 1] === 'L' ? L : G)[+c[i]];
    s += '01010';
    for (let i = 7; i <= 12; i++) s += R[+c[i]];
    return s + '101';
  }
  function ean8Modules(c) {
    let s = '101';
    for (let i = 0; i < 4; i++) s += L[+c[i]];
    s += '01010';
    for (let i = 4; i < 8; i++) s += R[+c[i]];
    return s + '101';
  }

  const C128 = ['212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213', '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132', '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211', '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313', '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331', '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111', '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214', '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111', '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141', '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141', '114131', '311141', '411131', '211412', '211214', '211232', '2331112'];
  function code128Modules(c) {
    let vals;
    if (/^\d+$/.test(c) && c.length % 2 === 0 && c.length >= 4) {
      vals = [105];
      for (let i = 0; i < c.length; i += 2) vals.push(+c.substr(i, 2));
    } else {
      vals = [104];
      for (const ch of c) vals.push(ch.charCodeAt(0) - 32);
    }
    let sum = vals[0];
    for (let i = 1; i < vals.length; i++) sum += vals[i] * i;
    vals.push(sum % 103, 106);
    let s = '';
    for (const v of vals) {
      const w = C128[v];
      for (let i = 0; i < w.length; i++) s += (i % 2 === 0 ? '1' : '0').repeat(+w[i]);
    }
    return s;
  }

  /** نوع الرمز المناسب */
  function kind(code) {
    const c = clean(code);
    if (/^\d{13}$/.test(c) && validEan(c)) return 'ean13';
    if (/^\d{12}$/.test(c) && validEan(c)) return 'upca';
    if (/^\d{8}$/.test(c) && validEan(c)) return 'ean8';
    return /^[\x20-\x7e]+$/.test(c) ? 'code128' : null;
  }

  const bars = (mods, x0, y, h, guards, gh) => {
    let out = '';
    for (let i = 0; i < mods.length;) {
      if (mods[i] !== '1') { i++; continue; }
      let j = i;
      while (j < mods.length && mods[j] === '1') j++;
      const tall = guards && guards(i);
      out += `<rect x="${x0 + i}" y="${y}" width="${j - i}" height="${tall ? h + gh : h}"/>`;
      i = j;
    }
    return out;
  };
  const txt = (x, y, s, size, anchor) => `<text x="${x}" y="${y}" font-size="${size}" text-anchor="${anchor || 'middle'}">${s}</text>`;

  /**
   * رسم SVG للرمز. opts.height: ارتفاع الأعمدة بالوحدات (الوحدة = عرض أنحف خط)، opts.text: إظهار الأرقام
   * يعيد نصاً فارغاً إذا تعذر الرسم.
   */
  function svg(code, opts) {
    opts = opts || {};
    let c = clean(code);
    let k = kind(c);
    if (!k) return '';
    if (k === 'upca') { c = '0' + c; k = 'ean13'; }
    const showText = opts.text !== false;
    const h = opts.height || 56;
    const fs = 9;
    const style = 'direction:ltr;unicode-bidi:isolate;font-family:Arial,Helvetica,sans-serif;font-weight:400';
    let w, body;
    if (k === 'ean13') {
      const m = ean13Modules(c);
      const q = 11;
      w = q + 95 + 7;
      const g = (i) => i < 3 || (i >= 45 && i < 50) || i >= 92;
      body = bars(m, q, 0, h, showText ? g : null, 6);
      if (showText) {
        const y = h + fs + 0.5;
        body += txt(q - 2, y, c[0], fs, 'end');
        for (let i = 0; i < 6; i++) body += txt(q + 3 + i * 7 + 3.5, y, c[1 + i], fs);
        for (let i = 0; i < 6; i++) body += txt(q + 50 + i * 7 + 3.5, y, c[7 + i], fs);
      }
    } else if (k === 'ean8') {
      const m = ean8Modules(c);
      const q = 7;
      w = q + 67 + 7;
      const g = (i) => i < 3 || (i >= 31 && i < 36) || i >= 64;
      body = bars(m, q, 0, h, showText ? g : null, 6);
      if (showText) {
        const y = h + fs + 0.5;
        for (let i = 0; i < 4; i++) body += txt(q + 3 + i * 7 + 3.5, y, c[i], fs);
        for (let i = 0; i < 4; i++) body += txt(q + 36 + i * 7 + 3.5, y, c[4 + i], fs);
      }
    } else {
      const m = code128Modules(c);
      const q = 10;
      w = q * 2 + m.length;
      body = bars(m, q, 0, h, null, 0);
      if (showText) body += txt(w / 2, h + fs + 1.5, c.replace(/&/g, '&amp;').replace(/</g, '&lt;'), fs);
    }
    const H = h + (showText ? fs + 4 : 0);
    const size = opts.width ? ` width="${opts.width}"` : '';
    const hh = opts.heightAttr ? ` height="${opts.heightAttr}"` : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" class="barcode-svg" viewBox="0 0 ${w} ${H}"${size}${hh} preserveAspectRatio="${opts.stretch ? 'none' : 'xMidYMid meet'}" shape-rendering="crispEdges" style="${style}" role="img" aria-label="${c.replace(/"/g, '')}"><rect width="${w}" height="${H}" fill="#fff"/><g fill="#000">${body}</g></svg>`;
  }

  /** عرض الرقم مقسماً لسهولة القراءة */
  function pretty(code) {
    const c = clean(code);
    if (/^\d{13}$/.test(c)) return c[0] + ' ' + c.slice(1, 7) + ' ' + c.slice(7);
    return c;
  }

  // ---------- صوت التأكيد ----------
  let actx = null;
  const soundOn = () => localStorage.getItem('taj.scanSound') !== '0';
  function beep(ok) {
    if (!soundOn()) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      const tones = ok === false ? [[220, 0, 0.14], [180, 0.17, 0.2]] : [[1800, 0, 0.07]];
      for (const [f, at, dur] of tones) {
        const o = actx.createOscillator();
        const g = actx.createGain();
        o.type = ok === false ? 'square' : 'sine';
        o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, actx.currentTime + at);
        g.gain.exponentialRampToValueAtTime(0.25, actx.currentTime + at + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + at + dur);
        o.connect(g); g.connect(actx.destination);
        o.start(actx.currentTime + at); o.stop(actx.currentTime + at + dur + 0.02);
      }
    } catch (e) { /* لا صوت */ }
  }

  // ---------- التقاط قارئ الباركود ----------
  // القارئ يعمل كلوحة مفاتيح سريعة جداً تنتهي غالباً بـ Enter. نقرأ e.code (مكان الزر) لا e.key
  // حتى يعمل القارئ ولو كانت لغة لوحة المفاتيح عربية.
  const listeners = [];
  const MAX_GAP = 100; // أقصى زمن بين حرفين داخل نفس المسح (ملّي ثانية)
  const MAX_AVG = 45; // متوسط السرعة المطلوب لاعتبار الإدخال مسحاً لا كتابة يدوية
  const MIN_LEN = 4;
  let buf = [];
  let start = null; // الحقل وقيمته قبل بداية المسح (لإرجاعه كما كان)
  let idleTimer = null;

  const charOf = (e) => {
    const code = e.code || '';
    let m = /^Digit(\d)$/.exec(code) || /^Numpad(\d)$/.exec(code);
    if (m) return e.shiftKey && /^Digit/.test(code) ? null : m[1];
    m = /^Key([A-Z])$/.exec(code);
    if (m) return e.shiftKey ? m[1] : m[1].toLowerCase();
    if (code === 'Minus' || code === 'NumpadSubtract') return '-';
    if (code === 'Period' || code === 'NumpadDecimal') return '.';
    if (code === 'Slash' || code === 'NumpadDivide') return '/';
    if (code === 'Space') return ' ';
    // بدون e.code (بعض الأجهزة الافتراضية): نعتمد على الحرف نفسه
    if (!code && e.key && e.key.length === 1) return latin(e.key);
    return null;
  };
  const isField = (el) => el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
  const fast = (b) => {
    if (b.length < MIN_LEN) return false;
    const span = b[b.length - 1].t - b[0].t;
    return span / (b.length - 1) <= MAX_AVG;
  };
  const canEdit = (el) => isField(el) && !el.isContentEditable && typeof el.value === 'string';
  const setVal = (el, v, pos) => {
    if (el.value === v) return;
    el.value = v;
    try { if (pos != null) el.setSelectionRange(pos, pos); } catch (e) { /* date/number inputs */ }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  /** إزالة ما كتبه القارئ داخل حقل: نرجع الحقل لقيمته قبل المسح (أو نحذف النص الممسوح إن تغير الحقل أثناء المسح) */
  function undoTyping(el, typed, st) {
    if (!canEdit(el)) return;
    if (st && st.el === el) return setVal(el, st.value, st.sel);
    const v = el.value || '';
    for (const t of [typed, typed.slice(1)]) {
      const i = t ? v.lastIndexOf(t) : -1;
      if (i >= 0) return setVal(el, v.slice(0, i) + v.slice(i + t.length), i);
    }
  }
  function finish(target) {
    clearTimeout(idleTimer);
    const b = buf;
    const st = start;
    buf = [];
    start = null;
    if (!fast(b) || !listeners.length) return false;
    const code = clean(b.map((x) => x.ch).join(''));
    if (code.length < MIN_LEN) return false;
    const top = listeners[listeners.length - 1];
    const typed = b.map((x) => x.typed).join('');
    if (!(top.keepIn && target && top.keepIn(target))) undoTyping(target, typed, st);
    try { top.fn(code, { target }); } catch (e) { console.error(e); }
    return true;
  }
  function onKey(e) {
    if (!listeners.length || e.isComposing) return;
    if (e.key === 'Enter' || e.key === 'Tab' || e.code === 'Enter' || e.code === 'NumpadEnter') {
      if (buf.length && performance.now() - buf[buf.length - 1].t <= MAX_GAP * 2 && finish(e.target)) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
      } else buf = [];
      return;
    }
    if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) { buf = []; return; }
    const ch = charOf(e);
    if (ch == null) { if (!/^(Shift|CapsLock)/.test(e.key || '')) buf = []; return; }
    const now = performance.now();
    if (buf.length && now - buf[buf.length - 1].t > MAX_GAP) buf = [];
    if (!buf.length) {
      const el = e.target;
      start = canEdit(el) ? { el, value: el.value, sel: (() => { try { return el.selectionStart; } catch (x) { return null; } })() } : null;
    }
    buf.push({ ch, t: now, typed: e.key && e.key.length === 1 ? e.key : '' });
    // قارئ بدون Enter في النهاية: ننهي المسح بعد توقف قصير إذا كانت السرعة واضحة جداً
    clearTimeout(idleTimer);
    const target = e.target;
    idleTimer = setTimeout(() => { if (buf.length >= 8 && fast(buf)) finish(target); else buf = []; }, 160);
  }

  /**
   * الاستماع لقارئ الباركود. آخر مستمع مسجّل هو الذي يستلم المسح (مثلاً نافذة منتج فوق شاشة البيع).
   * opts.keepIn(el): الحقول التي يُترك فيها النص الممسوح كما هو
   */
  function listen(fn, opts) {
    const l = Object.assign({ fn }, opts || {});
    listeners.push(l);
    if (listeners.length === 1) window.addEventListener('keydown', onKey, true);
    return () => {
      const i = listeners.indexOf(l);
      if (i >= 0) listeners.splice(i, 1);
      if (!listeners.length) { window.removeEventListener('keydown', onKey, true); buf = []; clearTimeout(idleTimer); }
    };
  }

  T.barcode = { listening: () => listeners.length, PREFIX, clean, key, latin, eanCheck, validEan, problem, isStore, make, seqOf, maxSeq, next, find, duplicates, kind, svg, pretty, beep, soundOn, listen, _modules: { ean13: ean13Modules, code128: code128Modules } };
})();
