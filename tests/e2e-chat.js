/**
 * الدردشة بين جهازين (حاسوب المدير + هاتف موظف الأعشاب) عبر محاكي الخادم: نصوص، صور، فيديو، بدون إنترنت، حذف.
 *   node tools/gas-server.js --port 8787 &     (خادم فارغ)
 *   APP=http://localhost:8080/ node tests/e2e-chat.js
 * الواجهة يجب أن تكون مربوطة بالمحاكي (config.js: serverUrl = 'http://localhost:8787/exec')
 */
'use strict';
const { chromium, devices } = require('playwright');
const assert = require('assert');
const crypto = require('crypto');

const APP = process.env.APP || 'http://localhost:8080/';
const SRV = process.env.SRV || 'http://localhost:8787/exec';
const api = async (o) => (await fetch(SRV, { method: 'POST', body: JSON.stringify(o) })).json();
const ok = (name) => console.log('  ✓ ' + name);

async function open(b, opts, user, pass, errs, tag) {
  const ctx = await b.newContext(Object.assign({ locale: 'ar' }, opts));
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => errs.push(tag + ': ' + e.message));
  pg.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errs.push(tag + ': ' + m.text()));
  await pg.goto(APP);
  await pg.waitForSelector('.login-page');
  await pg.fill('input[autocomplete=username]', user);
  await pg.fill('input[type=password]', pass);
  await pg.click('button[type=submit]');
  await pg.waitForSelector('.shell', { timeout: 20000 });
  return pg;
}

