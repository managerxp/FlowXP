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

test('day end: settings, the reminder time, saved daily reports, the warning and one reminder', { skip }, async () => {
  const end = await import('../src/modules/dayEnd.js');
  assert.equal(end.cleanSettings({ reminder_time: '25:00' }).problem, 'Choose the reminder time');
  assert.equal(end.cleanSettings({ day_ends_at: 7 }).problem, 'A day can end between midnight and 6 am');
  const late = { reminder_on: true, reminder_time: '00:30', day_ends_at: 3 };   // a shop open past midnight
  assert.equal(end.reminderDue(late, 23 * 60), false);
  assert.equal(end.reminderDue(late, 45), true);
  assert.equal(end.reminderDue(late, 3 * 60 + 5), false, 'a new trading day has begun');
  assert.equal(end.reminderDue({ ...late, reminder_on: false }, 45), false);

  const shop = (await pool.query(`INSERT INTO businesses (name, owner_user_id, business_type, subscription_status, created_at) VALUES ('Late',$1,'RETAIL','ACTIVE', now() - interval '30 days') RETURNING business_id`, [user])).rows[0].business_id;
  const outlet = (await pool.query(`INSERT INTO branches (business_id, name, is_primary) VALUES ($1,'Main',TRUE) RETURNING branch_id`, [shop])).rows[0].branch_id;
  await pool.query(`INSERT INTO business_users (business_id, user_id, role) VALUES ($1,$2,'OWNER')`, [shop, user]);
  const cashSale = (ago) => pool.query(`INSERT INTO payments (business_id, branch_id, payment_method, amount_paise, created_by, created_at) VALUES ($1,$2,'CASH',5000,$3, ((now() AT TIME ZONE 'Asia/Kolkata')::date - $4::int + time '12:00') AT TIME ZONE 'Asia/Kolkata')`, [shop, outlet, user, ago]);
  await cashSale(2);

  assert.equal(await end.overdueSince(pool, shop, outlet), null, 'a shop that never uses End of Day is not nagged');
  assert.equal(await end.saveSummaries(pool, shop), end.KEEP_BACK_DAYS);
  assert.equal(await end.saveSummaries(pool, shop), 0, 'each day is saved once');
  let days = await end.savedDays(pool, shop, outlet);
  assert.equal(days.length, 1, 'quiet days are not listed');
  assert.equal(Number(days[0].cash_other_in_paise), 5000);
  assert.equal(days[0].counted, false);

  // a closing made two days ago at 11 pm covers that day; yesterday's sale then is left open
  await pool.query(`INSERT INTO day_closes (business_id, branch_id, closed_at, opening_paise, cash_in_paise, cash_out_paise, expected_paise, counted_paise, net_sales_paise, bills)
    VALUES ($1,$2, ((now() AT TIME ZONE 'Asia/Kolkata')::date - 2 + time '23:00') AT TIME ZONE 'Asia/Kolkata', 0, 5000, 0, 5000, 5000, 0, 0)`, [shop, outlet]);
  days = await end.savedDays(pool, shop, outlet);
  assert.equal(days[0].counted, true, 'closing shows on the saved report');
  assert.equal(await end.overdueSince(pool, shop, outlet), null);
  await cashSale(1);
  const yesterday = (await pool.query(`SELECT to_char((now() AT TIME ZONE 'Asia/Kolkata')::date - 1, 'YYYY-MM-DD') AS d`)).rows[0].d;
  assert.equal(await end.overdueSince(pool, shop, outlet), yesterday);

  const on = { reminder_on: true, reminder_time: '00:00', day_ends_at: 0 };
  const now = await end.tradingNow(pool, shop, 0);
  assert.equal(await end.sendReminders(pool, shop, on, now), 0, 'nothing sold today, nothing to remind about');
  await pool.query(`INSERT INTO payments (business_id, branch_id, payment_method, amount_paise, created_by) VALUES ($1,$2,'CASH',700,$3)`, [shop, outlet, user]);
  assert.equal(await end.sendReminders(pool, shop, on, now), 1);
  assert.equal(await end.sendReminders(pool, shop, on, now), 0, 'once a day');
  await end.scanDayEnd(shop, pool);

  const owner = { businessId: shop, branchId: outlet, scopeBranchId: outlet, role: 'OWNER', permissions: {}, planFeatures: {} };
  assert.equal((await call(day.saveSettings, owner, { body: { reminder_on: true, reminder_time: '22:00', day_ends_at: 3 } })).code, 200);
  const seen = (await call(day.current, owner)).body.data;
  assert.deepEqual(seen.settings, { reminder_on: true, reminder_time: '22:00', day_ends_at: 3, playful: true });
  assert.equal(seen.days.length, 1);
  assert.equal((await call(day.overdue, owner)).code, 200);
});

