import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pendingReceiptText } from '../src/lib/receipt.ts';

const sale = { local_no: 'M1-0007', taken_at: Date.UTC(2026, 11, 2, 5, 0), preview: { lines: [{ name: 'Cold coffee', quantity: 2, unitPricePaise: 12000 }], subtotalPaise: 24000, taxPaise: 1200, totalPaise: 25200, method: 'CASH' } };
const shop = { outlet: { name: 'Sea Cafe', address: 'Aberdeen Bazaar', city: 'Port Blair', phone: '9000000001', gstin: '35AAAAA0000A1Z5' }, receipt: { footer: 'Come again', show_powered_by: false } } as never;

test('a bill made offline prints like a normal one: the shop head and foot, and no pending, offline or kitchen wording', () => {
  const text = pendingReceiptText(sale, 'Sea Cafe', 32, 'Asha', shop);
  assert.ok(/Aberdeen Bazaar/.test(text) && /GSTIN 35AAAAA0000A1Z5/.test(text) && /Come again/.test(text));
  assert.ok(!/pending|offline|kitchen|not final|about/i.test(text));
  assert.ok(/M1-0007/.test(text) && /TOTAL/.test(text));
});

test('with no saved shop details it still prints the name and a plain thank-you', () => {
  const text = pendingReceiptText(sale, 'Sea Cafe', 32, null);
  assert.ok(/Sea Cafe/.test(text) && /Thank you/.test(text) && !/pending|kitchen/i.test(text));
});

test('only a bill without this phone\'s own number is marked as worked out here', () => {
  assert.ok(/\(about\)/.test(pendingReceiptText({ ...sale, local_no: 'P-AB3-0007' }, 'Sea Cafe', 32)));
});

test('a table bill made offline says which table, as the online bill does', () => {
  const text = pendingReceiptText({ ...sale, preview: { ...sale.preview, table: 'Table 5' } }, 'Sea Cafe', 32, 'Asha');
  assert.ok(/TABLE: 5/.test(text));
});
