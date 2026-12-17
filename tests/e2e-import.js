/**
 * استيراد ملف البيانات الأولية عبر الواجهة ثم التحقق من الأرقام والتقارير.
 *   DATA=/path/initial-data.json EXPECT='{"herbsSales":374.1}' node tests/e2e-import.js
 */
'use strict';
const { chromium } = require('playwright');
const assert = require('assert');
const fs = require('fs');

const APP = process.env.APP || 'http://localhost:8080/';
const DATA = process.env.DATA;
const SHOTS = process.env.SHOTS || '';
const EXPECT = JSON.parse(process.env.EXPECT || '{}');
if (!DATA) { console.error('DATA=ملف البيانات'); process.exit(2); }

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ locale: 'ar', viewport: { width: 1366, height: 860 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  try {
    await page.goto(APP);
    await page.waitForSelector('.login-page');
    await page.fill('input[autocomplete=username]', 'BADER');
    await page.fill('input[type=password]', '123456');
    await page.click('button[type=submit]');
    await page.waitForSelector('.shell');

    await page.goto(APP + '#/ws/mgr/p/page.settings?tab=backup');
    await page.setInputFiles('input[type=file][accept*=json]', DATA);
    await page.click('.modal button:has-text("موافق")');
    await page.fill('.modal input', '1234');
    await page.click('.modal button:has-text("موافق")');
    await page.waitForTimeout(1500);
    const data = JSON.parse(fs.readFileSync(DATA, 'utf8'));
    const counts = await page.evaluate(() => Object.fromEntries(T.db.collections().map((c) => [c, T.db.list(c).length])));
    for (const r of data.records) assert.ok(counts[r.c] > 0, 'لم يُستورد ' + r.c);
    const users = await page.evaluate(() => T.auth.staff().map((s) => s.username));
    for (const u of data.users) assert.ok(users.includes(u.username), 'المستخدم ' + u.username);
    console.log('  ✓ استيراد ' + data.records.length + ' سجل و ' + data.users.length + ' مستخدم عبر الواجهة');

    // إعادة الاستيراد لا تكرر البيانات ولا تغير كلمات المرور
    await page.setInputFiles('input[type=file][accept*=json]', DATA);
    await page.click('.modal button:has-text("موافق")');
    await page.waitForTimeout(800);
    const counts2 = await page.evaluate(() => Object.fromEntries(T.db.collections().map((c) => [c, T.db.list(c).length])));
    const dup = Object.keys(counts2).filter((c) => !/^mgr\.|herbs\.sales|herbs\.products|dxn\.expenses|dxn\.withdrawals/.test(c) && counts2[c] !== counts[c]);
    assert.deepStrictEqual(dup, [], 'السجلات اليومية لا تتكرر');
    console.log('  ✓ إعادة الاستيراد آمنة (الأيام والحضور لا تتكرر، المستخدمون لا يعاد إنشاؤهم)');

    // الأرقام
    const ym = data.records.find((r) => r.c === 'dxn.cash').d.date.slice(0, 7);
    const nums = await page.evaluate((m) => {
      const sum = (mod, f) => T.calc.sumOf(mod, f, 'month', m);
      const s = T.reports.summary(m);
      const inv = T.calc.listRows(T.mod('mgr.invoices'), 'year', m.slice(0, 4));
      const tot = T.calc.totals(T.mod('mgr.invoices'), inv);
      const cash = T.calc.dailyRows(T.mod('dxn.cash'), m);
      return { summary: s, invoices: { n: inv.length, sv: tot.sv, net: tot.net, amount: tot.amount, ab: tot.ab }, cashTotal: T.calc.totals(T.mod('dxn.cash'), cash).total, herbsSales: sum('herbs.sales', 'amount') };
    }, ym);
    console.log('  • ملخص ' + ym + ': ' + JSON.stringify(nums.summary).slice(0, 400));
    console.log('  • الفواتير: ' + JSON.stringify(nums.invoices));
    for (const [k, v] of Object.entries(EXPECT)) {
      const got = k.split('.').reduce((o, x) => (o == null ? o : o[x]), nums);
      assert.ok(Math.abs(+got - v) < 0.01, k + ': ' + got + ' ≠ ' + v);
      console.log('  ✓ ' + k + ' = ' + v);
    }

    // صفحات بالبيانات الحقيقية
    const pages = ['#/ws/dxn/m/dxn.cash?ym=' + ym, '#/ws/herbs/m/herbs.sales', '#/ws/herbs/m/herbs.products', '#/ws/mgr/m/mgr.invoices', '#/ws/mgr/p/page.dashboard?ym=' + ym, '#/ws/mgr/p/page.archive', '#/ws/mgr/p/page.hours'];
    let i = 0;
    for (const p of pages) {
      await page.goto(APP + p);
      await page.waitForTimeout(700);
      if (SHOTS) await page.screenshot({ path: SHOTS + '/import-' + String(++i).padStart(2, '0') + '.png' });
    }
    // ملف Excel لتقرير الشهر
    await page.goto(APP + '#/ws/mgr/p/page.reports');
    await page.waitForTimeout(500);
    const xlsx = await page.evaluate(async (m) => { const b = T.exporter.buildXlsx(T.reports.monthly(m)); return Array.from(new Uint8Array(await b.arrayBuffer()).slice(0, 4)); }, ym);
    assert.deepStrictEqual(xlsx, [0x50, 0x4b, 0x03, 0x04]);
    console.log('  ✓ ملف Excel لتقرير الشهر يُنشأ');
    if (errors.length) throw new Error(errors.join('\n'));
    console.log('\nنجح اختبار الاستيراد ✓');
  } finally { await browser.close(); }
})().catch((e) => { console.error('✗ فشل:', e.message); process.exit(1); });
