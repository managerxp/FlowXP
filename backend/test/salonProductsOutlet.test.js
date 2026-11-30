/* The salon's product list with an outlet chosen, which is how both apps call it: the count was given one value more than it used, and the list failed. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { setupTestDb } from './helpers/db.js';

const { pool, skip, cleanup } = await setupTestDb();
const { runMigrations } = await import('../src/config/migrate.js');
const { default: catalog } = await import('../src/controllers/salonCatalog.controller.js');

test.after(cleanup);

test('salon products list with an outlet, with and without the low stock filter', { skip }, async () => {
  await runMigrations(pool);
  const user = (await pool.query(`INSERT INTO users (name, email, password_hash) VALUES ('s','s@salonlist.test','x') RETURNING user_id`)).rows[0].user_id;
  const biz = (await pool.query(`INSERT INTO businesses (name, owner_user_id, business_type) VALUES ('Salon',$1,'SALON') RETURNING business_id`, [user])).rows[0].business_id;
  const branch = (await pool.query(`INSERT INTO branches (business_id, name, is_primary) VALUES ($1,'Main',TRUE) RETURNING branch_id`, [biz])).rows[0].branch_id;
  await pool.query(`INSERT INTO products (business_id, name, selling_price_paise, kind, min_stock) VALUES ($1,'Shampoo',10000,'DISH',2)`, [biz]);
  for (const query of [{}, { q: 'sham' }, { low_stock: '1' }]) {
    const res = { code: 200, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, set() { return this; } };
    await catalog.listProducts({ tenant: { businessId: biz, branchId: branch, scopeBranchId: branch }, auth: { userId: user }, query, params: {}, body: {}, headers: {}, get: () => undefined }, res);
    assert.equal(res.code, 200, JSON.stringify(query));
    assert.equal(res.body.data.length ?? res.body.data.rows.length, 1);
  }
});
