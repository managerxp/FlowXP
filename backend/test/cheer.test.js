/* The End of Day fun: a playful reminder (plain when switched off), and cheers for a record day, a streak and a round number of bills. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { reminderLine, streakOf, cheersFor } from '../src/modules/cheer.js';
import { cleanSettings, settingsOf } from '../src/modules/dayEnd.js';

test('the reminder is playful by default, plain when switched off, and steady through one day', () => {
  const a = reminderLine({ outlet: 'Main', date: '2026-12-05', playful: true });
  assert.deepEqual(a, reminderLine({ outlet: 'Main', date: '2026-12-05', playful: true }));
  assert.ok(a.body.startsWith('Main:'));
  assert.deepEqual(reminderLine({ outlet: 'Main', date: '2026-12-05', playful: false }), { title: 'The day is not closed yet', body: 'Main: count the cash and close the day.' });
  const titles = new Set(['05', '06', '07', '08', '09', '10', '11'].map((d) => reminderLine({ outlet: 'Main', date: `2026-12-${d}`, playful: true }).title));
  assert.ok(titles.size > 1, 'a new line on other days');
});

test('the tone setting defaults on, and is kept when other settings change', () => {
  assert.equal(settingsOf(null).playful, true);
  const off = cleanSettings({ playful: false }, null).settings;
  assert.equal(off.playful, false);
  assert.equal(cleanSettings({ reminder_on: true }, off).settings.playful, false);
});

test('a streak is the days in a row, counted back from the newest', () => {
  assert.equal(streakOf([]), 0);
  assert.equal(streakOf(['2026-12-05']), 1);
  assert.equal(streakOf(['2026-12-05', '2026-12-04', '2026-12-03', '2026-12-03']), 3);
  assert.equal(streakOf(['2026-12-05', '2026-12-03', '2026-12-02']), 1, 'a missed day breaks it');
});

test('cheers: a record needs history, a streak only on its round days, a bill milestone only when crossed', () => {
  const base = { outlet: 'Main', closing: { net_sales_paise: 1250000, bills: 40 }, before: { closes: 8, best_paise: 900000, bills_total: 50, streak_with_this: 4 } };
  const keys = (x) => cheersFor(x).map((c) => c.key);
  assert.deepEqual(keys(base), ['record'], 'a record, no streak (4 is not a round number), no milestone (50 + 40 is under 100)');
  assert.match(cheersFor(base)[0].body, /₹12,500/);
  assert.deepEqual(keys({ ...base, before: { ...base.before, closes: 3 } }), [], 'too few days for a record to mean anything');
  assert.deepEqual(keys({ ...base, before: { ...base.before, best_paise: 2000000 } }), []);
  assert.deepEqual(keys({ ...base, before: { ...base.before, best_paise: 2000000, streak_with_this: 7 } }), ['streak:7']);
  assert.deepEqual(keys({ ...base, before: { ...base.before, best_paise: 2000000, bills_total: 90 } }), ['bills:100']);
  assert.deepEqual(keys({ ...base, before: { ...base.before, best_paise: 2000000, bills_total: 100 } }), [], 'already past 100: not again');
});
