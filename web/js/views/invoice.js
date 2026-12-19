/* فواتير الزبائن: مبيعات محل الأعشاب وجلسات الحجامة — حراري 80/58 ملم، A5، A4 */
(function () {
  'use strict';
  const T = window.T;
  const U = T.U;
  const B = T.barcode;
  const { ref, reactive, computed, watch, onMounted, onBeforeUnmount, nextTick } = Vue;
  const C = T.components;

  // الصفحات التي تُطبع لها فاتورة، وبادئة رقم كل منها
  const KINDS = {
    'herbs.sales': { prefix: 'INV', kind: 'sale' },
    'herbs.cupping': { prefix: 'CUP', kind: 'cupping' },
  };
  const FORMATS = [
    { k: '80', l: 'حراري 80 ملم', d: 'طابعة الكاشير', w: 80, thermal: true },
    { k: '58', l: 'حراري 58 ملم', d: 'طابعة صغيرة', w: 58, thermal: true },
    { k: 'a5', l: 'A5', d: 'نصف ورقة', w: 148, h: 210 },
    { k: 'a4', l: 'A4', d: 'ورقة كاملة', w: 210, h: 297 },
  ];
  const LS = 'taj.invPaper';
  const fmtOf = (k) => FORMATS.find((f) => f.k === String(k)) || FORMATS[3];
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  // ======================== الترقيم ========================
  const supports = (mod) => !!(mod && KINDS[mod.key]);
  const label = (modKey, no) => (no && KINDS[modKey] ? KINDS[modKey].prefix + '-' + String(no).padStart(5, '0') : '');
  /** أكبر رقم فاتورة مستخدم (يشمل المحذوف حتى لا يتكرر رقم مطبوع سابقاً) */
  function maxNo(modKey) {
    let m = 0;
    for (const r of T.db.all()) if (r.c === modKey && r.d && +r.d.no > m) m = +r.d.no;
    return m;
  }
  const nextNo = (modKey) => maxNo(modKey) + 1;
  /** يعطي السجل رقماً عند أول طباعة (مع إبقاء اسم من سجّله كما هو) */
  function ensureNo(mod, rec) {
    const cur = T.db.get(rec.id) || rec;
    if (cur.d && +cur.d.no) return cur;
    const d = Object.assign({}, cur.d, { no: nextNo(mod.key) });
    return T.db.put(mod.key, cur.id, d, cur.by || T.session.user.username);
  }
  /** قراءة رقم فاتورة ممسوح أو مكتوب: INV-00012 */
  function parseCode(code) {
    const m = /^(INV|CUP)-?0*(\d{1,9})$/i.exec(B.clean(code || ''));
    if (!m) return null;
    const modKey = Object.keys(KINDS).find((k) => KINDS[k].prefix === m[1].toUpperCase());
    return { modKey, no: +m[2] };
  }
  function findByCode(code) {
    const x = parseCode(code);
    if (!x || !x.no) return null;
    const list = T.db.list(x.modKey).filter((r) => +r.d.no === x.no);
    return list.sort((a, b) => (b.u || 0) - (a.u || 0))[0] || null;
  }

  // ======================== الشعار للطباعة ========================
  // الشعار الافتراضي على خلفية داكنة: نزيل الخلفية للطباعة على الورق الأبيض،
  // ونصنع نسخة سوداء نظيفة للطابعات الحرارية.
  const logoCache = {};
  const absUrl = (u) => { try { return new URL(u, location.href).href; } catch (e) { return u; } };
  function processLogo(img) {
    const sc = Math.min(1, 360 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const w = Math.max(1, Math.round((img.naturalWidth || 1) * sc));
    const h = Math.max(1, Math.round((img.naturalHeight || 1) * sc));
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);
    const src = ctx.getImageData(0, 0, w, h);
    const px = src.data;
    // لون الخلفية من أطراف الصورة
    const edge = [];
    for (let x = 0; x < w; x++) edge.push(x, (h - 1) * w + x);
    for (let y = 1; y < h - 1; y++) edge.push(y * w, y * w + w - 1);
    let r = 0, g = 0, b = 0, a = 0;
    for (const i of edge) { r += px[i * 4]; g += px[i * 4 + 1]; b += px[i * 4 + 2]; a += px[i * 4 + 3]; }
    const n = edge.length;
    r /= n; g /= n; b /= n; a /= n;
    let dev = 0;
    for (const i of edge) dev += Math.abs(px[i * 4] - r) + Math.abs(px[i * 4 + 1] - g) + Math.abs(px[i * 4 + 2] - b);
    dev /= n * 3;
    const lum = (R, G, B2) => (0.2126 * R + 0.7152 * G + 0.0722 * B2) / 255;
    const transparent = a < 128;
    const uniform = !transparent && dev < 22;
    if (!transparent && !uniform) return { color: img.src, mono: img.src, filter: true }; // صورة عادية: كما هي
    const col = ctx.createImageData(w, h);
    const mono = ctx.createImageData(w, h);
    const c = col.data, m = mono.data;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let i = 0; i < w * h; i++) {
      const R = px[i * 4], G = px[i * 4 + 1], B2 = px[i * 4 + 2], A = px[i * 4 + 3] / 255;
      let al;
      if (transparent) al = A;
      else {
        const d = Math.sqrt((R - r) ** 2 + (G - g) ** 2 + (B2 - b) ** 2);
        al = Math.max(0, Math.min(1, (d - 20) / 60)) * A;
      }
      if (al <= 0.04) continue;
      // نسخة ملونة: نغمق الألوان الفاتحة حتى تُقرأ على الورق الأبيض
      const L = lum(R, G, B2);
      const k = L > 0.58 ? 0.58 / L : 1;
      c[i * 4] = R * k; c[i * 4 + 1] = G * k; c[i * 4 + 2] = B2 * k; c[i * 4 + 3] = al * 255;
      // نسخة أبيض/أسود حادة
      const ink = transparent ? (L < 0.72 ? 1 : 0) : 1;
      m[i * 4] = m[i * 4 + 1] = m[i * 4 + 2] = 0;
      m[i * 4 + 3] = ink ? Math.min(255, al * 1.7 * 255) : 0;
      if (al > 0.25) {
        const x = i % w, y = (i / w) | 0;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
    if (x1 < 0) return { color: img.src, mono: img.src, filter: true };
    const cw = x1 - x0 + 5, ch = y1 - y0 + 5;
    const out = (data) => {
      const t = document.createElement('canvas');
      t.width = w; t.height = h;
      t.getContext('2d').putImageData(data, 0, 0);
      const o = document.createElement('canvas');
      o.width = cw; o.height = ch;
      o.getContext('2d').drawImage(t, x0 - 2, y0 - 2, cw, ch, 0, 0, cw, ch);
      return o.toDataURL('image/png');
    };
    return { color: out(col), mono: out(mono), filter: false };
  }
  function prepareLogo() {
    const g = T.cfgGeneral();
    const src = T.cfg.value.logo;
    if (!src || g.printLogo === false) return Promise.resolve(null);
    if (logoCache[src]) return logoCache[src].p;
    const ent = { v: null, p: null };
    logoCache[src] = ent;
    ent.p = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        try { ent.v = processLogo(img); } catch (e) { ent.v = { color: absUrl(src), mono: absUrl(src), filter: true }; }
        resolve(ent.v);
      };
      img.onerror = () => resolve(null);
      img.src = src;
    });
    return ent.p;
  }
  const logoNow = () => {
    const g = T.cfgGeneral();
    if (g.printLogo === false) return null;
    const e = logoCache[T.cfg.value.logo];
    return e ? e.v : null;
  };

  // ======================== بيانات الفاتورة ========================
  function model(mod, rec, over) {
    const K = KINDS[mod.key];
    const d = Object.assign({}, rec.d, over || {});
    const g = T.cfgGeneral();
    const no = +d.no || nextNo(mod.key);
    const items = [];
    let customer, subtotal, total;
    if (K.kind === 'sale') {
      for (const it of d.items || []) {
        const q = U.toNum(it.qty) || 0, pr = U.toNum(it.price) || 0;
        if (!q && !(it.name || '').trim()) continue;
        items.push({ name: (it.name || '').trim() || 'صنف', qty: q, price: pr, total: U.round(q * pr, 3) });
      }
      subtotal = U.round(U.sum(items, (i) => i.total), 3);
      total = d.amount != null && d.amount !== '' && U.toNum(d.amount) != null ? U.round(U.toNum(d.amount), 3) : subtotal;
      if (!items.length) {
        // بيع مسجل بالمبلغ فقط
        const n = U.toNum(d.qty);
        items.push({ name: 'منتجات متنوعة', en: 'Assorted products', qty: n || 1, price: n && n !== 1 ? null : total, total });
        subtotal = total;
      }
      customer = { name: (d.customer || '').trim(), phone: (d.cphone || '').trim() };
    } else {
      const amt = U.round(U.toNum(d.amount) || 0, 3);
      const cupsF = (mod.fields || []).find((f) => f.key === 'cups');
      const desc = [d.cups ? (cupsF ? cupsF.label : 'عدد الأكواب') + ': ' + U.fmtNum(d.cups) : '', (d.reason || '').trim()].filter(Boolean).join(' • ');
      items.push({ name: 'جلسة حجامة', en: 'Cupping session', desc, qty: 1, price: amt, total: amt });
      subtotal = total = amt;
      customer = { name: (d.patient || '').trim(), phone: (d.phone || '').trim() };
    }
    const diff = U.round(subtotal - total, 3);
    const rate = Math.max(0, +g.invVatRate || 0);
    const vat = rate ? { rate, net: U.round(total / (1 + rate / 100), 3) } : null;
    if (vat) vat.tax = U.round(total - vat.net, 3);
    const ts = +d._ts || rec.u || 0;
    const time = ts && d.date && U.dateKey(new Date(ts)) === d.date ? U.fmtTime(String(new Date(ts).getHours()).padStart(2, '0') + ':' + String(new Date(ts).getMinutes()).padStart(2, '0')) : '';
    const ws = (T.cfg.value.workspaces || []).find((w) => w.key === mod.scope);
    const taxed = !!(vat && (g.invVat || '').trim());
    return {
      kind: K.kind, no, code: label(mod.key, no), numbered: !!+(rec.d && rec.d.no),
      title: taxed ? 'فاتورة ضريبية مبسطة' : K.kind === 'sale' ? 'فاتورة مبيعات' : 'فاتورة خدمة',
      titleEn: taxed ? 'SIMPLIFIED TAX INVOICE' : K.kind === 'sale' ? 'SALES INVOICE' : 'SERVICE INVOICE',
      big: taxed ? 'فاتورة ضريبية' : 'فاتورة', bigEn: taxed ? 'TAX INVOICE' : 'INVOICE',
      date: d.date || U.today(), time,
      cashier: rec.by ? T.auth.staffName(rec.by) : '',
      pay: K.kind === 'sale' ? d.pay || '' : '',
      customer, items, count: K.kind === 'sale' ? U.sum(items, (i) => i.qty || 0) : 0,
      subtotal, discount: diff > 0.0005 ? diff : 0, extra: diff < -0.0005 ? -diff : 0, total, vat,
      branch: ws ? ws.name : '',
    };
  }

  // ======================== تنسيق الأرقام ========================
  const digits = (s) => (T.cfgGeneral().arabicDigits ? String(s).replace(/\d/g, (x) => '٠١٢٣٤٥٦٧٨٩'[x]) : String(s));
  const money = (v) => {
    const g = T.cfgGeneral();
    const dec = g.decimals != null ? +g.decimals : 3;
    return digits(Number(U.round(+v || 0, dec)).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }));
  };
  const qty = (v) => digits(Number(U.round(+v || 0, 3)).toLocaleString('en-US', { maximumFractionDigits: 3 }));
  const cur = () => esc(T.cfgGeneral().currency || 'ر.ع');

  const AR = 'U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0897-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC';
  const LA = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
  function fontsCss() {
    const u = (s, w) => absUrl('fonts/cairo-' + s + '-' + w + '-normal.woff2');
    return [400, 600, 700].map((w) => `@font-face{font-family:Cairo;font-weight:${w};src:url(${u('arabic', w)}) format('woff2');unicode-range:${AR}}@font-face{font-family:Cairo;font-weight:${w};src:url(${u('latin', w)}) format('woff2');unicode-range:${LA}}`).join('\n');
  }
  const hexRgb = (h) => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ''); const n = m ? parseInt(m[1], 16) : 0x5b7f1f; return [n >> 16, (n >> 8) & 255, n & 255]; };
  const mix = (h, to, t) => { const a = hexRgb(h), b = hexRgb(to); return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join(''); };

  // ======================== مستند الفاتورة ========================
  function contacts(g) {
    const out = [];
    if ((g.invPhone || '').trim()) out.push(['هاتف', 'Tel', g.invPhone]);
    if ((g.invAddress || '').trim()) out.push(['العنوان', '', g.invAddress]);
    if ((g.invSocial || '').trim()) out.push(['تابعونا', '', g.invSocial]);
    if ((g.invCR || '').trim()) out.push(['س.ت', 'CR', g.invCR]);
    if ((g.invVat || '').trim()) out.push(['الرقم الضريبي', 'VATIN', g.invVat]);
    return out;
  }
  const isNumLike = (s) => /^[\d\s+\-/().]+$/.test(String(s || ''));

  function html(m, fk, opts) {
    opts = opts || {};
    const F = fmtOf(fk);
    const g = T.cfgGeneral();
    const en = g.invEnglish !== false;
    const E = (t) => (en && t ? `<i class="en">${esc(t)}</i>` : '');
    const logo = logoNow();
    const bc = B.svg(m.code, { text: false, height: 34, stretch: true });
    const css = fontsCss() + '\n' + (F.thermal ? thermalCss(F) : pageCss(F, g)) + (opts.preview ? `\nhtml{zoom:${opts.zoom || 1}}` : '');
    const body = F.thermal ? thermalBody(m, F, g, E, logo, bc) : pageBody(m, F, g, E, logo, bc);
    return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(m.title + ' ' + m.code)}</title><style>${css}</style></head><body>${body}</body></html>`;
  }

  // ---------- حراري ----------
  function thermalCss(F) {
    const w80 = F.w >= 80;
    return `@page{margin:0}
