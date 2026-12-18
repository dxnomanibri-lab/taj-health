/**
 * ===================== خادم نظام تاج الصحة =====================
 * يعمل مجاناً على Google Apps Script، ويحفظ كل البيانات في ملف Google Sheets هذا.
 *
 * طريقة التركيب (مرة واحدة):
 *  1) افتح ملف Google Sheets جديد ← الإضافات (Extensions) ← Apps Script
 *  2) احذف أي كود موجود والصق هذا الملف كاملاً ← احفظ
 *  3) نشر (Deploy) ← نشر جديد (New deployment) ← النوع: تطبيق ويب (Web app)
 *       - التنفيذ بصفة (Execute as): أنا (Me)
 *       - من يمكنه الوصول (Who has access): أي شخص (Anyone)
 *  4) وافق على الأذونات ← انسخ رابط تطبيق الويب (ينتهي بـ /exec) وضعه في النظام
 *  5) مهم: من القائمة أعلى المحرر اختر الدالة setup ← تشغيل (Run) ← وافق على كل الأذونات (ومنها Google Drive)
 *     تُحفظ صور وفيديو الدردشة في مجلد «تاج الصحة - مرفقات الدردشة» بجانب هذا الملف في Drive
 *
 * التحديث لاحقاً (بدون تغيير الرابط):
 *  اضغط داخل الكود ← Ctrl+A (تحديد الكل) ← Delete حتى يصبح المحرر فارغاً تماماً ← الصق الكود الجديد ← حفظ
 *  ← شغّل setup ووافق على الأذونات — يجب أن تظهر «الدردشة مفعّلة ✓» (إن لم تظهر فما زال جزء من الكود القديم موجوداً)
 *  ← نشر (Deploy) ← إدارة عمليات النشر (Manage deployments) ← ✏️ تعديل ← الإصدار (Version): إصدار جديد (New version) ← نشر
 *
 * الحساب الافتراضي للمدير:  BADER / 123456  (غيّره بعد أول دخول)
 * (في الإصدارات القديمة كان اسمه DADER خطأً — يُعاد تسميته تلقائياً إلى BADER مع الإبقاء على كلمة مروره)
 * نسيت كلمة مرور المدير؟ من قائمة «تاج الصحة» في الملف ← «إعادة كلمة مرور المدير».
 * ================================================================
 */

var VERSION = '1.1.1';
var SHEETS = {
  log: ['rev', 'id', 'c', 'u', 'by', 'via', 'del', 'srv', 'data'],
  users: ['key', 'username', 'name', 'role', 'ws', 'active', 'salt', 'hash', 'profile', 'created', 'updated', 'fails', 'lockUntil'],
  sessions: ['token', 'key', 'created', 'device'],
  meta: ['k', 'v'],
};
var ALL_SCOPES = ['sys', 'att', 'chat', 'dxn', 'herbs', 'mgr'];
var SHOP_SCOPES = ['dxn', 'herbs'];
var TOKEN_DAYS = 180;
var MAX_DATA = 45000;
var PULL_SCAN = 2500;
var ADMIN_KEY = 'bader', ADMIN_USER = 'BADER';
// حسابات أعيدت تسميتها: الاسم القديم ← الجديد (تبقى كلمة المرور كما هي)
var RENAMED_USERS = { dader: 'bader' };
var PUBLIC_FIELDS = ['username', 'name', 'role', 'ws', 'active', 'phone', 'job', 'color', 'rate', 'shop', 'schedule', 'note', 'canClockPhone', 'created'];

