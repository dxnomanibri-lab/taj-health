/**
 * برنامج تاج الصحة لجهاز المحل (Windows)
 * - يعمل 24 ساعة: يبقى في شريط المهام عند الإغلاق، يبدأ مع تشغيل الويندوز، ويمنع السكون
 * - حفظ تلقائي لكل إدخال + نسخة احتياطية كل ساعة في «المستندات\تاج الصحة\نسخ احتياطية»
 * - تقرير PDF لكل شهر يحفظ تلقائياً في «المستندات\تاج الصحة\تقارير»
 * - يعيد تشغيل نفسه تلقائياً إذا تعطلت الصفحة
 */
'use strict';
const { app, BrowserWindow, Tray, Menu, ipcMain, dialog, shell, protocol, net, powerSaveBlocker, nativeImage, session } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

const APP_NAME = 'تاج الصحة';
const WEB_DIR = app.isPackaged ? path.join(process.resourcesPath, 'web') : path.join(__dirname, '..', 'web');
const ICON = path.join(__dirname, 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png');

app.setName(APP_NAME);
if (process.platform === 'win32') app.setAppUserModelId('om.tajhealth.desktop');

// نسخة واحدة فقط من البرنامج
if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);

let win = null;
let tray = null;
let quitting = false;
let settings = { autoStart: true, startHidden: false, kiosk: false };
const SETTINGS_FILE = () => path.join(app.getPath('userData'), 'desktop-settings.json');
function loadSettings() { try { settings = Object.assign(settings, JSON.parse(fs.readFileSync(SETTINGS_FILE(), 'utf8'))); } catch (e) { /* أول تشغيل */ } }
function saveSettings() { try { fs.writeFileSync(SETTINGS_FILE(), JSON.stringify(settings, null, 2)); } catch (e) { /* */ } }

