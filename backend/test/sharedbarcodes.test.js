/*
 * The shared barcode list: which numbers may be shared, when two shops agree, who is read and who may ask, and that nothing
 * but a name, category and unit leaves a shop. Runs against a throwaway Postgres (helpers/db.js) and skips without one. Sends nothing.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { setupTestDb } from './helpers/db.js';

const { pool, skip, cleanup } = await setupTestDb();
const { runMigrations } = await import('../src/config/migrate.js');
const { isSharableBarcode, agreedName, sharedName } = await import('../src/modules/sharedBarcodes.js');
const products = await import('../src/controllers/products.controller.js');
const business = await import('../src/controllers/business.controller.js');
test.after(cleanup);

const CODE = '8901058013658';

test('only a maker’s printed number is shared', () => {
  for (const ok of [CODE, '4901454013355', '96385074', '036000291452', '0036000291452', '18901058013655']) assert.equal(isSharableBarcode(ok), true, ok);
  for (const no of ['8901058013650', '2000000000008', '0200000000004', '200000000004', '400000000008', '20000004', '00000000', '123456', 'ABC-1', '', null]) assert.equal(isSharableBarcode(no), false, String(no));
});

test('a name needs two different owners; the way most of them wrote it is used', () => {
  const row = (name, owner, category = 'Sauces', unit = 'pcs') => ({ name, owner, category, unit });
  assert.equal(agreedName([row('Maggi Sauce 500 g', 1)]), null);
  assert.equal(agreedName([row('Maggi Sauce 500 g', 1), row('Maggi Sauce 500g', 1)]), null, 'one owner with two shops');
  assert.deepEqual(agreedName([row('Maggi Sauce 500 g', 1), row('maggi sauce 500g', 2, null), row('Maggi Sauce 500 g', 3), row('Ketchup', 4)]), { name: 'Maggi Sauce 500 g', category: 'Sauces', unit: 'pcs' });
  assert.equal(agreedName([row('A', 1), row('A', 2), row('B', 3), row('B', 4)]), null, 'a tie');
  assert.equal(agreedName([row('मैगी सॉस', 1), row('मैगी सास', 2)]), null, 'vowel signs count');
});

test('only joined shops are read, only joined shops may ask, and only name, category and unit come back', { skip }, async () => {
  await runMigrations(pool);
  const shop = async (n, joined, name, status = 'ACTIVE') => {
    const user = (await pool.query(`INSERT INTO users (name, email, password_hash) VALUES ($1,$2,'x') RETURNING user_id`, [`s${n}`, `s${n}@b.test`])).rows[0].user_id;
    const biz = (await pool.query(`INSERT INTO businesses (name, owner_user_id, business_type, share_barcode_names) VALUES ($1,$2,'RETAIL',$3) RETURNING business_id`, [`Shop ${n}`, user, joined])).rows[0].business_id;
    if (name) await pool.query(`INSERT INTO products (business_id, name, selling_price_paise, barcode, status) VALUES ($1,$2,9900,$3,$4)`, [biz, name, CODE, status]);
    return biz;
  };
  const asker = await shop(1, true);
  await shop(2, true, 'Maggi Sauce 500 g');
  await shop(3, false, 'Maggi Sauce 500 g');                     // never joined
  await shop(4, true, 'Maggi Sauce 500 g', 'ARCHIVED');          // removed from the shop
  assert.equal(await sharedName(pool, CODE, asker), null, 'one joined shop is not enough');
  const fifth = await shop(5, true, 'maggi sauce 500g');
  const got = await sharedName(pool, CODE, asker);
  assert.deepEqual(Object.keys(got).sort(), ['category', 'name', 'unit']);
  assert.match(got.name, /maggi sauce/i);
  assert.equal(await sharedName(pool, CODE, fifth), null, 'a shop’s own copy does not count for itself');

  const ask = async (businessId) => { let body; await products.sharedBarcodeName({ tenant: { businessId }, params: { code: CODE } }, { json: (b) => { body = b; } }); return body.data; };
  assert.ok(await ask(asker));
  await pool.query(`UPDATE businesses SET share_barcode_names = FALSE WHERE business_id = $1`, [asker]);
  assert.equal(await ask(asker), null, 'not joined: no names');
  await pool.query(`UPDATE businesses SET share_barcode_names = FALSE WHERE business_id = $1`, [fifth]);
  await pool.query(`UPDATE businesses SET share_barcode_names = TRUE WHERE business_id = $1`, [asker]);
  assert.equal(await ask(asker), null, 'a shop that leaves stops counting at once');

  // the owner’s switch: saved as a yes or no, and read back by the settings page
  const call = async (fn, body) => { const res = { code: 200, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } }; await fn({ tenant: { businessId: fifth }, auth: { userId: null }, body, ip: '127.0.0.1', headers: {} }, res); return res; };
  assert.equal((await call(business.updateCurrent, { share_barcode_names: 'yes' })).code, 400);
  assert.equal((await call(business.updateCurrent, { share_barcode_names: true })).code, 200);
  assert.equal((await call(business.getCurrent, {})).body.data.share_barcode_names, true);
  assert.ok(await ask(asker), 'rejoining counts again');
});