// ============================== نقاط الدخول ==============================
function doPost(e) {
  var out;
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    out = handle(body);
  } catch (err) {
    out = { ok: false, code: err.code || 'error', error: err.message || String(err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  if (e && e.parameter && e.parameter.payload) return doPost({ postData: { contents: e.parameter.payload } });
  var probs = codeProblems_();
  var out = { ok: true, app: 'taj-health-server', version: VERSION, chat: !probs.length, message: probs.length ? '⚠️ الخادم يعمل لكن يوجد كود قديم متبقٍ في Apps Script — احذف كل الكود والصق Code.gs الجديد' : 'الخادم يعمل ✓ — الدردشة مفعّلة ✓', time: new Date().toISOString() };
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function onOpen() {
  try {
    SpreadsheetApp.getUi().createMenu('تاج الصحة')
      .addItem('تهيئة / فحص الخادم', 'setup')
      .addItem('إعادة كلمة مرور المدير إلى 123456', 'resetAdminPassword')
      .addItem('تسجيل خروج كل الأجهزة', 'clearSessions')
      .addToUi();
  } catch (e) { /* يعمل فقط داخل الملف */ }
}

function err(code, msg) { var e = new Error(msg); e.code = code; return e; }

function handle(b) {
  setup_();
  var a = b.action;
  if (a === 'ping') return { ok: true, name: ss_().getName(), version: VERSION, chat: !codeProblems_().length, time: Date.now() };
  if (a === 'login') return login_(b);
  var s = auth_(b.token);
  switch (a) {
    case 'logout': deleteSession_(b.token); return { ok: true };
    case 'me': return { ok: true, user: publicUser_(s.user) };
    case 'pull': return pull_(s, b.since || {}, b.limit);
    case 'push': return push_(s, b.records || []);
    case 'password.change': return changePassword_(s, b.oldPassword, b.newPassword);
    case 'users.list': requireAdmin_(s); return { ok: true, users: listUsers_().map(publicUser_) };
    case 'users.save': requireAdmin_(s); return saveUser_(s, b.user || {}, b.password);
    case 'users.delete': requireAdmin_(s); return deleteUser_(s, b.username);
    case 'admin.info': requireAdmin_(s); return { ok: true, info: info_() };
    case 'admin.compact': requireAdmin_(s); return compact_();
    case 'admin.views': requireAdmin_(s); return buildViews_(b.modules || {}, b.staff || {});
    case 'media.put': return mediaPut_(s, b);
    case 'media.get': return mediaGet_(s, b);
    case 'media.del': return mediaDel_(s, b);
  }
  throw err('badaction', 'عملية غير معروفة: ' + a);
}

// ============================== التخزين ==============================
var _ss = null, _sheets = {}, _ready = false;
function ss_() { return _ss || (_ss = SpreadsheetApp.getActiveSpreadsheet()); }
function sheet_(name) {
  if (_sheets[name]) return _sheets[name];
  var sh = ss_().getSheetByName(name);
  if (!sh) {
    sh = ss_().insertSheet(name);
    sh.getRange(1, 1, 1, SHEETS[name].length).setValues([SHEETS[name]]);
    sh.setFrozenRows(1);
  }
  _sheets[name] = sh;
  return sh;
}
function cache_() { return CacheService.getScriptCache(); }
/** كتابة صفوف في نهاية الورقة مع توسيعها عند الحاجة (النص يبقى نصاً: 0501 لا يتحول إلى 501) */
function writeRows_(sh, startRow, rows, asText) {
  if (!rows.length) return;
  var need = startRow + rows.length - 1;
  var max = sh.getMaxRows();
  if (need > max) sh.insertRowsAfter(max, need - max + 500);
  var rg = sh.getRange(startRow, 1, rows.length, rows[0].length);
  if (asText) rg.setNumberFormat('@');
  rg.setValues(rows);
}
function appendRow_(sh, row, asText) { writeRows_(sh, sh.getLastRow() + 1, [row], asText); }
var ID_RE = /^[A-Za-z0-9_.:\-\u0600-\u06FF]{1,160}$/;
var C_RE = /^[a-z][a-z0-9_]*(\.[a-z0-9_]+){0,3}$/i;
function cleanBy_(v, def) { v = String(v || '').slice(0, 40); return /^[=+\-@]/.test(v) || !v ? def : v; }

function setup_() {
  if (_ready) return;
  var c = cache_();
  if (c.get('ready') === VERSION) { _ready = true; return; }
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    for (var n in SHEETS) sheet_(n);
    if (!metaGet_('epoch')) metaSet_('epoch', Utilities.getUuid().slice(0, 8));
    if (!listUsers_().length) {
      var admin = newAdmin_();
      writeUser_(admin, true);
      appendLog_([{ id: 'sys.staff:' + ADMIN_KEY, c: 'sys.staff', u: admin.created, by: 'system', del: 0, d: publicUser_(admin) }], 'system');
    }
    migrateUsers_();
  } finally { lock.releaseLock(); }
  c.put('ready', VERSION, 21600);
  _ready = true;
}
function newAdmin_() {
  var salt = Utilities.getUuid(), now = Date.now();
  return { key: ADMIN_KEY, username: ADMIN_USER, name: 'المدير', role: 'admin', ws: ['dxn', 'herbs', 'mgr'], active: true, salt: salt, hash: hash_('123456', salt), profile: {}, created: now, updated: now, fails: 0, lockUntil: 0 };
}
/** إعادة تسمية الحسابات القديمة (DADER ← BADER) مع الإبقاء على كلمة المرور والصلاحيات. آمنة للتكرار. */
function migrateUsers_() {
  for (var old in RENAMED_USERS) {
    var key = RENAMED_USERS[old];
    cache_().remove('users');
    var u = findUser_(old);
    if (!u || findUser_(key)) continue;
    var now = Date.now();
    u.key = key; u.username = key.toUpperCase(); u.updated = now;
    writeUser_(u);
    // جلسات الاسم القديم تنتهي، فيسجل الدخول بالاسم الجديد
    var sh = sheet_('sessions'), n = sh.getLastRow() - 1;
    if (n > 0) {
      var vals = sh.getRange(2, 1, n, 2).getValues();
      for (var i = vals.length - 1; i >= 0; i--) if (vals[i][1] === old) { cache_().remove('t:' + vals[i][0]); sh.deleteRow(i + 2); }
    }
    appendLog_([
      { id: 'sys.staff:' + old, c: 'sys.staff', u: now, by: 'system', del: 1, d: {} },
      { id: 'sys.staff:' + key, c: 'sys.staff', u: now, by: 'system', del: 0, d: publicUser_(u) },
    ], 'system');
  }
}
function setup() {
  cache_().remove('ready');
  setup_();
  var media = '';
  try { media = '\nمجلد مرفقات الدردشة: ' + mediaFolder_().getName() + ' ✓'; } catch (e) { media = '\n⚠️ مجلد المرفقات: ' + e.message; }
  var probs = codeProblems_();
  var code = probs.length
    ? '\n\n⚠️ يوجد جزء من الكود القديم ما زال في الملف (' + probs.join('، ') + ').\nاضغط داخل الكود ← Ctrl+A ← Delete حتى يصبح فارغاً، ثم الصق Code.gs الجديد مرة أخرى واحفظ وشغّل setup.'
    : '\nالدردشة مفعّلة ✓ — الإصدار ' + VERSION;
  try { SpreadsheetApp.getUi().alert('الخادم جاهز ✓\nعدد السجلات: ' + (sheet_('log').getLastRow() - 1) + '\nعدد المستخدمين: ' + listUsers_().length + media + code); } catch (e) { Logger.log('الخادم جاهز ✓' + media + code); }
}

/** فحص أن الكود الذي يعمل هو الجديد بالكامل: إذا بقي جزء من كود قديم بعد اللصق تحل دواله محل الجديدة بصمت
 * (فيظهر الإصدار الجديد لكن الدردشة لا تعمل). نختبر السلوك نفسه بدل رقم الإصدار. */
function codeProblems_() {
  var out = [];
  try { if (ALL_SCOPES.indexOf('chat') < 0) out.push('النطاقات'); } catch (e) { out.push('النطاقات'); }
  var emp = { admin: false, sup: false, key: 'test', user: { ws: [] } };
  try { if (scopes_(emp).indexOf('chat') < 0) out.push('صلاحيات القراءة'); } catch (e) { out.push('صلاحيات القراءة'); }
  try { if (!canWrite_(emp, 'chat.msg', 'chat.msg:all:test:1')) out.push('صلاحيات الإرسال'); } catch (e) { out.push('صلاحيات الإرسال'); }
  if (typeof migrateUsers_ !== 'function') out.push('حساب BADER');
  return out;
}

function metaGet_(k) {
  var sh = sheet_('meta');
  var n = sh.getLastRow() - 1;
  if (n < 1) return null;
  var vals = sh.getRange(2, 1, n, 2).getValues();
  for (var i = 0; i < vals.length; i++) if (vals[i][0] === k) return String(vals[i][1]);
  return null;
}
function metaSet_(k, v) {
  var sh = sheet_('meta');
  var n = sh.getLastRow() - 1;
  if (n > 0) {
    var vals = sh.getRange(2, 1, n, 1).getValues();
    for (var i = 0; i < vals.length; i++) if (vals[i][0] === k) { sh.getRange(i + 2, 2).setValue(v); cache_().remove('meta:' + k); return; }
  }
  appendRow_(sh, [k, v], true);
}
function epoch_() {
  var c = cache_(), e = c.get('meta:epoch');
  if (e) return e;
  e = metaGet_('epoch');
  c.put('meta:epoch', e, 21600);
  return e;
}

// ============================== كلمات المرور ==============================
function sha256hex_(s) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8);
  var out = '';
  for (var i = 0; i < bytes.length; i++) { var b = (bytes[i] + 256) % 256; out += (b < 16 ? '0' : '') + b.toString(16); }
  return out;
}
function latinDigits_(s) {
  return String(s == null ? '' : s).replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
    .replace(/[\u06F0-\u06F9]/g, function (d) { return String(d.charCodeAt(0) - 0x06F0); });
}
function hash_(pw, salt) {
  var h = sha256hex_(salt + '|' + latinDigits_(pw));
  for (var i = 0; i < 300; i++) h = sha256hex_(h + salt);
  return h;
}
function norm_(u) { return latinDigits_(u || '').trim().toLowerCase(); }

