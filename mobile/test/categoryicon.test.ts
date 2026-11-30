import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as web from '../../frontend/src/lib/categoryIcon.js';
import { LOOKS, firstLetter, kindOf, lookFor } from '../src/lib/categoryIcon.ts';
import { RULES } from '../src/lib/categorySuggest.ts';

test('every standard grocery category has an icon, the same on the phone and the website', () => {
  assert.deepEqual(Object.keys(LOOKS).sort(), RULES.map((r) => r.name).sort());
  assert.deepEqual(web.LOOKS, LOOKS);
});

test('the shop\'s category decides, then the name; an unknown thing keeps its first letter', () => {
  assert.equal(kindOf('Dairy products', 'Gold 500'), 'Dairy & eggs');
  assert.equal(kindOf(null, 'Parle-G Glucose Biscuit'), 'Biscuits & snacks');
  assert.equal(kindOf('General', 'Tata Salt'), 'Sugar, salt & jaggery');
  assert.equal(lookFor(null, 'Zzz thing'), null);
  assert.equal(firstLetter('  peanut'), 'P');
  for (const [c, n] of [['Dairy', 'x'], [null, 'Maggi'], [null, 'qwerty']] as const) assert.equal(web.kindOf(c, n), kindOf(c, n));
});
