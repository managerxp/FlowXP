import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY_TEXTS, countNotes, difference, lastMonths, moneyHeld, restorePath, transferBody, transferProblem } from '../src/lib/dayBook.ts';
import { HI } from '../src/lib/i18n.ts';
import { BN, KN, ML, TA, TE } from '../src/lib/i18n.more.ts';

test('counting the drawer and what is extra or short', () => {
  assert.equal(countNotes({ 500: '1', 20: '4', 10: '' }, '7.5'), 587.5);
  assert.deepEqual(difference(587, 587), { kind: 'match', amount: 0 });
  assert.deepEqual(difference(0.1 + 0.2, 0.3), { kind: 'match', amount: 0 });
  assert.deepEqual(difference(580, 587), { kind: 'short', amount: 7 });
  assert.deepEqual(difference(600, 587), { kind: 'extra', amount: 13 });
});

test('months, money held, transfers and putting back', () => {
  const m = lastMonths(new Date(2026, 0, 31), 3);
  assert.deepEqual(m.map((x) => [x.id, x.to]), [['2026-01', '2026-01-31'], ['2025-12', '2025-12-31'], ['2025-11', '2025-11-30']]);
  assert.equal(moneyHeld([{ account_id: 1, name: 'c', kind: 'CASH', balance: 100.1, is_active: true }, { account_id: 2, name: 'b', kind: 'BANK', balance: 0.2, is_active: true }, { account_id: 3, name: 'l', kind: 'LOAN', balance: 999, is_active: true }]), 100.3);
  assert.equal(transferProblem('move', '10', null), 'Choose where it goes');
  assert.deepEqual(transferBody('out', 4, '50', ' tea ', null), { amount: 50, note: 'tea', kind: 'DRAWINGS', from_account_id: 4 });
  assert.deepEqual(transferBody('move', 4, '50', '', 5), { amount: 50, kind: 'TRANSFER', from_account_id: 4, to_account_id: 5 });
  assert.equal(restorePath({ id: 9, kind: 'PRODUCT' }), '/recycle-bin/products/9/restore');
  assert.equal(restorePath({ id: 9, kind: 'EXPENSE' }), '/recycle-bin/9/restore');
});

test('every text of the Day Book screens is translated into all six languages', () => {
  const missing: string[] = [];
  for (const [name, dict] of Object.entries({ HI, ML, TA, BN, TE, KN } as Record<string, Record<string, string>>)) for (const k of new Set(DAY_TEXTS)) if (!(k in dict)) missing.push(`${name}: ${k}`);
  assert.deepEqual(missing, []);
});