// ============================== المستخدمون ==============================
function listUsers_() {
  var c = cache_(), j = c.get('users');
  if (j) return JSON.parse(j);
  var sh = sheet_('users');
  var n = sh.getLastRow() - 1;
  var out = [];
  if (n > 0) {
    var vals = sh.getRange(2, 1, n, SHEETS.users.length).getValues();
    for (var i = 0; i < vals.length; i++) {
      var r = vals[i];
      if (!r[0]) continue;
      out.push({ key: String(r[0]), username: String(r[1]), name: String(r[2]), role: String(r[3]), ws: parseJson_(r[4], []), active: r[5] !== false && r[5] !== 'FALSE', salt: String(r[6]), hash: String(r[7]), profile: parseJson_(r[8], {}), created: +r[9] || 0, updated: +r[10] || 0, fails: +r[11] || 0, lockUntil: +r[12] || 0, row: i + 2 });
    }
  }
  c.put('users', JSON.stringify(out), 300);
  return out;
}
function parseJson_(v, d) { try { return v ? JSON.parse(v) : d; } catch (e) { return d; } }
function findUser_(key) { var l = listUsers_(); for (var i = 0; i < l.length; i++) if (l[i].key === key) return l[i]; return null; }
function writeUser_(u, isNew) {
  var sh = sheet_('users');
  var row = [u.key, u.username, u.name, u.role, JSON.stringify(u.ws || []), u.active !== false, u.salt, u.hash, JSON.stringify(u.profile || {}), u.created, u.updated, u.fails || 0, u.lockUntil || 0];
  if (isNew || !u.row) appendRow_(sh, row, true);
  else { var rg = sh.getRange(u.row, 1, 1, row.length); rg.setNumberFormat('@'); rg.setValues([row]); }
  cache_().remove('users');
}
function publicUser_(u) {
  var o = {};
  var p = u.profile || {};
  for (var k in p) o[k] = p[k];
  o.username = u.username; o.name = u.name; o.role = u.role; o.ws = u.ws || []; o.active = u.active !== false; o.created = u.created;
  var out = {};
  for (var i = 0; i < PUBLIC_FIELDS.length; i++) if (o[PUBLIC_FIELDS[i]] !== undefined) out[PUBLIC_FIELDS[i]] = o[PUBLIC_FIELDS[i]];
  return out;
}

