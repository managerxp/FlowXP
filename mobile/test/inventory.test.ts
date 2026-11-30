/* Stock in plain words: status, counts, search, and the checks before a change. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { STOCK_PANEL_TEXTS, adjustBody, afterText, counts, moveBody, startPlace, statusOf, stockProblem, urgent, visible } from '../src/lib/inventory.ts';
import { HI } from '../src/lib/i18n.ts';
import { BN, KN, ML, TA, TE } from '../src/lib/i18n.more.ts';

const rows = [
  { name: 'Milk', current_stock: 12, low_stock: true }, { name: 'Coffee Beans', current_stock: 8, low_stock: false },
  { name: 'Sugar', current_stock: 0, low_stock: true }, { name: 'Cups', current_stock: -2, low_stock: true }
];

test('out, low or in stock; zero and below are out', () => {
  assert.deepEqual(rows.map(statusOf), ['low', 'in', 'out', 'out']);
  assert.deepEqual(counts(rows), { all: 4, out: 2, low: 1, in: 1 });
});

test('filtering and search; what needs buying comes first', () => {
  assert.deepEqual(visible(rows, 'out', '').map((r) => r.name), ['Sugar', 'Cups']);
  assert.deepEqual(visible(rows, 'all', ' mil ').map((r) => r.name), ['Milk']);
  assert.deepEqual(urgent(rows).map((r) => r.name), ['Cups', 'Sugar', 'Milk', 'Coffee Beans']);
});

test('the four stock actions: no minus signs, never more than is there', () => {
  assert.match(stockProblem('add', '', '', 5), /came in/);
  assert.match(stockProblem('add', '-2', '', 5), /came in/);
  assert.equal(stockProblem('add', '10', '', 5), '');
  assert.match(stockProblem('remove', '6', 'Damaged', 5), /not that many/);
  assert.match(stockProblem('remove', '3', ' ', 5), /why/);
  assert.equal(stockProblem('remove', '3', 'Damaged', 5), '');
  assert.equal(stockProblem('set', '0', '', 5), '');
  assert.match(stockProblem('set', '5', '', 5), /already/);
  assert.match(stockProblem('move', '2', '', 5, null), /where/);
  assert.equal(stockProblem('move', '2', '', 5, 3), '');
});

test('what is sent: the difference, or the move, and what the shelf will show', () => {
  assert.deepEqual(adjustBody(7, 'add', '10', '', 5), { product_id: 7, quantity: 10, reason: 'Stock received' });
  assert.deepEqual(adjustBody(7, 'remove', '3', ' Damaged ', 5), { product_id: 7, quantity: -3, reason: 'Damaged' });
  assert.deepEqual(adjustBody(7, 'set', '2.5', '', 4), { product_id: 7, quantity: -1.5, reason: 'Counted' });
  assert.deepEqual(moveBody(7, 1, 2, '4'), { product_id: 7, from_branch_id: 1, to_branch_id: 2, quantity: 4 });
  assert.equal(afterText('remove', 12, '3', 'packets'), 'Will be: 9 packets');
  assert.equal(afterText('set', 12, '3', 'kg'), 'Will be: 3 kg');
  assert.equal(afterText('move', 12, '3', 'kg'), 'Left here: 9 kg');
  assert.equal(afterText('add', 2, '', 'kg'), '');
});

test('the change starts at this phone\'s outlet, and only where the person may change stock', () => {
  const p = (branch_id: number, can_change = true, is_primary = false) => ({ branch_id, name: `P${branch_id}`, is_primary, quantity: 1, can_change });
  assert.equal(startPlace([p(1, true, true), p(2)], 2)?.branch_id, 2);
  assert.equal(startPlace([p(1, true, true), p(2)], null)?.branch_id, 1);
  assert.equal(startPlace([p(1, false, true), p(2)], 1)?.branch_id, 2);
  assert.equal(startPlace([], 1), null);
});

test('every text of the stock panel is translated into all six languages', () => {
  const missing: string[] = [];
  for (const [name, d] of Object.entries({ HI, ML, TA, BN, TE, KN })) for (const k of STOCK_PANEL_TEXTS) if (!d[k]) missing.push(`${name}: ${k}`);
  assert.deepEqual(missing, []);
});
