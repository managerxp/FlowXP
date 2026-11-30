import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gstView, untaxed } from '../src/lib/gst.ts';
import { estimate } from '../src/lib/pharmacy.ts';
import { listFor } from '../src/lib/bizReports.ts';
import { planPriceText } from '../src/lib/gymSetup.ts';

test('with GST off the phone adds no tax, even to items that still hold a rate', () => {
  const lines = [{ product: { selling_price: 100, tax_rate: 18 }, quantity: 2 }] as unknown as Parameters<typeof estimate>[0];
  assert.deepEqual(estimate(untaxed(lines, gstView({ gst_enabled: false }).on)), { subtotalPaise: 20000, taxPaise: 0, totalPaise: 20000 });
  assert.equal(untaxed(lines, true), lines, 'GST on: the same lines, untouched');
});

test('with GST off there are no GST reports and no GST on a plan price', () => {
  assert.ok(listFor(() => true).some((g) => g.group === 'GST'));
  assert.ok(!listFor(() => true, false).some((g) => g.group === 'GST'));
  assert.ok(!planPriceText({ price: 900, tax_rate: 18 } as Parameters<typeof planPriceText>[0], false).includes('GST'));
});