(async () => {
  let a = await api({ action: 'login', username: 'BADER', password: '123456' });
  if (a.ok) await api({ action: 'password.change', token: a.token, oldPassword: '123456', newPassword: 'Chat@2026' });
  a = await api({ action: 'login', username: 'BADER', password: 'Chat@2026' });
  assert.ok(a.ok, 'شغّل المحاكي بخادم فارغ');
  await api({ action: 'users.save', token: a.token, user: { username: 'salem', name: 'سالم', role: 'employee', ws: ['herbs'] }, password: '1234' });
  await api({ action: 'users.save', token: a.token, user: { username: 'ali', name: 'علي', role: 'employee', ws: ['dxn'] }, password: '5678' });

  const b = await chromium.launch();
  const errs = [];
  try {
    const A = await open(b, { viewport: { width: 1366, height: 860 } }, 'BADER', 'Chat@2026', errs, 'المدير');
    const B = await open(b, devices['Pixel 7'], 'salem', '1234', errs, 'سالم');
    const C = await open(b, { viewport: { width: 1280, height: 800 } }, 'ali', '5678', errs, 'علي');

    await B.goto(APP + '#/chat');
    await B.waitForSelector('.chat-rooms');
    assert.strictEqual((await B.$$('.chat-rooms .chip')).length, 2, 'سالم يرى غرفتين فقط');

    // نص من المدير إلى الجميع
    await A.goto(APP + '#/chat');
    await A.waitForSelector('.chat-input textarea');
    await A.fill('.chat-input textarea', 'اجتماع الساعة 8 مساءً');
    await A.press('.chat-input textarea', 'Enter');
    await B.waitForSelector('.msg:has-text("اجتماع الساعة 8")', { timeout: 30000 });
    await C.goto(APP + '#/ws/dxn');
    await C.waitForSelector('.msg:has-text("اجتماع الساعة 8")', { timeout: 30000 });
    ok('رسالة المدير وصلت للهاتف ولجهاز DXN');

    // رد في غرفة الأعشاب + علامة الإرسال + شارة غير مقروء عند المدير
    await B.click('.chat-rooms .chip >> nth=1');
    await B.fill('.chat-input textarea', 'الحجامة اليوم 3 حالات');
    await B.click('.chat-input button.primary');
    await B.waitForSelector('.msg.mine:has-text("3 حالات") .meta:has-text("✓")', { timeout: 20000 });
    await A.goto(APP + '#/ws/mgr');
    await A.waitForSelector('.chat-btn .badge', { timeout: 30000 });
    assert.ok(!(await C.evaluate(() => T.db.list('chat.msg').some((r) => r.d.room === 'herbs'))), 'علي لا يستقبل غرفة الأعشاب');
    ok('الرد وصل، علامة ✓ ظهرت، وشارة غير مقروء عند المدير، وغرفة الأعشاب لا تصل لـ DXN');

    // صورة من الهاتف (تُنشأ في المتصفح 2400×1600) مع تعليق
    const jpg = Buffer.from(await B.evaluate(() => {
      const c = document.createElement('canvas'); c.width = 2400; c.height = 1600;
      const g = c.getContext('2d');
      for (let i = 0; i < 300; i++) { g.fillStyle = 'hsl(' + (i * 37 % 360) + ',70%,50%)'; g.fillRect((i * 97) % 2400, (i * 53) % 1600, 150, 120); }
      return c.toDataURL('image/jpeg', 0.97).split(',')[1];
    }), 'base64');
    await B.fill('.chat-input textarea', 'صورة الرف');
    await B.setInputFiles('.chat-input input[type=file]', { name: 'shelf.jpg', mimeType: 'image/jpeg', buffer: jpg });
    await B.waitForFunction(() => T.db.list('chat.msg').some((r) => r.d.media && r.d.media.ready && !r.dirty), null, { timeout: 60000 });
    const img = await B.evaluate(() => T.db.list('chat.msg').find((r) => r.d.media).d);
    assert.strictEqual(img.text, 'صورة الرف');
    assert.ok(img.media.thumb.length > 500 && img.media.thumb.length <= 24000 && img.media.w === 2400);
    await A.goto(APP + '#/chat?room=herbs');
    await A.waitForSelector('.msg .msg-media img', { timeout: 30000 });
    await A.click('.msg .msg-media');
    await A.waitForSelector('.media-viewer .mv-body img[src^="blob:"]', { timeout: 30000 });
    assert.strictEqual(await A.$eval('.media-viewer .mv-body img', (i) => i.naturalWidth), 1920);
    await A.keyboard.press('Escape');
    ok('صورة: ضُغطت إلى 1920 بكسل، صورة مصغرة داخل الرسالة، والمدير فتحها كاملة');

    // «فيديو» 5 ميجابايت (3 أجزاء) من المدير — بايتات عشوائية تكفي لاختبار الرفع والتنزيل
    const vid = crypto.randomBytes(5 * 1024 * 1024 + 123);
    await A.setInputFiles('.chat-input input[type=file]', { name: 'clip.webm', mimeType: 'video/webm', buffer: vid });
    await A.waitForFunction(() => T.db.list('chat.msg').some((r) => r.d.media && r.d.media.kind === 'video' && r.d.media.ready && !r.dirty), null, { timeout: 90000 });
    const vm = await A.evaluate(() => T.db.list('chat.msg').find((r) => r.d.media && r.d.media.kind === 'video').d.media);
    assert.strictEqual(vm.parts, 3);
    await B.waitForSelector('.msg .msg-media.video', { timeout: 30000 });
    const got = await B.evaluate(async (m) => {
      const u = await T.media.load(m, 'herbs');
      const bl = await (await fetch(u)).blob();
      return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await bl.arrayBuffer()))).map((x) => x.toString(16).padStart(2, '0')).join('');
    }, vm);
    assert.strictEqual(got, crypto.createHash('sha256').update(vid).digest('hex'), 'الملف وصل مطابقاً');
    ok('فيديو 5 ميجابايت: رُفع على 3 أجزاء ووصل للهاتف مطابقاً بايت ببايت');

    // بدون إنترنت: صورة تنتظر ثم تُرفع تلقائياً
    await B.context().setOffline(true);
    await B.setInputFiles('.chat-input input[type=file]', { name: 'x.jpg', mimeType: 'image/jpeg', buffer: jpg });
    await B.waitForSelector('.msg.mine .media-status', { timeout: 10000 });
    await B.context().setOffline(false);
    await B.evaluate(() => { T.media.pump(); T.sync.now('online'); });
    await A.waitForFunction(() => T.db.list('chat.msg').filter((r) => r.d.media && r.d.media.ready).length === 3, null, { timeout: 60000 });
    ok('صورة أُرسلت بدون إنترنت ثم رُفعت تلقائياً عند عودة الاتصال');

    // المدير يحذف الفيديو: يختفي عند الجميع ومن Drive
    await A.evaluate((id) => T.chat.remove(T.db.list('chat.msg').find((r) => r.d.media && r.d.media.id === id).id), vm.id);
    await B.waitForSelector('.msg:has-text("تم حذف هذه الرسالة")', { timeout: 30000 });
    await new Promise((r) => setTimeout(r, 1000));
    assert.strictEqual((await api({ action: 'media.get', token: a.token, id: vm.id, part: 0 })).code, 'notfound');
    ok('حذف الفيديو وصل للهاتف وحُذف الملف من Drive');

    if (errs.length) throw new Error(errs.join('\n'));
    console.log('\nنجح اختبار الدردشة والمرفقات ✓');
  } finally { await b.close(); }
})().catch((e) => { console.error('✗ فشل:', e.message); process.exit(1); });
