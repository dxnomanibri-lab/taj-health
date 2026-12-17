#!/usr/bin/env node
/**
 * محاكي خادم Google Apps Script للاختبار المحلي (وللتشغيل على شبكة المحل بدون Google عند الحاجة).
 * يشغّل server/Code.gs كما هو، مع محاكاة SpreadsheetApp و CacheService و LockService و Utilities و DriveApp (للمرفقات).
 *
 *   node tools/gas-server.js [--port 8787] [--data ./server-data.json]
 *
 * ثم ضع الرابط http://localhost:8787/exec في إعدادات الربط في النظام.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
const vm = require('vm');
const crypto = require('crypto');

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : def; };
const PORT = +opt('port', process.env.PORT || 8787);
const DATA = opt('data', '');
const LATENCY = +opt('latency', 0);
const CODE = fs.readFileSync(path.join(__dirname, '..', 'server', 'Code.gs'), 'utf8');

// ---------------- محاكاة ملف Google Sheets ----------------
const looksNumber = (s) => /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s.trim());
function coerce(v, fmt) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') {
    if (fmt === '@') return v;
    if (/^=/.test(v)) return '#FORMULA:' + v; // كاشف حقن المعادلات
    if (v.trim() !== '' && looksNumber(v)) return Number(v);
    if (/^(true|false)$/i.test(v)) return v.toUpperCase() === 'TRUE';
    return v;
  }
  if (v instanceof Date) return v;
  return v;
}

class Sheet {
  constructor(ss, name, rows) { this.ss = ss; this.name = name; this.cells = rows || []; this.fmts = []; this.maxRows = Math.max(1000, this.cells.length); this.frozen = 0; this.rtl = false; }
  getName() { return this.name; }
  setName(n) { this.name = n; return this; }
  getLastRow() {
    for (let r = this.cells.length - 1; r >= 0; r--) if (this.cells[r] && this.cells[r].some((x) => x !== '' && x != null)) return r + 1;
    return 0;
  }
  getLastColumn() { return Math.max(0, ...this.cells.map((r) => (r ? r.length : 0))); }
  getMaxRows() { return this.maxRows; }
  insertRowsAfter(after, n) { this.maxRows += n; return this; }
  insertSheet() { throw new Error('n/a'); }
  deleteRow(r) { this.cells.splice(r - 1, 1); this.fmts.splice(r - 1, 1); this.maxRows--; return this; }
  deleteRows(r, n) { this.cells.splice(r - 1, n); this.fmts.splice(r - 1, n); this.maxRows -= n; return this; }
  setFrozenRows(n) { this.frozen = n; return this; }
  setRightToLeft(b) { this.rtl = b; return this; }
  clear() { this.cells = []; this.fmts = []; return this; }
  appendRow(row) { const r = this.getLastRow() + 1; this.getRange(r, 1, 1, row.length).setValues([row]); return this; }
  copyTo(ss) { const s = ss.insertSheet('Copy of ' + this.name); s.cells = this.cells.map((r) => (r ? r.slice() : [])); return s; }
  getRange(row, col, nr, nc) {
    if (typeof row === 'string') throw new Error('A1 غير مدعوم في المحاكي');
    nr = nr || 1; nc = nc || 1;
    if (row < 1 || col < 1 || nr < 1 || nc < 1) throw new Error('Range invalid');
    if (row + nr - 1 > this.maxRows) throw new Error('The coordinates of the range are outside the dimensions of the sheet.');
    return new Range(this, row, col, nr, nc);
  }
}
class Range {
  constructor(sh, r, c, nr, nc) { Object.assign(this, { sh, r, c, nr, nc }); }
  _each(fn) { for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) fn(this.r - 1 + i, this.c - 1 + j, i, j); }
  getValues() {
    const out = [];
    for (let i = 0; i < this.nr; i++) {
      const row = [];
      for (let j = 0; j < this.nc; j++) { const x = (this.sh.cells[this.r - 1 + i] || [])[this.c - 1 + j]; row.push(x === undefined || x === null ? '' : x); }
      out.push(row);
    }
    return out;
  }
  getValue() { return this.getValues()[0][0]; }
  setValues(v) {
    if (v.length !== this.nr || v.some((r) => r.length !== this.nc)) throw new Error('The number of rows/columns in the data does not match the range');
    this._each((R, C, i, j) => {
      const cells = this.sh.cells;
      while (cells.length <= R) cells.push([]);
      const fmt = (this.sh.fmts[R] || [])[C];
      cells[R][C] = coerce(v[i][j], fmt);
    });
    this.sh.ss._dirty = true;
    return this;
  }
  setValue(v) { return this.setValues([[v]]); }
  clearContent() { this._each((R, C) => { if (this.sh.cells[R]) this.sh.cells[R][C] = ''; }); this.sh.ss._dirty = true; return this; }
  setNumberFormat(f) { this._each((R, C) => { (this.sh.fmts[R] = this.sh.fmts[R] || [])[C] = f; }); return this; }
  setFontWeight() { return this; }
  setBackground() { return this; }
  setFontColor() { return this; }
}
class Spreadsheet {
  constructor() { this.sheets = []; this.name = 'تاج الصحة - قاعدة البيانات (محلي)'; this._dirty = false; }
  getName() { return this.name; }
  getUrl() { return 'http://localhost:' + PORT + '/'; }
  getSheetByName(n) { return this.sheets.find((s) => s.name === n) || null; }
  insertSheet(n) { if (this.getSheetByName(n)) throw new Error('A sheet with the name "' + n + '" already exists'); const s = new Sheet(this, n); this.sheets.push(s); return s; }
  deleteSheet(s) { this.sheets = this.sheets.filter((x) => x !== s); }
  toJSON() { return { name: this.name, sheets: this.sheets.map((s) => ({ name: s.name, cells: s.cells, fmts: s.fmts, maxRows: s.maxRows })) }; }
  static from(j) {
    const ss = new Spreadsheet();
    ss.name = j.name || ss.name;
    for (const x of j.sheets || []) { const s = new Sheet(ss, x.name, x.cells); s.fmts = x.fmts || []; s.maxRows = x.maxRows || s.maxRows; ss.sheets.push(s); }
    return ss;
  }
}

let ss = new Spreadsheet();
if (DATA && fs.existsSync(DATA)) ss = Spreadsheet.from(JSON.parse(fs.readFileSync(DATA, 'utf8')));
function save() {
  if (!DATA || !ss._dirty) return;
  ss._dirty = false;
  fs.writeFileSync(DATA + '.tmp', JSON.stringify(ss));
  fs.renameSync(DATA + '.tmp', DATA);
}
setInterval(save, 2000).unref();

// ---------------- الخدمات ----------------
const cacheStore = new Map();
const CacheService = {
  getScriptCache: () => ({
    get: (k) => { const e = cacheStore.get(k); if (!e) return null; if (e.exp < Date.now()) { cacheStore.delete(k); return null; } return e.v; },
    put: (k, v, sec) => { if (typeof v !== 'string') throw new Error('cache values must be strings'); if (v.length > 100000) throw new Error('Argument too large'); cacheStore.set(k, { v, exp: Date.now() + (sec || 600) * 1000 }); },
    remove: (k) => { cacheStore.delete(k); },
  }),
};
let locked = false;
const LockService = { getScriptLock: () => ({ waitLock() { if (locked) throw new Error('lock busy (محاكي متزامن)'); locked = true; }, releaseLock() { locked = false; } }) };
const Utilities = {
  getUuid: () => crypto.randomUUID(),
  DigestAlgorithm: { SHA_256: 'sha256' },
  Charset: { UTF_8: 'utf8' },
  computeDigest(alg, s) { return Array.from(crypto.createHash(alg).update(String(s), 'utf8').digest()).map((b) => (b > 127 ? b - 256 : b)); },
  // مثل Apps Script: البايتات أرقام موقّعة (-128..127)
  base64Decode: (s) => Array.from(Buffer.from(String(s), 'base64')).map((b) => (b > 127 ? b - 256 : b)),
  base64Encode: (bytes) => Buffer.from((typeof bytes === 'string' ? Buffer.from(bytes, 'utf8') : Uint8Array.from(bytes, (b) => b & 255))).toString('base64'),
  base64EncodeWebSafe: (v) => Buffer.from(typeof v === 'string' ? Buffer.from(v, 'utf8') : Uint8Array.from(v, (b) => b & 255)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
  newBlob: (bytes, mime, name) => new Blob_(bytes, mime, name),
};
class Blob_ {
  constructor(bytes, mime, name) { this.buf = Buffer.from(Uint8Array.from(bytes || [], (b) => b & 255)); this.mime = mime; this.name = name; }
  getBytes() { return Array.from(this.buf).map((b) => (b > 127 ? b - 256 : b)); }
  getContentType() { return this.mime; }
  getName() { return this.name; }
}
// ---------------- محاكاة Google Drive (للمرفقات) — في الذاكرة + مجلد على القرص عند --data ----------------
const MEDIA_DIR = DATA ? DATA + '.media' : '';
const drive = { folders: new Map(), files: new Map(), n: 0 };
const iter = (arr) => { let i = 0; return { hasNext: () => i < arr.length, next: () => arr[i++] }; };
class DFile {
  constructor(folder, blob) { this.id = 'f' + ++drive.n; this.folder = folder; this.name = blob.getName(); this.mime = blob.getContentType(); this.trashed = false; this.size = blob.buf.length; if (MEDIA_DIR) { fs.mkdirSync(MEDIA_DIR, { recursive: true }); fs.writeFileSync(path.join(MEDIA_DIR, this.id), blob.buf); } else this.buf = blob.buf; }
  getId() { return this.id; } getName() { return this.name; } getSize() { return this.size; }
  setTrashed(t) { this.trashed = !!t; if (t && MEDIA_DIR) { try { fs.unlinkSync(path.join(MEDIA_DIR, this.id)); } catch (e) { /* */ } } return this; }
  isTrashed() { return this.trashed; }
  getBlob() { const b = new Blob_([], this.mime, this.name); b.buf = MEDIA_DIR ? fs.readFileSync(path.join(MEDIA_DIR, this.id)) : this.buf; return b; }
  getParents() { return iter([]); }
}
class DFolder {
  constructor(name) { this.id = 'd' + ++drive.n; this.name = name; this.trashed = false; drive.folders.set(this.id, this); }
  getId() { return this.id; } getName() { return this.name; } isTrashed() { return this.trashed; } setTrashed(t) { this.trashed = !!t; return this; }
  createFolder(n) { return new DFolder(n); }
  createFile(blob) { const f = new DFile(this, blob); drive.files.set(f.id, f); return f; }
  getFilesByName(n) { return iter(Array.from(drive.files.values()).filter((f) => f.folder === this && f.name === n && !f.trashed)); }
  getFiles() { return iter(Array.from(drive.files.values()).filter((f) => f.folder === this && !f.trashed)); }
}
const DriveApp = {
  getFolderById(id) { const f = drive.folders.get(id); if (!f) throw new Error('No item with the given ID could be found'); return f; },
  createFolder(n) { return new DFolder(n); },
  getFileById() { throw new Error('No item with the given ID could be found'); }, // الملف ليس على Drive في المحاكي ← ينشأ المجلد في الجذر
  getRootFolder() { return null; },
};
const Logger = { log: (...a) => console.log(...a) };
const ContentService = {
  MimeType: { JSON: 'application/json' },
  createTextOutput: (s) => ({ content: s, setMimeType() { return this; }, getContent() { return this.content; } }),
};
const SpreadsheetApp = { getActiveSpreadsheet: () => ss, getUi: () => { throw new Error('no ui'); } };
const script = new vm.Script(CODE, { filename: 'Code.gs' });

