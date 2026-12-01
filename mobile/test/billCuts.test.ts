/* A discount, coupon and member-desk reward on the phone's bill: the amounts, what is sent, and what happens after a refusal. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { BILL_CUT_TEXTS, claimOffPaise, cutsBody, discountPaiseOf, discountProblem, needsOnline, wasRefused } from '../src/lib/billCuts.ts';
import { saleBody, emptyCart } from '../src/lib/cart.ts';
import { fromSnapshot, toSnapshot } from '../src/lib/held.ts';
import { HI } from '../src/lib/i18n.ts';
import { BN, KN, ML, TA, TE } from '../src/lib/i18n.more.ts';

test('the discount is rupees, and never more than the bill', () => {
  assert.equal(discountPaiseOf('50'), 5000);
  assert.equal(discountPaiseOf('12.5'), 1250);
  for (const bad of ['', 'x', '-5', '1.234']) assert.equal(discountPaiseOf(bad), 0, bad);
  assert.equal(discountProblem('', 100), '');
  assert.ok(discountProblem('ten', 100000));
  assert.ok(discountProblem('2000', 100000));
});

test('a reward takes off its value, never more than what is left', () => {
  const c = { redemption_id: 1, name: 'r', value_paise: '3000' };
  assert.equal(claimOffPaise(c, 10000), 3000);
  assert.equal(claimOffPaise(c, 1000), 1000);
  assert.equal(claimOffPaise(null, 1000), 0);
});

test('only what is on the bill is sent, and such a bill is not queued offline', () => {
  assert.deepEqual(cutsBody({}), {});
  const body = cutsBody({ discountPaise: 5000, coupon: 'WELCOME', claimId: 7, pin: '1234' });
  assert.deepEqual(body, { discount: 50, coupon_code: 'WELCOME', reward_claim_id: 7, approval: { pin: '1234' } });
  assert.equal(needsOnline(body), true);
  assert.equal(needsOnline(cutsBody({})), false);
  const sent = saleBody(emptyCart(), { method: 'CASH' }, { cuts: body });
  assert.equal(sent.coupon_code, 'WELCOME');
  assert.equal(sent.discount, 50);
});

test('a refusal needs a new key; a retry the server is still working on does not', () => {
  assert.equal(wasRefused(403, "This discount needs a manager's PIN"), true);
  assert.equal(wasRefused(400, 'That coupon has expired'), true);
  assert.equal(wasRefused(409, 'This request is already being processed'), false);
  assert.equal(wasRefused(422, 'This Idempotency-Key was already used for a different request'), false);
  assert.equal(wasRefused(503, 'down'), false);
});

test('a held bill keeps its coupon and discount, and says when a line discount cannot come over', async () => {
  const snap = toSnapshot(emptyCart(), null, { coupon: 'TEN', discount: '25' });
  assert.equal(snap.coupon_code, 'TEN');
  assert.equal(snap.discount, 25);
  const line = { product_id: null, custom: true, name: 'Tea', unit: '', unit_price: 10, quantity: 1, discount: 2, tax_rate: 0, modifier_ids: [], sig: '', track_inventory: false, current_stock: 0 };
  const back = await fromSnapshot({ ...snap, lines: [line] }, async () => undefined, async () => []);
  assert.deepEqual(back.cuts, { coupon: 'TEN', discount: '25' });
  assert.equal(back.skipped.length, 1);
});

test('the new words are in every language', () => {
  const missing: string[] = [];
  for (const [name, dict] of Object.entries({ HI, ML, TA, BN, TE, KN })) for (const k of BILL_CUT_TEXTS) if (!(k in (dict as Record<string, string>))) missing.push(`${name}: ${k}`);
  assert.deepEqual(missing, []);
});
