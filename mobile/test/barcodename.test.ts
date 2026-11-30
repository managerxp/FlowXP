import test from 'node:test';
import assert from 'node:assert/strict';
import { SCAN_ADD_TEXTS, findName, fitsBarcode, isMakerBarcode, nameFrom, nameSources } from '../src/lib/barcodeName.ts';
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

const answer = (asked: string[], status: number, body: unknown) => (async (url: string) => { asked.push(url); return { ok: status < 300, status, json: async () => body }; }) as unknown as typeof fetch;
const offline = (async () => { throw new Error('offline'); }) as unknown as typeof fetch;
const CODE = '8901058851298';

test('the lookup fills a name when found, and quietly gives nothing otherwise', async () => {
  const asked: string[] = [];
  const off = { off: true };
  assert.equal((await findName(CODE, off, answer(asked, 200, { product: { product_name: 'Noodles', brands: 'Maggi' } }))).name, 'Maggi Noodles');
  assert.ok(asked[0].includes(`/api/v3/product/${CODE}?`));
  assert.equal((await findName('8901719100000', off, answer(asked, 404, {}))).name, '');
  assert.equal((await findName(CODE, off, offline)).name, '');
  assert.equal((await findName('upi://pay?pa=a@b', off, answer(asked, 200, {}))).name, '');
  assert.equal(asked.length, 2, 'a code that is not a maker barcode is never sent');
});

test('the shared list is asked only when Open Food Facts says it has no such product', async () => {
  let times = 0;
  const from = { off: true, shops: async () => { times++; return { name: 'Local Pickle 500 g', category: 'Pickles' }; } };
  assert.equal((await findName(CODE, from, answer([], 200, { product: { product_name: 'Noodles' } }))).shops, false);
  for (const get of [offline, answer([], 429, {}), answer([], 503, {})]) assert.equal((await findName(CODE, from, get)).name, '');
  assert.equal(times, 0);
  for (const get of [answer([], 404, {}), answer([], 200, { product: {} })]) assert.deepEqual(await findName(CODE, from, get), { name: 'Local Pickle 500 g', shops: true, category: 'Pickles' });
  assert.equal(times, 2);
  assert.equal((await findName(CODE, { off: false, shops: async () => { throw new Error('offline'); } }, offline)).name, '');
});

test('the shared list is used only by a shop that joined and has the feature', () => {
  const get = (async () => null) as unknown as <T>(path: string) => Promise<T>;
  assert.equal(nameSources({}, get).shops, undefined);
  assert.ok(nameSources({ share_barcode_names: true }, get).shops);
  assert.equal(nameSources({ share_barcode_names: true, subscription: { feature_flags: { shared_barcode_names: false } } }, get).shops, undefined);
  assert.equal(nameSources({ subscription: { feature_flags: { barcode_name_lookup: false } } }, get).off, false);
});

test('every text of scan-to-add is translated into all six languages', () => {
  const names = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((x) => x[1]).sort().join(',');
  const missing: string[] = [];
  for (const [name, dict] of Object.entries({ HI, ML, TA, BN, TE, KN } as Record<string, Record<string, string>>)) {
    for (const k of SCAN_ADD_TEXTS) { if (!(k in dict)) missing.push(`${name}: ${k}`); else assert.equal(names(dict[k]), names(k), `${name}: ${k}`); }
  }
  assert.deepEqual(missing, []);
});
