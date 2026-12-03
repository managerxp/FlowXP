/*
 * Trial signup confirms the mobile number with a WhatsApp code (flow_otp on FlowXP's own number); the email is confirmed
 * later from inside the account. When WhatsApp cannot take the code it is emailed instead, so nobody is left waiting.
 * Run with SMTP_HOST empty: an emailed code is then only logged, never sent. WhatsApp goes to a stub provider.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { setupTestDb } from './helpers/db.js';

const { pool, skip, cleanup } = await setupTestDb();
const { runMigrations } = await import('../src/config/migrate.js');
const auth = await import('../src/controllers/auth.controller.js');
const { setProvider } = await import('../src/modules/messaging/provider.js');
const { readChallenge } = await import('../src/middleware/auth.js');

test.after(() => { setProvider(null); return cleanup(); });

const fakeRes = () => ({ code: 200, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, cookie() { return this; } });
const run = async (fn, body, extra = {}) => { const res = fakeRes(); await fn({ body, headers: {}, ip: '127.0.0.1', get: () => '', ...extra }, res); return res; };
const body = (email) => ({ name: 'Ravi Kumar', email, phone: '98450 12345', password: 'rosewood-lamp-7', business_name: 'Ravi Stores', business_type: 'RETAIL', accepted_terms: true });
const row = async (email) => (await pool.query(`SELECT user_id, email_verified, phone_verified_at FROM users WHERE email = $1`, [email])).rows[0];

let sent = [];
const codeOf = () => sent.at(-1).template.params[0];

test('setup', { skip }, async () => { await runMigrations(pool); });

test('signup sends the code on WhatsApp; the right code confirms the number and signs in', { skip }, async () => {
  sent = []; setProvider((m) => { sent.push(m); return { status: 'SENT', providerId: 'x' }; });
  const res = await run(auth.signup, body('ravi-wa@flowxp.test'));
  assert.equal(res.code, 201);
  assert.equal(res.body.data.via, 'whatsapp');
  assert.equal(res.body.data.phone, '•••••• 2345');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].kind, 'OTP'); assert.equal(sent[0].channel, 'WHATSAPP'); assert.match(sent[0].to, /9845012345$/);
  assert.equal(readChallenge(res.body.data.challenge, 'email_otp').via, 'whatsapp');

  const wrong = await run(auth.verifyEmailOtp, { challenge: res.body.data.challenge, code: '000000' === codeOf() ? '111111' : '000000' });
  assert.equal(wrong.code, 401);
  const ok = await run(auth.verifyEmailOtp, { challenge: res.body.data.challenge, code: codeOf() });
  assert.equal(ok.code, 200, JSON.stringify(ok.body));
  const u = await row('ravi-wa@flowxp.test');
  assert.ok(u.phone_verified_at); assert.equal(u.email_verified, false, 'the email is confirmed later, not here');
  assert.equal(ok.body.data.user.phone_verified, true);
});

test('a WhatsApp code cannot be used as if it were an email code', { skip }, async () => {
  sent = []; setProvider((m) => { sent.push(m); return { status: 'SENT' }; });
  const res = await run(auth.signup, body('ravi-swap@flowxp.test'));
  const user = await row('ravi-swap@flowxp.test');
  const { signChallenge } = await import('../src/middleware/auth.js');
  const forged = signChallenge({ user_id: user.user_id, token_version: 0 }, { purpose: 'email_otp', expiresIn: '10m', via: 'email' });
  assert.equal((await run(auth.verifyEmailOtp, { challenge: forged, code: codeOf() })).code, 401);
  assert.ok(res.body.data.challenge);
});

test('when WhatsApp refuses, the code is emailed and confirms the email instead', { skip }, async () => {
  setProvider(() => { throw new Error('not on WhatsApp'); });
  const res = await run(auth.signup, body('ravi-fallback@flowxp.test'));
  assert.equal(res.code, 201);
  assert.equal(res.body.data.via, 'email');
  assert.equal(readChallenge(res.body.data.challenge, 'email_otp').via, 'email');
});

test('"send it to my email instead" switches the code to the email', { skip }, async () => {
  sent = []; setProvider((m) => { sent.push(m); return { status: 'SENT' }; });
  const res = await run(auth.signup, body('ravi-switch@flowxp.test'));
  // at once: no 30-second wait to switch from WhatsApp to the email
  const again = await run(auth.resendEmailOtp, { challenge: res.body.data.challenge, via: 'email' });
  assert.equal(again.code, 200, JSON.stringify(again.body));
  assert.equal(again.body.data.via, 'email');
  assert.equal(sent.length, 1, 'no second WhatsApp message');
  const twice = await run(auth.resendEmailOtp, { challenge: again.body.data.challenge, via: 'email' });
  assert.equal(twice.code, 429, 'switching is once; after that the usual wait applies');
});

test('signed in, the email is confirmed with an emailed code; a WhatsApp-only failure says so', { skip }, async () => {
  const user = await row('ravi-wa@flowxp.test');
  const signedIn = { auth: { userId: user.user_id } };
  const send = await run(auth.sendConfirmCode, { what: 'email' }, signedIn);
  assert.equal(send.code, 200, JSON.stringify(send.body)); assert.equal(send.body.data.sent, 'email');
  const code = '424242';
  await pool.query(`UPDATE users SET email_otp_hash = $2 WHERE user_id = $1`, [user.user_id, crypto.createHash('sha256').update(code).digest('hex')]);
  assert.equal((await run(auth.confirmCode, { what: 'whatsapp', code }, signedIn)).code, 400, 'an email code does not confirm the number');
  const ok = await run(auth.confirmCode, { what: 'email', code }, signedIn);
  assert.equal(ok.code, 200, JSON.stringify(ok.body));
  assert.equal((await row('ravi-wa@flowxp.test')).email_verified, true);

  const other = await row('ravi-fallback@flowxp.test');
  await pool.query(`UPDATE users SET email_otp_expires_at = CURRENT_TIMESTAMP + interval '9 minutes' WHERE user_id = $1`, [other.user_id]);   // past the 30-second wait
  setProvider(() => ({ status: 'SKIPPED' }));
  const noWa = await run(auth.sendConfirmCode, { what: 'whatsapp' }, { auth: { userId: other.user_id } });
  assert.equal(noWa.code, 503);
});
