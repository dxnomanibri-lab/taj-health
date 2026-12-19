/** اختبار مكتبة الباركود بدون متصفح: node tests/test-barcode.js */
'use strict';
const assert = require('assert');
const recs = [];
global.window = { T: { db: { all: () => recs, list: (c) => recs.filter((r) => r.c === c && !r.del) } } };
global.localStorage = { getItem: () => null };
require('../web/js/barcode.js');
const B = window.T.barcode;
let n = 0;
const t = (name, fn) => { fn(); n++; console.log('  ✓ ' + name); };

t('خانة التحقق EAN-13 / EAN-8 / UPC-A', () => {
  assert.strictEqual(B.eanCheck('400638133393'), '1');
  assert.strictEqual(B.eanCheck('9638507'), '4');
  assert.ok(B.validEan('4006381333931') && !B.validEan('4006381333932'));
  assert.ok(B.validEan('036000291452') && B.validEan('96385074'));
});
t('أرقام المحل المتسلسلة تبدأ بـ 200', () => {
  assert.deepStrictEqual([1, 2, 3, 6, 7, 123456789].map(B.make), ['2000000000015', '2000000000022', '2000000000039', '2000000000060', '2000000000077', '2001234567893']);
  assert.ok([1, 2, 99].map(B.make).every(B.validEan));
  assert.strictEqual(B.seqOf('2000000000060'), 6);
  assert.strictEqual(B.seqOf('4006381333931'), 0);
});
t('الرقم التالي = أكبر رقم +1 (يشمل المحذوف) ويتخطى المحجوز', () => {
  assert.strictEqual(B.next(), '2000000000015');
  recs.push({ id: 'herbs.products:a', c: 'herbs.products', d: { barcode: '2000000000022' } });
  recs.push({ id: 'herbs.products:b', c: 'herbs.products', del: 1, d: { barcode: '2000000000046' } });
  recs.push({ id: 'herbs.products:c', c: 'herbs.products', d: { barcode: '6281007000017' } });
  assert.strictEqual(B.next(), '2000000000053');
  assert.strictEqual(B.next(['2000000000053']), '2000000000060');
});
t('المطابقة: أرقام هندية، مسافات، UPC-A = EAN-13 بصفر، حروف بلا تفريق', () => {
  recs.push({ id: 'herbs.products:d', c: 'herbs.products', d: { barcode: '0036000291452' } });
  recs.push({ id: 'herbs.products:e', c: 'herbs.products', d: { barcode: 'herb-7x' } });
  assert.strictEqual(B.find('٦٢٨١٠٠٧٠٠٠٠١٧').id, 'herbs.products:c');
  assert.strictEqual(B.find(' 6 281007 000017 ').id, 'herbs.products:c');
  assert.strictEqual(B.find('036000291452').id, 'herbs.products:d');
  assert.strictEqual(B.find('HERB-7X').id, 'herbs.products:e');
  assert.strictEqual(B.find('2000000000046'), null, 'deleted product not found');
  assert.strictEqual(B.find('6281007000017', 'herbs.products:c'), null, 'except self');
});
t('فحص الإدخال', () => {
  assert.strictEqual(B.problem(''), '');
  assert.strictEqual(B.problem('2000000000015'), '');
  assert.ok(B.problem('2000000000016').includes('خانة التحقق'));
  assert.ok(B.problem('عسل').includes('إنجليزية'));
  assert.strictEqual(B.problem('ABC-12'), '');
});
t('المكرر', () => {
  recs.push({ id: 'herbs.products:f', c: 'herbs.products', d: { barcode: '2000000000022', _ts: 5 } });
  recs[0].d._ts = 1;
  const g = B.duplicates();
  assert.strictEqual(g.length, 1);
  assert.deepStrictEqual(g[0].map((r) => r.id), ['herbs.products:a', 'herbs.products:f']);
});
t('الرسم: 95 وحدة لـ EAN-13 ونمط Code 128 صحيح الطول', () => {
  assert.strictEqual(B._modules.ean13('4006381333931').length, 95);
  assert.strictEqual(B._modules.code128('ABC-12').length, 11 * 8 + 13);
  assert.strictEqual(B._modules.code128('123456').length, 11 * 5 + 13);
  assert.ok(B.svg('2000000000015').startsWith('<svg'));
  assert.strictEqual(B.svg('عسل'), '');
  assert.strictEqual(B.kind('036000291452'), 'upca');
  assert.strictEqual(B.kind('2000000000016'), 'code128');
});
console.log('\n✓ مكتبة الباركود: ' + n + ' اختبارات ناجحة');
