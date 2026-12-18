#!/usr/bin/env node
/**
 * اختبار ترقية حساب المدير من DADER (الإصدار 1.0) إلى BADER على الأجهزة:
 *  1) الوضع المحلي (بدون خادم): الحساب القديم يُعاد تسميته بنفس كلمة المرور
 *  2) هاتف حُفظ عليه دخول DADER سابقاً: يدخل BADER بدون إنترنت بنفس كلمة المرور
 * التشغيل: الواجهة في الوضع المحلي على APP (مثلاً http://localhost:8080/)
 *   APP=http://localhost:8080/ node tests/e2e-rename.js
 */
'use strict';
const assert = require('assert');
const { chromium } = require('playwright');
const APP = process.env.APP || 'http://localhost:8080/';

async function login(page, user, pass) {
  await page.fill('input[autocomplete=username]', user);
  await page.fill('input[type=password]', pass);
  await page.click('button[type=submit]');
}

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  try {
    // ---------- 1) الوضع المحلي ----------
    const ctx = await browser.newContext({ locale: 'ar', viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(APP);
    await page.waitForSelector('.login-page');
    // بيانات بشكل الإصدار 1.0: حساب DADER بكلمة مرور مغيّرة + سجل موظف + رسالة دردشة قديمة (تُحذف في 1.2)
    await page.evaluate(async () => {
      const U = T.U, salt = U.uid();
      T.db.setMeta('local_users', {
        dader: { username: 'DADER', name: 'المدير', role: 'admin', ws: ['dxn', 'herbs', 'mgr'], active: true, salt, hash: U.hashPassword('Old@1', salt), created: 1 },
      });
      T.db.put('sys.staff', 'sys.staff:dader', { username: 'DADER', name: 'المدير', role: 'admin', ws: ['dxn', 'herbs', 'mgr'], active: true }, 'system');
      T.db.put('chat.msg', 'chat.msg:all:dader:old1', { room: 'all', text: 'رسالة قديمة', at: Date.now() - 60000, name: 'المدير' }, 'dader');
      await new Promise((r) => setTimeout(r, 600));
    });
    await page.reload();
    await page.waitForSelector('.login-page');
    await login(page, 'DADER', 'Old@1');
    const msg = await page.waitForSelector('text=BADER', { timeout: 5000 }).then((e) => e.textContent());
    assert.ok(/BADER/.test(msg));
    await login(page, 'BADER', 'Old@1');
    await page.waitForSelector('.shell');
    const st = await page.evaluate(() => ({
      user: T.session.user.username,
      bader: !!T.db.get('sys.staff:bader'),
      dader: !!(T.db.get('sys.staff:dader') && !T.db.get('sys.staff:dader').del),
      users: Object.keys(T.db.getMeta('local_users', {})),
      must: T.session.mustChange,
    }));
    assert.deepStrictEqual(st, { user: 'BADER', bader: true, dader: false, users: ['bader'], must: false });
    // الدردشة أُلغيت في 1.2: رسائلها القديمة تُحذف من الجهاز ولا تبقى بانتظار المزامنة
    assert.strictEqual(await page.evaluate(() => !!T.db.raw('chat.msg:all:dader:old1')), false, 'رسالة الدردشة القديمة حُذفت');
    assert.strictEqual(await page.$('.chat-btn'), null);
    console.log('  ✓ الوضع المحلي: DADER أصبح BADER بنفس كلمة المرور، ورسائل الدردشة القديمة حُذفت من الجهاز');
    await ctx.close();

    // ---------- 2) هاتف عليه دخول DADER محفوظ من الإصدار 1.0، وبدون إنترنت ----------
    const ph = await browser.newContext({ locale: 'ar', viewport: { width: 412, height: 860 }, isMobile: true, hasTouch: true });
    const p2 = await ph.newPage();
    p2.on('pageerror', (e) => errors.push(e.message));
    await p2.goto(APP);
    await p2.waitForSelector('.login-page');
    await p2.evaluate(() => {
      const U = T.U, salt = U.uid();
      T.device.serverUrl = 'https://example.invalid/exec';
      localStorage.setItem('taj_cred', JSON.stringify({ dader: { salt, hash: U.hashPassword('Old@1', salt, 120), user: { username: 'DADER', name: 'المدير', role: 'admin', ws: ['dxn', 'herbs', 'mgr'], active: true }, at: Date.now() } }));
    });
    await p2.reload();
    await p2.waitForSelector('.login-page');
    await ph.setOffline(true);
    await login(p2, 'BADER', 'Old@1');
    await p2.waitForSelector('.shell', { timeout: 15000 });
    const u2 = await p2.evaluate(() => [T.session.user.username, T.session.user.role, T.session.offline]);
    assert.deepStrictEqual(u2, ['BADER', 'admin', true]);
    console.log('  ✓ هاتف عليه دخول DADER محفوظ: دخل BADER بدون إنترنت بنفس كلمة المرور');
    await ph.close();

    assert.deepStrictEqual(errors, []);
    console.log('\nنجح اختبار تغيير اسم المدير ✓');
  } catch (e) {
    console.error('✗ فشل:', e.message, errors);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
