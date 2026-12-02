/*
 * A counter sale sent to the kitchen (the café way: pay first, collect later):
 * one transaction makes the bill, a takeaway order and its kitchen ticket.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { setupTestDb } from './helpers/db.js';

const { pool, skip, cleanup } = await setupTestDb();
const { runMigrations } = await import('../src/config/migrate.js');
const invoices = await import('../src/controllers/invoices.controller.js');
const orders = await import('../src/controllers/orders.controller.js');
const kitchen = await import('../src/controllers/kitchen.controller.js');

test.after(cleanup);

const fakeRes = () => ({ code: 200, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, set() { return this; } });

const makeBusiness = async (label, type) => {
  const user = (await pool.query(`INSERT INTO users (name, email, password_hash) VALUES ($1,$2,'x') RETURNING user_id`, [label, `${label}@counter.test`])).rows[0].user_id;
  const biz = (await pool.query(`INSERT INTO businesses (name, owner_user_id, business_type) VALUES ($1,$2,$3) RETURNING business_id`, [label, user, type])).rows[0].business_id;
  const branchId = (await pool.query(`INSERT INTO branches (business_id, name, is_primary) VALUES ($1,'Main',TRUE) RETURNING branch_id`, [biz])).rows[0].branch_id;
  await pool.query(`INSERT INTO business_users (business_id, user_id, role) VALUES ($1,$2,'OWNER')`, [biz, user]);
  const tenant = { businessId: biz, branchId, scopeBranchId: branchId, role: 'OWNER', permissions: {}, businessType: type };
  const call = async (fn, extra = {}) => { const res = fakeRes(); await fn({ tenant, auth: { userId: user }, params: {}, body: {}, query: {}, headers: {}, ip: '127.0.0.1', ...extra }, res); return res; };
  const product = async (name, paise, status = 'ACTIVE') => (await pool.query(
    `INSERT INTO products (business_id, name, selling_price_paise, status, track_inventory) VALUES ($1,$2,$3,$4,FALSE) RETURNING product_id`, [biz, name, paise, status])).rows[0].product_id;
  const count = async (table) => Number((await pool.query(`SELECT COUNT(*) FROM ${table} WHERE business_id = $1`, [biz])).rows[0].count);
  return { biz, call, product, count };
};

test('a counter sale goes to the kitchen and is billed once', { skip }, async () => {
  await runMigrations(pool);
  const cafe = await makeBusiness('cafe', 'CAFE');
  const latte = await cafe.product('Latte', 18000);
  const muffin = await cafe.product('Muffin', 9000);

  const res = await cafe.call(invoices.create, { body: {
    send_to_kitchen: true,
    items: [{ product_id: latte, quantity: 2 }, { product_id: muffin, quantity: 1 }, { description: 'Extra sauce', unit_price: 10, quantity: 1 }],
    payment: { method: 'CASH', amount: 'FULL' }
  } });
  assert.equal(res.code, 201, res.body?.message);
  const inv = res.body.data;
  assert.ok(inv.order?.order_number && inv.order?.kot_number);
  assert.equal(inv.total, 460);
  assert.equal(inv.payment_status, 'PAID');

  // one order, billed, linked both ways; every line is on the ticket and billed
  const order = (await pool.query(`SELECT * FROM orders WHERE order_id = $1`, [inv.order.order_id])).rows[0];
  assert.deepEqual([order.status, order.order_type, order.invoice_id], ['BILLED', 'TAKEAWAY', inv.invoice_id]);
  assert.equal((await pool.query(`SELECT order_id FROM invoices WHERE invoice_id = $1`, [inv.invoice_id])).rows[0].order_id, order.order_id);
  const lines = (await pool.query(`SELECT status, invoice_id, kot_id FROM order_items WHERE order_id = $1`, [order.order_id])).rows;
  assert.equal(lines.length, 3);
  assert.ok(lines.every((l) => l.status === 'PREPARING' && l.invoice_id === inv.invoice_id && l.kot_id === inv.order.kot_id));

  // the kitchen sees it; the open-orders list does not (nothing left to bill)
  const ticket = (await cafe.call(kitchen.tickets)).body.data.tickets.find((t) => t.order_id === order.order_id);
  assert.equal(ticket.items.length, 3);
  assert.equal(ticket.order_type, 'TAKEAWAY');
  assert.ok(!(await cafe.call(orders.list, { query: { open_only: 'true' } })).body.data.some((o) => o.order_id === order.order_id));

  // a plain sale still makes no order
  const before = await cafe.count('orders');
  assert.equal((await cafe.call(invoices.create, { body: { items: [{ product_id: muffin, quantity: 1 }] } })).code, 201);
  assert.equal(await cafe.count('orders'), before);

  // any failure leaves nothing behind: no order, no ticket, no bill
  const archived = await cafe.product('Old cake', 5000, 'ARCHIVED');
  const [o, k, i] = [await cafe.count('orders'), await cafe.count('kot_tickets'), await cafe.count('invoices')];
  const failed = await cafe.call(invoices.create, { body: { send_to_kitchen: true, items: [{ product_id: latte, quantity: 1 }, { product_id: archived, quantity: 1 }] } });
  assert.equal(failed.code, 400);
  assert.deepEqual([await cafe.count('orders'), await cafe.count('kot_tickets'), await cafe.count('invoices')], [o, k, i]);

  // a shop has no kitchen
  const shop = await makeBusiness('shop', 'RETAIL');
  const pen = await shop.product('Pen', 1000);
  assert.equal((await shop.call(invoices.create, { body: { send_to_kitchen: true, items: [{ product_id: pen, quantity: 1 }] } })).code, 400);
});

test('the packaging charge is a line of its own, added only when the till says so, taxed like the biggest item', { skip }, async () => {
  const cafe = await makeBusiness('parcel', 'CAFE');
  await pool.query(`UPDATE businesses SET gst_enabled = TRUE, packaging_charge_paise = 1000 WHERE business_id = $1`, [cafe.biz]);
  const meal = await cafe.product('Meal', 20000);
  await pool.query(`UPDATE products SET tax_rate = 5 WHERE product_id = $1`, [meal]);
  const sell = async (extra) => (await cafe.call(invoices.create, { body: { send_to_kitchen: true, items: [{ product_id: meal, quantity: 1 }], ...extra } })).body.data;

  assert.equal((await sell({})).total, 210);
  const packed = await sell({ packaging: true });
  assert.equal(packed.total, 220.5);   // 10 + 5%
  const lines = (await pool.query(`SELECT description, tax_rate FROM invoice_items WHERE invoice_id = $1 ORDER BY 1`, [packed.invoice_id])).rows;
  assert.deepEqual(lines.map((l) => [l.description, Number(l.tax_rate)]), [['Meal', 5], ['Packaging charge', 5]]);
  // the kitchen is not asked to cook it
  assert.equal(Number((await pool.query(`SELECT COUNT(*) FROM order_items WHERE order_id = $1`, [packed.order.order_id])).rows[0].count), 1);

  await pool.query(`UPDATE businesses SET packaging_charge_paise = 0 WHERE business_id = $1`, [cafe.biz]);
  assert.equal((await sell({ packaging: true })).total, 210, 'no charge set, nothing added');
});

test('a table billed by a phone with no signal: its order is written down as billed on the table, with no kitchen ticket, and a missing table does not refuse the bill', { skip }, async () => {
  const cafe = await makeBusiness('tablecafe', 'RESTAURANT');
  const branch = (await pool.query(`SELECT branch_id FROM branches WHERE business_id = $1`, [cafe.biz])).rows[0].branch_id;
  const table = (await pool.query(`INSERT INTO dining_tables (business_id, branch_id, name, qr_token) VALUES ($1,$2,'Table 5','tok-offline-5') RETURNING table_id`, [cafe.biz, branch])).rows[0].table_id;
  const dosa = await cafe.product('Masala dosa', 12000);
  const day = new Date().toISOString().slice(0, 10);
  const offline = (key) => ({ 'x-offline-sale': '1', 'x-sale-date': day, 'idempotency-key': key });

  const res = await cafe.call(invoices.create, { headers: offline('tbl-off-1'), body: { table_id: table, items: [{ product_id: dosa, quantity: 2 }], payment: { method: 'CASH', amount: 'FULL' } } });
  assert.equal(res.code, 201, res.body?.message);
  const inv = res.body.data;
  const order = (await pool.query(`SELECT order_type, table_id, status, invoice_id FROM orders WHERE order_id = $1`, [inv.order.order_id])).rows[0];
  assert.deepEqual([order.order_type, order.table_id, order.status, order.invoice_id], ['DINE_IN', table, 'BILLED', inv.invoice_id]);
  assert.equal(Number((await pool.query(`SELECT COUNT(*) FROM kot_tickets WHERE order_id = $1`, [inv.order.order_id])).rows[0].count), 0, 'no kitchen ticket');
  assert.equal((await pool.query(`SELECT t.name FROM invoices i JOIN orders o ON o.order_id = i.order_id JOIN dining_tables t ON t.table_id = o.table_id WHERE i.invoice_id = $1`, [inv.invoice_id])).rows[0].name, 'Table 5', 'the printed bill can say which table');

  // a table that was deleted since: the sale has already happened, so it is still taken (without the table)
  const gone = await cafe.call(invoices.create, { headers: offline('tbl-off-2'), body: { table_id: 999999, items: [{ product_id: dosa, quantity: 1 }], payment: { method: 'CASH', amount: 'FULL' } } });
  assert.equal(gone.code, 201, gone.body?.message);
  assert.equal(gone.body.data.order, undefined);
});
