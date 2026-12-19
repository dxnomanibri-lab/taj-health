/* تصدير أي جدول: Excel (.xlsx) أو طباعة / حفظ PDF
 * spec = { title, subtitle, columns:[{label,type,width}], rows:[[...]], totals:[...]|null, orientation }
 * type: text | money | number | int | date | time | duration
 */
(function () {
  'use strict';
  const T = (window.T = window.T || {});
  const U = T.U;

  // ------------------------------ ZIP (بدون ضغط) ------------------------------
  const CRC = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function zip(files) {
    const enc = new TextEncoder();
    const parts = [], central = [];
    let offset = 0;
    for (const f of files) {
      const name = enc.encode(f.name);
      const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
      const crc = crc32(data);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
      lh.setUint16(10, 0, true); lh.setUint16(12, 0x21, true); lh.setUint32(14, crc, true);
      lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      parts.push(new Uint8Array(lh.buffer), name, data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
      ch.setUint16(10, 0, true); ch.setUint16(12, 0, true); ch.setUint16(14, 0x21, true); ch.setUint32(16, crc, true);
      ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, name.length, true);
      ch.setUint32(42, offset, true);
      central.push(new Uint8Array(ch.buffer), name);
      offset += 30 + name.length + data.length;
    }
    const cSize = central.reduce((s, p) => s + p.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, cSize, true); end.setUint32(16, offset, true);
    return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  // ------------------------------ XLSX ------------------------------
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  function colName(i) { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
  // الأنماط: 0 عادي، 1 عنوان رئيسي، 2 رأس جدول، 3 رقم مالي، 4 رقم، 5 صف المجموع نص، 6 صف المجموع مالي، 7 عنوان فرعي، 8 نص بحدود
  const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.000"/><numFmt numFmtId="165" formatCode="#,##0.##"/></numFmts>
<fonts count="4"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="15"/><color rgb="FF1F2937"/><name val="Arial"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Arial"/></font><font><b/><sz val="11"/><name val="Arial"/></font></fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF475569"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFCBD5E1"/></left><right style="thin"><color rgb="FFCBD5E1"/></right><top style="thin"><color rgb="FFCBD5E1"/></top><bottom style="thin"><color rgb="FFCBD5E1"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="9">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="2" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf numFmtId="0" fontId="3" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf numFmtId="164" fontId="3" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

  function cellXml(ref, v, style, type) {
    if (v == null || v === '') return `<c r="${ref}" s="${style}"/>`;
    if (typeof v === 'number' && isFinite(v) && type !== 'text') return `<c r="${ref}" s="${style}"><v>${v}</v></c>`;
    return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
  }

  function excelValue(v, type) {
    if (v == null || v === '') return null;
    switch (type) {
      case 'money': case 'number': case 'int': { const n = U.toNum(v); return n == null ? String(v) : n; }
      case 'date': return typeof v === 'string' && !/^\d{4}-\d{2}(-\d{2})?$/.test(v) ? v : U.fmtDate(v);
      case 'time': return typeof v === 'string' && !/^\d{1,2}:\d{2}/.test(v) ? v : U.fmtTime(v);
      case 'duration': return typeof v === 'number' ? U.fmtDuration(v) : v;
      default: return typeof v === 'object' ? JSON.stringify(v) : String(v);
    }
  }

  function sheetXml(s) {
    const cols = s.columns;
    const n = cols.length;
    const rows = [];
    const merges = [];
    let r = 1;
    rows.push(`<row r="${r}" ht="26" customHeight="1">${cellXml('A' + r, s.title || '', 1)}</row>`);
    merges.push(`A1:${colName(n - 1)}1`);
    r++;
    if (s.subtitle) {
      rows.push(`<row r="${r}">${cellXml('A' + r, s.subtitle, 7)}</row>`);
      merges.push(`A${r}:${colName(n - 1)}${r}`);
      r++;
    }
    r++;
    const headRow = r;
    rows.push(`<row r="${r}" ht="22" customHeight="1">${cols.map((c, i) => cellXml(colName(i) + r, c.label, 2)).join('')}</row>`);
    r++;
    for (const row of s.rows) {
      rows.push(`<row r="${r}">${cols.map((c, i) => {
        const v = excelValue(row[i], c.type);
        const st = typeof v === 'number' ? (c.type === 'money' ? 3 : 4) : 8;
        return cellXml(colName(i) + r, v, st, typeof v === 'number' ? 'num' : 'text');
      }).join('')}</row>`);
      r++;
    }
    if (s.totals) {
      rows.push(`<row r="${r}">${cols.map((c, i) => {
        const v = excelValue(s.totals[i], c.type);
        return cellXml(colName(i) + r, v, typeof v === 'number' ? 6 : 5, typeof v === 'number' ? 'num' : 'text');
      }).join('')}</row>`);
      r++;
    }
    const widths = cols.map((c, i) => {
      if (c.width) return Math.max(8, Math.round(c.width / 7));
      let w = String(c.label || '').length + 2;
      for (const row of s.rows.slice(0, 200)) { const v = excelValue(row[i], c.type); w = Math.max(w, String(v == null ? '' : v).length + 2); }
      return Math.min(Math.max(w, 8), 60);
    });
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<sheetViews><sheetView rightToLeft="1" workbookViewId="0"><pane ySplit="${headRow}" topLeftCell="A${headRow + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="18"/>
<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>
<sheetData>${rows.join('')}</sheetData>
<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>
<printOptions horizontalCentered="1"/>
<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>
<pageSetup paperSize="9" orientation="${s.orientation === 'landscape' ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/>
</worksheet>`;
  }

  function safeSheetName(n, used) {
    let s = String(n || 'Sheet').replace(/[\\/?*[\]:]/g, ' ').slice(0, 31).trim() || 'Sheet';
    let base = s, i = 2;
    while (used.has(s)) s = (base.slice(0, 28) + ' ' + i++);
    used.add(s);
    return s;
  }

  function buildXlsx(sheets) {
    const used = new Set();
    const names = sheets.map((s) => safeSheetName(s.sheetName || s.title, used));
    const files = [
      { name: '[Content_Types].xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>` },
      { name: '_rels/.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
      { name: 'xl/workbook.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView rightToLeft="1"/></bookViews><sheets>${names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>` },
      { name: 'xl/_rels/workbook.xml.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
      { name: 'xl/styles.xml', data: STYLES },
    ];
    sheets.forEach((s, i) => files.push({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(s) }));
    return zip(files);
  }

  // ------------------------------ الطباعة / PDF ------------------------------
  function displayValue(v, type) {
    if (v == null || v === '') return '';
    // النصوص مثل «المجموع» تبقى كما هي حتى في أعمدة الأرقام والتواريخ
    if (typeof v === 'string' && ['money', 'number', 'int'].includes(type) && U.toNum(v) == null) return v;
    if (typeof v === 'string' && type === 'date' && !/^\d{4}-\d{2}(-\d{2})?$/.test(v)) return v;
    if (typeof v === 'string' && type === 'time' && !/^\d{1,2}:\d{2}/.test(v)) return v;
    switch (type) {
      case 'money': return U.fmtMoney(U.toNum(v));
      case 'number': case 'int': return U.fmtNum(U.toNum(v), 3);
      case 'date': return U.fmtDate(v);
      case 'time': return U.fmtTime(v);
      case 'duration': return typeof v === 'number' ? U.fmtDuration(v) : v;
      default: return String(v);
    }
  }

  function printHtml(sheets, opts) {
    const g = T.cfgGeneral();
    const logo = g.printLogo !== false ? T.cfg.value.logo : null;
    const abs = (u) => (u && !/^data:/.test(u) ? new URL(u, location.href).href : u);
    const land = sheets.some((s) => s.orientation === 'landscape' || s.columns.length > 8);
    const body = sheets.map((s, si) => `
      <section class="${si ? 'pb' : ''}">
        <header>
          ${logo ? `<img src="${abs(logo)}" alt="">` : ''}
          <div class="h"><div class="org">${esc(g.orgName || '')}</div><h1>${esc(s.title || '')}</h1>${s.subtitle ? `<div class="sub">${esc(s.subtitle)}</div>` : ''}</div>
          <div class="meta">${esc(U.fmtDate(U.today()))}</div>
        </header>
        <table>
          <thead><tr>${s.columns.map((c) => `<th>${esc(c.label)}</th>`).join('')}</tr></thead>
          <tbody>${s.rows.map((r) => `<tr>${s.columns.map((c, i) => `<td class="${['money', 'number', 'int', 'time', 'duration', 'date'].includes(c.type) ? 'n' : ''}">${esc(displayValue(r[i], c.type))}</td>`).join('')}</tr>`).join('')}</tbody>
          ${s.totals ? `<tfoot><tr>${s.columns.map((c, i) => `<td class="n">${esc(displayValue(s.totals[i], c.type))}</td>`).join('')}</tr></tfoot>` : ''}
        </table>
        ${s.note ? `<p class="note">${esc(s.note)}</p>` : ''}
      </section>`).join('');
    const fontUrl = (w) => new URL('fonts/cairo-arabic-' + w + '-normal.woff2', location.href).href;
    return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(opts.fileName || sheets[0].title)}</title>
<style>
@font-face{font-family:Cairo;src:url(${fontUrl(400)}) format('woff2');font-weight:400}
@font-face{font-family:Cairo;src:url(${fontUrl(700)}) format('woff2');font-weight:700}
@page{size:A4 ${land ? 'landscape' : 'portrait'};margin:12mm 10mm}
*{box-sizing:border-box}
body{font-family:Cairo,Tahoma,Arial,sans-serif;color:#111;margin:0;font-size:11.5px}
header{display:flex;align-items:center;gap:12px;border-bottom:2px solid #334155;padding-bottom:8px;margin-bottom:10px}
header img{width:54px;height:54px;object-fit:contain;border-radius:8px}
header .h{flex:1}
.org{font-size:12px;color:#475569;font-weight:700}
h1{font-size:18px;margin:0}
.sub{color:#334155;font-size:12px}
.meta{color:#64748b;font-size:11px}
table{width:100%;border-collapse:collapse}
th{background:#475569;color:#fff;font-weight:700;padding:5px 4px;border:1px solid #475569;font-size:11px}
td{border:1px solid #cbd5e1;padding:3px 5px;text-align:center}
tbody tr:nth-child(even) td{background:#f8fafc}
tfoot td{font-weight:700;background:#e2e8f0;border-top:2px solid #334155}
td.n{direction:ltr;unicode-bidi:plaintext;white-space:nowrap}
.pb{page-break-before:always}
.note{color:#475569;font-size:11px}
footer{position:fixed;bottom:0;left:0;right:0;text-align:center;color:#94a3b8;font-size:9px}
thead{display:table-header-group} tr{page-break-inside:avoid}
</style></head><body>${body}<footer>${esc(g.printFooter || '')}</footer></body></html>`;
  }

  function printSheets(sheets, opts = {}) {
    const html = printHtml(sheets, opts);
    if (window.desktop && window.desktop.printHtml && opts.pdf) {
      return window.desktop.printHtml(html, { pdf: true, fileName: (opts.fileName || sheets[0].title) + '.pdf' });
    }
    return printDoc(html);
  }

  /** طباعة مستند HTML كامل عبر إطار مخفي (نافذة الطباعة العادية) */
  function printDoc(html) {
    const ifr = document.createElement('iframe');
    ifr.style.cssText = 'position:fixed;left:-9999px;top:0;width:1100px;height:800px;border:0';
    ifr.tabIndex = -1;
    document.body.appendChild(ifr);
    const doc = ifr.contentDocument;
    doc.open(); doc.write(html); doc.close();
    const go = () => {
      try { ifr.contentWindow.focus(); ifr.contentWindow.print(); } catch (e) { console.error(e); }
      // إعادة التركيز للصفحة فوراً حتى تعمل لوحة المفاتيح وقارئ الباركود بعد الطباعة
      try { ifr.blur(); window.focus(); if (document.activeElement === ifr) document.body.focus(); } catch (e) { /* */ }
      setTimeout(() => ifr.remove(), 4000);
    };
    const fonts = doc.fonts ? doc.fonts.ready : Promise.resolve();
    const imgs = Array.from(doc.images).map((im) => (im.complete ? null : new Promise((r) => { im.onload = im.onerror = r; })));
    Promise.race([Promise.all([fonts, ...imgs]), new Promise((r) => setTimeout(r, 1500))]).then(() => setTimeout(go, 100));
  }

  const fileSafe = (s) => String(s || 'export').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 80);

  T.exporter = {
    printDoc,
    xlsx(sheets, fileName) {
      sheets = Array.isArray(sheets) ? sheets : [sheets];
      const blob = buildXlsx(sheets);
      U.download(fileSafe(fileName || sheets[0].title) + '.xlsx', blob);
      T.toast('تم تصدير ملف Excel');
    },
    print(sheets, opts) {
      sheets = Array.isArray(sheets) ? sheets : [sheets];
      return printSheets(sheets, opts || {});
    },
    pdf(sheets, fileName) {
      sheets = Array.isArray(sheets) ? sheets : [sheets];
      if (window.desktop && window.desktop.printHtml) return printSheets(sheets, { pdf: true, fileName: fileSafe(fileName || sheets[0].title) });
      T.toast('اختر «حفظ بتنسيق PDF» من نافذة الطباعة', 'info', 5000);
      return printSheets(sheets, { fileName });
    },
    csv(sheet) {
      const lines = [sheet.columns.map((c) => c.label)].concat(sheet.rows.map((r) => r.map((v, i) => displayValue(v, sheet.columns[i].type))));
      const txt = '﻿' + lines.map((l) => l.map((x) => '"' + String(x == null ? '' : x).replace(/"/g, '""') + '"').join(',')).join('\r\n');
      U.download(fileSafe(sheet.title) + '.csv', txt, 'text/csv;charset=utf-8');
    },
    buildXlsx,
    printHtml,
    displayValue,
  };
})();
