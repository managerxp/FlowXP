/* Messaging shows a business the WhatsApp messages FlowXP already sends for it, read only, each with a filled-in sample. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { catalogueFor, LIVE } from '../src/modules/messaging/catalogue.js';
import { TEMPLATES } from '../src/modules/messaging/templates.js';

const kinds = (businessType) => catalogueFor({ businessType, businessName: 'Sunrise Cafe' }).map((m) => m.kind);

test('every business sees the common messages, and only its own industry’s on top', () => {
  assert.deepEqual(kinds('RETAIL'), ['BILL', 'UPI_PAYMENT', 'LOYALTY_NEXT', 'LOYALTY_POINTS']);
  assert.ok(kinds('GYM').includes('GYM_EXPIRY') && kinds('GYM').includes('GYM_PAYMENT_DUE'));
  assert.ok(!kinds('RETAIL').includes('GYM_EXPIRY'));
  assert.ok(kinds('AUTO_PARTS').includes('JOB_READY') && !kinds('AUTO_PARTS').includes('GYM_EXPIRY'));
});

test('only messages that exist in Meta are shown, and nothing platform-only', () => {
  for (const type of ['RESTAURANT', 'SALON', 'GYM', 'AUTO_PARTS', 'WHOLESALE', 'RETAIL']) for (const k of kinds(type)) assert.ok(LIVE.includes(k), `${type} shows ${k}`);
  assert.ok(!LIVE.includes('OTP') && !LIVE.includes('ADMIN_RECEIPT'));
  for (const k of LIVE) assert.ok(TEMPLATES[k], `${k} exists in templates.js`);
});

test('the sample carries the shop’s own name and its closing line, with no placeholder left and no Meta template name', () => {
  const bill = catalogueFor({ businessType: 'CAFE', businessName: 'Sunrise Cafe' }).find((m) => m.kind === 'BILL');
  assert.match(bill.body, /\*_Sunrise Cafe_\*/);
  assert.match(bill.body, /coffee/);
  assert.deepEqual(bill.buttons, ['View Bill', 'Rate Us']);
  assert.equal(bill.footer, 'Billing powered by FlowXP');
  const own = catalogueFor({ businessType: 'CAFE', businessName: 'Sunrise Cafe', shopFooter: 'See you tomorrow!' }).find((m) => m.kind === 'BILL');
  assert.match(own.body, /See you tomorrow!/);
  for (const m of catalogueFor({ businessType: 'GYM', businessName: 'Iron House' })) {
    assert.doesNotMatch(m.body, /\{\{|undefined|NaN/);
    assert.equal(m.name, undefined, 'the Meta template name is not shown to a business');
    assert.ok(m.title && m.when);
  }
});

test('an offer is marked as such, so it is clear it only goes to customers who have not opted out', () => {
  assert.equal(catalogueFor({ businessType: 'RETAIL', businessName: 'X' }).find((m) => m.kind === 'LOYALTY_NEXT').promo, true);
});