*{box-sizing:border-box;margin:0;padding:0}
html,body{background:#fff;color:#000}
body{font-family:Cairo,Tahoma,Arial,sans-serif;width:${F.w}mm;padding:${w80 ? '4mm 4.5mm 8mm' : '3mm 2.6mm 7mm'};font-size:${w80 ? 12 : 10.4}px;line-height:1.45;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.en{font-style:normal;font-size:.74em;font-weight:600;letter-spacing:.03em;margin-right:.35em;direction:ltr;unicode-bidi:isolate}
.num{direction:ltr;unicode-bidi:isolate;font-variant-numeric:tabular-nums}
.logo{display:block;margin:0 auto 1.6mm;max-width:${w80 ? 34 : 27}mm;max-height:${w80 ? 21 : 17}mm}
.logo.f{filter:grayscale(1) contrast(1.6)}
.org{font-size:1.6em;font-weight:700;text-align:center;line-height:1.2}
.sub{font-size:.86em;text-align:center}
.branch{font-size:.9em;font-weight:700;text-align:center}
.ct{font-size:.8em;text-align:center;line-height:1.5}
.ttl{margin:2.4mm 0 2mm;border-top:3px double #000;border-bottom:3px double #000;padding:1mm 0 .8mm;text-align:center}
.ttl b{display:block;font-size:1.15em;line-height:1.3}
.ttl small{display:block;font-size:.66em;letter-spacing:.3em;font-weight:700}
.meta{width:100%;border-collapse:collapse;font-size:.88em}
.meta td{padding:.15mm 0;vertical-align:top}
.meta td.v{text-align:left;font-weight:700}
.sep{border-top:1px dashed #000;margin:1.8mm 0}
.ih{display:flex;justify-content:space-between;font-size:.8em;font-weight:700;padding-bottom:.6mm;border-bottom:1px solid #000}
.it{padding:1.1mm 0;border-bottom:1px dotted #888}
.it .n{font-weight:700;line-height:1.3}
.it .d{font-size:.8em}
.it .q{display:flex;justify-content:space-between;align-items:baseline;font-size:.92em}
.it .q b{font-size:1.05em}
.tl{display:flex;justify-content:space-between;padding:.25mm 0}
.grand{display:flex;justify-content:space-between;align-items:center;background:#000;color:#fff;padding:1.5mm 2.4mm;margin:1.8mm 0 1.4mm;border-radius:1.2mm;font-weight:700}
.grand .gl{font-size:1.05em}
.grand .gv{font-size:1.45em}
.grand .en{color:#fff}
.bc{text-align:center;margin-top:2.6mm}
.bc svg{width:${w80 ? 52 : 44}mm;height:10mm;display:block;margin:0 auto}
.code{font-size:.8em;letter-spacing:.14em;font-weight:600}
.thanks{text-align:center;font-weight:700;margin-top:2mm;font-size:.98em;line-height:1.4}
.terms{text-align:center;font-size:.76em;margin-top:1mm;white-space:pre-line}
.foot{text-align:center;font-size:.68em;margin-top:2mm}
`;
  }
  function thermalBody(m, F, g, E, logo, bc) {
    const ct = contacts(g);
    const ctLines = [];
    const top = ct.filter((c) => ['هاتف', 'العنوان', 'تابعونا'].includes(c[0]));
    const legal = ct.filter((c) => !['هاتف', 'العنوان', 'تابعونا'].includes(c[0]));
    if (top.length) ctLines.push(top.map((c) => (c[0] === 'هاتف' ? 'هاتف: ' : '') + `<span${isNumLike(c[2]) ? ' class="num"' : ''}>${esc(c[2])}</span>`).join(' • '));
    if (legal.length) ctLines.push(legal.map((c) => esc(c[0]) + ': <span class="num">' + esc(c[2]) + '</span>').join(' • '));
    const meta = [
      ['رقم الفاتورة', 'No.', `<span class="num">${esc(m.code)}</span>`],
      ['التاريخ', 'Date', esc(U.dayName(m.date)) + ' ' + `<span class="num">${esc(digits(U.fmtDate(m.date)))}</span>`],
    ];
    if (m.time) meta.push(['الوقت', 'Time', esc(m.time)]);
    if (m.cashier) meta.push([m.kind === 'sale' ? 'الكاشير' : 'الموظف', m.kind === 'sale' ? 'Cashier' : 'Staff', esc(m.cashier)]);
    if (m.customer.name) meta.push([m.kind === 'sale' ? 'الزبون' : 'الاسم', 'Customer', esc(m.customer.name)]);
    if (m.customer.phone) meta.push(['الهاتف', 'Phone', `<span class="num">${esc(m.customer.phone)}</span>`]);
    const items = m.items.map((it) => `<div class="it"><div class="n">${esc(it.name)}</div>${it.desc ? `<div class="d">${esc(it.desc)}</div>` : ''}<div class="q"><span class="num">${qty(it.qty)}${it.price != null ? ' × ' + money(it.price) : ''}</span><b class="num">${money(it.total)}</b></div></div>`).join('');
    const tl = (a, e, v) => `<div class="tl"><span>${a}${E(e)}</span><span class="num">${v}</span></div>`;
    let totals = '';
    if (m.discount || m.extra || m.vat) totals += tl('المجموع', 'Subtotal', money(m.subtotal));
    if (m.discount) totals += tl('الخصم', 'Discount', '−' + money(m.discount));
    if (m.extra) totals += tl('إضافات', 'Adjustment', '+' + money(m.extra));
    if (m.vat) totals += tl('قبل الضريبة', 'Net', money(m.vat.net)) + tl('ضريبة القيمة المضافة ' + digits(m.vat.rate) + '%', 'VAT', money(m.vat.tax));
    let after = '';
    if (m.pay) after += tl('طريقة الدفع', 'Payment', esc(m.pay));
    if (m.kind === 'sale' && m.count) after += tl('عدد المنتجات', 'Items', qty(m.count));
    return `${logo ? `<img class="logo${logo.filter ? ' f' : ''}" src="${esc(logo.mono)}" alt="">` : ''}
<div class="org">${esc(g.orgName || '')}</div>
${g.orgSubtitle ? `<div class="sub">${esc(g.orgSubtitle)}</div>` : ''}
${m.branch ? `<div class="branch">${esc(m.branch)}</div>` : ''}
${ctLines.map((l) => `<div class="ct">${l}</div>`).join('')}
<div class="ttl"><b>${esc(m.title)}</b>${g.invEnglish !== false ? `<small>${esc(m.titleEn)}</small>` : ''}</div>
<table class="meta">${meta.map((r) => `<tr><td>${esc(r[0])}${E(r[1])}</td><td class="v">${r[2]}</td></tr>`).join('')}</table>
<div class="sep"></div>
<div class="ih"><span>${m.kind === 'sale' ? 'الصنف' : 'الخدمة'}${E(m.kind === 'sale' ? 'Item' : 'Service')}</span><span>المبلغ${E('Amount')}</span></div>
${items}
<div style="height:1.2mm"></div>
${totals}
<div class="grand"><span class="gl">الإجمالي${E('TOTAL')}</span><span class="gv"><span class="num">${money(m.total)}</span> ${cur()}</span></div>
${after}
<div class="sep"></div>
<div class="bc">${bc}<div class="code num">${esc(m.code)}</div></div>
${g.invFooter ? `<div class="thanks">${esc(g.invFooter)}</div>` : ''}
${g.invTerms ? `<div class="terms">${esc(g.invTerms)}</div>` : ''}
${g.printFooter ? `<div class="foot">${esc(g.printFooter)}</div>` : ''}`;
  }

  // ---------- A4 / A5 ----------
  function pageCss(F, g) {
    const p = /^#[0-9a-f]{6}$/i.test(g.primary || '') ? g.primary : '#5b7f1f';
    const fs = F.k === 'a4' ? 11.6 : 8.5;
    return `@page{size:${F.k === 'a4' ? 'A4' : 'A5'} portrait;margin:0}
*{box-sizing:border-box;margin:0;padding:0}
html,body{background:#fff}
:root{--p:${p};--pd:${mix(p, '#000000', 0.42)};--g:#b08d57;--gl:#e9dcc3;--ink:#1c2230;--mut:#687080;--line:${mix(p, '#ffffff', 0.84)};--soft:${mix(p, '#ffffff', 0.94)}}
body{font-family:Cairo,Tahoma,Arial,sans-serif;color:var(--ink);-webkit-print-color-adjust:exact;print-color-adjust:exact}
.page{width:${F.w}mm;min-height:${F.h - 1.5}mm;font-size:${fs}px;line-height:1.5;display:flex;flex-direction:column}
.en{font-style:normal;font-size:.8em;color:var(--g);font-weight:600;letter-spacing:.03em;margin-right:.45em;direction:ltr;unicode-bidi:isolate}
.num{direction:ltr;unicode-bidi:isolate;font-variant-numeric:tabular-nums}
.band{height:1.9em;background:linear-gradient(90deg,var(--pd),var(--p));border-bottom:.28em solid var(--g)}
.in{padding:0 ${F.k === 'a4' ? 15 : 10}mm;flex:1;display:flex;flex-direction:column}
header{display:flex;justify-content:space-between;align-items:center;gap:2em;padding:2.3em 0 1.5em;border-bottom:1px solid var(--line)}
.brand{display:flex;align-items:center;gap:1.1em;min-width:0}
.brand img{height:6.6em;max-width:11em;object-fit:contain;flex:none}
.brand img.f{border-radius:.8em}
.org{font-size:2.05em;font-weight:700;color:var(--pd);line-height:1.2}
.sub{color:var(--mut);font-size:1em;line-height:1.4}
.branch{display:inline-block;margin-top:.35em;font-size:.86em;font-weight:700;color:var(--p);background:var(--soft);border:1px solid var(--line);border-radius:2em;padding:.05em .9em}
.doc{text-align:left;flex:none}
.doc .t{font-size:2.7em;font-weight:700;color:var(--p);line-height:1.1}
.doc .e{direction:ltr;font-size:.9em;letter-spacing:.42em;color:var(--g);font-weight:700;margin-top:.25em}
.doc .k{font-size:.95em;color:var(--mut);margin-top:.35em}
.doc .k b{color:var(--ink)}
.row2{display:flex;gap:1.6em;margin:1.5em 0 1.3em;align-items:stretch}
.bill{flex:1;background:var(--soft);border-radius:.8em;padding:.9em 1.2em;border-right:.32em solid var(--p)}
.cap{font-size:.84em;color:var(--mut);font-weight:600;margin-bottom:.2em}
.bill .nm{font-size:1.35em;font-weight:700;line-height:1.35}
.bill .ph{color:var(--ink);margin-top:.1em}
.det{flex:1.2;display:grid;grid-template-columns:1fr 1fr;gap:.25em 1.4em;align-content:center}
.det div{border-bottom:1px dashed var(--line);padding:.3em 0;display:flex;justify-content:space-between;align-items:baseline;gap:.8em}
.det span{color:var(--mut);font-size:.9em;white-space:nowrap}
.det b{font-weight:700;text-align:left}
table.items{width:100%;border-collapse:separate;border-spacing:0}
.items th{background:var(--pd);color:#fff;font-weight:600;font-size:.92em;padding:.6em .8em;text-align:center;line-height:1.3;box-shadow:1px 0 0 var(--pd),-1px 0 0 var(--pd)}
.items th:first-child{border-radius:0 .55em .55em 0}
.items th:last-child{border-radius:.55em 0 0 .55em}
.items th .en{display:block;color:var(--gl);margin:0;font-size:.76em;letter-spacing:.06em}
.items td{padding:.72em .8em;border-bottom:1px solid var(--line);text-align:center;vertical-align:middle}
.items .l{text-align:right}
.items tbody tr:nth-child(even) td{background:#fbfcf9}
.items .idx{color:var(--mut);width:2.6em}
.items .nm{font-weight:700}
.items .nm .en{color:var(--mut);font-weight:400}
.items .ds{font-size:.86em;color:var(--mut)}
.items .tot{font-weight:700}
thead{display:table-header-group} tr{page-break-inside:avoid}
.sum{display:flex;justify-content:space-between;gap:2.2em;margin-top:1.5em;align-items:flex-start;page-break-inside:avoid}
.notes{flex:1;min-width:0;padding-top:.3em}
.thanks{font-size:1.18em;font-weight:700;color:var(--p);line-height:1.4}
.terms{color:var(--mut);font-size:.88em;white-space:pre-line;margin-top:.35em}
.bcrow{display:flex;align-items:center;gap:2.2em;margin-top:1.1em}
.bc{display:inline-block;text-align:center}
.bc svg{height:3.4em;width:15em;display:block}
.bc .code{font-size:.8em;letter-spacing:.22em;color:var(--mut);margin-top:.15em}
.totals{width:44%;flex:none}
.totals .r{display:flex;justify-content:space-between;padding:.45em .3em;border-bottom:1px solid var(--line)}
.totals .r span{color:var(--mut)}
.totals .r b{font-weight:700}
.grand{margin-top:.7em;background:linear-gradient(90deg,var(--pd),var(--p));color:#fff;border-radius:.75em;padding:.75em 1.2em;display:flex;justify-content:space-between;align-items:center;gap:1em}
.grand .gl{font-weight:600;font-size:1.05em}
.grand .gl .en{color:var(--gl)}
.grand .gv{font-size:1.75em;font-weight:700;line-height:1.2;white-space:nowrap}
.grand .gv small{font-size:.52em;font-weight:600;margin-inline-start:.3em}
.paid{display:flex;justify-content:space-between;margin-top:.55em;font-size:.92em;color:var(--mut);padding:0 .3em}
.paid b{color:var(--ink)}
.stamp{transform:rotate(-9deg);border:.16em solid var(--p);outline:.08em solid var(--p);outline-offset:.18em;color:var(--p);border-radius:.45em;padding:.2em .9em;text-align:center;opacity:.8;line-height:1.15}
.stamp b{display:block;font-size:1.15em;letter-spacing:.06em}
.stamp i{display:block;font-style:normal;font-size:.72em;letter-spacing:.35em;font-weight:700}
footer{margin-top:auto;padding-top:1.6em}
.fl{height:.14em;background:linear-gradient(90deg,transparent,var(--g),transparent);margin-bottom:.75em}
.fc{display:flex;justify-content:center;flex-wrap:wrap;gap:.35em 1.7em;font-size:.9em}
.fc .k{color:var(--p);font-weight:700}
.fs{text-align:center;color:#9aa1ad;font-size:.76em;margin:.55em 0 0}
.bottom{height:.55em;background:linear-gradient(90deg,var(--pd),var(--p));margin-top:1.1em}
`;
  }
  function pageBody(m, F, g, E, logo, bc) {
    const det = [['رقم الفاتورة', 'Invoice No.', `<span class="num">${esc(m.code)}</span>`], ['التاريخ', 'Date', `<span class="num">${esc(digits(U.fmtDate(m.date)))}</span>`]];
    det.push(['اليوم', 'Day', esc(U.dayName(m.date))]);
    if (m.time) det.push(['الوقت', 'Time', esc(m.time)]);
    if (m.cashier) det.push([m.kind === 'sale' ? 'الكاشير' : 'الموظف', m.kind === 'sale' ? 'Cashier' : 'Staff', esc(m.cashier)]);
    if (m.pay) det.push(['طريقة الدفع', 'Payment', esc(m.pay)]);
    const rows = m.items.map((it, i) => `<tr><td class="idx num">${digits(i + 1)}</td><td class="l"><div class="nm">${esc(it.name)}${it.en && g.invEnglish !== false ? `<i class="en">${esc(it.en)}</i>` : ''}</div>${it.desc ? `<div class="ds">${esc(it.desc)}</div>` : ''}</td><td class="num">${qty(it.qty)}</td><td class="num">${it.price != null ? money(it.price) : '—'}</td><td class="num tot">${money(it.total)}</td></tr>`).join('');
    const r = (a, e, v) => `<div class="r"><span>${a}${E(e)}</span><b class="num">${v}</b></div>`;
    let tot = r('المجموع الفرعي', 'Subtotal', money(m.subtotal));
    if (m.discount) tot += r('الخصم', 'Discount', '−' + money(m.discount));
    if (m.extra) tot += r('إضافات', 'Adjustment', '+' + money(m.extra));
    if (m.vat) tot += r('الإجمالي قبل الضريبة', 'Net', money(m.vat.net)) + r('ضريبة القيمة المضافة ' + digits(m.vat.rate) + '%', 'VAT', money(m.vat.tax));
    const ct = contacts(g);
    const cust = m.customer.name || m.customer.phone;
    return `<div class="page">
<div class="band"></div>
<div class="in">
<header>
  <div class="brand">${logo ? `<img class="${logo.filter ? 'f' : ''}" src="${esc(logo.color)}" alt="">` : ''}<div>
    <div class="org">${esc(g.orgName || '')}</div>
    ${g.orgSubtitle ? `<div class="sub">${esc(g.orgSubtitle)}</div>` : ''}
    ${m.branch ? `<span class="branch">${esc(m.branch)}</span>` : ''}
  </div></div>
  <div class="doc"><div class="t">${esc(m.big)}</div>${g.invEnglish !== false ? `<div class="e">${esc(m.bigEn)}</div>` : ''}<div class="k">${esc(m.title)} • <b class="num">${esc(m.code)}</b></div></div>
</header>
<div class="row2">
  <div class="bill"><div class="cap">${m.kind === 'sale' ? 'فاتورة إلى' : 'اسم المستفيد'}${E(m.kind === 'sale' ? 'Bill To' : 'Client')}</div>
    <div class="nm">${cust ? esc(m.customer.name || '—') : 'زبون نقدي'}${!cust && g.invEnglish !== false ? '<i class="en">Walk-in customer</i>' : ''}</div>
    ${m.customer.phone ? `<div class="ph"><span class="num">${esc(m.customer.phone)}</span></div>` : ''}
  </div>
  <div class="det">${det.map((x) => `<div><span>${esc(x[0])}${E(x[1])}</span><b>${x[2]}</b></div>`).join('')}</div>
</div>
<table class="items">
  <thead><tr><th>#</th><th class="l">${m.kind === 'sale' ? 'الصنف' : 'الخدمة'}${E('Description')}</th><th>الكمية${E('Qty')}</th><th>سعر الوحدة${E('Unit Price')}</th><th>المجموع${E('Amount')}</th></tr></thead>
  <tbody>${rows}</tbody>
</table>
<div class="sum">
  <div class="notes">
    ${g.invFooter ? `<div class="thanks">${esc(g.invFooter)}</div>` : ''}
    ${g.invTerms ? `<div class="terms">${esc(g.invTerms)}</div>` : ''}
    <div class="bcrow"><div class="bc">${bc}<div class="code num">${esc(m.code)}</div></div><div class="stamp"><b>مدفوعة</b>${g.invEnglish !== false ? '<i>PAID</i>' : ''}</div></div>
  </div>
  <div class="totals">
    ${tot}
    <div class="grand"><span class="gl">الإجمالي${E('Total')}</span><span class="gv"><span class="num">${money(m.total)}</span><small>${cur()}</small></span></div>
    ${m.kind === 'sale' && m.count ? `<div class="paid"><span>عدد المنتجات${E('Items')}</span><b class="num">${qty(m.count)}</b></div>` : ''}
  </div>
</div>
<footer>
  <div class="fl"></div>
  ${ct.length ? `<div class="fc">${ct.map((c) => `<span><span class="k">${esc(c[0])}</span> <span${isNumLike(c[2]) ? ' class="num"' : ''}>${esc(c[2])}</span></span>`).join('')}</div>` : ''}
  ${g.printFooter ? `<div class="fs">${esc(g.printFooter)}</div>` : ''}
</footer>
</div>
<div class="bottom"></div>
</div>`;
  }

  // ======================== الطباعة ========================
  /** للورق الحراري: نقيس طول الفاتورة ونضبط طول الصفحة عليه (بدون ورق فارغ زائد) */
  function fitThermal(doc, F) {
    return new Promise((resolve) => {
      const ifr = document.createElement('iframe');
      ifr.style.cssText = 'position:fixed;left:-9999px;top:0;width:' + (F.w + 4) + 'mm;height:600px;border:0;visibility:hidden';
      ifr.tabIndex = -1;
      document.body.appendChild(ifr);
      const d = ifr.contentDocument;
      d.open(); d.write(doc); d.close();
      const done = () => {
        let h = 0;
        try { h = Math.max(d.body.scrollHeight, d.documentElement.scrollHeight); } catch (e) { /* */ }
        ifr.remove();
        const mm = Math.max(50, Math.ceil((h * 25.4) / 96) + 4);
        resolve(h ? doc.replace('</head>', `<style>@page{size:${F.w}mm ${mm}mm;margin:0}</style></head>`) : doc);
      };
      try { void d.body.offsetHeight; } catch (e) { /* */ }
      const fonts = d.fonts ? d.fonts.ready : Promise.resolve();
      const imgs = Array.from(d.images).map((im) => (im.complete ? null : new Promise((r) => { im.onload = im.onerror = r; })));
      Promise.race([Promise.all([fonts, ...imgs]), new Promise((r) => setTimeout(r, 1500))]).then(() => setTimeout(done, 60));
    });
  }
  /** المستند النهائي الجاهز للطباعة */
  async function printable(mod, rec, fk) {
    await prepareLogo();
    const F = fmtOf(fk);
    let doc = html(model(mod, rec), F.k);
    if (F.thermal) doc = await fitThermal(doc, F);
    return doc;
  }
  /** طباعة فاتورة سجل (يُرقَّم السجل أولاً إن لم يكن له رقم) */
  async function print(mod, rec, fk, opts) {
    opts = opts || {};
    rec = ensureNo(mod, rec);
    const doc = await printable(mod, rec, fk);
    const name = 'فاتورة ' + label(mod.key, rec.d.no);
    if (opts.pdf && window.desktop && window.desktop.printHtml) {
      await window.desktop.printHtml(doc, { pdf: true, fileName: name + '.pdf', noMargins: true });
    } else {
      if (opts.pdf) T.toast('اختر «حفظ بتنسيق PDF» من نافذة الطباعة', 'info', 5000);
      T.exporter.printDoc(doc);
    }
    return rec;
  }
  const defaultFormat = () => {
    const s = localStorage.getItem(LS);
    return fmtOf(s || T.cfgGeneral().invPaper || 'a4').k;
  };

  T.invoice = { KINDS, FORMATS, supports, label, nextNo, ensureNo, parseCode, findByCode, model, html, printable, print, prepareLogo, defaultFormat, fmtOf,
    codeOf: (mod, rec) => (rec && rec.d && +rec.d.no ? label(mod.key, +rec.d.no) : '') };

  // ======================== نافذة الفاتورة ========================
  C.InvoicePrint = {
    props: { mod: Object, rec: Object, scanClose: Boolean },
    emits: ['close', 'scan', 'printed'],
    template: `
      <Modal title="🧾 فاتورة الزبون" wide @close="$emit('close')">
        <div class="inv-grid">
          <div class="inv-side">
            <div class="inv-sum">
              <div class="row nowrap"><span class="inv-no num grow">{{ m.code }}</span><span v-if="!m.numbered" class="badge" title="يُحفظ الرقم عند الطباعة">رقم جديد</span></div>
              <div class="muted small">{{ U.dayName(m.date) }} {{ U.fmtDate(m.date) }}<template v-if="m.time"> — {{ m.time }}</template></div>
              <div class="inv-total num">{{ U.fmtMoney(m.total, true) }}</div>
              <div class="muted small">{{ m.kind === 'sale' ? (m.items.length + ' صنف') : 'جلسة حجامة' }}<template v-if="m.customer.name"> • {{ m.customer.name }}</template></div>
            </div>
            <div class="small bold" style="margin:.2rem 0 .4rem">مقاس الورق</div>
            <div class="inv-fmts">
              <button v-for="f in FORMATS" :key="f.k" type="button" class="inv-fmt" :class="{active: fmt===f.k}" @click="fmt=f.k">
                <span class="ic" :class="f.thermal ? 'th' : 'pg'"></span><b>{{ f.l }}</b><span class="muted tiny">{{ f.d }}</span>
              </button>
            </div>
            <template v-if="isSale">
              <div class="small bold" style="margin:.8rem 0 .3rem">👤 بيانات الزبون <span class="muted">(اختياري)</span></div>
              <div class="inv-cust">
                <input class="input" v-model="cust.name" placeholder="اسم الزبون">
                <input class="input num" v-model="cust.phone" inputmode="tel" placeholder="رقم الهاتف">
              </div>
            </template>
            <div v-if="!m.total" class="bc-banner warn" style="margin-top:.7rem">⚠️ لا يوجد مبلغ مسجل {{ isSale ? 'لهذه العملية' : 'لهذه الجلسة' }}</div>
            <p class="hint" style="margin-top:.8rem">في نافذة الطباعة اختر الطابعة، والهوامش <b>بدون</b>، والحجم <b>100%</b>.<template v-if="thermal"> للطابعة الحرارية اختر مقاس الورق {{ F.w }} ملم.</template></p>
            <p v-if="tipContacts" class="hint">💡 أضف هاتف المحل وعنوانه ورسالة الشكر من: الإعدادات ← عام ← فاتورة الزبائن</p>
          </div>
          <div class="inv-prev" ref="box">
            <iframe :srcdoc="doc" title="معاينة الفاتورة" tabindex="-1" :style="frameStyle" @load="fitFrame"></iframe>
          </div>
        </div>
        <template #foot>
          <button ref="printBtn" class="btn primary lg" :disabled="busy" @click="go(false)">🖨️ طباعة الفاتورة</button>
          <button class="btn" :disabled="busy" @click="go(true)">📄 PDF</button>
          <button class="btn" @click="$emit('close')">إغلاق</button>
        </template>
      </Modal>`,
    setup(p, { emit }) {
      const fmt = ref(defaultFormat());
      watch(fmt, (v) => localStorage.setItem(LS, v));
      const F = computed(() => fmtOf(fmt.value));
      const thermal = computed(() => !!F.value.thermal);
      const isSale = computed(() => KINDS[p.mod.key].kind === 'sale');
      const live = computed(() => T.db.get(p.rec.id) || p.rec);
      const cust = reactive({ name: (p.rec.d.customer || ''), phone: (p.rec.d.cphone || '') });
      const shown = reactive({ name: cust.name, phone: cust.phone });
      let ct = null;
      watch(cust, () => { clearTimeout(ct); ct = setTimeout(() => Object.assign(shown, cust), 250); });
      const logoTick = ref(0);
      const over = computed(() => (isSale.value ? { customer: shown.name, cphone: shown.phone } : {}));
      const m = computed(() => { void logoTick.value; return model(p.mod, live.value, over.value); });
      const box = ref(null);
      const boxW = ref(440);
      const MM = 96 / 25.4;
      const zoom = computed(() => {
        const w = F.value.w * MM;
        return Math.max(0.3, Math.min(F.value.thermal ? 1.3 : 0.92, (boxW.value - 28) / w));
      });
      const doc = computed(() => html(m.value, fmt.value, { preview: true, zoom: zoom.value }));
      const frameH = ref(400);
      const frameStyle = computed(() => ({ width: Math.round(F.value.w * MM * zoom.value) + 'px', height: frameH.value + 'px' }));
      const fitFrame = (e) => {
        const f = e.target;
        const measure = () => { try { const d = f.contentDocument; frameH.value = Math.ceil(Math.max(d.documentElement.scrollHeight, d.body.scrollHeight)) + 2; } catch (er) { /* */ } };
        measure();
        try { const d = f.contentDocument; if (d.fonts) d.fonts.ready.then(measure); } catch (er) { /* */ }
        setTimeout(measure, 300);
      };
      const tipContacts = computed(() => T.auth.isAdmin() && !contacts(T.cfgGeneral()).length);
      const printBtn = ref(null);
      const busy = ref(false);
      const saveCustomer = () => {
        let rec = live.value;
        if (!isSale.value) return rec;
        const name = cust.name.trim(), phone = cust.phone.trim();
        if ((rec.d.customer || '') === name && (rec.d.cphone || '') === phone) return rec;
        const d = Object.assign({}, rec.d);
        if (name) d.customer = name; else delete d.customer;
        if (phone) d.cphone = phone; else delete d.cphone;
        return T.db.put(p.mod.key, rec.id, d, rec.by || T.session.user.username);
      };
      const go = async (pdf) => {
        if (busy.value) return;
        busy.value = true;
        try {
          const rec = await print(p.mod, saveCustomer(), fmt.value, { pdf });
          emit('printed', rec.id);
        } catch (e) {
          console.error(e);
          T.toast('تعذرت الطباعة: ' + (e.message || e), 'error');
        } finally {
          busy.value = false;
        }
      };
      let off = null;
      let ro = null;
      onMounted(() => {
        prepareLogo().then(() => logoTick.value++);
        if (box.value) {
          boxW.value = box.value.clientWidth || 440;
          if (window.ResizeObserver) { ro = new ResizeObserver(() => { if (box.value) boxW.value = box.value.clientWidth || boxW.value; }); ro.observe(box.value); }
        }
        nextTick(() => printBtn.value && printBtn.value.focus());
        // مسح منتج جديد أثناء فتح الفاتورة = إغلاقها ومتابعة البيع
        if (p.scanClose) off = B.listen((code) => { emit('close'); emit('scan', code); });
      });
      onBeforeUnmount(() => { if (off) off(); if (ro) ro.disconnect(); clearTimeout(ct); });
      return { FORMATS, fmt, F, thermal, isSale, cust, m, box, doc, frameStyle, fitFrame, tipContacts, printBtn, busy, go, U, T };
    },
  };
})();
