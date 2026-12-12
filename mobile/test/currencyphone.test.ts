/* The business's currency on amounts, and the phone number with its country. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { setCurrency, infoOf, printSymbol, withCurrency, CURRENCY_LIST } from '../src/lib/currency.ts';
import { rupees, rupeesExact } from '../src/lib/money.ts';
import { rupeesInWords } from '../src/lib/receipt.ts';
import { t } from '../src/lib/i18n.ts';
import { COUNTRIES, findCountries, flagOf, joinPhone, splitPhone, INDIA } from '../src/lib/countries.ts';

test.afterEach(() => setCurrency('INR'));

test('rupees keep the lakh grouping and the rupee sign by default', () => {
  assert.equal(rupees(123456789), '₹12,34,567.89');
  assert.equal(rupeesExact(5000), '₹50.00');
});

test('dollars use thousands grouping and the dollar sign', () => {
  setCurrency('USD');
  assert.equal(rupees(123456789), '$1,234,567.89');
  assert.equal(rupeesExact(-250), '-$2.50');
});

test('a currency with letters for a sign is written with its space, and printed in plain letters', () => {
  setCurrency('AED');
  assert.equal(rupees(100000), 'AED 1,000.00');
  setCurrency('GBP');
  assert.equal(rupees(100000), '£1,000.00');
  assert.equal(rupeesExact(100000), 'GBP 1,000.00');   // a thermal printer has no pound sign
  assert.equal(printSymbol(), 'GBP ');
});

test('an unknown or missing currency is the rupee', () => {
  setCurrency('XYZ');
  assert.equal(infoOf('xyz').code, 'INR');
  setCurrency(null);
  assert.equal(rupees(100), '₹1.00');
});

test('the rupee sign written in a text follows the currency', () => {
  assert.equal(t('Amount (₹)'), 'Amount (₹)');
  setCurrency('USD');
  assert.equal(t('Amount (₹)'), 'Amount ($)');
  assert.equal(withCurrency('Pay ₹500, get ₹50 extra'), 'Pay $500, get $50 extra');
  setCurrency('AED');
  assert.equal(withCurrency('Amount (₹)'), 'Amount (AED)');
});

test('the amount in words follows the currency', () => {
  assert.ok(rupeesInWords(12.5).endsWith('Rupees and Fifty Paise Only'));
  setCurrency('USD');
  assert.equal(rupeesInWords(12.5), 'Twelve USD and 50/100 Only');
});

test('every currency offered has a code and a sign', () => {
  for (const c of CURRENCY_LIST) { assert.match(c.code, /^[A-Z]{3}$/); assert.ok(c.symbol.length > 0); }
  assert.equal(new Set(CURRENCY_LIST.map((c) => c.code)).size, CURRENCY_LIST.length);
});

test('India is first with +91, and its flag is drawn from two letters', () => {
  assert.equal(COUNTRIES[0], INDIA);
  assert.equal(INDIA.dial, '91');
  assert.equal(flagOf('IN'), '🇮🇳');
  assert.equal(new Set(COUNTRIES.map((c) => c.iso)).size, COUNTRIES.length);
});

test('a number with no plus is Indian, as it always was', () => {
  assert.deepEqual(splitPhone('9876543210'), { country: INDIA, national: '9876543210' });
  assert.deepEqual(splitPhone(''), { country: INDIA, national: '' });
  assert.deepEqual(splitPhone(null), { country: INDIA, national: '' });
});

test('a number with a country code is split into the country and the rest', () => {
  const uae = splitPhone('+971 501234567');
  assert.equal(uae.country.iso, 'AE'); assert.equal(uae.national, '501234567');
  const uk = splitPhone('+44 7911 123456');
  assert.equal(uk.country.iso, 'GB'); assert.equal(uk.national, '7911123456');
  assert.equal(splitPhone('+91 98765 43210').country.iso, 'IN');
  assert.equal(splitPhone('+1 2025550123').country.dial, '1');
});

test('India is kept as typed, others with their code in front', () => {
  assert.equal(joinPhone(INDIA, '98765 43210'), '98765 43210');
  const ae = COUNTRIES.find((c) => c.iso === 'AE')!;
  assert.equal(joinPhone(ae, '50 123 4567'), '+971 50 123 4567');
  assert.equal(joinPhone(ae, ''), '');   // nothing typed, nothing kept
  assert.equal(joinPhone(INDIA, 'abc98765'), '98765');
});

test('the country picker finds by name, by two letters and by code', () => {
  assert.equal(findCountries('').length, COUNTRIES.length);
  assert.ok(findCountries('arab').some((c) => c.iso === 'AE'));
  assert.deepEqual(findCountries('sg').map((c) => c.iso), ['SG']);
  assert.ok(findCountries('+971').some((c) => c.iso === 'AE'));
  assert.equal(findCountries('zzzz').length, 0);
});
