import test from 'node:test';
import assert from 'node:assert/strict';
import { applySeen, emptyJob, type Seen } from '../src/lib/jobCards.ts';

const seen: Seen = { customer_id: 7, customer_name: 'Anil', vehicle_type: 'BIKE', make: 'Hero', model: 'Splendor Plus', variant: null, vehicle_year: 2021, last_visit: '2026-11-01', visits: 2, complaint: null };

test('a returning vehicle fills only what is empty', () => {
  const r = applySeen(emptyJob(), {}, seen, ['CAR', 'BIKE']);
  assert.deepEqual(r.patch, { customer_id: 7, customer_name: 'Anil', make: 'Hero', model: 'Splendor Plus', vehicle_year: '2021', vehicle_type: 'BIKE' });
  const mine = applySeen({ ...emptyJob(), customer_id: 3, customer_name: 'Bala', make: 'Honda' }, {}, seen, ['CAR']);
  assert.deepEqual(mine.patch, {}, 'what the person chose stays, and another company gets no Hero model');
});

test('changing the number takes back what the old number filled, but not what the person typed', () => {
  const first = applySeen(emptyJob(), {}, seen, ['BIKE']);
  const form = { ...emptyJob(), ...first.patch, model: 'Passion' };
  const second = applySeen(form, first.filled, null, ['BIKE']);
  assert.deepEqual(second.patch, { customer_id: null, customer_name: '', make: '', vehicle_year: '' });
});
