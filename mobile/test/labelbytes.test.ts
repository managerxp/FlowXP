/* Price tags for a thermal printer: the barcode command, falling back to a QR when the bars would not fit, copies, and no tag without a code. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { barcodeBytes, labelBytes } from '../src/lib/labelBytes.ts';
import type { LabelLine } from '../src/lib/labels.ts';

const text = (b: Uint8Array | number[]) => Buffer.from(b as number[]).toString('latin1');
const line = (over: Partial<LabelLine['product']> = {}, copies = 1): LabelLine => ({ product: { product_id: 1, name: 'Peanut butter', sku: 'PB1', barcodes: ['8901030865278'], selling_price: 40, mrp: 45, ...over }, copies });
const opts = { style: 'barcode' as const, showMrp: true, cut: false, rs: true };

test('a digit code of even length goes in pairs (set C); other codes go as letters (set B)', () => {
  const c = barcodeBytes('12345678', '58') as number[];
  const at = c.findIndex((b, i) => b === 0x1d && c[i + 1] === 0x6b);
  assert.deepEqual(c.slice(at + 2, at + 10), [73, 6, 123, 67, 12, 34, 56, 78]);
  assert.ok(text(barcodeBytes('8901030865278', '58') as number[]).includes('{B8901030865278'));
});

test('a code too wide for the paper is refused, so the tag gets a QR instead', () => {
  assert.equal(barcodeBytes('LPNMAA4Z2780631XYZ', '58'), null);
  assert.ok(barcodeBytes('LPNMAA4Z2780631XYZ', '80'));
  assert.ok(text(labelBytes([line({ barcodes: ['LPNMAA4Z2780631XYZ'] })], '58', opts)).includes('1P0LPNMAA4Z2780631XYZ'), 'stored in the QR');
});

test('each copy is one tag with name, price and MRP; an item with no code gets none', () => {
  const out = text(labelBytes([line({}, 3), line({ barcodes: [], sku: '' }, 5)], '58', opts));
  assert.equal(out.split('Peanut butter').length - 1, 3);
  assert.ok(out.includes('Rs.40') && out.includes('MRP Rs.45'));
  assert.ok(!text(labelBytes([line()], '58', { ...opts, showMrp: false })).includes('MRP'));
  assert.ok(text(labelBytes([line()], '58', { ...opts, style: 'qr' })).includes('1P08901030865278'));
});
