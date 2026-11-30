import test from 'node:test';
import assert from 'node:assert/strict';
import { STARTER_TEXTS, canUseStarterList, starterBody, unpriced } from '../src/lib/starterList.ts';
import { HI } from '../src/lib/i18n.ts';
import { BN, KN, ML, TA, TE } from '../src/lib/i18n.more.ts';

test('only a shop or supermarket whose person may add products and stock gets the ready-made list', () => {
  const me = (business_type: string, perms: string[], flags: Record<string, boolean> = {}) =>
    ({ business_type, effective_permissions: Object.fromEntries(['products', 'inventory'].map((k) => [k, perms.includes(k)])), subscription: { feature_flags: flags } }) as never;
  assert.ok(canUseStarterList(me('SUPERMARKET', ['products', 'inventory'])));
  assert.ok(!canUseStarterList(me('RESTAURANT', ['products', 'inventory'])));
  assert.ok(!canUseStarterList(me('RETAIL', ['products'])));
  assert.ok(!canUseStarterList(me('RETAIL', ['products', 'inventory'], { starter_catalogue: false })));
  assert.ok(!canUseStarterList(null));
});

test('a ticked item without a price is named; what was typed is what is sent', () => {
  const picks = { 'Lux Soap': { price: '40', stock: '' }, 'Dove Soap': { price: '', stock: '3' } };
  assert.deepEqual(unpriced(picks), ['Dove Soap']);
  assert.deepEqual(starterBody(picks).items[0], { name: 'Lux Soap', price: '40', stock: '' });
});

test('the list screen is translated in all six languages, keeping the {placeholders}', () => {
  const holes = (v: string) => (v.match(/\{\w+\}/g) ?? []).sort().join();
  for (const [lang, words] of Object.entries({ HI, BN, KN, ML, TA, TE })) {
    for (const text of STARTER_TEXTS) {
      assert.ok(words[text], `${lang}: ${text}`);
      assert.equal(holes(words[text]), holes(text), `${lang}: ${text}`);
    }
  }
});