function login_(b) {
  var key = norm_(b.username);
  var u = findUser_(key);
  if (!u && RENAMED_USERS[key] && findUser_(RENAMED_USERS[key])) throw err('badlogin', 'تم تغيير اسم المستخدم إلى ' + RENAMED_USERS[key].toUpperCase() + ' — ادخل به بنفس كلمة المرور');
  if (!u) throw err('badlogin', 'اسم المستخدم أو كلمة المرور غير صحيحة');
  var now = Date.now();
  if (u.lockUntil && u.lockUntil > now) throw err('locked', 'تم إيقاف الدخول مؤقتاً بسبب محاولات خاطئة كثيرة — حاول بعد ' + Math.ceil((u.lockUntil - now) / 60000) + ' دقيقة');
  if (hash_(String(b.password || ''), u.salt) !== u.hash) {
    u.fails = (u.fails || 0) + 1;
    if (u.fails >= 6) { u.lockUntil = now + 10 * 60000; u.fails = 0; }
    writeUser_(u);
    throw err('badlogin', 'اسم المستخدم أو كلمة المرور غير صحيحة');
  }
  if (u.active === false) throw err('disabled', 'هذا الحساب موقوف — راجع المدير');
  if (u.fails || u.lockUntil) { u.fails = 0; u.lockUntil = 0; writeUser_(u); }
  var token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  appendRow_(sheet_('sessions'), [token, key, String(now), cleanBy_(b.device, '-')], true);
  cache_().put('t:' + token, key, 21600);
  return { ok: true, token: token, user: publicUser_(u), mustChange: latinDigits_(b.password) === '123456' };
}

function auth_(token) {
  if (!token) throw err('auth', 'يجب تسجيل الدخول');
  var c = cache_();
  var key = c.get('t:' + token);
  if (!key) {
    var sh = sheet_('sessions');
    var n = sh.getLastRow() - 1;
    if (n > 0) {
      var vals = sh.getRange(2, 1, n, 3).getValues();
      for (var i = vals.length - 1; i >= 0; i--) {
        if (vals[i][0] === token) {
          if (Date.now() - (+vals[i][2] || 0) > TOKEN_DAYS * 86400000) break;
          key = String(vals[i][1]);
          break;
        }
      }
    }
    if (!key) throw err('auth', 'انتهت الجلسة — سجّل الدخول مرة أخرى');
    c.put('t:' + token, key, 21600);
  }
  var u = findUser_(key);
  if (!u || u.active === false) throw err('auth', 'الحساب غير موجود أو موقوف');
  return { key: key, user: u, admin: u.role === 'admin', sup: u.role === 'admin' || u.role === 'supervisor' };
}
function deleteSession_(token) {
  var sh = sheet_('sessions');
  var n = sh.getLastRow() - 1;
  if (n < 1) return;
  var vals = sh.getRange(2, 1, n, 1).getValues();
  for (var i = vals.length - 1; i >= 0; i--) if (vals[i][0] === token) sh.deleteRow(i + 2);
  cache_().remove('t:' + token);
}
function clearSessions() {
  var sh = sheet_('sessions');
  if (sh.getLastRow() > 1) sh.deleteRows(2, sh.getLastRow() - 1);
  try { SpreadsheetApp.getUi().alert('تم تسجيل خروج كل الأجهزة. (قد تبقى الجلسات المخزنة مؤقتاً حتى 6 ساعات)'); } catch (e) { /* */ }
}
function requireAdmin_(s) { if (!s.admin) throw err('forbidden', 'هذه العملية للمدير العام فقط'); }

