import test from 'node:test';
import assert from 'node:assert/strict';
import { checkGstinNumber, gstSplit, gstinCheckChar, marginOf, priceForMargin, searchHsn } from '../src/lib/gstTools.js';
import { HSN_GROUPS } from '../src/site/hsnCodes.js';

test('GST added to and taken out of an amount; the halves add up to the whole', () => {
  assert.deepEqual(gstSplit({ amount: '1000', rate: '18' }), { taxable: 1000, tax: 180, total: 1180, cgst: 90, sgst: 90, igst: 0 });
  assert.deepEqual(gstSplit({ amount: 1180, rate: 18, inclusive: true, interState: true }), { taxable: 1000, tax: 180, total: 1180, cgst: 0, sgst: 0, igst: 180 });
  const odd = gstSplit({ amount: 0.99, rate: 5 });
  assert.equal(Math.round((odd.cgst + odd.sgst) * 100), Math.round(odd.tax * 100));
  assert.equal(gstSplit({ amount: '', rate: 5 }), null);
  assert.equal(gstSplit({ amount: 10, rate: 101 }), null);
});

test('margin, markup and the price for a wanted margin', () => {
  assert.deepEqual(marginOf('80', '100'), { profit: 20, margin: 20, markup: 25 });
  assert.equal(marginOf(100, 80).profit, -20);
  assert.equal(marginOf('', 100), null);
  assert.equal(priceForMargin(80, 20), 100);
  assert.equal(priceForMargin(80, 100), null);
});

test('a GSTIN is checked by its pattern, state code and last character', () => {
  assert.equal(gstinCheckChar('27AAPFU0939F1Z'), 'V');
  assert.deepEqual(checkGstinNumber(' 27aapfu0939f1zv '), { ok: true, gstin: '27AAPFU0939F1ZV', state: 'Maharashtra', pan: 'AAPFU0939F' });
  assert.match(checkGstinNumber('27AAPFU0939F1ZW').reason, /last character/);
  assert.match(checkGstinNumber('27AAPFU0939').reason, /15 characters/);
  assert.match(checkGstinNumber('99AAPFU0939F1ZV').reason, /state code/);
});

test('the HSN guide: codes are 4 digits, services start 99, and search narrows by every word', () => {
  const all = HSN_GROUPS.flatMap((g) => g.items);
  assert.deepEqual(all.filter(([, c]) => !/^\d{4}$/.test(c)), []);
  assert.equal(new Set(all.map(([n]) => n)).size, all.length);
  for (const g of HSN_GROUPS) assert.ok(g.items.every(([, c]) => c.startsWith('99') === g.title.startsWith('Services')), g.title);
  assert.deepEqual(searchHsn(HSN_GROUPS, 'mustard oil').flatMap((g) => g.items), [['Mustard oil', '1514']]);
  assert.equal(searchHsn(HSN_GROUPS, '1006')[0].items[0][0], 'Rice');
  assert.deepEqual(searchHsn(HSN_GROUPS, 'zzz'), []);
});