// ---------------- المجلدات ----------------
function baseDir() {
  const d = path.join(app.getPath('documents'), APP_NAME);
  fs.mkdirSync(d, { recursive: true });
  return d;
}
function sub(name) { const d = path.join(baseDir(), name); fs.mkdirSync(d, { recursive: true }); return d; }
const safeName = (s) => String(s || 'ملف').replace(/[<>:"/\\|?*\u0000-\u001f]+/g, '-').slice(0, 150);
const stamp = () => { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '_' + p(d.getHours()) + p(d.getMinutes()); };

// ---------------- النافذة ----------------
function createWindow() {
  win = new BrowserWindow({
    width: 1366, height: 820, minWidth: 900, minHeight: 600,
    show: false,
    title: APP_NAME,
    icon: fs.existsSync(ICON) ? ICON : undefined,
    backgroundColor: '#f6f7f4',
    autoHideMenuBar: true,
    kiosk: !!settings.kiosk,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });
  win.removeMenu();
  win.loadURL('app://local/index.html');
  win.once('ready-to-show', () => { if (!settings.startHidden || !process.argv.includes('--hidden')) { win.maximize(); win.show(); } });

  // الإغلاق = إخفاء في شريط المهام (البرنامج يبقى يعمل ويزامن)
  win.on('close', (e) => {
    if (quitting) return;
    e.preventDefault();
    win.hide();
    if (tray && !settings.trayHintShown) {
      settings.trayHintShown = true; saveSettings();
      try { tray.displayBalloon({ title: APP_NAME, content: 'البرنامج ما زال يعمل ويزامن في الخلفية. افتحه من الأيقونة بجانب الساعة.' }); } catch (err) { /* */ }
    }
  });

  // روابط خارجية تفتح في المتصفح
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://')) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });

  // تعافٍ تلقائي من الأعطال
  win.webContents.on('render-process-gone', (e, d) => { log('renderer gone: ' + d.reason); setTimeout(() => win && !win.isDestroyed() && win.reload(), 1500); });
  let hangTimer = null;
  win.on('unresponsive', () => { log('unresponsive'); hangTimer = setTimeout(() => win && !win.isDestroyed() && win.webContents.forcefullyCrashRenderer(), 30000); });
  win.on('responsive', () => clearTimeout(hangTimer));
  win.webContents.on('did-fail-load', (e, code, desc) => { log('fail-load ' + code + ' ' + desc); setTimeout(() => win && !win.isDestroyed() && win.loadURL('app://local/index.html'), 3000); });

  // اختصارات: F5 تحديث، F11 ملء الشاشة، Ctrl+Shift+I أدوات المطور
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F5') { win.reload(); e.preventDefault(); }
    if (input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
    if (input.control && input.shift && input.key.toLowerCase() === 'i') { win.webContents.toggleDevTools(); e.preventDefault(); }
    if (input.control && (input.key === '=' || input.key === '+')) { win.webContents.setZoomLevel(win.webContents.getZoomLevel() + 0.5); e.preventDefault(); }
    if (input.control && input.key === '-') { win.webContents.setZoomLevel(win.webContents.getZoomLevel() - 0.5); e.preventDefault(); }
    if (input.control && input.key === '0') { win.webContents.setZoomLevel(0); e.preventDefault(); }
  });
}

function showWindow() {
  if (!win || win.isDestroyed()) createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

// ---------------- أيقونة شريط المهام ----------------
function buildTray() {
  const img = fs.existsSync(ICON) ? nativeImage.createFromPath(ICON) : nativeImage.createEmpty();
  tray = new Tray(img.isEmpty() ? img : img.resize({ width: 16, height: 16 }));
  tray.setToolTip(APP_NAME + ' — يعمل ويزامن');
  tray.on('click', showWindow);
  tray.on('double-click', showWindow);
  refreshTray();
}
function refreshTray() {
  if (!tray) return;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'فتح ' + APP_NAME, click: showWindow },
    { type: 'separator' },
    { label: 'التشغيل مع بدء الويندوز', type: 'checkbox', checked: !!settings.autoStart, click: (m) => { settings.autoStart = m.checked; saveSettings(); applyAutoStart(); } },
    { label: 'وضع الشاشة الكاملة (كشك)', type: 'checkbox', checked: !!settings.kiosk, click: (m) => { settings.kiosk = m.checked; saveSettings(); if (win) win.setKiosk(m.checked); } },
    { type: 'separator' },
    { label: 'فتح مجلد النسخ الاحتياطية', click: () => shell.openPath(sub('نسخ احتياطية')) },
    { label: 'فتح مجلد التقارير', click: () => shell.openPath(sub('تقارير')) },
    { label: 'إعادة تحميل', click: () => { showWindow(); win.reload(); } },
    { type: 'separator' },
    { label: 'إنهاء البرنامج نهائياً', click: confirmQuit },
  ]));
}
async function confirmQuit() {
  showWindow();
  const r = await dialog.showMessageBox(win, { type: 'warning', buttons: ['إنهاء', 'إلغاء'], defaultId: 1, cancelId: 1, title: APP_NAME, message: 'إنهاء البرنامج؟', detail: 'عند الإنهاء تتوقف المزامنة والنسخ الاحتياطي التلقائي على هذا الجهاز حتى تفتحه مرة أخرى.' });
  if (r.response === 0) { quitting = true; app.quit(); }
}
function applyAutoStart() {
  if (process.platform !== 'win32' && process.platform !== 'darwin') return;
  // النسخة المحمولة (Portable) تفك نفسها في مجلد مؤقت، فنسجل مسار الملف الأصلي
  const exe = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
  try { app.setLoginItemSettings({ openAtLogin: !!settings.autoStart, path: exe, args: ['--hidden'] }); } catch (e) { /* */ }
}

// ---------------- سجل الأخطاء ----------------
function log(msg) {
  try { fs.appendFileSync(path.join(app.getPath('userData'), 'desktop.log'), new Date().toISOString() + ' ' + msg + '\n'); } catch (e) { /* */ }
}

// ---------------- خدمات للواجهة ----------------
ipcMain.handle('post', async (e, url, body, timeoutMs) => {
  if (!/^https?:\/\//.test(url)) throw new Error('bad url');
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs || 45000);
  try {
    const res = await net.fetch(url, { method: 'POST', body, headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow', signal: ctrl.signal });
    return await res.text();
  } finally { clearTimeout(t); }
});

ipcMain.handle('saveFile', async (e, name, bytes) => {
  const def = path.join(sub('ملفات مصدرة'), safeName(name));
  const r = await dialog.showSaveDialog(win, { defaultPath: def, title: 'حفظ الملف' });
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, Buffer.from(bytes));
  shell.showItemInFolder(r.filePath);
  return r.filePath;
});

async function htmlToPdf(html, landscape, noMargins) {
  const tmp = path.join(app.getPath('temp'), 'taj-print-' + Date.now() + '.html');
  fs.writeFileSync(tmp, html, 'utf8');
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } });
  try {
    await w.loadURL(pathToFileURL(tmp).href);
    const land = landscape != null ? landscape : /size:\s*A4\s+landscape/i.test(html);
    return await w.webContents.printToPDF({ pageSize: 'A4', landscape: land, printBackground: true, preferCSSPageSize: true, margins: noMargins ? { top: 0, bottom: 0, left: 0, right: 0 } : { marginType: 'custom', top: 0.4, bottom: 0.4, left: 0.4, right: 0.4 } });
  } finally {
    w.destroy();
    fs.rm(tmp, () => {});
  }
}

