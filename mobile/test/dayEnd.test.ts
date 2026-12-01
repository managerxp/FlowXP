import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY_END_HOURS, REMINDER_TIMES, clockText } from '../src/lib/dayBook.ts';
import { screenFor } from '../src/lib/alerts.ts';

test('reminder times to pick from, how they read, and where the alert opens', () => {
  assert.deepEqual([REMINDER_TIMES[0], REMINDER_TIMES.at(-1), REMINDER_TIMES.length], ['18:00', '03:00', 19]);
  assert.equal(clockText('22:30'), '10:30 pm');
  assert.equal(clockText('00:00'), '12:00 am');
  assert.equal(clockText('12:30'), '12:30 pm');
  assert.deepEqual(DAY_END_HOURS, [0, 1, 2, 3, 4, 5, 6]);
  assert.equal(screenFor({ route: '/day-close' }), '/day-close');
  assert.equal(screenFor({ category: 'dayclose' }), '/day-close');
});
