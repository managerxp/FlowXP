/* A table's order is billed with the same loyalty options as a counter sale: points from a card, and a reward already given at the member desk. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { setupTestDb } from './helpers/db.js';

const { pool, skip, cleanup } = await setupTestDb();
test.after(cleanup);
const { runMigrations } = await import('../src/config/migrate.js');
const engine = await import('../src/modules/loyaltyEngine.js');
const { withTransaction } = await import('../src/modules/wholesale/common.js');
const orders = await import('../src/controllers/orders.controller.js');

const fakeRes = () => ({ code: 200, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, set() { return this; } });

test('billing an order spends the card\'s points and takes a claimed reward off', { skip }, async () => {
  await runMigrations(pool);
  const one = async (sql, v) => (await pool.query(sql, v)).rows[0];
  const { user_id: userId } = await one(`INSERT INTO users (name, email, password_hash) VALUES ('o','o@orderbill.test','x') RETURNING user_id`);
  const { business_id: businessId } = await one(`INSERT INTO businesses (name, owner_user_id, business_type) VALUES ('Cafe',$1,'RESTAURANT') RETURNING business_id`, [userId]);
  const { branch_id: branchId } = await one(`INSERT INTO branches (business_id, name, is_primary) VALUES ($1,'Main',TRUE) RETURNING branch_id`, [businessId]);
  const tenant = { businessId, branchId, scopeBranchId: branchId, role: 'OWNER', permissions: {} };
  const call = async (fn, extra) => { const res = fakeRes(); await fn({ tenant, auth: { userId }, params: {}, body: {}, query: {}, headers: {}, get: () => undefined, ip: '127.0.0.1', ...extra }, res); return res; };
  const { product_id: dish } = await one(`INSERT INTO products (business_id, name, selling_price_paise, track_inventory, kind) VALUES ($1,'Thali',25000,FALSE,'DISH') RETURNING product_id`, [businessId]);
  const { customer_id: customer } = await one(`INSERT INTO customers (business_id, name, phone) VALUES ($1,'Asha','9876500301') RETURNING customer_id`, [businessId]);
  const p = await one(`INSERT INTO loyalty_programmes (business_id, name, kind, earn_points, per_amount_paise, redeem_points, redeem_value_paise, min_redeem_points) VALUES ($1,'Points','POINTS',1,1000000,100,5000,100) RETURNING *`, [businessId]);
  const { membership } = await withTransaction((c) => engine.enrol(c, { businessId, programmeId: p.programme_id, customerId: customer }));
  const membershipId = membership.membership_id;
  await pool.query(`INSERT INTO points_ledger (business_id, customer_id, kind, points, amount_paise, programme_id, membership_id, idempotency_key) VALUES ($1,$2,'EARN',500,0,$3,$4,'seed')`, [businessId, customer, p.programme_id, membershipId]);
  const { reward_id: rewardId } = await one(`INSERT INTO loyalty_rewards (business_id, programme_id, name, points_cost, value_paise) VALUES ($1,$2,'Rs 30 off',100,3000) RETURNING reward_id`, [businessId, p.programme_id]);
  const claim = (await withTransaction((c) => engine.redeemReward(c, { businessId, membershipId, rewardId, branchId, key: 'claim-1' }))).redemption;

  const made = await call(orders.create, { body: { order_type: 'TAKEAWAY', customer_id: customer } });
  assert.equal(made.code, 201, JSON.stringify(made.body));
  assert.equal((await call(orders.addItems, { params: { id: made.body.data.order_id }, body: { items: [{ product_id: dish, quantity: 2 }] } })).code, 201);
  const billed = await call(orders.bill, { params: { id: made.body.data.order_id }, body: { redeem_points: 100, spend_membership_id: membershipId, reward_claim_id: claim.redemption_id } });
  assert.equal(billed.code, 201, JSON.stringify(billed.body));
  assert.equal(billed.body.data.total, 500 - 50 - 30);
  assert.equal(billed.body.data.points_redeemed, 100);
  const used = await one(`SELECT applied_invoice_id FROM loyalty_redemptions WHERE redemption_id = $1`, [claim.redemption_id]);
  assert.equal(used.applied_invoice_id, billed.body.data.invoice_id);
});
