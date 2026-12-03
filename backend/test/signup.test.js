/*
 * Signup requires agreeing to the Terms and Privacy Policy — checked here,
 * not only by the frontend's disabled button, since a direct API call must
 * not be able to skip it. Acceptance is timestamped on the user row as
 * evidence for the Terms' own "Acceptance" clause.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { setupTestDb } from './helpers/db.js';

const { pool, skip, cleanup } = await setupTestDb();
const { runMigrations } = await import('../src/config/migrate.js');
const auth = await import('../src/controllers/auth.controller.js');
// never the real WhatsApp provider from a test: signup would send a real code to the made-up number below
const { setProvider } = await import('../src/modules/messaging/provider.js');
setProvider(() => ({ status: 'SKIPPED' }));

test.after(cleanup);

const fakeRes = () => ({ code: 200, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } });
const signupBody = (overrides = {}) => ({
  name: 'Priya', email: 'priya-signup-test@flowxp.test', phone: '9000000001',
  password: 'rosewood-lamp-7', business_name: 'Priya Retail', business_type: 'RETAIL',
  accepted_terms: true, ...overrides
});
const call = (body) => { const res = fakeRes(); return auth.signup({ body, headers: {}, ip: '127.0.0.1' }, res).then(() => res); };

test('setup', { skip }, async () => { await runMigrations(pool); });

test('signup is refused without ticking the Terms/Privacy checkbox', { skip }, async () => {
  const res = await call(signupBody({ accepted_terms: false }));
  assert.equal(res.code, 400);
  assert.match(res.body.message, /agree/i);

  const missing = await call(signupBody({ accepted_terms: undefined }));
  assert.equal(missing.code, 400);

  assert.equal((await pool.query(`SELECT COUNT(*) n FROM users WHERE email = $1`, ['priya-signup-test@flowxp.test'])).rows[0].n, '0');
});

test('signup is refused without a mobile number', { skip }, async () => {
  for (const phone of [undefined, '', '  ']) {
    const res = await call(signupBody({ phone }));
    assert.equal(res.code, 400);
    assert.match(res.body.message, /mobile number/i);
  }
});

test('signup succeeds once accepted, and records when', { skip }, async () => {
  const res = await call(signupBody());
  assert.equal(res.code, 201);

  const user = (await pool.query(`SELECT terms_accepted_at FROM users WHERE email = $1`, ['priya-signup-test@flowxp.test'])).rows[0];
  assert.ok(user.terms_accepted_at, 'terms_accepted_at should be set');
  assert.ok(new Date(user.terms_accepted_at) <= new Date());
});

test('a spare parts shop says at signup whether it also services vehicles; everyone else starts with it off', { skip }, async () => {
  const mode = async (email) => (await pool.query(`SELECT workshop_mode FROM businesses b JOIN users u ON u.user_id = b.owner_user_id WHERE u.email = $1`, [email])).rows[0].workshop_mode;
  assert.equal((await call(signupBody({ email: 'ap-yes@flowxp.test', business_type: 'AUTO_PARTS', workshop_mode: true }))).code, 201);
  assert.equal((await call(signupBody({ email: 'ap-no@flowxp.test', business_type: 'AUTO_PARTS' }))).code, 201);
  assert.equal(await mode('ap-yes@flowxp.test'), true); assert.equal(await mode('ap-no@flowxp.test'), false);
});