function saveUser_(s, user, password) {
  var key = norm_(user.username);
  if (!/^[a-z0-9_.\-؀-ۿ]{2,32}$/.test(key)) throw err('invalid', 'اسم المستخدم غير صالح (حروف وأرقام بدون مسافات)');
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    cache_().remove('users');
    var u = findUser_(key);
    var isNew = !u;
    var now = Date.now();
    if (isNew) {
      if (!password) throw err('invalid', 'أدخل كلمة مرور للمستخدم الجديد');
      u = { key: key, username: String(user.username).trim(), created: now, fails: 0, lockUntil: 0 };
    }
    u.name = String(user.name || u.name || key);
    u.role = ['admin', 'supervisor', 'employee'].indexOf(user.role) >= 0 ? user.role : 'employee';
    u.ws = Array.isArray(user.ws) ? user.ws.map(String) : [];
    u.active = user.active !== false;
    var prof = {};
    var keys = ['phone', 'job', 'color', 'rate', 'shop', 'schedule', 'note', 'canClockPhone'];
    for (var i = 0; i < keys.length; i++) if (user[keys[i]] !== undefined && user[keys[i]] !== null && user[keys[i]] !== '') prof[keys[i]] = user[keys[i]];
    u.profile = prof;
    u.updated = now;
    if (password) {
      if (String(password).length < 4) throw err('invalid', 'كلمة المرور قصيرة (4 أحرف على الأقل)');
      u.salt = Utilities.getUuid();
      u.hash = hash_(String(password), u.salt);
      u.fails = 0; u.lockUntil = 0;
    }
    var others = listUsers_().filter(function (x) { return x.key !== key && x.role === 'admin' && x.active !== false; });
    if (!others.length && (u.role !== 'admin' || u.active === false)) throw err('invalid', 'يجب أن يبقى مدير عام واحد فعال على الأقل');
    writeUser_(u, isNew);
    appendLog_([{ id: 'sys.staff:' + key, c: 'sys.staff', u: now, by: s.key, del: 0, d: publicUser_(u) }], s.key);
    return { ok: true, user: publicUser_(u) };
  } finally { lock.releaseLock(); }
}

function deleteUser_(s, username) {
  var key = norm_(username);
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    cache_().remove('users');
    var u = findUser_(key);
    if (!u) throw err('notfound', 'المستخدم غير موجود');
    var others = listUsers_().filter(function (x) { return x.key !== key && x.role === 'admin' && x.active !== false; });
    if (!others.length) throw err('invalid', 'لا يمكن حذف آخر مدير عام');
    sheet_('users').deleteRow(u.row);
    cache_().remove('users');
    appendLog_([{ id: 'sys.staff:' + key, c: 'sys.staff', u: Date.now(), by: s.key, del: 1, d: {} }], s.key);
    var sh = sheet_('sessions');
    var n = sh.getLastRow() - 1;
    if (n > 0) {
      var vals = sh.getRange(2, 1, n, 2).getValues();
      for (var i = vals.length - 1; i >= 0; i--) if (vals[i][1] === key) { cache_().remove('t:' + vals[i][0]); sh.deleteRow(i + 2); }
    }
    return { ok: true };
  } finally { lock.releaseLock(); }
}

function changePassword_(s, oldPw, newPw) {
  var u = findUser_(s.key);
  if (hash_(String(oldPw || ''), u.salt) !== u.hash) throw err('badlogin', 'كلمة المرور الحالية غير صحيحة');
  if (String(newPw || '').length < 4) throw err('invalid', 'كلمة المرور الجديدة قصيرة (4 أحرف على الأقل)');
  u.salt = Utilities.getUuid();
  u.hash = hash_(String(newPw), u.salt);
  u.updated = Date.now();
  writeUser_(u);
  return { ok: true };
}

function resetAdminPassword() {
  setup_();
  cache_().remove('users');
  migrateUsers_();
  cache_().remove('users');
  var u = findUser_(ADMIN_KEY);
  var now = Date.now();
  if (!u) {
    u = newAdmin_();
    writeUser_(u, true);
    appendLog_([{ id: 'sys.staff:' + ADMIN_KEY, c: 'sys.staff', u: now, by: 'system', del: 0, d: publicUser_(u) }], 'system');
  } else {
    u.salt = Utilities.getUuid(); u.hash = hash_('123456', u.salt); u.active = true; u.role = 'admin'; u.fails = 0; u.lockUntil = 0; u.updated = now;
    writeUser_(u);
  }
  try { SpreadsheetApp.getUi().alert('تمت إعادة كلمة مرور ' + ADMIN_USER + ' إلى 123456 ✓'); } catch (e) { /* */ }
}

