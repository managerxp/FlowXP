import test from 'node:test';
import assert from 'node:assert/strict';
import { current, sellBody, sellPath, type MemberFull } from '../src/lib/gymMember.ts';
import type { Plan } from '../src/lib/gymSetup.ts';

const m = (ms: { id: number; state: string }[]): MemberFull => ({ member_id: 7, member_code: 'G-7', name: 'A', phone: null, status: 'ACTIVE', memberships: ms.map((x) => ({ membership_id: x.id, plan_name: 'Monthly', start_date: '2026-12-01', end_date: '2026-12-30', state: x.state, payment: 'PAID', days_left: 3 })) });

test('renew picks the latest live membership; a cancelled one is not renewed; no membership means a new sale', () => {
  assert.equal(current(m([{ id: 2, state: 'CANCELLED' }, { id: 1, state: 'EXPIRED' }]))?.membership_id, 1);
  assert.equal(current(m([])), null);
  assert.equal(sellPath(7, null), '/gym/members/7/memberships');
  assert.equal(sellPath(7, current(m([{ id: 5, state: 'ACTIVE' }]))), '/gym/memberships/5/renew');
});
test('paid now sends the method for the full amount; pay later sends no payment', () => {
  const plan = { plan_id: 3 } as Plan;
  assert.deepEqual(sellBody(plan, 'FULL', 'UPI'), { plan_id: 3, payment: { method: 'UPI', amount: 'FULL' } });
  assert.deepEqual(sellBody(plan, 'LATER', 'UPI'), { plan_id: 3 });
});
