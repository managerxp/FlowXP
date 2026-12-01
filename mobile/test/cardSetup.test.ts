import test from 'node:test';
import assert from 'node:assert/strict';
import { SETUP_TEXTS, STARTER_TIERS, formOf, nextTier, programmeBody, rewardProblem, stepProblem, tiersBody, type Saved } from '../src/lib/cardSetup.ts';
import { HI } from '../src/lib/i18n.ts';
import { ML, TA, BN, TE, KN } from '../src/lib/i18n.more.ts';

test('a new card starts like the website and each step says what is missing', () => {
  const f = formOf();
  assert.equal(stepProblem(f, 0, false), 'Give the card a name');
  assert.equal(stepProblem({ ...f, stamps: '13' }, 1, false), 'Choose from 1 to 12 stamps for one reward');
  assert.equal(stepProblem({ ...f, kind: 'POINTS', maxPct: '101' }, 1, false), 'The share of a bill must be from 1 to 100');
  assert.equal(stepProblem({ ...f, expiry: '0' }, 1, false), 'Points can expire after 1 to 3650 days');
  const body = programmeBody({ ...f, name: ' Coffee ', rewardValue: '80', billQr: false, verifyPhone: true }, false);
  assert.deepEqual(body, { name: 'Coffee', kind: 'STAMPS', auto_enrol: true, bill_qr: false, verify_phone: false, min_txn_paise: 0, expiry_days: null, earn_points: 1, redeem_points: 5, min_redeem_points: 5, redeem_value_paise: 8000 });
});

test('saving an old card without changes sends what was stored', () => {
  const saved: Saved = { programme_id: 1, name: 'Club', kind: 'POINTS', is_active: true, card: null, earn_points: 2, per_amount_paise: '5000', min_txn_paise: '2500', redeem_points: 100, redeem_value_paise: '0', expiry_days: 90,
    settings: { auto_enrol: false, bill_qr: true, verify_phone: true, max_redeem_pct: null, earn_by_kind: { PRODUCT: 0 } } };
  assert.deepEqual(programmeBody(formOf(saved), true), { name: 'Club', kind: 'POINTS', auto_enrol: false, bill_qr: true, verify_phone: true, min_txn_paise: 2500, expiry_days: 90, earn_points: 2, per_amount_paise: 5000, redeem_points: 100,
    redeem_value_paise: 0, min_redeem_points: 100, max_redeem_pct: null, earn_by_kind: { SERVICE: 100, PRODUCT: 0, PACKAGE: 100, MEMBERSHIP: 100 } });
  const stamp = programmeBody(formOf({ ...saved, kind: 'STAMPS', redeem_points: 6, redeem_value_paise: '12000' }), false) as { redeem_value_paise: number };
  assert.equal(stamp.redeem_value_paise, 12000, 'the reward value is not wiped');
});

test('tiers and rewards', () => {
  assert.equal(nextTier(STARTER_TIERS).min_points, '2500');
  assert.deepEqual(tiersBody([{ name: ' Silver ', min_points: '0', multiplier: 1 }]), { tiers: [{ name: 'Silver', min_points: 0, multiplier: 1 }] });
  assert.equal(rewardProblem('Tea', '2.5', ''), 'Enter what the reward costs, as a whole number');
  assert.equal(rewardProblem('Tea', '5', ''), '');
});

test('every card setup text is in all six languages', () => {
  const missing: string[] = [];
  for (const [lang, dict] of Object.entries({ HI, ML, TA, BN, TE, KN })) for (const k of new Set([...SETUP_TEXTS, '{n} stamps', '{n} visits', '{n} points'])) if (!(k in dict)) missing.push(`${lang}: ${k}`);
  assert.deepEqual(missing, []);
});
