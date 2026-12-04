/*
 * Prices by channel (owner, 2026-12-04): the website price, the website-plus-phone price and the phone-only price, each editable from
 * Super Admin, plus what the phone app shows (a setting, off until Google Play is ready) and the Google Play product ids.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { setupTestDb } from './helpers/db.js';

const { pool, skip, cleanup } = await setupTestDb();
const { runMigrations } = await import('../src/config/migrate.js');
const admin = await import('../src/controllers/admin.controller.js');
const settings = await import('../src/controllers/settings.controller.js');
const biz = await import('../src/controllers/business.controller.js');
const auth = await import('../src/controllers/auth.controller.js');
const mw = await import('../src/middleware/auth.js');

test.after(cleanup);

const fakeRes = () => ({ code: 200, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, set() { return this; } });
let owner; let businessId; let tenant;
const adminReq = (body = {}, params = {}) => ({ params, auth: { userId: owner }, body, headers: {}, ip: '127.0.0.1', get: () => undefined });
const run = async (fn, req) => { const res = fakeRes(); await fn(req, res); return res; };

test('setup', { skip }, async () => {
  await runMigrations(pool);
  const bcrypt = (await import('bcryptjs')).default;
  owner = (await pool.query(`INSERT INTO users (name, email, phone, password_hash, email_verified) VALUES ('Price Owner','price-owner@test.local','9000000003',$1,TRUE) RETURNING user_id`, [await bcrypt.hash('password123', 4)])).rows[0].user_id;
  const v = (await pool.query(`SELECT plan_version_id FROM plan_versions WHERE plan_code = 'STARTER' AND effective_to IS NULL`)).rows[0].plan_version_id;
  businessId = (await pool.query(`INSERT INTO businesses (name, owner_user_id, business_type, subscription_status, plan_code, plan_version_id) VALUES ('Price Co',$1,'RESTAURANT','ACTIVE','STARTER',$2) RETURNING business_id`, [owner, v])).rows[0].business_id;
  await pool.query(`INSERT INTO business_users (business_id, user_id, role, status) VALUES ($1,$2,'OWNER','ACTIVE')`, [businessId, owner]);
  const login = fakeRes();
  await auth.login({ body: { email: 'price-owner@test.local', password: 'password123' }, headers: { 'user-agent': 'T/1' }, ip: '10.0.0.1', query: {}, params: {} }, login);
  const req = { headers: { authorization: `Bearer ${login.body.data.token}` }, body: {}, query: {}, params: {}, ip: '10.0.0.1' };
  await mw.requireAuth(req, fakeRes(), () => {}); await mw.withBusiness()(req, fakeRes(), () => {});
  tenant = req.tenant;
});

test('every priced plan starts with the bundle at the website price plus 1,500 and the phone-only price at the website price', { skip }, async () => {
  const { rows } = await pool.query(`SELECT plan_code, price_yearly_paise, price_bundle_yearly_paise, price_mobile_yearly_paise FROM plans WHERE price_yearly_paise > 0`);
  assert.ok(rows.length >= 2);
  for (const p of rows) {
    assert.equal(Number(p.price_bundle_yearly_paise), Number(p.price_yearly_paise) + 150000, p.plan_code);
    assert.equal(Number(p.price_mobile_yearly_paise), Number(p.price_yearly_paise), p.plan_code);
  }
});

test('Super Admin edits a plan\'s channel prices and Play product ids; no new plan version is cut', { skip }, async () => {
  const before = (await pool.query(`SELECT COUNT(*)::int n FROM plan_versions WHERE plan_code = 'STARTER'`)).rows[0].n;
  const res = await run(admin.updatePlan, adminReq({ price_bundle_yearly: 12000, price_mobile_yearly: 10500, play_product_bundle: 'flowxp_starter_bundle', play_product_mobile: 'flowxp_starter_phone' }, { code: 'STARTER' }));
  assert.equal(res.code, 200, JSON.stringify(res.body));
  const row = (await pool.query(`SELECT * FROM plans WHERE plan_code = 'STARTER'`)).rows[0];
  assert.equal(Number(row.price_bundle_yearly_paise), 1200000); assert.equal(Number(row.price_mobile_yearly_paise), 1050000);
  assert.equal(row.play_product_bundle, 'flowxp_starter_bundle');
  assert.equal((await pool.query(`SELECT COUNT(*)::int n FROM plan_versions WHERE plan_code = 'STARTER'`)).rows[0].n, before, 'channel prices are not versioned');
  const list = await run(admin.listPlans, {});
  assert.equal(list.body.data.find((p) => p.plan_code === 'STARTER').price_bundle_yearly, 12000);
});

test('a bad price or Play product id is refused, and blank clears the id', { skip }, async () => {
  assert.equal((await run(admin.updatePlan, adminReq({ price_mobile_yearly: -1 }, { code: 'STARTER' }))).code, 400);
  assert.equal((await run(admin.updatePlan, adminReq({ price_mobile_yearly: 'abc' }, { code: 'STARTER' }))).code, 400);
  assert.equal((await run(admin.updatePlan, adminReq({ play_product_mobile: 'Has Spaces!' }, { code: 'STARTER' }))).code, 400);
  assert.equal((await run(admin.updatePlan, adminReq({ play_product_mobile: '' }, { code: 'STARTER' }))).code, 200);
  assert.equal((await pool.query(`SELECT play_product_mobile FROM plans WHERE plan_code = 'STARTER'`)).rows[0].play_product_mobile, null);
});

test('an add-on has its own channel prices too', { skip }, async () => {
  const res = await run(admin.updateAddon, adminReq({ price_bundle_yearly: 599, price_mobile_yearly: 549, play_product_mobile: 'flowxp_addon_ai' }, { key: 'ai' }));
  assert.equal(res.code, 200, JSON.stringify(res.body));
  const list = await run(admin.listAddons, {});
  const ai = list.body.data.find((a) => a.addon_key === 'ai');
  assert.equal(ai.price_bundle_yearly, 599); assert.equal(ai.price_mobile_yearly, 549); assert.equal(ai.play_product_mobile, 'flowxp_addon_ai');
});

test('the phone shows no prices until Super Admin turns them on', { skip }, async () => {
  const off = await run(biz.getPhonePrices, { tenant });
  assert.deepEqual(off.body.data, { show: false });
  assert.equal((await run(settings.getPhonePricing, adminReq())).body.data.show_prices, false);
});

test('turned on, the phone lists the plans (not the trial) and add-ons with the chosen channel\'s price and Play id', { skip }, async () => {
  assert.equal((await run(settings.updatePhonePricing, adminReq({ show_as: 'WEB' }))).code, 400);
  assert.equal((await run(settings.updatePhonePricing, adminReq({}))).code, 400);
  await run(admin.updatePlan, adminReq({ play_product_mobile: 'flowxp_starter_phone' }, { code: 'STARTER' }));
  assert.equal((await run(settings.updatePhonePricing, adminReq({ show_prices: true, show_as: 'MOBILE' }))).code, 200);

  const phone = (await run(biz.getPhonePrices, { tenant })).body.data;
  assert.equal(phone.show, true); assert.equal(phone.channel, 'MOBILE');
  assert.ok(!phone.plans.some((p) => p.plan_code === 'TRIAL'));
  const starter = phone.plans.find((p) => p.plan_code === 'STARTER');
  assert.equal(starter.price_yearly_paise, 1050000); assert.equal(starter.current, true); assert.equal(starter.play_product_id, 'flowxp_starter_phone');
  const ai = phone.addons.find((a) => a.addon_key === 'ai');
  assert.equal(ai.price_yearly_paise, 54900); assert.equal(ai.play_product_id, 'flowxp_addon_ai'); assert.equal(ai.owned, false);

  await run(settings.updatePhonePricing, adminReq({ show_as: 'BUNDLE' }));
  const bundle = (await run(biz.getPhonePrices, { tenant })).body.data;
  assert.equal(bundle.channel, 'BUNDLE');
  assert.equal(bundle.plans.find((p) => p.plan_code === 'STARTER').price_yearly_paise, 1200000);
  assert.equal(bundle.plans.find((p) => p.plan_code === 'STARTER').play_product_id, 'flowxp_starter_bundle', 'the bundle product id, not the phone-only one');
  assert.equal(bundle.addons.find((x) => x.addon_key === 'ai').play_product_id, null, 'this add-on has no bundle product id');
});

test('a price left at 0 shows as "on request"', { skip }, async () => {
  await run(admin.updatePlan, adminReq({ price_bundle_yearly: 0 }, { code: 'GROWTH' }));
  const phone = (await run(biz.getPhonePrices, { tenant })).body.data;
  const growth = phone.plans.find((p) => p.plan_code === 'GROWTH');
  assert.equal(growth.on_request, true); assert.equal(growth.price_yearly_paise, 0);
});
