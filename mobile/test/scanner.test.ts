/* A USB or Bluetooth scanner types like a keyboard: which typed text is a scanned barcode, what the test page says, and the six-language coverage. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { SCANNER_TEXTS, looksScanned, verdictOf } from '../src/lib/scannerRules.ts';
import { HI } from '../src/lib/i18n.ts';
import { BN, KN, ML, TA, TE } from '../src/lib/i18n.more.ts';

test('only a whole packaged-item barcode counts as scanned: names, prices and short numbers open nothing', () => {
  assert.equal(looksScanned('8901030865278'), true); assert.equal(looksScanned(' 96385074 '), true);
  for (const typed of ['rice', '250', '1234567', '123456789012345', '89010308 5278', 'SKU12345678']) assert.equal(looksScanned(typed), false, typed);
});

test('the test says what is wrong with the scanner, or that it is ready', () => {
  assert.equal(verdictOf({ code: '', enter: true, ms: 0 }).ok, false);
  assert.match(verdictOf({ code: '8901030865278', enter: false, ms: 80 }).message, /without Enter/);
  assert.match(verdictOf({ code: '8901030865278', enter: true, ms: 80 }).message, /ready/);
  assert.match(verdictOf({ code: '8901030865278', enter: true, ms: 4000 }).message, /by hand/);
});

test('every text of the scanner page is translated into all six languages', () => {
  const missing: string[] = [];
  for (const [name, d] of Object.entries({ HI, ML, TA, BN, TE, KN })) for (const k of SCANNER_TEXTS) if (!d[k] || d[k] === k) missing.push(`${name}: ${k}`);
  assert.deepEqual(missing, []);
});
