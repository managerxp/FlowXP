import test from 'node:test';
import assert from 'node:assert/strict';
import { SCAN_ADD_TEXTS, fitsBarcode, isMakerBarcode, isOpenFoodPhoto, lookupName, lookupProduct, nameFrom } from '../src/lib/barcodeName.ts';
import { HI } from '../src/lib/i18n.ts';
import { BN, KN, ML, TA, TE } from '../src/lib/i18n.more.ts';

test('only a maker barcode is looked up: never QR text, links or a shop\'s own codes', () => {
  assert.ok(isMakerBarcode('8901058851298') && isMakerBarcode('96385074') && isMakerBarcode('012345678905'));
  for (const code of ['616613', '2000000012345', 'https://pay.example/x', 'upi://pay?pa=a@b', 'SKU-12', '']) assert.ok(!isMakerBarcode(code), code);
  assert.ok(fitsBarcode('616613') && !fitsBarcode('two words') && !fitsBarcode('x'.repeat(65)));
});

test('the name is brand, name and size without repeating any of them', () => {
  assert.equal(nameFrom({ brands: 'Maggi', product_name: 'Maggi Noodles Masala 70Grm Pc', quantity: '1 unit' }), 'Maggi Noodles Masala 70Grm Pc');
  assert.equal(nameFrom({ brands: 'Amul, GCMMF', product_name: 'Salted Butter', quantity: '100 g' }), 'Amul Salted Butter 100 g');
  assert.equal(nameFrom({ brands: 'Amul', product_name: '' }), '');
  assert.equal(nameFrom(undefined), '');
});

test('the lookup fills a name when found, and quietly gives nothing otherwise', async () => {
  const asked: string[] = [];
  const answer = (ok: boolean, body: unknown) => (async (url: string) => { asked.push(url); return { ok, json: async () => body }; }) as unknown as typeof fetch;
  assert.equal(await lookupName('8901058851298', answer(true, { product: { product_name: 'Noodles', brands: 'Maggi' } })), 'Maggi Noodles');
  assert.ok(asked[0].includes('/api/v3/product/8901058851298?'));
  assert.equal(await lookupName('8901719100000', answer(false, {})), '');
  assert.equal(await lookupName('8901058851298', (async () => { throw new Error('offline'); }) as unknown as typeof fetch), '');
  assert.equal(await lookupName('upi://pay?pa=a@b', answer(true, {})), '');
  assert.equal(asked.length, 2, 'a code that is not a maker barcode is never sent');
});

test('the pack photo comes only from Open Food Facts picture servers', async () => {
  const photo = 'https://images.openfoodfacts.org/images/products/890/105/885/1298/front_en.5.400.jpg';
  const answer = (image_front_url: string) => (async () => ({ ok: true, json: async () => ({ product: { product_name: 'Noodles', image_front_url } }) })) as unknown as typeof fetch;
  assert.deepEqual(await lookupProduct('8901058851298', answer(photo)), { name: 'Noodles', photo });
  assert.deepEqual(await lookupProduct('8901058851298', answer('https://evil.com/a.jpg')), { name: 'Noodles', photo: '' });
  assert.ok(!isOpenFoodPhoto('https://images.openfoodfacts.org/images/products/../a.jpg') && !isOpenFoodPhoto(undefined));
});

test('every text of scan-to-add is translated into all six languages', () => {
  const names = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((x) => x[1]).sort().join(',');
  const missing: string[] = [];
  for (const [name, dict] of Object.entries({ HI, ML, TA, BN, TE, KN } as Record<string, Record<string, string>>)) {
    for (const k of SCAN_ADD_TEXTS) { if (!(k in dict)) missing.push(`${name}: ${k}`); else assert.equal(names(dict[k]), names(k), `${name}: ${k}`); }
  }
  assert.deepEqual(missing, []);
});
