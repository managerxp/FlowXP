import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasScanBar } from '../src/lib/scanBar.ts';

test('the middle Scan button is for shops on the standard till only', () => {
  for (const business_type of ['RETAIL', 'SUPERMARKET', 'CLOTHING']) assert.equal(hasScanBar({ business_type } as never), true, business_type);
  for (const business_type of ['SALON', 'PHARMACY', 'WHOLESALE', 'DISTRIBUTOR', 'CAFE', 'GYM', 'MECHANIC']) assert.equal(hasScanBar({ business_type } as never), false, business_type);
  assert.equal(hasScanBar(null), false);
});
