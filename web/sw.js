/* عامل الخدمة: يجعل النظام يعمل بدون إنترنت على الهاتف ويحدّث نفسه تلقائياً */
const VERSION = 'taj-v1.3.2';
const CORE = [
  './', 'index.html', 'config.js', 'manifest.webmanifest', 'css/app.css', 'vendor/vue.js',
  'js/util.js', 'js/formula.js', 'js/defaults.js', 'js/db.js', 'js/backend.js', 'js/core.js', 'js/export.js', 'js/barcode.js', 'js/reports.js', 'js/ui.js',
  'js/views/login.js', 'js/views/modules.js', 'js/views/attendance.js', 'js/views/sales.js', 'js/views/products.js', 'js/views/invoice.js', 'js/views/manager.js', 'js/views/settings.js', 'js/app.js',
  'icons/logo.png', 'icons/icon-192.png', 'icons/favicon.png',
  'fonts/cairo-arabic-400-normal.woff2', 'fonts/cairo-arabic-600-normal.woff2', 'fonts/cairo-arabic-700-normal.woff2',
  'fonts/cairo-latin-400-normal.woff2', 'fonts/cairo-latin-600-normal.woff2', 'fonts/cairo-latin-700-normal.woff2',
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // لا نخزن طلبات الخادم
  // الشبكة أولاً (للحصول على آخر نسخة) ثم الذاكرة عند انقطاع الإنترنت
  e.respondWith(
    fetch(req).then((res) => {
      if (res && res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match('index.html')))
  );
});