test('closing a day with the best sales so far sends a cheer; with the tone switched off, nothing', { skip }, async () => {
  await runMigrations(pool);
  const owner = (await pool.query(`INSERT INTO users (name, email, password_hash) VALUES ('c','c@cheer.test','x') RETURNING user_id`)).rows[0].user_id;
  const shop = (await pool.query(`INSERT INTO businesses (name, owner_user_id, business_type) VALUES ('Cheer Shop',$1,'RETAIL') RETURNING business_id`, [owner])).rows[0].business_id;
  const outlet = (await pool.query(`INSERT INTO branches (business_id, name, is_primary) VALUES ($1,'Main',TRUE) RETURNING branch_id`, [shop])).rows[0].branch_id;
  await pool.query(`INSERT INTO business_users (business_id, user_id, role, status) VALUES ($1,$2,'OWNER','ACTIVE')`, [shop, owner]);
  const { celebrate } = await import('../src/modules/cheer.js');
  const closing = async (days, paise, bills = 3) => (await pool.query(
    `INSERT INTO day_closes (business_id, branch_id, closed_at, opening_paise, cash_in_paise, cash_out_paise, expected_paise, counted_paise, net_sales_paise, bills)
     VALUES ($1,$2, now() - make_interval(days => $3::int), 0,0,0,0,0,$4,$5) RETURNING *`, [shop, outlet, days, paise, bills])).rows[0];
  for (const d of [9, 8, 7, 6, 5]) await closing(d, 100000);
  const record = await closing(0, 500000);
  assert.ok(await celebrate(pool, shop, outlet, record) >= 1);
  const row = (await pool.query(`SELECT title FROM notifications WHERE business_id = $1 AND category = 'cheer'`, [shop])).rows;
  assert.equal(row.length, 1); assert.equal(row[0].title, 'A record day!');

  await pool.query(`UPDATE businesses SET day_end_settings = '{"playful": false}' WHERE business_id = $1`, [shop]);
  assert.equal(await celebrate(pool, shop, outlet, await closing(0, 900000)), 0, 'switched off: no cheer');
});

test('the first bill of the day gets a cheer, the second does not, and the tone switch turns it off', { skip }, async () => {
  await runMigrations(pool);
  const owner = (await pool.query(`INSERT INTO users (name, email, password_hash) VALUES ('f','f@first.test','x') RETURNING user_id`)).rows[0].user_id;
  const shop = (await pool.query(`INSERT INTO businesses (name, owner_user_id, business_type) VALUES ('First Shop',$1,'RETAIL') RETURNING business_id`, [owner])).rows[0].business_id;
  const outlet = (await pool.query(`INSERT INTO branches (business_id, name, is_primary) VALUES ($1,'Main',TRUE) RETURNING branch_id`, [shop])).rows[0].branch_id;
  await pool.query(`INSERT INTO business_users (business_id, user_id, role, status) VALUES ($1,$2,'OWNER','ACTIVE')`, [shop, owner]);
  const { firstSaleCheer } = await import('../src/modules/cheer.js');
  const bill = (n) => pool.query(`INSERT INTO invoices (business_id, branch_id, invoice_number, total_paise, status) VALUES ($1,$2,$3,5000,'ISSUED')`, [shop, outlet, n]);
  const cheers = async () => (await pool.query(`SELECT title FROM notifications WHERE business_id = $1 AND type = 'cheer_first'`, [shop])).rows;

  assert.equal(await firstSaleCheer(pool, shop, outlet), 0, 'no bill yet: nothing to cheer');
  await bill('F-1');
  assert.ok(await firstSaleCheer(pool, shop, outlet) >= 1);
  assert.equal((await cheers())[0].title, 'First sale of the day!');
  await bill('F-2');
  assert.equal(await firstSaleCheer(pool, shop, outlet), 0, 'the second bill is not the first');
  assert.equal((await cheers()).length, 1);

  await pool.query(`DELETE FROM notifications WHERE business_id = $1`, [shop]);
  await pool.query(`UPDATE businesses SET day_end_settings = '{"playful": false}' WHERE business_id = $1`, [shop]);
  await pool.query(`DELETE FROM invoices WHERE business_id = $1`, [shop]); await bill('F-3');
  assert.equal(await firstSaleCheer(pool, shop, outlet), 0, 'switched off: no cheer');
});
