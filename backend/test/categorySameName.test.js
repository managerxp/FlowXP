/* Two categories can share a name (Jeans under Men and under Women). The billing screen shows one tab for the name and asks for both ids. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { setupTestDb } from './helpers/db.js';

const { pool, skip, cleanup } = await setupTestDb();
const { runMigrations } = await import('../src/config/migrate.js');
const products = await import('../src/controllers/products.controller.js');

test.after(cleanup);

test('the product list takes one category id or several', { skip }, async () => {
  await runMigrations(pool);
  const id = async (sql, v) => Object.values((await pool.query(sql, v)).rows[0])[0];
  const user = await id(`INSERT INTO users (name, email, password_hash) VALUES ('c','c@cats.test','x') RETURNING user_id`);
  const biz = await id(`INSERT INTO businesses (name, owner_user_id, business_type) VALUES ('Shop',$1,'CLOTHING') RETURNING business_id`, [user]);
  const branch = await id(`INSERT INTO branches (business_id, name, is_primary) VALUES ($1,'Main',TRUE) RETURNING branch_id`, [biz]);
  const cats = [];
  for (const name of ['Jeans', 'Jeans', 'Tops']) cats.push(await id(`INSERT INTO categories (business_id, name) VALUES ($1,$2) RETURNING category_id`, [biz, name]));
  for (const c of cats) await pool.query(`INSERT INTO products (business_id, category_id, name, selling_price_paise, kind) VALUES ($1,$2,$3,100,'DISH')`, [biz, c, `Item ${c}`]);
  const count = async (category_id) => {
    const res = { body: null, status() { return this; }, json(b) { this.body = b; return this; }, set() { return this; } };
    await products.list({ tenant: { businessId: biz, branchId: branch, scopeBranchId: null }, auth: { userId: user }, query: { category_id }, params: {}, body: {}, headers: {}, get: () => undefined }, res);
    return res.body.data.length;
  };
  assert.equal(await count(String(cats[0])), 1);
  assert.equal(await count(`${cats[0]},${cats[1]}`), 2);
});