/** كل طلب يعمل في بيئة جديدة مثل Apps Script (المتغيرات العامة لا تبقى بين الطلبات) */
function run(fn, arg) {
  const ctx = vm.createContext({ SpreadsheetApp, CacheService, LockService, Utilities, ContentService, DriveApp, Logger, console, JSON, Math, Date });
  script.runInContext(ctx);
  try { return ctx[fn](arg); } finally { locked = false; }
}

const server = http.createServer((req, res) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/__dump') {
    res.writeHead(200, Object.assign({ 'Content-Type': 'application/json' }, cors));
    return res.end(JSON.stringify(ss));
  }
  if (url.pathname === '/__reset' && req.method === 'POST') {
    ss = new Spreadsheet(); cacheStore.clear();
    res.writeHead(200, cors); return res.end('ok');
  }
  if (!/\/exec$/.test(url.pathname)) { res.writeHead(404, cors); return res.end('use /exec'); }
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    setTimeout(() => {
      let out;
      try {
        out = req.method === 'POST' ? run('doPost', { postData: { contents: body } }) : run('doGet', { parameter: Object.fromEntries(url.searchParams) });
        out = out.getContent();
      } catch (e) {
        out = JSON.stringify({ ok: false, code: 'error', error: String(e && e.message) });
      }
      res.writeHead(200, Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, cors));
      res.end(out);
    }, LATENCY);
  });
});

if (require.main === module) {
  server.listen(PORT, () => console.log('خادم الاختبار يعمل على http://localhost:' + PORT + '/exec' + (DATA ? '  (الحفظ في ' + DATA + ')' : '')));
  process.on('SIGINT', () => { ss._dirty = true; save(); process.exit(0); });
  process.on('SIGTERM', () => { ss._dirty = true; save(); process.exit(0); });
}
module.exports = { server, run, getSS: () => ss, drive };