ipcMain.handle('printHtml', async (e, html, opts) => {
  opts = opts || {};
  if (opts.pdf) {
    const pdf = await htmlToPdf(html, opts.landscape, !!opts.noMargins);
    const r = await dialog.showSaveDialog(win, { defaultPath: path.join(sub('ملفات مصدرة'), safeName(opts.fileName || 'تقرير.pdf')), filters: [{ name: 'PDF', extensions: ['pdf'] }], title: 'حفظ PDF' });
    if (r.canceled || !r.filePath) return null;
    fs.writeFileSync(r.filePath, pdf);
    shell.openPath(r.filePath);
    return r.filePath;
  }
  const tmp = path.join(app.getPath('temp'), 'taj-print-' + Date.now() + '.html');
  fs.writeFileSync(tmp, html, 'utf8');
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } });
  await w.loadURL(pathToFileURL(tmp).href);
  return new Promise((resolve) => {
    w.webContents.print({ silent: false, printBackground: true }, (ok) => { w.destroy(); fs.rm(tmp, () => {}); resolve(ok); });
  });
});

ipcMain.handle('autoBackup', async (e, json) => {
  const dir = sub('نسخ احتياطية');
  const file = path.join(dir, 'نسخة-' + stamp().slice(0, 10) + '.json');
  fs.writeFileSync(file + '.tmp', json, 'utf8');
  fs.renameSync(file + '.tmp', file);
  // الاحتفاظ بآخر 90 يوماً
  const files = fs.readdirSync(dir).filter((f) => /^نسخة-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
  for (const f of files.slice(0, Math.max(0, files.length - 90))) fs.rmSync(path.join(dir, f), { force: true });
  return file;
});

ipcMain.handle('saveReport', async (e, html, fileName, ym) => {
  const dir = sub(path.join('تقارير', String(ym || '').slice(0, 4) || 'أخرى'));
  const file = path.join(dir, safeName(fileName));
  const pdf = await htmlToPdf(html);
  fs.writeFileSync(file, pdf);
  return file;
});

ipcMain.handle('openBackups', () => shell.openPath(sub('نسخ احتياطية')));
ipcMain.handle('info', () => ({ version: app.getVersion(), dir: baseDir(), autoStart: settings.autoStart }));

// ---------------- تشغيل ----------------
app.on('second-instance', showWindow);

app.whenReady().then(() => {
  loadSettings();
  // ملفات الواجهة من داخل البرنامج: app://local/...
  protocol.handle('app', (req) => {
    const u = new URL(req.url);
    let p = decodeURIComponent(u.pathname);
    if (p === '/' || !p) p = '/index.html';
    const file = path.normalize(path.join(WEB_DIR, p));
    if (!file.startsWith(WEB_DIR)) return new Response('forbidden', { status: 403 });
    return net.fetch(pathToFileURL(file).href);
  });
  // السماح للصفحة بالتخزين الدائم
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(['persistent-storage', 'notifications', 'clipboard-sanitized-write', 'fullscreen'].includes(perm)));

  powerSaveBlocker.start('prevent-app-suspension');
  applyAutoStart();
  createWindow();
  buildTray();
});

// قبل الإنهاء: نطلب من الواجهة حفظ كل شيء
app.on('before-quit', (e) => {
  quitting = true;
  if (win && !win.isDestroyed() && !app._flushed) {
    e.preventDefault();
    app._flushed = true;
    const done = () => app.quit();
    ipcMain.once('flushed', done);
    win.webContents.send('before-quit');
    setTimeout(done, 4000);
  }
});
app.on('window-all-closed', () => { /* يبقى يعمل في شريط المهام */ });
process.on('uncaughtException', (err) => log('uncaught: ' + (err && err.stack)));
