/* The list of new items found while scanning: no doubles, a looked-up name never over typing, and which one to fill in next. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { TRAY_TEXTS, addToTray, dropItem, isReady, named, nextToFill, patchItem, trayItem } from '../src/lib/scanTray.ts';
import { bodyKey, saveQuick } from '../src/lib/stockCount.ts';
import { HI } from '../src/lib/i18n.ts';
import { BN, KN, ML, TA, TE } from '../src/lib/i18n.more.ts';

const fill = (price: string) => ({ ...trayItem('x', 'k', true, false).form, name: 'Salt', selling_price: price });

test('a code waits once, newest first, and a shop without GST starts with none', () => {
  let list = addToTray([], trayItem('111', 'a', true, true));
  list = addToTray(list, trayItem('222', 'b', false, true));
  list = addToTray(list, trayItem('111', 'c', true, true));
  assert.deepEqual(list.map((x) => x.code), ['222', '111']);
  assert.equal(list[0].form.tax_rate, '0'); assert.equal(list[1].form.tax_rate, '5');
  assert.equal(dropItem(list, '222').length, 1);
});

test('a looked-up name fills only an empty box', () => {
  let list = addToTray([], trayItem('111', 'a', true, true));
  const hit = (name: string) => ({ name, shops: false, category: '' });
  assert.equal(named(list, '111', hit('Tata Salt'))[0].form.name, 'Tata Salt');
  list = patchItem(list, '111', { form: fill('') });
  assert.equal(named(list, '111', hit('Other'))[0].form.name, 'Salt');
  assert.equal(named(list, '111', hit(''))[0].looking, false);
});

test('ready needs a name and price; next is the following unfinished one', () => {
  let list = ['3', '2', '1'].reduce((l, c) => addToTray(l, trayItem(c, c, true, false)), [] as ReturnType<typeof addToTray>);
  assert.equal(list.filter(isReady).length, 0);
  list = patchItem(list, '2', { form: fill('20') });
  assert.equal(isReady(list[1]), true);
  assert.equal(nextToFill(list, '1')?.code, '3');
  assert.equal(nextToFill(list, '2')?.code, '3');
  assert.equal(nextToFill([list[1]], '2'), null);
});

test('sizes are saved as their own items, and sending the same thing again uses the same key', async () => {
  const sent: [string, string][] = [];
  const post = async (body: Record<string, unknown>, key: string) => { sent.push([String(body.name), key]); return body; };
  const form = { ...fill('20'), sizes: [{ size: '5 kg', price: '90', barcode: '' }] };
  await saveQuick(post, form, '111', {}, 'k'); await saveQuick(post, form, '111', {}, 'k');
  assert.deepEqual(sent.map((x) => x[0]), ['Salt', 'Salt 5 kg', 'Salt', 'Salt 5 kg']);
  assert.equal(sent[0][1], sent[2][1]); assert.equal(sent[1][1], sent[3][1]); assert.notEqual(sent[0][1], sent[1][1]);
  assert.notEqual(bodyKey('k', { a: 1 }), bodyKey('k', { a: 2 }));
});

test('every text of the new items list is translated into all six languages', () => {
  const missing: string[] = [];
  for (const [name, d] of Object.entries({ HI, ML, TA, BN, TE, KN })) for (const k of TRAY_TEXTS) if (!d[k]) missing.push(`${name}: ${k}`);
  assert.deepEqual(missing, []);
});
