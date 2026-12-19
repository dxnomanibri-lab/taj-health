/**
 * اختبار الباركود الشامل (1.3): المنتجات والباركود التلقائي، الطباعة، البيع بقارئ الباركود، المزامنة، العمل بدون إنترنت
 * يعمل على أي خادم (المحاكي أو نسخة من خادم قديم/مختلط) — لا يحتاج تحديث الخادم.
 *   APP=http://localhost:8092/ SRV=http://localhost:8787/exec node tests/e2e-barcode.js
 * اختياري: DECODER=<مجلد فيه @zxing/library و pngjs> لقراءة الملصق المطبوع فعلياً، SHOTS=<مجلد للصور>
 */
'use strict';
const { chromium, devices } = require('playwright');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const APP = process.env.APP || 'http://localhost:8092/';
const SRV = process.env.SRV || 'http://localhost:8787/exec';
const SHOTS = process.env.SHOTS || '';
const DECODER = process.env.DECODER || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'taj-bc-'));

const errors = [];
let step = 0;
const ok = (m) => console.log('  ✓ ' + (++step) + '. ' + m);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const api = async (o) => (await fetch(SRV, { method: 'POST', body: JSON.stringify(o) })).json();
const shot = async (pg, n) => { if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, n + '.png') }); };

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
/** قارئ باركود حقيقي (لوحة مفاتيح سريعة جداً + Enter) */
async function scan(p, code) { await p.keyboard.type(code, { delay: 6 }); await p.keyboard.press('Enter'); await sleep(250); }
/** قارئ باركود ولوحة المفاتيح عربية: e.key حروف عربية/أرقام هندية لكن e.code = مكان الزر */
async function scanArabicLayout(p, code) {
  await p.evaluate(async (code) => {
    const ar = '٠١٢٣٤٥٦٧٨٩';
    const t = document.activeElement || document.body;
    for (const ch of code) {
      t.dispatchEvent(new KeyboardEvent('keydown', { key: ar[+ch], code: 'Digit' + ch, bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 4));
    }
    t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }));
  }, code);
  await sleep(250);
}
const cart = (p) => p.evaluate(() => Array.from(document.querySelectorAll('.cart-item')).map((e) => ({ name: e.querySelector('.bold') ? e.querySelector('.bold').innerText : '', qty: +e.querySelector('.qty input').value })));
const products = (p) => p.evaluate(() => T.db.list('herbs.products').map((r) => ({ id: r.id, name: r.d.name, code: r.d.barcode || '', ts: r.d._ts || 0, stock: T.stock.current(r) })));

