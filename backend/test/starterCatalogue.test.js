/* The ready-made grocery list: the list itself is sound, and adding from it makes sellable, GST-inclusive items exactly once. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { setupTestDb } from './helpers/db.js';
import { RULES } from '../../frontend/src/lib/categorySuggest.js';

const { pool, skip, cleanup } = await setupTestDb();
const { runMigrations } = await import('../src/config/migrate.js');
const { STARTER_ITEMS, STARTER_RATES, addStarterItems, starterList } = await import('../src/modules/starterCatalogue.js');
test.after(cleanup);

test('every item has a standard category, a current GST rate, a unit, and a name of its own', () => {
  const categories = new Set(RULES.map((r) => r.name));
  const names = new Set();
  for (const i of STARTER_ITEMS) {
    assert.ok(categories.has(i.category), `${i.name}: ${i.category}`);
    assert.ok(STARTER_RATES.includes(i.tax_rate), i.name);
    assert.ok(['pc', 'kg'].includes(i.unit), i.name);
    const k = i.name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    assert.ok(!names.has(k), `twice: ${i.name}`);
    names.add(k);
  }
  assert.ok(STARTER_ITEMS.length > 200);
});

test('ticked items are added once, with the price GST-inclusive, and can be sold without a stock count', { skip }, async () => {
  await runMigrations(pool);
  const user = (await pool.query(`INSERT INTO users (name, email, password_hash) VALUES ('O','starter@shop.test','x') RETURNING user_id`)).rows[0].user_id;
  const biz = (await pool.query(`INSERT INTO businesses (name, owner_user_id, business_type, gst_enabled) VALUES ('S',$1,'SUPERMARKET',TRUE) RETURNING business_id`, [user])).rows[0].business_id;
  const branch = (await pool.query(`INSERT INTO branches (business_id, name, is_primary) VALUES ($1,'Main',TRUE) RETURNING branch_id`, [biz])).rows[0].branch_id;
  const tenant = { businessId: biz, branchId: branch, businessType: 'SUPERMARKET', planFeatures: {} };
  const add = async (picks) => {
    const db = await pool.connect();
    try { await db.query('BEGIN'); const out = await addStarterItems(db, { tenant, userId: user, picks }); await db.query('COMMIT'); return out; }
    catch (e) { await db.query('ROLLBACK'); throw e; } finally { db.release(); }
  };
  const picks = [{ name: 'Peanut Butter 350 g', price: 199 }, { name: 'Toor Dal (loose)', price: 160, stock: 25 }];
  assert.deepEqual(await add(picks), { created: 2, skipped: 0 });
  assert.deepEqual(await add(picks), { created: 0, skipped: 2 });
  const rows = (await pool.query(`SELECT p.name, c.name AS category, p.unit, p.selling_price_paise::int AS price, p.tax_rate::float AS tax, p.price_includes_tax AS incl, p.track_inventory AS counted, p.current_stock::float AS stock FROM products p JOIN categories c USING (category_id) WHERE p.business_id = $1 ORDER BY p.name`, [biz])).rows;
  assert.deepEqual(rows, [
    { name: 'Peanut Butter 350 g', category: 'Sauces, spreads & pickles', unit: 'pc', price: 19900, tax: 5, incl: true, counted: false, stock: 0 },
    { name: 'Toor Dal (loose)', category: 'Dals & pulses', unit: 'kg', price: 16000, tax: 0, incl: true, counted: true, stock: 25 }
  ]);
  const list = await starterList(pool, biz);
  assert.equal(list.items.filter((i) => i.have).length, 2);
  // one bad row adds nothing
  await assert.rejects(add([{ name: 'Lux Soap', price: 40 }, { name: 'Dove Soap', price: 0 }]), /selling price/);
  await assert.rejects(add([{ name: 'Not On The List', price: 10 }]), /not in the ready-made list/);
  await assert.rejects(add([{ name: 'Lux Soap', price: 40, tax_rate: 12 }]), /GST/);
  assert.equal((await pool.query(`SELECT COUNT(*)::int AS n FROM products WHERE business_id = $1`, [biz])).rows[0].n, 2);
});
