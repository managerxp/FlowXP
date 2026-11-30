/* A scanned supplier bill as Receive stock lines: the cost with GST on and off, the same item twice, what is learnt, and the six-language coverage. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { BILL_TEXTS, addScanned, lineFor, type BillLine } from '../src/lib/billScan.ts';
import { receiveBody } from '../src/lib/buying.ts';
import { HI } from '../src/lib/i18n.ts';
import { BN, KN, ML, TA, TE } from '../src/lib/i18n.more.ts';

const bill: BillLine = { description: 'PARLE G 100G', quantity: 10, rate: 8, tax_rate: 18, barcode: '8901719100000', supplier_code: null, expiry_date: '2027-03-31', batch_no: 'B7', unsure: false, match: { product_id: 5, name: 'Parle-G', via: 'name' }, suggestions: [] };

test('with GST on the bill rate and tax go through; with GST off the tax is part of the cost', () => {
  const on = lineFor(bill, bill.match!, true);
  assert.equal(on.unit_cost, '8'); assert.equal(on.tax_rate, 18); assert.equal(on.quantity, '10'); assert.equal(on.check, true, 'a name guess asks to be checked');
  const off = lineFor(bill, bill.match!, false);
  assert.equal(off.unit_cost, '9.44'); assert.equal(off.tax_rate, 0);
  assert.equal(lineFor({ ...bill, tax_rate: null }, bill.match!, true, 5).tax_rate, 5, 'no tax on the bill: the product\'s own rate');
  assert.deepEqual(on.learn, { product_id: 5, description: 'PARLE G 100G', barcode: '8901719100000' });
});

test('the delivery carries the batch and use-by date, and the same item twice is one line', () => {
  const first = lineFor(bill, bill.match!, true);
  const both = addScanned(addScanned([], first), { ...first, quantity: '5', unit_cost: '7.5' });
  assert.equal(both.length, 1); assert.equal(both[0].quantity, '15'); assert.equal(both[0].unit_cost, '7.5');
  assert.deepEqual(receiveBody(both, 3, 'A-1', '', 'CASH').items, [{ product_id: 5, quantity: 15, unit_cost: 7.5, tax_rate: 18, expiry_date: '2027-03-31', batch_no: 'B7' }]);
});

test('every text of bill scanning is translated into all six languages', () => {
  const missing: string[] = [];
  for (const [name, d] of Object.entries({ HI, ML, TA, BN, TE, KN })) for (const k of [...BILL_TEXTS, "Scan a supplier's bill", 'Photo or PDF: the items are read and added to stock']) if (!d[k] || d[k] === k) missing.push(`${name}: ${k}`);
  assert.deepEqual(missing, []);
});
