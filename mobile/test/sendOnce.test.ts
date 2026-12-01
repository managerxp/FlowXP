import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApi } from '../src/lib/api.ts';

test('a save tapped twice is sent once; a different save, a read, and a later tap still go', async () => {
  const sent: string[] = [];
  const fetchImpl = (async (url: string, init: { method: string; body?: string }) => {
    sent.push(`${init.method} ${url} ${init.body ?? ''}`);
    await new Promise((done) => setTimeout(done, 20));
    return { ok: true, status: 200, json: async () => ({ success: true, data: sent.length }) };
  }) as unknown as typeof fetch;
  const api = createApi({ baseUrl: '', getSession: () => ({ token: null, businessId: 1, branchId: 1 }), fetchImpl });

  const [a, b] = await Promise.all([api.post('/x', { n: 1 }), api.post('/x', { n: 1 })]);
  assert.equal(sent.length, 1);
  assert.equal(a, b);
  await Promise.all([api.post('/x', { n: 2 }), api.post('/x', { n: 3 }), api.get('/x'), api.get('/x')]);
  assert.equal(sent.length, 5);
  await api.post('/x', { n: 1 });   // the first one has finished: this is a new save
  assert.equal(sent.length, 6);
});
