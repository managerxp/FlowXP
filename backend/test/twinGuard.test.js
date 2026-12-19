/*
 * The same money entry sent twice: within 8 seconds it is one tap (the first answer comes back, nothing is written again); within 3 minutes it is
 * refused until the person says it is a second one; a different entry, another person, or a failed first try are not affected.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { setupTestDb } from './helpers/db.js';

const { pool, skip, cleanup } = await setupTestDb();
const { runMigrations } = await import('../src/config/migrate.js');
const { idempotentTwin } = await import('../src/middleware/idempotency.js');

test.after(cleanup);
if (!skip) await runMigrations(pool);

const guard = idempotentTwin();
let saved = 0;
/** One request through the guard; the "handler" saves one thing and answers 201 (or `status`). */
const send = async ({ key, body = { amount: 500 }, user = 1, confirm = false, status = 201 }) => {
  const req = { method: 'POST', originalUrl: '/api/expenses', body, tenant: { businessId: 987001 }, auth: { userId: user }, get: (h) => ({ 'idempotency-key': key, 'x-confirm-duplicate': confirm ? 'yes' : undefined })[h.toLowerCase()] };
  const out = { code: 0, body: null, headers: {} };
  const res = { statusCode: 200, set(k, v) { out.headers[k] = v; return this; }, status(c) { this.statusCode = c; return this; }, json(b) { out.code = this.statusCode; out.body = b; return this; } };
  await new Promise((resolve) => {
    const finish = res.json.bind(res);
    res.json = (b) => { finish(b); setTimeout(resolve, 30); return res; };   // the stored answer is written just before the reply
    guard(req, res, () => { saved += 1; res.status(status).json({ success: true, n: saved }); });
  });
  return out;
};
const age = (seconds) => pool.query(`UPDATE idempotency_keys SET created_at = created_at - ($1 || ' seconds')::interval WHERE scope = 'b:987001'`, [String(seconds)]);
const clear = () => pool.query(`DELETE FROM idempotency_keys WHERE scope = 'b:987001'`);

test('the same entry under another key, seconds later, is the first one again', { skip }, async () => {
  await clear(); saved = 0;
  const first = await send({ key: 'a1' });
  const again = await send({ key: 'a2' });          // a second tap that came with its own key
  const bare = await send({ key: undefined });       // or with none at all
  assert.equal(saved, 1);
  assert.deepEqual([first.code, again.code, bare.code], [201, 201, 201]);
  assert.equal(again.body.n, first.body.n);
  assert.equal(again.headers['Idempotent-Replay'], 'true');
});

test('a minute later it asks first, and saves when told it is a second one', { skip }, async () => {
  await clear(); saved = 0;
  await send({ key: 'b1' });
  await age(60);
  const ask = await send({ key: 'b2' });
  assert.equal(ask.code, 409); assert.equal(ask.body.code, 'POSSIBLE_DUPLICATE'); assert.equal(saved, 1);
  const yes = await send({ key: 'b2', confirm: true });
  assert.equal(yes.code, 201); assert.equal(saved, 2);
});

test('after three minutes, another amount, another person, or a failed first try: no question', { skip }, async () => {
  await clear(); saved = 0;
  await send({ key: 'c1' }); await age(200);
  assert.equal((await send({ key: 'c2' })).code, 201);                              // old enough
  assert.equal((await send({ key: 'c3', body: { amount: 501 } })).code, 201);      // not the same entry
  assert.equal((await send({ key: 'c4', user: 2 })).code, 201);                     // another person's
  await clear();
  assert.equal((await send({ key: 'd1', status: 422 })).code, 422);                 // refused the first time
  assert.equal((await send({ key: 'd2' })).code, 201);                              // so trying again is fine
});

test('the same key still gets its own answer back, and is never asked about', { skip }, async () => {
  await clear(); saved = 0;
  const first = await send({ key: 'e1' }); await age(60);
  const retry = await send({ key: 'e1' });
  assert.equal(retry.body.n, first.body.n); assert.equal(saved, 1);
});
