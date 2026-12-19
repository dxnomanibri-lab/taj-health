/**
 * اختبار فواتير الزبائن (1.3.2): فاتورة البيع في محل الأعشاب وفاتورة جلسة الحجامة
 * حراري 80/58 ملم، A5، A4 — الترقيم، بيانات الزبون، الخصم، الضريبة، إعادة الطباعة بمسح باركود الفاتورة، الهاتف
 * يعمل على أي خادم (المحاكي أو نسخة من خادم قديم/مختلط) — لا يحتاج تحديث الخادم.
 *   APP=http://localhost:8092/ SRV=http://localhost:8787/exec node tests/e2e-invoice.js
 * اختياري: DECODER=<مجلد فيه @zxing/library و pngjs> لقراءة باركود الفاتورة المطبوعة، SHOTS=<مجلد للصور>
 */
'use strict';
const { chromium, devices } = require('playwright');
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const APP = process.env.APP || 'http://localhost:8092/';
const SRV = process.env.SRV || 'http://localhost:8787/exec';
const SHOTS = process.env.SHOTS || '';
const DECODER = process.env.DECODER || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

const errors = [];
let step = 0;
const ok = (m) => console.log('  ✓ ' + (++step) + '. ' + m);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const api = async (o) => (await fetch(SRV, { method: 'POST', body: JSON.stringify(o) })).json();
const shot = async (pg, n) => { if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, n + '.png') }); };
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const daysAgo = (n) => { const d = new Date(Date.now() - n * 86400000); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

async function device(browser, name, ctxOpts) {
  const ctx = await browser.newContext(Object.assign({ locale: 'ar', viewport: { width: 1366, height: 860 } }, ctxOpts || {}));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(name + ' pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED|Failed to fetch|net::ERR/.test(m.text())) errors.push(name + ' console: ' + m.text()); });
  await page.goto(APP);
  await page.waitForSelector('input[autocomplete=username]');
  return { ctx, page, name };
}
async function login(d, user, pass) {
  await d.page.fill('input[autocomplete=username]', user);
  await d.page.fill('input[type=password]', pass);
  await d.page.click('button[type=submit]');
  await d.page.waitForSelector('.shell', { timeout: 20000 });
  // نلتقط ما يُرسل للطابعة (ونترك الطباعة الحقيقية تعمل)
  await d.page.evaluate(() => {
    window.__printed = [];
    const orig = T.exporter.printDoc;
    T.exporter.printDoc = (h) => { window.__printed.push(h); return orig(h); };
  });
}
const sync = (p) => p.evaluate(async () => {
  const idle = async () => { for (let i = 0; i < 300 && T.sync.running; i++) await new Promise((r) => setTimeout(r, 50)); };
  await idle(); await T.sync.now('test'); await idle();
  return { status: T.sync.status, error: T.sync.error, pending: T.pending.value };
});
const syncOk = async (p, label) => {
  let s;
  for (let i = 0; i < 3; i++) { s = await sync(p); if (s.status === 'ok' && !s.pending) return s; await sleep(400); }
  throw new Error('sync failed (' + label + '): ' + JSON.stringify(s));
};
const go = (p, hash) => p.evaluate((h) => { location.hash = h; }, hash);
async function scan(p, code) { await p.keyboard.type(code, { delay: 6 }); await p.keyboard.press('Enter'); await sleep(250); }
const sales = (p) => p.evaluate(() => T.db.list('herbs.sales').map((r) => ({ id: r.id, no: r.d.no || 0, amount: r.d.amount, customer: r.d.customer || '', cphone: r.d.cphone || '', pay: r.d.pay, by: r.by, items: (r.d.items || []).length })));
/** الضغط على «طباعة» وانتظار وصول المستند للطابعة */
async function printNow(p, fmtLabel) {
  const n = await p.evaluate(() => window.__printed.length);
  if (fmtLabel) { await p.click('.inv-fmt:has(b:text-is("' + fmtLabel + '"))'); await sleep(250); }
  await p.click('.modal .mf button:has-text("طباعة الفاتورة")');
  for (let i = 0; i < 60; i++) { if ((await p.evaluate(() => window.__printed.length)) > n) break; await sleep(100); }
  const html = await p.evaluate(() => window.__printed[window.__printed.length - 1]);
  assert.ok(html && (await p.evaluate(() => window.__printed.length)) > n, 'printed');
  return html;
}
const modalCode = (p) => p.innerText('.inv-sum .inv-no');
const closeModal = async (p) => { await p.click('.modal .mf button:has-text("إغلاق")'); await p.waitForSelector('.inv-prev', { state: 'detached' }); };

(async () => {
  const browser = await chromium.launch();
  try {
    const info = await (await fetch(SRV)).json();
    console.log('server:', info.version);
    let ADMIN = 'BADER';
    let adm = await api({ action: 'login', username: ADMIN, password: '123456' });
    if (!adm.ok) { ADMIN = 'DADER'; adm = await api({ action: 'login', username: ADMIN, password: '123456' }); }
    assert.ok(adm.ok, 'admin api login');
    const r0 = await api({ action: 'users.save', token: adm.token, user: { username: 'herbs1', name: 'موظف الأعشاب', role: 'employee', ws: ['herbs'] }, password: '1111' });
    assert.ok(r0.ok, 'create herbs1 ' + JSON.stringify(r0));
    // بيانات من الإصدارات السابقة: منتجات بباركود، عملية بيع قديمة وجلسة حجامة بدون رقم فاتورة
    const now = Date.now();
    const prods = [['زيت الحبة السوداء', 2.5, 20, '2000000000015'], ['عسل سدر جبلي', 15, 6, '2000000000022'], ['شاي أخضر بالنعناع', 1.2, 30, '2000000000039']];
    const recs = prods.map(([n, pr, q, bc], i) => ({ id: 'herbs.products:inv' + i, c: 'herbs.products', u: now - 5000 + i, d: { name: n, price: pr, qty: q, qtyAt: now - 86400000 * 5, barcode: bc, _ts: now - 90000000 + i } }));
    recs.push({ id: 'herbs.sales:old1', c: 'herbs.sales', u: now - 4000, by: ADMIN, d: { date: daysAgo(2), items: [{ pid: 'herbs.products:inv2', name: 'شاي أخضر بالنعناع', qty: 2, price: 1.2 }], amount: 2.4, pay: 'كاش', _ts: now - 86400000 * 2 } });
    recs.push({ id: 'herbs.cupping:old1', c: 'herbs.cupping', u: now - 3000, d: { date: today(), patient: 'خالد بن سعيد', phone: '92223344', age: 41, residence: 'عبري', reason: 'وقائية', condition: 'السكري', cups: 7, amount: 10, _ts: now - 3600000 } });
    const pr = await api({ action: 'push', token: adm.token, records: recs });
    assert.ok(pr.results.every((x) => x.ok), 'seed push ' + JSON.stringify(pr.results));
    ok('الخادم (' + info.version + '): 3 منتجات + بيع قديم + جلسة حجامة قديمة (بدون أرقام فواتير)');

    // ================= البيع بالباركود ثم «حفظ وفاتورة» =================
    const H = await device(browser, 'herbs-pc');
    await login(H, 'herbs1', '1111');
    await syncOk(H.page, 'herbs first');
    await go(H.page, '#/ws/herbs/m/herbs.sales');
    await H.page.waitForSelector('.scan-input');
    await H.page.click('.page-head');
    await scan(H.page, '2000000000015');
    await scan(H.page, '2000000000015');
    await scan(H.page, '2000000000022');
    await H.page.click('.cust-toggle');
    await H.page.fill('input[placeholder="زبون نقدي"]', 'سالم بن خلفان');
    await H.page.fill('.sale-fields input[inputmode=tel]', '99123456');
    await shot(H.page, '01-pos-customer');
    await H.page.click('button:has-text("حفظ وفاتورة")');
    await H.page.waitForSelector('.inv-prev iframe');
    assert.strictEqual(await modalCode(H.page), 'INV-00001');
    let S = await sales(H.page);
    const s1 = S.find((x) => x.no === 1);
    assert.ok(s1 && s1.customer === 'سالم بن خلفان' && s1.cphone === '99123456' && s1.amount === 20 && s1.by === 'herbs1', JSON.stringify(S));
    ok('«حفظ وفاتورة»: حُفظ البيع برقم INV-00001 مع اسم الزبون وهاتفه وفُتحت الفاتورة');

    await H.page.waitForFunction(() => { const f = document.querySelector('.inv-prev iframe'); return f && f.offsetHeight > 300; });
    const fr = await H.page.evaluate(() => { const f = document.querySelector('.inv-prev iframe'); return { w: f.offsetWidth, h: f.offsetHeight, focus: document.activeElement && document.activeElement.innerText }; });
    assert.ok(/طباعة الفاتورة/.test(fr.focus || ''), 'print button focused: ' + fr.focus);
    let html = await printNow(H.page, 'حراري 80 ملم');
    for (const t of ['@page{size:80mm ', 'INV-00001', 'سالم بن خلفان', '99123456', 'زيت الحبة السوداء', 'عسل سدر جبلي', '20.000', 'الكاشير', 'موظف الأعشاب', 'كاش', 'محل الأعشاب']) assert.ok(html.includes(t), '80mm has ' + t);
    await sleep(500);
    assert.notStrictEqual(await H.page.evaluate(() => document.activeElement && document.activeElement.tagName), 'IFRAME');
    await shot(H.page, '02-invoice-modal-80');
    ok('طباعة حرارية 80 ملم: طول الصفحة مضبوط على الفاتورة، وكل البيانات صحيحة، والتركيز يعود للصفحة');

    // مسح منتج والفاتورة مفتوحة = إغلاقها ومتابعة البيع
    await scan(H.page, '2000000000039');
    await H.page.waitForSelector('.inv-prev', { state: 'detached' });
    assert.strictEqual(await H.page.locator('.cart-item').count(), 1);
    await H.page.click('.cart button:has-text("مسح")');
    ok('مسح منتج والفاتورة مفتوحة: تُغلق الفاتورة ويُضاف المنتج لعملية جديدة');

    // ================= بيع بالمبلغ فقط + بيع بخصم =================
    await H.page.fill('.sale-fields input[inputmode=decimal]', '7.5');
    await H.page.fill('.sale-fields input[inputmode=numeric]', '3');
    await H.page.click('button:has-text("حفظ البيع")');
    await H.page.waitForSelector('.last-sale');
    assert.ok((await H.page.innerText('.last-sale')).includes('INV-00002'));
    await H.page.click('.last-sale button:has-text("طباعة الفاتورة")');
    await H.page.waitForSelector('.inv-prev iframe');
    assert.strictEqual(await modalCode(H.page), 'INV-00002');
    html = await printNow(H.page, 'A4');
    for (const t of ['size:A4 portrait', 'منتجات متنوعة', '7.500', 'زبون نقدي', 'INV-00002']) assert.ok(html.includes(t), 'A4 has ' + t);
    await closeModal(H.page);
    await H.page.click('.page-head');
    await scan(H.page, '2000000000022');
    await H.page.fill('.sale-fields input[inputmode=decimal]', '14');
    await H.page.click('button:has-text("حفظ وفاتورة")');
    await H.page.waitForSelector('.inv-prev iframe');
    assert.strictEqual(await modalCode(H.page), 'INV-00003');
    html = await printNow(H.page, 'A5');
    for (const t of ['size:A5 portrait', 'الخصم', '−1.000', '15.000', '14.000']) assert.ok(html.includes(t), 'A5 has ' + t);
    await closeModal(H.page);
    ok('بيع بالمبلغ فقط (A4: «منتجات متنوعة» × 3) وبيع بخصم (A5: المجموع 15 − خصم 1 = 14)');

    // ================= سجل المبيعات: رقم الفاتورة، البحث، فاتورة عملية قديمة =================
    await H.page.click('.tabs button:has-text("سجل المبيعات")');
    await H.page.waitForSelector('.inv-no-cell');
    const codes = await H.page.$$eval('.inv-no-cell .num', (els) => els.map((e) => e.innerText.trim()));
    for (const c of ['INV-00001', 'INV-00002', 'INV-00003']) assert.ok(codes.includes(c), 'list has ' + c + ' ' + codes);
    await H.page.fill('input[placeholder^="بحث: صنف"]', 'INV-00002');
    assert.strictEqual(await H.page.locator('.inv-no-cell').count(), 1);
    await H.page.fill('input[placeholder^="بحث: صنف"]', 'سالم');
    assert.strictEqual(await H.page.locator('.inv-no-cell').count(), 1);
    await H.page.fill('input[placeholder^="بحث: صنف"]', '');
    ok('سجل المبيعات: عمود رقم الفاتورة + البحث برقم الفاتورة أو اسم الزبون');
    const oldRow = H.page.locator('tbody tr', { has: H.page.locator('.inv-no-cell .num:text-is("")') }).first();
    await oldRow.locator('button[title="طباعة فاتورة الزبون"]').click();
    await H.page.waitForSelector('.inv-prev iframe');
    assert.strictEqual(await modalCode(H.page), 'INV-00004');
    assert.ok(await H.page.isVisible('.inv-sum .badge:has-text("رقم جديد")'));
    html = await printNow(H.page, 'حراري 58 ملم');
    for (const t of ['@page{size:58mm ', 'INV-00004', 'شاي أخضر بالنعناع', '2.400', 'المدير']) assert.ok(html.includes(t), '58mm has ' + t);
    await closeModal(H.page);
    S = await sales(H.page);
    const old = S.find((x) => x.id === 'herbs.sales:old1');
    assert.strictEqual(old.no, 4);
    assert.strictEqual(old.by, ADMIN, 'author kept');
    ok('عملية قديمة بدون رقم: تأخذ INV-00004 عند أول طباعة (حراري 58 ملم) ويبقى اسم من سجّلها');

    await syncOk(H.page, 'herbs after sales');
    let pull = await api({ action: 'pull', token: adm.token, since: {} });
    const srv = pull.records.filter((r) => r.c === 'herbs.sales' && !r.del);
    assert.deepStrictEqual(srv.map((r) => +r.d.no).sort(), [1, 2, 3, 4]);
    const srv1 = srv.find((r) => +r.d.no === 1);
    assert.ok(srv1.d.customer === 'سالم بن خلفان' && srv1.d.cphone === '99123456');
    assert.strictEqual(srv.find((r) => r.id === 'herbs.sales:old1').by, ADMIN);
    ok('الأرقام وبيانات الزبون محفوظة في السحابة (الخادم الحالي بدون أي تحديث)');

    // ================= إعادة الطباعة بمسح باركود الفاتورة + التعديل يحافظ على الرقم =================
    await H.page.click('.tabs button:has-text("بيع جديد")');
    await H.page.waitForSelector('.scan-input');
    await H.page.click('.page-head');
    await scan(H.page, 'INV-00001');
    await H.page.waitForSelector('.inv-prev iframe');
    assert.strictEqual(await modalCode(H.page), 'INV-00001');
    assert.strictEqual(await H.page.locator('.cart-item').count(), 0);
    await H.page.keyboard.press('Escape');
    await H.page.waitForSelector('.inv-prev', { state: 'detached' });
    ok('مسح باركود فاتورة مطبوعة (INV-00001) يفتحها لإعادة الطباعة');
    await H.page.click('.tabs button:has-text("سجل المبيعات")');
    await H.page.click('tbody tr:has(.inv-no-cell .num:text-is("INV-00001")) td.l');
    await H.page.waitForSelector('button:has-text("فاتورة هذه العملية INV-00001")');
    await H.page.click('.cart .chip:has-text("فيزا")');
    await H.page.click('button:has-text("حفظ التعديل")');
    await sleep(200);
    S = await sales(H.page);
    const e1 = S.find((x) => x.id === s1.id);
    assert.ok(e1.no === 1 && e1.pay === 'فيزا' && e1.customer === 'سالم بن خلفان', JSON.stringify(e1));
    ok('تعديل العملية يحافظ على رقم الفاتورة وبيانات الزبون');

    // ================= فاتورة الحجامة =================
    await go(H.page, '#/ws/herbs/m/herbs.cupping');
    await H.page.waitForSelector('.grid.sheet');
    await H.page.click('.grid.sheet tbody tr button[title^="طباعة فاتورة"]');
    await H.page.waitForSelector('.inv-prev iframe');
    assert.strictEqual(await modalCode(H.page), 'CUP-00001');
    await shot(H.page, '03-cupping-invoice');
    html = await printNow(H.page, 'A5');
    for (const t of ['CUP-00001', 'جلسة حجامة', 'خالد بن سعيد', '92223344', 'عدد الأكواب: 7', 'وقائية', '10.000', 'فاتورة خدمة']) assert.ok(html.includes(t), 'cupping has ' + t);
    assert.ok(!html.includes('السكري'), 'no medical condition on invoice');
    await closeModal(H.page);
    const cup = await H.page.evaluate(() => T.db.get('herbs.cupping:old1').d);
    assert.strictEqual(cup.no, 1);
    assert.strictEqual(cup.condition, 'السكري');
    await H.page.fill('.toolbar input[placeholder="بحث…"]', 'CUP-00001');
    assert.strictEqual(await H.page.locator('.grid.sheet tbody tr:not(.new-row)').count(), 1);
    await H.page.fill('.toolbar input[placeholder="بحث…"]', '');
    ok('جدول الحجامة: زر 🧾 في كل سطر → فاتورة CUP-00001 (بدون الحالة المرضية) + البحث برقمها');

    // ================= إعدادات الفاتورة من المدير (هاتف، عنوان، ضريبة) =================
    const M = await device(browser, 'manager');
    await login(M, ADMIN, '123456');
    await syncOk(M.page, 'manager first');
    await go(M.page, '#/ws/mgr/p/page.settings?tab=general');
    await M.page.waitForSelector('h3:has-text("فاتورة الزبائن")');
    const fld = (l) => M.page.locator('.card:has(h3:has-text("فاتورة الزبائن")) label.field', { hasText: l }).locator('input, textarea, select').first();
    await fld('هاتف المحل').fill('99887766');
    await fld('العنوان').fill('عبري — السوق القديم');
    await fld('الرقم الضريبي').fill('OM1100123456');
    await fld('نسبة ضريبة').fill('5');
    await fld('ملاحظة أسفل الفاتورة').fill('الاستبدال خلال 7 أيام مع الفاتورة');
    await M.page.click('button:has-text("حفظ الإعدادات")');
    await syncOk(M.page, 'manager settings');
    await syncOk(H.page, 'herbs settings');
    const inv1 = await H.page.evaluate(async () => T.invoice.printable(T.cfg.value.modules['herbs.sales'], T.db.list('herbs.sales').find((r) => r.d.no === 1), 'a4'));
    for (const t of ['فاتورة ضريبية مبسطة', 'TAX INVOICE', '99887766', 'عبري — السوق القديم', 'OM1100123456', 'ضريبة القيمة المضافة 5%', '19.048', '0.952', 'الاستبدال خلال 7 أيام']) assert.ok(inv1.includes(t), 'settings: ' + t);
    ok('إعدادات «فاتورة الزبائن» من المدير تصل للمحل: الهاتف والعنوان والرقم الضريبي وتفصيل الضريبة 5%');

    // ================= المقاسات كملف PDF حقيقي (صفحة واحدة بالمقاس الصحيح) =================
    const pp = await browser.newPage();
    const pdfInfo = async (doc) => {
      await pp.goto(APP); await pp.setContent(doc, { waitUntil: 'load' }); await pp.evaluate(() => document.fonts.ready);
      const buf = (await pp.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1');
      const pages = (buf.match(/\/Type\s*\/Page\b(?!s)/g) || []).length;
      const mb = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(buf);
      return { pages, w: mb ? +mb[1] : 0, h: mb ? +mb[2] : 0 };
    };
    const docs = await H.page.evaluate(async () => {
      const mod = T.cfg.value.modules['herbs.sales'];
      const rec = T.db.list('herbs.sales').find((r) => r.d.no === 1);
      const o = {};
      for (const f of ['a4', 'a5', '80', '58']) o[f] = await T.invoice.printable(mod, rec, f);
      return o;
    });
    const mm = (pt) => Math.round((pt / 72) * 25.4);
    const p4 = await pdfInfo(docs.a4), p5 = await pdfInfo(docs.a5), p80 = await pdfInfo(docs['80']), p58 = await pdfInfo(docs['58']);
    assert.ok(p4.pages === 1 && mm(p4.w) === 210 && mm(p4.h) === 297, 'A4 ' + JSON.stringify(p4));
    assert.ok(p5.pages === 1 && mm(p5.w) === 148 && mm(p5.h) === 210, 'A5 ' + JSON.stringify(p5));
    assert.ok(p80.pages === 1 && mm(p80.w) === 80 && mm(p80.h) > 100 && mm(p80.h) < 260, '80 ' + JSON.stringify(p80));
    assert.ok(p58.pages === 1 && mm(p58.w) === 58 && mm(p58.h) > 100, '58 ' + JSON.stringify(p58));
    ok('PDF فعلي: A4 و A5 صفحة واحدة بالمقاس الصحيح، والحراري ' + mm(p80.w) + '×' + mm(p80.h) + ' و ' + mm(p58.w) + '×' + mm(p58.h) + ' ملم صفحة واحدة بدون ورق زائد');

    if (DECODER) {
      const { PNG } = require(path.join(DECODER, 'node_modules/pngjs'));
      const Z = require(path.join(DECODER, 'node_modules/@zxing/library'));
      const decode = (buf) => {
        const png = PNG.sync.read(buf);
        const lum = new Uint8ClampedArray(png.width * png.height);
        for (let i = 0; i < lum.length; i++) lum[i] = (png.data[i * 4] * 0.299 + png.data[i * 4 + 1] * 0.587 + png.data[i * 4 + 2] * 0.114) | 0;
        const r = new Z.MultiFormatReader();
        r.setHints(new Map([[Z.DecodeHintType.TRY_HARDER, true]]));
        return r.decode(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.RGBLuminanceSource(lum, png.width, png.height)))).getText();
      };
      const dp = await browser.newPage({ deviceScaleFactor: 3 });
      const seen = [];
      for (const f of ['a4', 'a5', '80', '58']) {
        await dp.goto(APP); await dp.setContent(docs[f], { waitUntil: 'load' }); await dp.evaluate(() => document.fonts.ready);
        seen.push(decode(await (await dp.$('.bc svg')).screenshot()));
        if (SHOTS) await dp.screenshot({ path: path.join(SHOTS, '05-doc-' + f + '.png'), fullPage: true });
      }
      await dp.close();
      assert.deepStrictEqual(seen, ['INV-00001', 'INV-00001', 'INV-00001', 'INV-00001']);
      ok('قراءة باركود الفاتورة المطبوعة بقارئ برمجي في المقاسات الأربعة: INV-00001');
    }
    await pp.close();

    // ================= الهاتف =================
    const P = await device(browser, 'phone', devices['iPhone 13']);
    await login(P, 'herbs1', '1111');
    await syncOk(P.page, 'phone first');
    await go(P.page, '#/ws/herbs/m/herbs.cupping');
    await P.page.waitForSelector('.rec-card');
    await P.page.click('.rec-card button[title="طباعة فاتورة"]');
    await P.page.waitForSelector('.inv-prev iframe');
    assert.strictEqual(await modalCode(P.page), 'CUP-00001');
    await sleep(600);
    await shot(P.page, '06-phone-cupping-invoice');
    html = await printNow(P.page, 'A4');
    assert.ok(html.includes('CUP-00001') && html.includes('99887766'));
    await closeModal(P.page);
    await go(P.page, '#/ws/herbs/m/herbs.sales');
    await P.page.waitForSelector('.pos');
    await P.page.click('.prod:has-text("شاي أخضر")');
    await P.page.click('button:has-text("حفظ وفاتورة")');
    await P.page.waitForSelector('.inv-prev iframe');
    assert.strictEqual(await modalCode(P.page), 'INV-00005');
    await sleep(600);
    await shot(P.page, '07-phone-sale-invoice');
    await closeModal(P.page);
    await syncOk(P.page, 'phone after');
    await syncOk(H.page, 'herbs after phone');
    S = await sales(H.page);
    assert.deepStrictEqual(S.map((x) => x.no).sort((a, b) => a - b), [1, 2, 3, 4, 5]);
    ok('الهاتف: فاتورة الحجامة من البطاقة، وبيع جديد برقم INV-00005 يصل لجهاز المحل (تسلسل واحد بين الأجهزة)');

    assert.deepStrictEqual(errors, []);
    ok('بدون أخطاء في أي جهاز');
    console.log('\n✓ اختبار الفواتير اكتمل بنجاح (' + step + ' خطوة)');
  } catch (e) {
    console.error('\n✗ فشل:', e.message, '\n', e.stack.split('\n').slice(1, 4).join('\n'), errors);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
