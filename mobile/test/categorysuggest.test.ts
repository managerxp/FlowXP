import test from 'node:test';
import assert from 'node:assert/strict';
import * as phone from '../src/lib/categorySuggest.ts';
// @ts-ignore the website's copy is plain JavaScript
import * as web from '../../frontend/src/lib/categorySuggest.js';

const CASES: [string, string | null][] = [
  ['Peanut butter', 'Sauces, spreads & pickles'], ['Amul Salted Butter', 'Dairy & eggs'], ['Roasted Peanuts', 'Dry fruits & nuts'],
  ['Maggi Noodles Masala 70Grm Pc', 'Breakfast & ready to cook'], ['Tata Salt', 'Sugar, salt & jaggery'], ['Milk Biscuit', 'Biscuits & snacks'],
  ['Chilli Sauce', 'Sauces, spreads & pickles'], ['Chilli Powder', 'Spices & masala'], ['Rice Flour', 'Flour'], ['Parachute Coconut Oil', 'Edible oil & ghee'],
  ['Dabur Hair Oil', 'Personal care'], ['Rin Detergent Soap', 'Household & cleaning'], ['Lux Soap', 'Personal care'], ['Cycle Agarbatti', 'Pooja items'],
  ['Engine Oil', null], ['USB cable', null], ['', null]
];

test('the item name picks its category, and an unknown name picks none, the same on phone and website', () => {
  assert.deepEqual(phone.RULES, web.RULES);
  for (const [name, want] of CASES) { assert.equal(phone.suggestCategory(name), want, name); assert.equal(web.suggestCategory(name), want, name); }
});

test('the shop\'s own category is used when it has one; otherwise the standard one is made on saving', () => {
  const mine = [{ category_id: 7, name: 'Dairy' }, { category_id: 9, name: 'Biscuits and Snack' }];
  for (const lib of [phone, web]) {
    assert.equal(lib.suggestedChoice('Amul Butter', mine), '7');
    assert.equal(lib.suggestedChoice('Banana chips', mine), '9');
    assert.equal(lib.suggestedChoice('Peanut butter', mine), 'new:Sauces, spreads & pickles');
    assert.equal(lib.suggestedChoice('USB cable', mine), '');
    assert.deepEqual(lib.categoryBody('new:Flour'), { category_name: 'Flour' });
    assert.deepEqual(lib.categoryBody('7'), { category_id: 7 });
    assert.deepEqual(lib.categoryBody(''), {});
    assert.ok(!lib.missingStandard(mine).includes('Dairy & eggs'));
  }
});
