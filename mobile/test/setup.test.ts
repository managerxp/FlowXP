import test from 'node:test';
import assert from 'node:assert/strict';
import { formOf, needsSetup, resumeAt, setupBody } from '../src/lib/setup.ts';

test('business setup: each step sends only its own fields, resumes, and is offered only to an owner who has not finished', () => {
  const form = formOf({ city: 'Hyderabad', gst_enabled: true });
  assert.equal(form.country, 'India');
  assert.deepEqual(Object.keys(setupBody(3, form, { lat: 1, lon: 2 })), ['onboarding_step', 'invoice_prefix']);
  assert.equal(setupBody(0, form, { lat: 17.4, lon: 78.5 }).latitude, 17.4);
  assert.equal(setupBody(1, form, null).onboarding_step, 6);
  assert.equal(resumeAt(0), 0);
  assert.equal(resumeAt(6), 2);
  assert.equal(resumeAt(10), 3);
  assert.equal(needsSetup({ role: 'OWNER', onboarding_step: 0 }, false), true);
  assert.equal(needsSetup({ role: 'OWNER', onboarding_step: 0 }, true), false);
  assert.equal(needsSetup({ role: 'CASHIER', onboarding_step: 0 }, false), false);
  assert.equal(needsSetup({ role: 'OWNER', onboarding_step: 10 }, false), false);
});