// ============================== الصلاحيات على البيانات ==============================
function scopes_(s) {
  if (s.admin) return ALL_SCOPES.slice();
  var out = ['sys', 'att', 'chat'];
  var ws = s.user.ws || [];
  for (var i = 0; i < ws.length; i++) if (out.indexOf(ws[i]) < 0) out.push(ws[i]);
  return out;
}
function hasShop_(s) {
  if (s.sup) return true;
  var ws = s.user.ws || [];
  for (var i = 0; i < SHOP_SCOPES.length; i++) if (ws.indexOf(SHOP_SCOPES[i]) >= 0) return true;
  return false;
}
function scopeOf_(c) { var sc = String(c).split('.')[0]; return ALL_SCOPES.indexOf(sc) >= 0 ? sc : 'sys'; }
// الدردشة: المعرّف chat.msg:<الغرفة>:<المرسل>:<الوقت> — الغرفة all للجميع أو مفتاح واجهة لأصحابها
function chatParts_(id) { var p = String(id).split(':'); return { room: p[1] || '', author: p[2] || '' }; }
function canRoom_(s, room) { return s.admin || room === 'all' || (s.user.ws || []).indexOf(room) >= 0; }
function canRead_(s, scopes, c, id) {
  var sc = scopeOf_(c);
  if (scopes.indexOf(sc) < 0) return false;
  if (sc === 'att' && !hasShop_(s)) return String(id).indexOf('att.days:' + s.key + ':') === 0;
  if (sc === 'chat') return c === 'chat.msg' && canRoom_(s, chatParts_(id).room);
  return true;
}
function canWrite_(s, c, id) {
  var sc = scopeOf_(c);
  if (c === 'sys.staff') return false;
  if (sc === 'chat') {
    if (c !== 'chat.msg') return false;
    var cp = chatParts_(id);
    if (!canRoom_(s, cp.room)) return false;
    return s.admin || cp.author === s.key; // كل شخص يرسل ويعدل رسائله فقط، والمدير يستطيع حذف أي رسالة
  }
  if (s.admin) return true;
  if (sc === 'sys') return c === 'sys.notes' && s.sup;
  if (sc === 'att') return hasShop_(s) || String(id).indexOf('att.days:' + s.key + ':') === 0;
  return (s.user.ws || []).indexOf(sc) >= 0;
}

