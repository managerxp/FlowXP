/*
 * End of Day: what should be in the drawer (cash sales, spending, drawer moves; not UPI, not another outlet), the next day starting from the count.
 * Recycle bin: a deleted expense comes back exactly, and only once.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { setupTestDb } from './helpers/db.js';

const { pool, skip, cleanup } = await setupTestDb();
const { runMigrations } = await import('../src/config/migrate.js');
const day = await import('../src/controllers/dayClose.controller.js');
const bin = await import('../src/controllers/recycleBin.controller.js');
const expenses = await import('../src/controllers/expenses.controller.js');

test.after(cleanup);

const fakeRes = () => ({ code: 200, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, set() { return this; } });
let biz; let user; let A; let B;
const at = (outlet) => ({ businessId: biz, branchId: outlet, scopeBranchId: outlet, role: 'OWNER', permissions: {}, planFeatures: {} });
const call = async (fn, tenant, extra = {}) => { const res = fakeRes(); await fn({ tenant, auth: { userId: user }, params: {}, body: {}, query: {}, headers: {}, ip: '127.0.0.1', get: () => undefined, ...extra }, res); return res; };
const spend = (tenant, amount, method = 'CASH') => call(expenses.create, tenant, { body: { category: 'Tea', amount, payment_method: method } });

test('end of day and the recycle bin', { skip }, async () => {
  await runMigrations(pool);
  user = (await pool.query(`INSERT INTO users (name, email, password_hash) VALUES ('d','d@day.test','x') RETURNING user_id`)).rows[0].user_id;
  biz = (await pool.query(`INSERT INTO businesses (name, owner_user_id, business_type) VALUES ('Shop',$1,'RETAIL') RETURNING business_id`, [user])).rows[0].business_id;
  A = (await pool.query(`INSERT INTO branches (business_id, name, is_primary) VALUES ($1,'A',TRUE) RETURNING branch_id`, [biz])).rows[0].branch_id;
  B = (await pool.query(`INSERT INTO branches (business_id, name) VALUES ($1,'B') RETURNING branch_id`, [biz])).rows[0].branch_id;

  assert.equal((await call(day.moveCash, at(A), { body: { direction: 'IN', amount: 500 } })).code, 400, 'a reason is needed');
  assert.equal((await call(day.moveCash, at(A), { body: { direction: 'IN', amount: 500, note: 'Float' } })).code, 201);
  await call(day.moveCash, at(A), { body: { direction: 'OUT', amount: 100, note: 'To the bank' } });
  await spend(at(A), 40);
  await spend(at(A), 999, 'UPI');
  await spend(at(B), 70);
  await pool.query(`INSERT INTO payments (business_id, branch_id, payment_method, amount_paise, created_by) VALUES ($1,$2,'CASH',25000,$3)`, [biz, A, user]);

  let now = (await call(day.current, at(A))).body.data;
  assert.equal(now.expected, 610);   // 500 in + 250 received - 100 out - 40 tea
  assert.equal(now.opening, 0);

  assert.equal((await call(day.close, at(A), { body: {} })).code, 400);
  const closed = await call(day.close, at(A), { body: { counted: 600 } });
  assert.equal(closed.code, 201);
  assert.equal(closed.body.data.difference, -10);

  now = (await call(day.current, at(A))).body.data;
  assert.equal(now.opening, 600);
  assert.equal(now.expected, 600, 'nothing since the closing is counted twice');
  assert.equal(now.history.length, 1);
  assert.equal((await call(day.current, at(B))).body.data.expected, -70, 'outlet B has its own drawer');

  // recycle bin
  const id = (await spend(at(A), 15)).body.data.expense_id;
  const before = (await pool.query('SELECT * FROM expenses WHERE expense_id = $1', [id])).rows[0];
  assert.equal((await call(expenses.remove, at(A), { params: { id: String(id) } })).code, 200);
  assert.equal((await call(expenses.remove, at(A), { params: { id: String(id) } })).code, 404);
  const rows = (await call(bin.list, at(A))).body.data.rows;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].amount, 15);
  assert.equal(rows[0].days_left, 30);
  assert.equal((await call(bin.list, at(B))).body.data.rows.length, 0, 'another outlet does not see it');
  assert.equal((await call(bin.restore, at(A), { params: { id: String(rows[0].id) } })).code, 200);
  assert.deepEqual((await pool.query('SELECT * FROM expenses WHERE expense_id = $1', [id])).rows[0], before);
  assert.equal((await call(bin.restore, at(A), { params: { id: String(rows[0].id) } })).code, 404);
});
