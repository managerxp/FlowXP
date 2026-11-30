import test from 'node:test';
import assert from 'node:assert/strict';
import { repeatGuard } from '../src/lib/tapGuard.ts';
import { barcodeShown } from '../src/lib/newFromSearch.ts';

test('a quick second tap is ignored; a later one, or another screen, is not', () => {
  let at = 1000;
  const repeated = repeatGuard(700, () => at);
  assert.equal(repeated('/held'), false);
  at += 200; assert.equal(repeated('/held'), true);
  assert.equal(repeated('/customers'), false);
  at += 800; assert.equal(repeated('/customers'), false);
});

test('which barcode a list shows, and when it is the one searched for', () => {
  assert.deepEqual(barcodeShown(['8901111', '8904470810461'], '08104'), { code: '8904470810461', found: true });
  assert.deepEqual(barcodeShown(['8901111'], 'butter'), { code: '8901111', found: false });
  assert.deepEqual(barcodeShown(['8901111'], '89'), { code: '8901111', found: false });
  assert.equal(barcodeShown([], '8901111'), null);
});