// ============================== مرفقات الدردشة (صور وفيديو) ==============================
// تحفظ في Google Drive داخل مجلد بجانب هذا الملف، مقسمة إلى أجزاء (حتى 2 ميجابايت تقريباً لكل جزء).
// المعرّف: <الغرفة>:<المرسل>:<رمز> — نفس قواعد الدردشة: كل شخص يرفع باسمه في غرفه، والقراءة لأصحاب الغرفة.
var MEDIA_FOLDER = 'تاج الصحة - مرفقات الدردشة';
var MEDIA_MAX_PARTS = 40;
var MEDIA_PART_B64 = 3000000;
function mediaFolder_() {
  var c = cache_();
  var id = c.get('meta:mediaFolder') || metaGet_('mediaFolder');
  if (id) {
    try { var f = DriveApp.getFolderById(id); if (!f.isTrashed()) { c.put('meta:mediaFolder', id, 21600); return f; } } catch (e) { /* يُنشأ من جديد */ }
  }
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    id = metaGet_('mediaFolder'); // ربما أنشأه طلب آخر أثناء الانتظار
    if (id) { try { var f2 = DriveApp.getFolderById(id); if (!f2.isTrashed()) { c.put('meta:mediaFolder', id, 21600); return f2; } } catch (e) { /* */ } }
    var folder = null;
    try { var ps = DriveApp.getFileById(ss_().getId()).getParents(); if (ps.hasNext()) folder = ps.next().createFolder(MEDIA_FOLDER); } catch (e) { /* */ }
    if (!folder) folder = DriveApp.createFolder(MEDIA_FOLDER);
    metaSet_('mediaFolder', folder.getId());
    c.put('meta:mediaFolder', folder.getId(), 21600);
    return folder;
  } finally { lock.releaseLock(); }
}
function mediaParts_(id) {
  var m = /^([a-z0-9_\-]{1,24}):([^:\/\\"'<>]{1,40}):([a-z0-9]{4,32})$/i.exec(String(id || ''));
  if (!m) throw err('invalid', 'معرّف مرفق غير صالح');
  return { room: m[1], author: m[2] };
}
function mediaName_(id, part) { return 'm_' + Utilities.base64EncodeWebSafe(String(id)).replace(/=+$/, '') + '.' + part; }
function mediaPut_(s, b) {
  var mp = mediaParts_(b.id);
  var mine = mp.author === s.key || (s.admin && RENAMED_USERS[mp.author] === s.key); // رفع معلّق من قبل إعادة تسمية الحساب
  if (!canRoom_(s, mp.room) || !mine) throw err('forbidden', 'لا يمكنك الإرسال في هذه الغرفة');
  var part = Number(b.part), parts = Number(b.parts), data = String(b.data || '');
  if (!(parts >= 1 && parts <= MEDIA_MAX_PARTS && part >= 0 && part < parts && part % 1 === 0)) throw err('invalid', 'جزء غير صالح');
  if (!data || data.length > MEDIA_PART_B64) throw err('invalid', 'حجم الجزء غير مسموح');
  var mime = String(b.mime || '');
  if (!/^(image|video)\/[a-z0-9.+\-]{1,40}$/i.test(mime)) throw err('invalid', 'نوع الملف غير مسموح (صور وفيديو فقط)');
  var folder = mediaFolder_(), name = mediaName_(b.id, part);
  var old = folder.getFilesByName(name);
  while (old.hasNext()) old.next().setTrashed(true); // إعادة المحاولة تستبدل الجزء
  folder.createFile(Utilities.newBlob(Utilities.base64Decode(data), mime, name));
  return { ok: true, part: part };
}
function mediaGet_(s, b) {
  var mp = mediaParts_(b.id);
  if (!canRoom_(s, mp.room)) throw err('forbidden', 'لا تملك صلاحية هذه الغرفة');
  var part = Number(b.part) || 0;
  var it = mediaFolder_().getFilesByName(mediaName_(b.id, part));
  if (!it.hasNext()) throw err('notfound', 'المرفق غير موجود — ربما حُذف أو لم يكتمل رفعه بعد');
  var blob = it.next().getBlob();
  return { ok: true, part: part, mime: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()) };
}
function mediaDel_(s, b) {
  var mp = mediaParts_(b.id);
  if (!(s.admin || mp.author === s.key)) throw err('forbidden', 'لا يمكنك حذف هذا المرفق');
  var parts = Math.min(MEDIA_MAX_PARTS, Number(b.parts) || 1), folder = mediaFolder_(), n = 0;
  for (var i = 0; i < parts; i++) {
    var it = folder.getFilesByName(mediaName_(b.id, i));
    while (it.hasNext()) { it.next().setTrashed(true); n++; }
  }
  return { ok: true, deleted: n };
}

// ============================== المزامنة ==============================
function lastRev_() {
  var c = cache_().get('lastRev');
  if (c != null) return +c;
  var r = sheet_('log').getLastRow() - 1;
  cache_().put('lastRev', String(r), 21600);
  return r;
}

function appendLog_(recs, via) {
  if (!recs.length) return [];
  var sh = sheet_('log');
  var base = sh.getLastRow() - 1;
  var now = Date.now();
  var rows = [];
  for (var i = 0; i < recs.length; i++) {
    var r = recs[i];
    rows.push([base + i + 1, r.id, r.c, +r.u || now, cleanBy_(r.by, via || ''), via || '', r.del ? 1 : 0, now, JSON.stringify(r.d || {})]);
  }
  writeRows_(sh, base + 2, rows, false);
  cache_().put('lastRev', String(base + rows.length), 21600);
  return rows.map(function (x) { return x[0]; });
}

function push_(s, records) {
  var results = [];
  var ok = [];
  for (var i = 0; i < records.length; i++) {
    var r = records[i];
    if (!r || !ID_RE.test(String(r.id || '')) || !C_RE.test(String(r.c || '')) || String(r.id).indexOf(r.c + ':') !== 0) { results.push({ id: r && r.id, ok: false, code: 'invalid', error: 'سجل غير صالح' }); continue; }
    if (r.c === 'sys.staff') { results.push({ id: r.id, ok: true, rev: 0, ignored: true }); continue; } // المستخدمون يُدارون من الخادم فقط
    if (!canWrite_(s, r.c, r.id)) { results.push({ id: r.id, ok: false, code: 'forbidden', error: 'لا تملك صلاحية التعديل على ' + r.c }); continue; }
    var json = JSON.stringify(r.d || {});
    if (json.length > MAX_DATA) { results.push({ id: r.id, ok: false, code: 'toolarge', error: 'السجل كبير جداً' }); continue; }
    ok.push(r);
    results.push(null);
  }
  if (ok.length) {
    var lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try {
      var revs = appendLog_(ok, s.key);
      var j = 0;
      for (var k = 0; k < results.length; k++) if (results[k] === null) { results[k] = { id: ok[j].id, ok: true, rev: revs[j] }; j++; }
    } finally { lock.releaseLock(); }
  }
  return { ok: true, results: results, rev: lastRev_() };
}

function pull_(s, since, limit) {
  var scopes = scopes_(s);
  var last = lastRev_();
  var start = Infinity;
  for (var i = 0; i < scopes.length; i++) start = Math.min(start, +since[scopes[i]] || 0);
  if (!isFinite(start)) start = 0;
  var res = { ok: true, records: [], since: {}, more: false, epoch: epoch_(), scopes: scopes, rev: last, user: publicUser_(s.user) };
  if (start >= last) {
    for (var a = 0; a < scopes.length; a++) res.since[scopes[a]] = Math.max(+since[scopes[a]] || 0, last);
    return res;
  }
  var count = Math.min(last - start, Math.max(100, Math.min(+limit || PULL_SCAN, PULL_SCAN)));
  var vals = sheet_('log').getRange(start + 2, 1, count, SHEETS.log.length).getValues();
  var byId = {};
  var order = [];
  for (var r = 0; r < vals.length; r++) {
    var v = vals[r];
    var rev = +v[0], id = String(v[1]), c = String(v[2]);
    if (!id) continue;
    var sc = scopeOf_(c);
    if (rev <= (+since[sc] || 0)) continue;
    if (!canRead_(s, scopes, c, id)) continue;
    if (!(id in byId)) order.push(id);
    byId[id] = { rev: rev, id: id, c: c, u: +v[3], by: String(v[4]), del: +v[6] ? 1 : 0, d: parseJson_(v[8], {}) };
  }
  for (var o = 0; o < order.length; o++) res.records.push(byId[order[o]]);
  res.records.sort(function (x, y) { return x.rev - y.rev; });
  var scanned = start + count;
  for (var b = 0; b < scopes.length; b++) res.since[scopes[b]] = Math.max(+since[scopes[b]] || 0, scanned);
  res.more = scanned < last;
  return res;
}

// ============================== الإدارة ==============================
function info_() {
  var log = sheet_('log');
  return {
    version: VERSION,
    spreadsheet: ss_().getName(),
    url: ss_().getUrl(),
    records: log.getLastRow() - 1,
    users: listUsers_().length,
    sessions: sheet_('sessions').getLastRow() - 1,
    epoch: epoch_(),
    time: new Date().toISOString(),
  };
}

/** يحذف النسخ القديمة من كل سجل ويبقي الأحدث فقط (يحافظ على كل البيانات الحالية) */
function compact_() {
  var lock = LockService.getScriptLock();
  lock.waitLock(60000);
  try {
    var sh = sheet_('log');
    var n = sh.getLastRow() - 1;
    if (n < 1) return { ok: true, before: 0, after: 0 };
    var vals = sh.getRange(2, 1, n, SHEETS.log.length).getValues();
    var latest = {};
    var order = [];
    for (var i = 0; i < vals.length; i++) {
      var id = String(vals[i][1]);
      if (!id) continue;
      if (!(id in latest)) order.push(id);
      latest[id] = vals[i];
    }
    var cutoff = Date.now() - 120 * 86400000;
    var rows = [];
    for (var j = 0; j < order.length; j++) {
      var v = latest[order[j]];
      if (+v[6] && +v[7] < cutoff) continue; // سجلات محذوفة قديمة جداً
      rows.push(v);
    }
    rows.sort(function (a, b) { return a[0] - b[0]; });
    for (var k = 0; k < rows.length; k++) rows[k][0] = k + 1;
    // نسخة احتياطية قبل الضغط
    var backup = ss_().getSheetByName('log_backup');
    if (backup) ss_().deleteSheet(backup);
    sh.copyTo(ss_()).setName('log_backup');
    sh.getRange(2, 1, n, SHEETS.log.length).clearContent();
    if (rows.length) sh.getRange(2, 1, rows.length, SHEETS.log.length).setValues(rows);
    if (sh.getMaxRows() > rows.length + 200) sh.deleteRows(rows.length + 101, sh.getMaxRows() - rows.length - 100);
    metaSet_('epoch', Utilities.getUuid().slice(0, 8));
    cache_().remove('meta:epoch');
    cache_().put('lastRev', String(rows.length), 21600);
    return { ok: true, before: n, after: rows.length };
  } finally { lock.releaseLock(); }
}

/** ينشئ أوراق عرض مقروءة لكل صفحة داخل ملف Google Sheets */
function buildViews_(modules, staff) {
  var sh = sheet_('log');
  var n = sh.getLastRow() - 1;
  if (n < 1) return { ok: true, sheets: 0 };
  var vals = sh.getRange(2, 1, n, SHEETS.log.length).getValues();
  var latest = {};
  for (var i = 0; i < vals.length; i++) latest[String(vals[i][1])] = vals[i];
  var byC = {};
  for (var id in latest) {
    var v = latest[id];
    if (+v[6]) continue;
    var c = String(v[2]);
    if (c.indexOf('sys.') === 0) continue;
    (byC[c] = byC[c] || []).push(parseJson_(v[8], {}));
  }
  var count = 0;
  for (var col in byC) {
    var m = modules[col] || { name: col, fields: [] };
    var fields = (m.fields || []).filter(function (f) { return f.type !== 'formula' && f.type !== 'agg'; });
    var keys = [];
    var heads = [];
    if (col === 'att.days') { keys = ['emp', 'date']; heads = ['الموظف', 'التاريخ']; }
    else if (m.layout === 'daily') { keys = ['date']; heads = ['التاريخ']; }
    for (var f = 0; f < fields.length; f++) if (keys.indexOf(fields[f].key) < 0) { keys.push(fields[f].key); heads.push(fields[f].label); }
    var extra = {};
    byC[col].forEach(function (d) { for (var k in d) if (keys.indexOf(k) < 0 && k.charAt(0) !== '_' && k !== 'src' && k !== 'manual') extra[k] = 1; });
    for (var e in extra) { keys.push(e); heads.push(e); }
    var rows = byC[col].map(function (d) {
      return keys.map(function (k) {
        var x = d[k];
        if (k === 'emp' || (k === 'person' && staff[x])) return staff[x] || x || '';
        if (k === 'items' && x && x.map) return x.map(function (it) { return it.name + ' ×' + it.qty; }).join('، ');
        if (x && typeof x === 'object') return JSON.stringify(x);
        return x == null ? '' : x;
      });
    });
    var di = keys.indexOf('date');
    if (di >= 0) rows.sort(function (a, b) { return a[di] < b[di] ? -1 : a[di] > b[di] ? 1 : 0; });
    var name = ('عرض - ' + (m.name || col)).replace(/[\[\]\*\?\/\\:]/g, ' ').slice(0, 90);
    var vs = ss_().getSheetByName(name) || ss_().insertSheet(name);
    vs.clear();
    vs.setRightToLeft(true);
    vs.getRange(1, 1, 1, heads.length).setValues([heads]).setFontWeight('bold').setBackground('#475569').setFontColor('#ffffff');
    if (rows.length) vs.getRange(2, 1, rows.length, heads.length).setValues(rows);
    vs.setFrozenRows(1);
    count++;
  }
  return { ok: true, sheets: count };
}
