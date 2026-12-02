import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localQuote, offlineProblem, type SalonLine } from '../src/lib/salon.ts';

const cut: SalonLine = { key: 'a', type: 'SERVICE', service_id: 1, name: 'Haircut', staff_id: 2, staff_name: 'Asha', price: 500 };
const gel: SalonLine = { key: 'b', type: 'PRODUCT', product_id: 9, name: 'Hair gel', price: 118, quantity: 2 };
const rate = (l: SalonLine) => (l.type === 'SERVICE' ? 18 : 18);

test('prices that include GST: the total is what the price list says, the tax is taken out of it', () => {
  const { quote, preview } = localQuote([cut, gel], { inclusive: true, gst_enabled: true, round_off: false }, rate);
  assert.equal(quote.total, 736);                       // 500 + 2 x 118
  assert.equal(quote.tax, 112.27);                      // 736 - 736 / 1.18, to the paisa
  assert.equal(preview.totalPaise, 73600);
  assert.equal(preview.lines[1]!.quantity, 2);
});

test('prices without GST: tax is added on top, and round-off goes to the whole rupee', () => {
  const { quote } = localQuote([{ ...cut, price: 333 }], { inclusive: false, gst_enabled: true, round_off: true }, rate);
  assert.equal(quote.total, 393);                       // 333 + 59.94 = 392.94 -> 393
  assert.equal(quote.round_off, 0.06);
});

test('with GST off nothing is added', () => {
  assert.equal(localQuote([cut], { inclusive: false, gst_enabled: false, round_off: false }, rate).quote.total, 500);
});

test('only a plain bill can be made offline', () => {
  assert.equal(offlineProblem([cut, gel], {}), '');
  assert.ok(offlineProblem([{ key: 'p', type: 'PACKAGE', package_id: 1, name: 'Bridal', price: 5000 }], {}));
  assert.ok(offlineProblem([cut], { offerCode: 'DIWALI' }));
  assert.ok(offlineProblem([cut], { redeemPoints: 50 }));
  assert.ok(offlineProblem([{ ...cut, use: { kind: 'MEMBERSHIP', label: 'Gold' } }], {}));
});
