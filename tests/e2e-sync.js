/**
 * اختبار شامل لعدة أجهزة: جهاز محل DXN (مشترك) + هاتف المدير + هاتف موظف، عبر محاكي الخادم.
 *   node tools/gas-server.js --port 8787 &   (والواجهة على http://localhost:8080)
 *   SHOTS=./shots node tests/e2e-sync.js
 */
'use strict';
const { chromium } = require('playwright');
const assert = require('assert');
const fs = require('fs');

const APP = process.env.APP || 'http://localhost:8080/';
const SRV = process.env.SRV || 'http://localhost:8787/exec';
const SHOTS = process.env.SHOTS || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

const errors = [];
async function device(browser, name, opts) {
  const ctx = await browser.newContext(Object.assign({ locale: 'ar', viewport: { width: 1366, height: 820 } }, opts.ctx || {}));
  await ctx.addInitScript((dev) => {
    if (!localStorage.getItem('taj_device')) localStorage.setItem('taj_device', JSON.stringify(dev));
  }, Object.assign({ serverUrl: SRV }, opts.device));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(name + ' pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED/.test(m.text())) errors.push(name + ' console: ' + m.text()); });
  page.on('dialog', (d) => d.accept());
  await page.goto(APP);
  await page.waitForSelector('.login-page');
  return { ctx, page, name };
}
const sync = (p) => p.evaluate(async () => {
  const idle = async () => { for (let i = 0; i < 200 && T.sync.running; i++) await new Promise((r) => setTimeout(r, 50)); };
  await idle(); await T.sync.now('test'); await idle();
  return { status: T.sync.status, error: T.sync.error, pending: T.pending.value };
});
const shot = async (d, n) => { if (SHOTS) await d.page.screenshot({ path: SHOTS + '/' + n + '.png' }); };
async function login(d, user, pass) {
  await d.page.fill('input[autocomplete=username]', user);
  await d.page.fill('input[type=password]', pass);
  await d.page.click('button[type=submit]');
  await d.page.waitForSelector('.shell', { timeout: 15000 });
}
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
let step = 0;
const ok = (m) => console.log('  ✓ ' + (++step) + '. ' + m);

(async () => {
  await fetch(SRV.replace(/exec$/, '__reset'), { method: 'POST' });
  const browser = await chromium.launch();
  try {
    // ---------- هاتف المدير ----------
    const M = await device(browser, 'manager', { device: { mode: 'personal', deviceName: 'هاتف المدير' }, ctx: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } });
    await login(M, 'DADER', '123456');
    let s = await sync(M.page);
    assert.strictEqual(s.status, 'ok', JSON.stringify(s));
    ok('المدير دخل من هاتفه والمزامنة تعمل');

    await M.page.goto(APP + '#/ws/mgr/p/page.users');
    for (const u of [{ n: 'علي', u: 'ali', p: '1111', ws: 'dxn' }, { n: 'سالم', u: 'salem', p: '2222', ws: 'herbs' }]) {
      await M.page.click('text=➕ مستخدم جديد');
      const modal = M.page.locator('.modal');
      await modal.locator('label:has-text("الاسم الكامل") input').fill(u.n);
      await modal.locator('label:has-text("اسم المستخدم") input').fill(u.u);
      await modal.locator('label:has-text("كلمة المرور") input').fill(u.p);
      await modal.locator('label:has-text("محل الحضور") select').selectOption(u.ws);
      await modal.locator('label.check:has-text("' + (u.ws === 'dxn' ? 'DXN' : 'الأعشاب') + '") input').first().check();
      await modal.locator('button:has-text("حفظ")').click();
      await M.page.waitForSelector('td.code:has-text("' + u.u + '")');
    }
    await shot(M, 'e2e-01-manager-users');
    ok('المدير أنشأ حسابي علي (DXN) وسالم (الأعشاب) من الهاتف');

    // ---------- جهاز محل DXN ----------
    const S = await device(browser, 'shop', { device: { mode: 'shared', deviceName: 'جهاز محل DXN', defaultWs: 'dxn' } });
    await login(S, 'ali', '1111');
    s = await sync(S.page);
    assert.strictEqual(s.status, 'ok');
    assert.ok(S.page.url().includes('#/ws/dxn'), S.page.url());
    ok('علي دخل من جهاز المحل ووصل لواجهة DXN مباشرة');

    // إدخال الجرد في جدول الشهر
    await S.page.goto(APP + '#/ws/dxn/m/dxn.cash');
    const row = S.page.locator('tr.today');
    await row.locator('input.cell').nth(1).fill('250.500');
    await row.locator('input.cell').nth(1).press('Enter');
    await row.locator('input.cell').nth(2).fill('40');
    await row.locator('input.cell').nth(2).press('Tab');
    await S.page.waitForTimeout(400);
    const rec = await S.page.evaluate((d) => T.db.get('dxn.cash:' + d) && T.db.get('dxn.cash:' + d).d, today());
    assert.strictEqual(+rec.cash_after, 250.5, JSON.stringify(rec));
    assert.strictEqual(+rec.visa, 40);
    await shot(S, 'e2e-02-shop-cash');
    s = await sync(S.page);
    assert.strictEqual(s.pending, 0, 'كل التعديلات رفعت');
    ok('الجرد اليومي حُفظ تلقائياً ورُفع للخادم');

    // تبديل المستخدم → شاشة الأسماء → حضور سريع
    await S.page.click('text=🔄 تبديل المستخدم');
    await S.page.waitForSelector('.staff-tile');
    await shot(S, 'e2e-03-shop-tiles');
    await S.page.click('.staff-tile:has-text("علي")');
    await S.page.fill('input[type=password]', '1111');
    await S.page.click('text=🕘 حضور / انصراف');
    await S.page.click('text=✅ تسجيل الحضور');
    await S.page.waitForTimeout(500);
    await shot(S, 'e2e-03b-shop-after-clock');
    assert.ok(await S.page.locator('.login-page').isVisible(), 'يعود لشاشة الدخول بعد الحضور السريع');
    const att = await S.page.evaluate((d) => { const r = T.db.get('att.days:ali:' + d); return r && r.d; }, today());
    assert.ok(att && Object.keys(att).some((k) => /_in$/.test(k)), 'سُجل وقت الحضور: ' + JSON.stringify(att));
    await sync(S.page);
    ok('حضور سريع من شاشة الأسماء بدون الدخول للنظام');

    // المزامنة مستمرة على جهاز المحل بعد خروج الموظف
    s = await sync(S.page);
    assert.strictEqual(s.status, 'ok', 'جهاز المحل يبقى متزامناً بعد الخروج');
    ok('جهاز المحل يستمر بالمزامنة حتى بدون مستخدم داخل');

    // ---------- المدير يرى بيانات المحل ----------
    await sync(M.page);
    const seen = await M.page.evaluate((d) => ({ cash: T.db.get('dxn.cash:' + d) && T.db.get('dxn.cash:' + d).d, att: T.db.get('att.days:ali:' + d) && T.db.get('att.days:ali:' + d).d }), today());
    assert.strictEqual(+seen.cash.cash_after, 250.5);
    assert.ok(seen.att);
    await M.page.goto(APP + '#/ws/mgr/p/page.dashboard');
    await M.page.waitForTimeout(500);
    await shot(M, 'e2e-04-manager-dashboard');
    await M.page.goto(APP + '#/ws/mgr/p/page.hours');
    await M.page.waitForTimeout(400);
    assert.ok((await M.page.locator('main').innerText()).includes('علي'));
    await shot(M, 'e2e-05-manager-hours');
    ok('المدير يرى الجرد وحضور علي على هاتفه');

    // ---------- دمج تعديلات متزامنة على نفس اليوم ----------
    await M.page.evaluate((d) => T.db.patch('dxn.cash:' + d, { note: 'ملاحظة المدير' }, 'dader'), today());
    await S.page.evaluate((d) => T.db.patch('dxn.cash:' + d, { transfer: 15 }, 'ali'), today());
    await sync(M.page); await sync(S.page); await sync(M.page);
    const both = await Promise.all([M, S].map((x) => x.page.evaluate((d) => T.db.get('dxn.cash:' + d).d, today())));
    for (const b of both) { assert.strictEqual(b.note, 'ملاحظة المدير'); assert.strictEqual(+b.transfer, 15); assert.strictEqual(+b.cash_after, 250.5); }
    ok('تعديلان في نفس الوقت على نفس اليوم من جهازين دُمجا بدون فقد');

    // ---------- انقطاع الإنترنت ----------
    await S.ctx.setOffline(true);
    await S.page.evaluate(() => T.db.put('dxn.expenses', 'dxn.expenses:' + T.U.uid(), { date: T.U.today(), amount: 3.25, note: 'ماء' }, 'ali'));
    s = await sync(S.page);
    assert.strictEqual(s.status, 'offline');
    assert.ok(s.pending >= 1);
    await S.page.reload();
    await S.page.waitForSelector('.login-page');
    assert.ok(await S.page.evaluate(() => T.pending.value >= 1), 'البيانات غير المرفوعة باقية بعد إعادة التشغيل');
    // دخول بدون إنترنت لمن سبق له الدخول
    await login(S, 'ali', '1111');
    assert.ok(await S.page.evaluate(() => T.session.offline));
    await S.ctx.setOffline(false);
    s = await sync(S.page);
    assert.strictEqual(s.pending, 0);
    await sync(M.page);
    assert.ok(await M.page.evaluate(() => T.db.list('dxn.expenses').some((r) => r.d.note === 'ماء')));
    ok('بدون إنترنت: الحفظ يستمر، الدخول يعمل، والرفع تلقائي عند عودة الاتصال');

    // ---------- إعدادات المدير تصل لكل الأجهزة ----------
    await M.page.evaluate(() => T.saveSetting('sys.settings:general', Object.assign({}, T.db.get('sys.settings:general') ? T.db.get('sys.settings:general').d : {}, { orgName: 'تاج الصحة - عبري' })));
    await sync(M.page); await sync(S.page);
    assert.strictEqual(await S.page.evaluate(() => T.cfg.value.general.orgName), 'تاج الصحة - عبري');
    ok('تخصيص المدير (اسم المؤسسة) وصل لجهاز المحل');

    // ---------- موظف لا يمكنه تعديل الإعدادات ----------
    await S.page.evaluate(() => T.saveSetting('sys.settings:general', { orgName: 'اختراق' }));
    s = await sync(S.page);
    assert.ok(await S.page.evaluate(() => T.sync.rejected.length > 0));
    await sync(M.page);
    assert.strictEqual(await M.page.evaluate(() => T.cfg.value.general.orgName), 'تاج الصحة - عبري');
    ok('الخادم يرفض تعديل الإعدادات من حساب موظف');
    await S.page.evaluate(() => { const r = T.db.raw('sys.settings:general'); r.dirty = false; r.rejected = null; });

    // ---------- المدير على جهاز المحل: بيانات الإدارة تُمسح عند الخروج ----------
    await M.page.evaluate(() => T.db.put('mgr.invoices', 'mgr.invoices:' + T.U.uid(), { date: T.U.today(), sv: 100, net: 500, amount: 900 }, 'dader'));
    await sync(M.page);
    await S.page.click('text=🔄 تبديل المستخدم');
    await S.page.waitForSelector('.login-page');
    await S.page.fill('input[autocomplete=username]', 'DADER');
    await S.page.fill('input[type=password]', '123456');
    await S.page.click('button[type=submit]');
    await S.page.waitForSelector('.shell');
    await sync(S.page);
    assert.ok(await S.page.evaluate(() => T.db.list('mgr.invoices').length === 1), 'المدير يرى الفواتير على جهاز المحل');
    await S.page.click('text=🔄 تبديل المستخدم');
    await S.page.waitForSelector('.login-page');
    await S.page.waitForTimeout(300);
    assert.strictEqual(await S.page.evaluate(() => T.db.list('mgr.invoices').length), 0, 'فواتير الإدارة مُسحت من جهاز المحل');
    assert.strictEqual(await S.page.evaluate(() => T.auth.tokenFor('dader')), undefined, 'جلسة المدير أُلغيت على جهاز المحل');
    s = await sync(S.page);
    assert.strictEqual(s.status, 'ok');
    assert.strictEqual(await S.page.evaluate(() => T.db.list('mgr.invoices').length), 0, 'المزامنة بتوكن الموظف لا تعيد بيانات الإدارة');
    ok('خصوصية: بيانات الإدارة لا تبقى على جهاز المحل بعد خروج المدير');

    // ---------- هاتف الموظف ----------
    const E = await device(browser, 'employee', { device: { mode: 'personal' }, ctx: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } });
    await login(E, 'ali', '1111');
    await sync(E.page);
    await E.page.goto(APP + '#/me');
    await E.page.waitForTimeout(500);
    const meTxt = await E.page.locator('main').innerText();
    assert.ok(/انصراف|حضور/.test(meTxt));
    assert.ok(await E.page.evaluate(() => T.db.list('mgr.invoices').length === 0));
    await shot(E, 'e2e-06-employee-phone');
    ok('علي يرى صفحته وساعاته على هاتفه (بدون أي بيانات إدارية)');

    // ---------- ضغط قاعدة الخادم ثم مزامنة كاملة ----------
    const r = await M.page.evaluate(async () => T.backend().compact(T.auth.tokenFor('dader')));
    assert.ok(r.ok);
    await sync(M.page); await sync(S.page);
    await M.page.evaluate((d) => T.db.patch('dxn.cash:' + d, { visa: 41 }, 'dader'), today());
    await sync(M.page); await sync(S.page);
    assert.strictEqual(+(await S.page.evaluate((d) => T.db.get('dxn.cash:' + d).d.visa, today())), 41);
    ok('بعد ضغط قاعدة الخادم تستمر التحديثات بالوصول');

    if (errors.length) throw new Error('أخطاء في المتصفح:\n' + errors.join('\n'));
    console.log('\nنجح اختبار الأجهزة المتعددة ✓');
  } finally {
    await browser.close();
  }
})().catch((e) => { console.error('✗ فشل:', e.message); if (errors.length) console.error(errors.join('\n')); process.exit(1); });
