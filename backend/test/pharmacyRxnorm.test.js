/*
 * RxNorm suggestions: a typed generic name becomes a standard generic name, strength and form; text that is too short never
 * leaves the server; answers are cached; and the service being down gives no suggestions rather than an error.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { setFetch, suggest } from '../src/modules/pharmacy/rxnorm.js';

const json = (body) => ({ ok: true, json: async () => body });
let calls = [];
const fake = (url) => {
  calls.push(url);
  if (url.includes('approximateTerm')) return json({ approximateGroup: { candidate: [{ rxcui: '198440' }, { rxcui: '198440' }, { rxcui: '161' }] } });
  if (url.includes('/rxcui/198440/properties')) return json({ properties: { name: 'acetaminophen 500 MG Oral Tablet', tty: 'SCD' } });
  if (url.includes('/rxcui/198440/related')) return json({ relatedGroup: { conceptGroup: [
    { tty: 'DF', conceptProperties: [{ name: 'Oral Tablet' }] }, { tty: 'IN', conceptProperties: [{ name: 'acetaminophen' }] }, { tty: 'SCDC', conceptProperties: [{ name: 'acetaminophen 500 MG' }] }] } });
  if (url.includes('/rxcui/161/properties')) return json({ properties: { name: 'acetaminophen', tty: 'IN' } });
  if (url.includes('/rxcui/161/related')) return json({ relatedGroup: { conceptGroup: [{ tty: 'IN', conceptProperties: [{ name: 'acetaminophen' }] }] } });
  throw new Error(`unexpected ${url}`);
};

test('a typed name becomes generic, strength and form; duplicates collapse', async () => {
  calls = []; setFetch(async (u) => fake(u));
  const rows = await suggest('paracetamol 500');
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], { rxcui: '198440', name: 'Acetaminophen 500 mg Oral Tablet', generic: 'Acetaminophen', strength: '500 mg', form: 'Oral Tablet' });
  assert.deepEqual(rows[1], { rxcui: '161', name: 'Acetaminophen', generic: 'Acetaminophen', strength: '', form: '' });
});

test('short text sends nothing, and a repeat is answered from the cache', async () => {
  calls = []; setFetch(async (u) => fake(u));
  assert.deepEqual(await suggest('pa'), []);
  assert.equal(calls.length, 0);
  await suggest('Paracetamol 500'); const first = calls.length;
  await suggest('paracetamol  500');
  assert.equal(calls.length, first);
});

test('the service being down gives no suggestions, not an error', async () => {
  setFetch(async () => { throw new Error('offline'); });
  assert.deepEqual(await suggest('amoxicillin'), []);
});
