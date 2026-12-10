/**
 * اختبار برنامج الكمبيوتر (Electron): xvfb-run node tests/e2e-desktop.js
 */
'use strict';
const { _electron } = require('playwright');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const DESK = path.join(__dirname, '..', 'desktop');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'taj-home-'));
const SRV = process.env.SRV || 'http://localhost:8787/exec';
const SHOTS = process.env.SHOTS || '';

(async () => {
  const env = Object.assign({}, process.env, { HOME, XDG_DOCUMENTS_DIR: path.join(HOME, 'Documents'), XDG_CONFIG_HOME: path.join(HOME, '.config') });
  const app = await _electron.launch({ executablePath: path.join(DESK, 'node_modules/electron/dist/electron'), args: ['--no-sandbox', DESK], env });
  const errors = [];
  try {
    const win = await app.firstWindow();
    win.on('pageerror', (e) => errors.push(e.message));
    await win.waitForSelector('.login-page', { timeout: 20000 });
    assert.ok(win.url().startsWith('app://local/'), win.url());
    assert.strictEqual(await win.evaluate(() => !!(window.desktop && T.isDesktop)), true);
    assert.strictEqual(await win.evaluate(() => T.device.mode), 'shared');
    console.log('  ✓ البرنامج يفتح، وضع جهاز المحل المشترك مفعّل تلقائياً');

    // وضع محلي: دخول + إدخال + حفظ دائم بعد إعادة التشغيل
    await win.fill('input[autocomplete=username]', 'DADER');
    await win.fill('input[type=password]', '123456');
    await win.click('button[type=submit]');
    await win.waitForSelector('.shell');
    assert.ok(win.url().includes('#/ws/dxn'), win.url());
    await win.evaluate(() => T.db.put('dxn.cash', 'dxn.cash:' + T.U.today(), { date: T.U.today(), cash_after: 77 }, 'dader'));
    await win.evaluate(() => T.db.flush());
    if (SHOTS) await win.screenshot({ path: SHOTS + '/desktop-01-home.png' });
    console.log('  ✓ الدخول يفتح واجهة محل DXN مباشرة');

    // نسخة احتياطية تلقائية
    const file = await win.evaluate(() => window.desktop.autoBackup(JSON.stringify({ app: 'taj-health', records: T.db.exportAll() })));
    assert.ok(fs.existsSync(file), file);
    assert.ok(JSON.parse(fs.readFileSync(file, 'utf8')).records.some((r) => r.d && r.d.cash_after === 77));
    console.log('  ✓ النسخة الاحتياطية حُفظت: ' + path.relative(HOME, file));

    // تقرير الشهر PDF تلقائياً
    const ym = await win.evaluate(() => T.U.thisMonth());
    const pdf = await win.evaluate(async (m) => window.desktop.saveReport(T.exporter.printHtml(T.reports.monthly(m), {}), T.reports.fileName(m) + '.pdf', m), ym);
    const head = fs.readFileSync(pdf).slice(0, 5).toString();
    assert.strictEqual(head, '%PDF-');
    assert.ok(fs.statSync(pdf).size > 20000, 'PDF size ' + fs.statSync(pdf).size);
    console.log('  ✓ تقرير PDF حُفظ: ' + path.relative(HOME, pdf) + ' (' + Math.round(fs.statSync(pdf).size / 1024) + ' KB)');

    // الاتصال بالخادم عبر البرنامج
    const ping = await win.evaluate(async (u) => JSON.parse(await window.desktop.post(u, JSON.stringify({ action: 'ping' }), 10000)), SRV);
    assert.ok(ping.ok);
    console.log('  ✓ الاتصال بالخادم من البرنامج يعمل');

    // الإغلاق يخفي النافذة ولا ينهي البرنامج
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
    await new Promise((r) => setTimeout(r, 500));
    const visible = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => w.isVisible()));
    assert.deepStrictEqual(visible, [false]);
    console.log('  ✓ زر الإغلاق يخفي البرنامج لشريط المهام (يبقى يعمل 24 ساعة)');
    if (errors.length) throw new Error(errors.join('\n'));
  } finally {
    await app.evaluate(({ app }) => { app._flushed = true; app.exit(0); }).catch(() => {});
  }
  // إعادة التشغيل: البيانات باقية
  const app2 = await _electron.launch({ executablePath: path.join(DESK, 'node_modules/electron/dist/electron'), args: ['--no-sandbox', DESK], env });
  try {
    const w2 = await app2.firstWindow();
    await w2.waitForSelector('.login-page', { timeout: 20000 });
    const v = await w2.evaluate(() => (T.db.get('dxn.cash:' + T.U.today()) || {}).d);
    assert.strictEqual(v && v.cash_after, 77);
    console.log('  ✓ بعد إعادة تشغيل البرنامج: البيانات محفوظة');
  } finally {
    await app2.evaluate(({ app }) => { app._flushed = true; app.exit(0); }).catch(() => {});
  }
  console.log('\nنجح اختبار برنامج الكمبيوتر ✓');
})().catch((e) => { console.error('✗ فشل:', e.message); process.exit(1); });
