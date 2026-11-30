import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isOpenFoodPhoto } from '../src/modules/openFoodPhoto.js';

test('only a pack photo on Open Food Facts picture servers is accepted', () => {
  assert.ok(isOpenFoodPhoto('https://images.openfoodfacts.org/images/products/890/105/800/0290/front_en.12.400.jpg'));
  assert.ok(isOpenFoodPhoto('https://images.openbeautyfacts.org/images/products/890/103/000/0000/front_en.3.400.jpg'));
  for (const bad of ['http://images.openfoodfacts.org/images/products/1/front.400.jpg', 'https://images.openfoodfacts.org.evil.com/images/products/1/a.jpg',
    'https://evil.com/images/products/1/a.jpg', 'https://images.openfoodfacts.org/images/products/../../a.jpg', 'https://images.openfoodfacts.org/images/products/1/a.svg',
    'https://images.openfoodfacts.org/images/products/1/a.jpg?x=1', 'javascript:alert(1)', 42, null]) assert.equal(isOpenFoodPhoto(bad), false, String(bad));
});