(async () => {
  const browser = await chromium.launch();
  try {
    const info = await (await fetch(SRV)).json();
    console.log('server:', info.version);
    let adm = await api({ action: 'login', username: 'BADER', password: '123456' });
    if (!adm.ok) adm = await api({ action: 'login', username: 'DADER', password: '123456' });
    assert.ok(adm.ok, 'admin api login');
    for (const [u, n, p] of [['herbs1', 'موظف الأعشاب', '1111'], ['herbs2', 'موظف ثاني', '2222']]) {
      const r = await api({ action: 'users.save', token: adm.token, user: { username: u, name: n, role: 'employee', ws: ['herbs'] }, password: p });
      assert.ok(r.ok, 'create ' + u + ' ' + JSON.stringify(r));
    }
    // بيانات موجودة من قبل: منتجات بدون باركود + تخصيص قديم لصفحة المنتجات (بدون خانة باركود وبالاسم القديم)
    const now = Date.now();
    const old = [['زيت الحبة السوداء', 'زيوت', 2.5, 12], ['عسل سدر', 'عسل', 15, 4], ['شاي أخضر', 'شاي ومشروبات', 1.2, 30], ['زيت الزيتون', 'زيوت', 3, 9]];
    const recs = old.map(([n, c, pr, q], i) => ({ id: 'herbs.products:seed' + i, c: 'herbs.products', d: { name: n, category: c, price: pr, qty: q, qtyAt: now - 86400000, _ts: now - 90000000 + i }, u: now - 1000 + i }));
    recs.push({ id: 'sys.modules:herbs.products', c: 'sys.modules', u: now, d: { key: 'herbs.products', scope: 'herbs', name: 'قائمة المنتجات', short: 'المنتجات', icon: '📦', layout: 'catalog', enabled: true,
      stock: { qtyField: 'qty', salesModule: 'herbs.sales', expiredModule: 'herbs.expired' },
      perms: { employee: ['view', 'add', 'edit'], supervisor: ['view', 'add', 'edit', 'delete'] },
      fields: [{ key: 'name', label: 'اسم المنتج', type: 'text', required: true }, { key: 'qty', label: 'العدد / الكمية', type: 'number', total: true }, { key: 'price', label: 'السعر', type: 'money' }, { key: 'expiry', label: 'تاريخ الانتهاء', type: 'month' }, { key: 'category', label: 'التصنيف', type: 'select', options: ['زيوت', 'أعشاب', 'شاي ومشروبات', 'عسل', 'أخرى'], hidden: true }] } });
    const pr = await api({ action: 'push', token: adm.token, records: recs });
    assert.ok(pr.results.every((x) => x.ok), 'seed push ' + JSON.stringify(pr.results));
    ok('الخادم (' + info.version + '): مستخدما أعشاب + 4 منتجات قديمة بدون باركود + تخصيص قديم للصفحة');

    // ================= المدير: إنشاء الباركود للمنتجات القديمة =================
    const M = await device(browser, 'manager');
    await login(M, 'BADER', '123456');
    await syncOk(M.page, 'manager first');
    await go(M.page, '#/ws/herbs/m/herbs.products');
    await M.page.waitForSelector('.prod-table');
    const title = await M.page.innerText('.page-head .title');
    assert.ok(title.includes('المنتجات والباركود'), 'renamed page: ' + title);
    assert.ok(await M.page.isVisible('th:has-text("الباركود")'));
    ok('صفحة «المنتجات والباركود» تظهر حتى مع التخصيص القديم للصفحة');
    await shot(M.page, '01-manager-products-before');
    await M.page.click('button:has-text("إنشاء الباركود لها")');
    await M.page.click('.modal button:has-text("إنشاء")');
    await sleep(300);
    let P = await products(M.page);
    const order = P.slice().sort((a, b) => (a.code < b.code ? -1 : 1)).map((x) => x.name + '=' + x.code);
    assert.deepStrictEqual(order, ['زيت الحبة السوداء=2000000000015', 'زيت الزيتون=2000000000022', 'شاي أخضر=2000000000039', 'عسل سدر=2000000000046']);
    ok('باركود مرتب تلقائياً حسب التصنيف ثم الاسم: ' + order.join('، '));
    await syncOk(M.page, 'manager after gen');
    let pull = await api({ action: 'pull', token: adm.token, since: {} });
    const srvCodes = pull.records.filter((r) => r.c === 'herbs.products' && !r.del).map((r) => r.d.barcode).sort();
    assert.deepStrictEqual(srvCodes, ['2000000000015', '2000000000022', '2000000000039', '2000000000046']);
    ok('الأرقام محفوظة في السحابة (الخادم الحالي بدون أي تحديث)');

    // ================= جهاز محل الأعشاب =================
    const H = await device(browser, 'herbs-pc');
    await login(H, 'herbs1', '1111');
    await syncOk(H.page, 'herbs first');
    await go(H.page, '#/ws/herbs/m/herbs.products');
    await H.page.waitForSelector('.prod-table');
    assert.strictEqual((await products(H.page)).filter((x) => x.code).length, 4);
    // منتج جديد برقم تلقائي
    await H.page.click('button:has-text("منتج جديد")');
    await H.page.waitForSelector('.pf-grid');
    assert.strictEqual(await H.page.inputValue('.bc-input'), '2000000000053');
    await H.page.fill('.pf-grid input[placeholder^="مثال"]', 'زيت جوز الهند');
    await H.page.fill('.pf-grid input[list=pf-cats]', 'زيوت');
    await H.page.fill('.pf-grid label:has-text("السعر") input >> nth=0', '1.800');
    await H.page.fill('.pf-grid label:has-text("الكمية") input', '10');
    await shot(H.page, '02-new-product');
    await H.page.click('.modal button:has-text("حفظ المنتج")');
    await H.page.waitForSelector('.pf-done');
    ok('موظف الأعشاب أضاف منتجاً — باركود تلقائي 2000000000053');
    // منتج آخر: باركود المصنع بالقارئ ولوحة المفاتيح عربية (والتركيز في خانة الاسم)
    await H.page.click('.modal button:has-text("منتج آخر")');
    await H.page.waitForSelector('.pf-grid');
    assert.strictEqual(await H.page.inputValue('.bc-input'), '2000000000060', 'next auto code');
    assert.strictEqual(await H.page.inputValue('.pf-grid input[list=pf-cats]'), 'زيوت', 'category kept');
    await H.page.fill('.pf-grid input[placeholder^="مثال"]', 'صابون الغار');
    await H.page.focus('.pf-grid input[placeholder^="مثال"]');
    await scanArabicLayout(H.page, '6281007000017');
    assert.strictEqual(await H.page.inputValue('.bc-input'), '6281007000017');
    assert.strictEqual(await H.page.inputValue('.pf-grid input[placeholder^="مثال"]'), 'صابون الغار', 'name untouched');
    assert.ok(await H.page.isVisible('.pf-code .badge:has-text("باركود المصنع")'));
    await H.page.fill('.pf-grid input[list=pf-cats]', 'شامبو وصابون');
    await H.page.fill('.pf-grid label:has-text("السعر") input >> nth=0', '0.900');
    await H.page.fill('.pf-grid label:has-text("الكمية") input', '20');
    await H.page.click('.modal button:has-text("حفظ المنتج")');
    await H.page.waitForSelector('.pf-done');
    ok('باركود المصنع يُقرأ بالقارئ حتى لو كانت لوحة المفاتيح عربية، ولا يُكتب في خانة الاسم');
    // قارئ حقيقي والتركيز في خانة الاسم (النص المكتوب يُحذف من الاسم)
    await H.page.click('.modal button:has-text("منتج آخر")');
    await H.page.waitForSelector('.pf-grid');
    await H.page.fill('.pf-grid input[placeholder^="مثال"]', 'كركم');
    await H.page.focus('.pf-grid input[placeholder^="مثال"]');
    await scan(H.page, '4006381333931');
    assert.strictEqual(await H.page.inputValue('.bc-input'), '4006381333931');
    assert.strictEqual(await H.page.inputValue('.pf-grid input[placeholder^="مثال"]'), 'كركم');
    // رقم مكرر = ممنوع
    await H.page.fill('.bc-input', '2000000000015');
    await H.page.waitForSelector('.pf-code .bad:has-text("زيت الحبة السوداء")');
    await H.page.click('.modal button:has-text("حفظ المنتج")');
    await sleep(200);
    assert.ok(await H.page.isVisible('.pf-grid'), 'still in form');
    // رقم خطأ في خانة التحقق = ممنوع
    await H.page.fill('.bc-input', '4006381333932');
    await H.page.waitForSelector('.pf-code .bad:has-text("خانة التحقق")');
    await H.page.click('.pf-code button:has-text("رقم تلقائي")');
    assert.strictEqual(await H.page.inputValue('.bc-input'), '2000000000060');
    await H.page.fill('.pf-grid label:has-text("السعر") input >> nth=0', '2');
    await H.page.fill('.pf-grid label:has-text("الكمية") input', '5');
    await H.page.click('.modal button:has-text("حفظ المنتج")');
    await H.page.waitForSelector('.pf-done');
    await H.page.click('.modal button:has-text("إغلاق")');
    ok('الباركود المكرر وخانة التحقق الخاطئة ممنوعان؛ «رقم تلقائي» يعطي الرقم التالي');

    // ================= طباعة الملصقات =================
    await H.page.evaluate(() => { window.__printed = []; T.exporter.printDoc = (h) => window.__printed.push(h); });
    await H.page.click('button:has-text("طباعة ملصقات")');
    await H.page.waitForSelector('.lp-grid');
    assert.strictEqual(await H.page.locator('.lp-item').count(), 7);
    await H.page.selectOption('.lp-grid select', '50x30');
    await H.page.click('.lp-grid .chip:has-text("حسب الكمية")');
    const total = await H.page.innerText('.modal .mf .btn.primary');
    await shot(H.page, '03-labels');
    await H.page.click('.modal .mf .btn.primary');
    const html = await H.page.evaluate(() => window.__printed[0]);
    assert.ok(html.includes('@page{size:50mm 30mm'), 'roll page size');
    const nLabels = (html.match(/class="lbl"/g) || []).length;
    const stockSum = (await products(H.page)).reduce((s, x) => s + Math.max(0, Math.round(x.stock)), 0);
    assert.strictEqual(nLabels, stockSum, 'labels = stock');
    assert.ok(total.includes(String(stockSum)));
    ok('طباعة الملصقات: ' + nLabels + ' ملصق 50×30 «حسب الكمية»');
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
      const lp = await browser.newPage({ deviceScaleFactor: 3 });
      const want = (await products(H.page)).map((x) => x.code);
      const seen = new Set();
      for (const preset of ['50x30', '40x25', 'a4-24', 'a4-65']) {
        const doc = await H.page.evaluate((preset) => T.labelsDoc(T.db.list('herbs.products').map((r) => ({ name: r.d.name, price: r.d.price, code: r.d.barcode, copies: 1 })), { preset, name: true, price: true, shop: true, skip: 0 }), preset);
        await lp.goto(APP); await lp.setContent(doc, { waitUntil: 'load' });
        await lp.evaluate(() => document.fonts.ready);
        const els = await lp.$$('.lbl');
        for (const el of els) { const t = decode(await el.screenshot()); seen.add(t); }
        if (SHOTS && preset === '50x30') await els[0].screenshot({ path: path.join(SHOTS, '04-label-50x30.png') });
      }
      await lp.close();
      for (const c of want) assert.ok(seen.has(c), 'decoded ' + c);
      ok('قراءة الملصقات المطبوعة بقارئ باركود برمجي (4 أحجام): كل الأرقام صحيحة');
    }
    await H.page.click('.modal .mf .btn:has-text("إغلاق")');

    // ================= البيع بقارئ الباركود =================
    await go(H.page, '#/ws/herbs/m/herbs.sales');
    await H.page.waitForSelector('.scan-input');
    const before = Object.fromEntries((await products(H.page)).map((x) => [x.code, x.stock]));
    // التركيز على الصفحة نفسها (بدون حقل)
    await H.page.evaluate(() => document.activeElement && document.activeElement.blur());
    await scan(H.page, '2000000000015');
    await scan(H.page, '2000000000015');
    // التركيز في خانة البحث
    await H.page.focus('.scan-input');
    await scan(H.page, '6281007000017');
    assert.strictEqual(await H.page.inputValue('.scan-input'), '', 'search box stays clean');
    // التركيز في خانة الملاحظات + لوحة عربية
    await H.page.fill('.cart input[placeholder^="ملاحظات"]', 'زبون دائم');
    await H.page.focus('.cart input[placeholder^="ملاحظات"]');
    await scan(H.page, '2000000000053');
    await scanArabicLayout(H.page, '2000000000060');
    assert.strictEqual(await H.page.inputValue('.cart input[placeholder^="ملاحظات"]'), 'زبون دائم', 'note untouched');
    // التركيز في خانة التاريخ: يبقى التاريخ كما هو
    const d0 = await H.page.inputValue('.cart input[type=date]');
    await H.page.focus('.cart input[type=date]');
    await scan(H.page, '2000000000053');
    assert.strictEqual(await H.page.inputValue('.cart input[type=date]'), d0, 'date untouched');
    // UPC-A (12 رقم) يطابق نفس المنتج المسجل بـ 13 رقم
    await H.page.evaluate(() => T.db.patch('herbs.products:seed2', { barcode: '0036000291452' }, T.session.user.username));
    await scan(H.page, '036000291452');
    let c = await cart(H.page);
    assert.deepStrictEqual(c.map((x) => x.name + '×' + x.qty), ['زيت الحبة السوداء×2', 'صابون الغار×1', 'زيت جوز الهند×2', 'كركم×1', 'شاي أخضر×1']);
    ok('البيع بالقارئ: ' + c.map((x) => x.name + '×' + x.qty).join('، ') + ' (المسح المكرر يزيد الكمية، يعمل والتركيز في أي مكان)');
    // كتابة يدوية بطيئة لا تُعتبر مسحاً
    await H.page.focus('.scan-input');
    await H.page.keyboard.type('عسل', { delay: 120 });
    await H.page.keyboard.press('Enter');
    await sleep(200);
    c = await cart(H.page);
    assert.ok(c.some((x) => x.name === 'عسل سدر'), 'manual search + Enter adds first result');
    // كتابة رقم الباركود يدوياً + Enter
    await H.page.keyboard.type('2000000000022', { delay: 110 });
    await H.page.keyboard.press('Enter');
    await sleep(200);
    c = await cart(H.page);
    assert.ok(c.some((x) => x.name === 'زيت الزيتون'), 'typed barcode + Enter');
    ok('البحث اليدوي والكتابة اليدوية لرقم الباركود يعملان (الكتابة البطيئة لا تُعتبر مسحاً)');
    // باركود غير مسجل → شريط تنبيه → إضافة منتج → يُضاف للفاتورة
    await scan(H.page, '6291044001236');
    await H.page.waitForSelector('.bc-banner.warn:has-text("6291044001236")');
    await shot(H.page, '05-pos-unknown');
    await H.page.click('.bc-banner button:has-text("إضافة منتج بهذا الباركود")');
    await H.page.waitForSelector('.pf-grid');
    assert.strictEqual(await H.page.inputValue('.bc-input'), '6291044001236');
    await H.page.fill('.pf-grid input[placeholder^="مثال"]', 'مسواك');
    await H.page.fill('.pf-grid label:has-text("السعر") input >> nth=0', '0.500');
    await H.page.fill('.pf-grid label:has-text("الكمية") input', '50');
    await H.page.click('.modal button:has-text("حفظ المنتج")');
    await H.page.waitForSelector('.pf-grid', { state: 'detached' });
    c = await cart(H.page);
    assert.ok(c.some((x) => x.name === 'مسواك' && x.qty === 1), 'new product in cart');
    assert.ok(!(await H.page.$('.bc-banner.warn')), 'banner cleared');
    ok('باركود غير مسجل: إضافة المنتج من شاشة البيع مباشرة ثم يدخل الفاتورة');
    await shot(H.page, '06-pos-cart');
    const amount = await H.page.evaluate(() => document.querySelector('.cart-total .num').innerText);
    await H.page.click('.cart button:has-text("حفظ البيع")');
    await sleep(300);
    const after = Object.fromEntries((await products(H.page)).map((x) => [x.code, x.stock]));
    assert.strictEqual(after['2000000000015'], before['2000000000015'] - 2);
    assert.strictEqual(after['6281007000017'], before['6281007000017'] - 1);
    assert.strictEqual(after['6291044001236'], 49);
    ok('حفظ البيع (' + amount + ') والمخزون نقص تلقائياً');
    await syncOk(H.page, 'herbs after sale');

    // ================= المدير يستلم =================
    await syncOk(M.page, 'manager pull');
    const mp = await products(M.page);
    assert.strictEqual(mp.length, 8);
    assert.strictEqual(mp.find((x) => x.code === '2000000000015').stock, after['2000000000015']);
    const sales = await M.page.evaluate(() => T.db.list('herbs.sales').map((r) => r.d.items.length));
    assert.strictEqual(await M.page.evaluate(() => T.db.list('herbs.sales')[0].d.note), 'زبون دائم');
    assert.deepStrictEqual(sales, [8]);
    pull = await api({ action: 'pull', token: adm.token, since: {} });
    const sv = pull.records.filter((r) => r.c === 'herbs.products' && !r.del).map((r) => r.d.barcode).sort();
    assert.deepStrictEqual(sv, ['0036000291452', '2000000000015', '2000000000022', '2000000000046', '2000000000053', '2000000000060', '6281007000017', '6291044001236']);
    ok('المدير استلم المنتجات الجديدة وعملية البيع والمخزون الصحيح؛ كل الباركود في السحابة');
    // بحث بالباركود في صفحة المنتجات (قارئ)
    await go(M.page, '#/ws/herbs/m/herbs.products');
    await M.page.waitForSelector('.prod-table');
    await M.page.evaluate(() => document.activeElement && document.activeElement.blur());
    await scan(M.page, '6281007000017');
    await M.page.waitForSelector('tr.flash:has-text("صابون الغار")');
    ok('في صفحة المنتجات: مسح المنتج يحدده في الجدول');
    // تصدير Excel: الباركود نص كامل (بدون صيغة علمية)
    const [dl] = await Promise.all([M.page.waitForEvent('download'), M.page.click('.toolbar button:has-text("Excel")')]);
    const xf = path.join(TMP, 'p.xlsx');
    await dl.saveAs(xf);
    const sheet = execFileSync('unzip', ['-p', xf, 'xl/worksheets/sheet1.xml']).toString();
    assert.ok(/t="inlineStr"><is><t[^>]*>2000000000015</.test(sheet), 'barcode as text in Excel');
    ok('تصدير Excel فيه الباركود كنص كامل');

    // ================= بدون إنترنت =================
    await H.ctx.setOffline(true);
    await go(H.page, '#/ws/herbs/m/herbs.sales');
    await H.page.waitForSelector('.scan-input');
    await scan(H.page, '2000000000046');
    await H.page.click('.cart button:has-text("حفظ البيع")');
    await sleep(300);
    let s = await sync(H.page);
    assert.notStrictEqual(s.status, 'ok');
    assert.ok(s.pending > 0);
    await H.ctx.setOffline(false);
    await syncOk(H.page, 'herbs back online');
    await syncOk(M.page, 'manager after offline sale');
    assert.strictEqual((await M.page.evaluate(() => T.db.list('herbs.sales').length)), 2);
    ok('بيع بدون إنترنت بالقارئ ثم رفعه تلقائياً عند عودة الاتصال');

    // ================= جهازان بدون إنترنت يضيفان منتجاً بنفس الرقم =================
    const H2 = await device(browser, 'herbs-phone', Object.assign({}, devices['Pixel 7']));
    await login(H2, 'herbs2', '2222');
    await syncOk(H2.page, 'phone first');
    await H.ctx.setOffline(true); await H2.ctx.setOffline(true);
    const nextA = await H.page.evaluate(() => T.barcode.next());
    const nextB = await H2.page.evaluate(() => T.barcode.next());
    assert.strictEqual(nextA, nextB);
    await go(H.page, '#/ws/herbs/m/herbs.products'); await H.page.waitForSelector('.prod-table');
    await H.page.click('button:has-text("منتج جديد")'); await H.page.waitForSelector('.pf-grid');
    await H.page.fill('.pf-grid input[placeholder^="مثال"]', 'حبة البركة مطحونة');
    await H.page.click('.modal button:has-text("حفظ المنتج")'); await H.page.waitForSelector('.pf-done');
    await H.page.click('.modal button:has-text("إغلاق")');
    await sleep(50);
    await go(H2.page, '#/ws/herbs/m/herbs.products'); await H2.page.waitForSelector('.prod-table');
    await shot(H2.page, '07-phone-products');
    await H2.page.click('button:has-text("منتج جديد")'); await H2.page.waitForSelector('.pf-grid');
    await H2.page.fill('.pf-grid input[placeholder^="مثال"]', 'ماء الورد');
    await shot(H2.page, '08-phone-form');
    await H2.page.click('.modal button:has-text("حفظ المنتج")'); await H2.page.waitForSelector('.pf-done');
    await H2.page.click('.modal button:has-text("إغلاق")');
    await H.ctx.setOffline(false); await H2.ctx.setOffline(false);
    await syncOk(H.page, 'A'); await syncOk(H2.page, 'B'); await syncOk(H.page, 'A2');
    await H.page.waitForSelector('.bc-banner.bad');
    await H2.page.waitForSelector('.bc-banner.bad');
    await shot(H.page, '09-duplicate-banner');
    ok('جهازان بدون إنترنت أعطيا نفس الرقم ' + nextA + ' → يظهر تنبيه «باركود مكرر» في الجهازين');
    await H.page.click('.bc-banner button:has-text("إصلاح تلقائي")');
    await H.page.click('.modal button:has-text("إصلاح")');
    await sleep(300);
    await syncOk(H.page, 'A fix'); await syncOk(H2.page, 'B after fix');
    for (const d of [H, H2, M]) {
      if (d === M) await syncOk(M.page, 'M after fix');
      const list = await products(d.page);
      const codes = list.map((x) => x.code);
      assert.strictEqual(new Set(codes).size, codes.length, d.name + ' unique');
      assert.strictEqual(list.find((x) => x.name === 'حبة البركة مطحونة').code, nextA, 'older keeps code');
      assert.ok(!(await d.page.$('.bc-banner.bad')), d.name + ' banner gone');
    }
    ok('«إصلاح تلقائي»: المنتج الأقدم احتفظ بالرقم والآخر أخذ رقماً جديداً — في كل الأجهزة');

    // ================= صلاحية الموظف وواجهة الهاتف =================
    await go(H2.page, '#/ws/herbs/m/herbs.sales');
    await H2.page.waitForSelector('.scan-input');
    await shot(H2.page, '10-phone-pos');
    assert.deepStrictEqual(errors, []);
    ok('بدون أخطاء في أي جهاز');
    console.log('\n✓ اختبار الباركود اكتمل بنجاح (' + step + ' خطوة)');
  } catch (e) {
    console.error('\n✗ فشل:', e.message, '\n', e.stack.split('\n').slice(1, 4).join('\n'), errors);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
