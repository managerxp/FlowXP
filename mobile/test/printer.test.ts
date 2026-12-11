import test from 'node:test';
import assert from 'node:assert/strict';
import { COLUMNS, RUPEE, escposBytes, fitLine, printable, toBase64 } from '../src/lib/escpos.ts';
import { cleanUpi, upiLabel, upiProblem } from '../src/lib/upi.ts';

test('the rupee sign and accents become what a thermal printer can print', () => {
  assert.equal(printable('Total ₹1,250.00'), 'Total ₹1,250.00', 'the rupee sign stays');
  const bytes = [...escposBytes('₹5', '58', { cut: false, extraLines: 0 })];
  assert.deepEqual(bytes.slice(3), [...RUPEE, 0x35, 0x0a], 'and is printed as a picture inside the line, then the amount');
  assert.deepEqual(RUPEE.slice(0, 5), [0x1b, 0x2a, 33, 12, 0]); assert.equal(RUPEE.length, 5 + 12 * 3);
  assert.equal(printable('Café – 2 × Latte'), 'Cafe - 2 x Latte');
  assert.ok(!/[^ -~]/.test(printable('कॉफ़ी')), 'other scripts do not come out as rubbish bytes');
  assert.ok(!/[^\x20-\x7e\n]/.test(printable('Tea ☕ “ok” …')), 'nothing outside plain printable characters is left');
});

test('a long line is cut at a space, never in the middle of a word when it can be avoided', () => {
  assert.deepEqual(fitLine('Masala Chai with extra ginger', 16), ['Masala Chai with', 'extra ginger']);
  assert.deepEqual(fitLine('short', 32), ['short']);
  assert.deepEqual(fitLine('Supercalifragilisticexpialidocious', 10).map((l) => l.length), [10, 10, 10, 4]);
});

test('the receipt becomes: initialise, the lines, feed, cut', () => {
  const b = escposBytes('Hello\nTotal Rs.10', '58');
  assert.deepEqual([...b.slice(0, 2)], [0x1b, 0x40]);
  assert.equal(String.fromCharCode(...b.slice(2, 8)), 'Hello\n', 'with a cutter the text starts at once: the head-to-cutter gap is already above it');
  assert.equal(String.fromCharCode(...escposBytes('Hello', '58', { cut: false }).slice(2, 9)), '\nHello\n', 'no cutter: a small top gap');
  assert.deepEqual([...b.slice(-3)], [0x1d, 0x56, 0x01], 'ends with a partial cut');
  assert.equal(escposBytes('x', '58', { cut: false }).at(-1), 0x0a, 'no cut when not wanted');
  assert.deepEqual([...escposBytes('x', '58', { drawer: true }).slice(2, 7)], [0x1b, 0x70, 0x00, 0x19, 0xfa], 'the drawer pulse comes first when asked for');
});

test('the paper decides the width', () => {
  assert.equal(COLUMNS['58'], 32); assert.equal(COLUMNS['80'], 48);
  const long = 'a'.repeat(40);
  assert.equal(escposBytes(long, '58').filter((x) => x === 0x0a).length, 2 + 3, '40 characters need two lines on 58 mm (plus the feed)');
  assert.equal(escposBytes(long, '80').filter((x) => x === 0x0a).length, 1 + 3, 'and one on 80 mm');
});

test('base64 of bytes matches the standard encoding', () => {
  for (const s of ['', 'f', 'fo', 'foo', 'foob', 'fooba', 'foobar', 'FlowXP ÿ']) {
    const bytes = Uint8Array.from(Buffer.from(s, 'latin1'));
    assert.equal(toBase64(bytes), Buffer.from(bytes).toString('base64'), JSON.stringify(s));
  }
});

test('a UPI ID is name@bank; empty clears it', () => {
  for (const ok of ['shopname@okhdfcbank', 'a.b-c_d@ybl', '9876543210@paytm', '']) assert.equal(upiProblem(ok), null, ok);
  for (const bad of ['shopname', '@ybl', 'x@', 'a@1bank', 'two words@ybl', 'a@b@c', 'x@y']) assert.notEqual(upiProblem(bad), null, bad);
  assert.equal(cleanUpi(' shop name @ybl '), 'shopname@ybl');
  assert.equal(upiLabel(null), ''); assert.equal(upiLabel('  a@ybl '), 'a@ybl');
});

import { qrBytes } from '../src/lib/escpos.ts';
import { qrMatrix, qrSvg } from '../src/lib/qr.ts';
import { payRequestLines, upiPayLink } from '../src/lib/upiBill.ts';

test('the UPI link carries the exact amount, the shop and its UPI ID', () => {
  const link = upiPayLink('shop@okhdfcbank', 'Brew & Bloom', 12345);
  assert.match(link, /^upi:\/\/pay\?/);
  assert.match(link, /pa=shop%40okhdfcbank/); assert.match(link, /am=123\.45/); assert.match(link, /cu=INR/); assert.match(link, /pn=Brew%20%26%20Bloom/);
  assert.match(upiPayLink('a@ybl', 'x', 100), /am=1\.00/);
  assert.match(upiPayLink('a@ybl', 'x', 5), /am=0\.05/);
});

test("the printer's own QR command is well formed: size, level, the data with its length, then print", () => {
  const data = 'upi://pay?pa=a%40ybl&am=10.00';
  const b = qrBytes(data, '58');
  const store = b.findIndex((v, i) => v === 0x1d && b[i + 1] === 0x28 && b[i + 2] === 0x6b && b[i + 5] === 0x31 && b[i + 6] === 0x50);
  assert.ok(store > 0, 'a store-data command is there');
  assert.equal(b[store + 3] + b[store + 4] * 256, data.length + 3, 'its length field is the data plus three');
  assert.equal(String.fromCharCode(...b.slice(store + 8, store + 8 + data.length)), data);
  assert.deepEqual(b.slice(0, 3), [0x1b, 0x61, 0x01], 'centred first');
  assert.deepEqual(b.slice(-3), [0x1b, 0x61, 0x00], 'and back to the left');
  assert.equal(qrBytes(data, '80')[19], 7); assert.equal(qrBytes(data, '58')[19], 6);
});

test('a receipt with a QR code has it after the text and before the cut', () => {
  const data = 'upi://pay?pa=a%40ybl&am=10.00';
  const b = [...escposBytes('Total Rs.10', '58', { qr: data })];
  const text = String.fromCharCode(...b);
  assert.ok(text.indexOf('Total Rs.10') < text.indexOf(data), 'text first');
  assert.ok(text.indexOf(data) < text.lastIndexOf(String.fromCharCode(0x1d, 0x56)), 'the cut comes last');
  assert.ok(!String.fromCharCode(...escposBytes('x', '58')).includes('pay?'), 'no QR when none was asked for');
});

test('a QR picture for the print screen is a square grid with a border', () => {
  const m = qrMatrix('upi://pay?pa=a%40ybl&am=10.00');
  assert.ok(m.length >= 21 && m.every((r) => r.length === m.length), 'square');
  assert.ok(m[0][0] && m[0][6] && m[6][0], 'the finder pattern is in the corner');
  const svg = qrSvg('upi://pay?pa=a%40ybl&am=10.00', 200);
  assert.match(svg, /^<svg /); assert.match(svg, /width="200"/); assert.ok(svg.includes('<path d="M'));
});

test('the bill printed for UPI shows what to pay, and says what the code is for', () => {
  const summary = { rows: [{ name: 'Latte', qty: 2, paise: 32000 }, { name: 'Muffin', qty: 1, paise: 11000 }], items: 3, subtotalPaise: 43000, offersPaise: 3000, taxPaise: 2000, totalPaise: 42000 };
  const lines = payRequestLines({ businessName: 'Brew & Bloom', title: 'T4', customer: 'Asha', summary, totalPaise: 42000 });
  const text = lines.join('\n');
  assert.equal(lines[0], 'Brew & Bloom'); assert.match(text, /T4/); assert.match(text, /Asha/);
  assert.match(text, /TO PAY\s+₹420/); assert.match(text, /Offer\s+-30/); assert.match(text, /Scan to pay 420(\.00)? by UPI/);
  assert.ok(lines.every((l) => l.length <= 32 || !l.includes('  ')), 'lines fit the paper');
});

import { loyaltyBox, receiptText, type Invoice } from '../src/lib/receipt.ts';

test('copies repeat the receipt, extra lines and cut follow the settings, and the drawer opens once', () => {
  const one = escposBytes('x', '58', { drawer: true });
  const two = escposBytes('x', '58', { drawer: true, copies: 2 });
  assert.equal([...two].filter((b, i, a) => b === 0x1b && a[i + 1] === 0x70).length, 1, 'one drawer pulse for two copies');
  assert.equal(two.length, one.length + escposBytes('x', '58').length, 'the second copy is a whole receipt');
  assert.equal(escposBytes('x', '58', { extraLines: 0, cut: false }).at(-1), 0x0a);
  assert.equal(escposBytes('x', '58', { extraLines: 8 }).filter((b) => b === 0x0a).length, 1 + 8, 'the text line, eight blank lines');
  assert.equal(escposBytes('x', '58', { copies: 99 }).length, escposBytes('x', '58', { copies: 5 }).length, 'at most five copies');
});

test('an 80 mm receipt is laid out 48 characters wide, a 58 mm one 32', () => {
  const inv = { invoice_id: 1, invoice_number: 'INV-1', invoice_date: '2026-10-14', subtotal: 100, discount: 0, tax: 5, round_off: 0, total: 105, amount_paid: 105, balance_due: 0, items: [{ description: 'Tea', quantity: 1, unit_price: 100, discount: 0, tax_rate: 5, line_total: 100 }], payments: [{ method: 'CASH', amount: 105 }] } as Invoice;
  const widest = (w: number) => Math.max(...receiptText(inv, 'Shop', w).split('\n').map((l) => l.length));
  assert.equal(widest(32), 32);
  assert.equal(widest(48), 48);
});

test('loyalty points are set apart on the bill, and the code has a heading above it', () => {
  const inv: Invoice = { invoice_id: 9, invoice_number: 'INV-9', invoice_date: '2026-11-28', subtotal: 100, discount: 0, tax: 0, round_off: 0, total: 100, amount_paid: 100, balance_due: 0, items: [], payments: [], points_earned: 10, points_balance: 250, points_worth: 125, points_min_redeem: 100 };
  const text = receiptText(inv, 'Shop');
  assert.match(text, /=+\n +YOUR LOYALTY POINTS\n +Earned on this bill: 10\n +You have 250 points\n +Worth 125\.00 off a bill\n=+/);
  assert.match(receiptText({ ...inv, points_balance: 40 }, 'Shop'), /Use them from 100 points/);
  assert.ok(!receiptText(inv, 'Shop', 32, false).includes('LOYALTY'), 'left out of the text when it prints below the code');
  const under = String.fromCharCode(...escposBytes('x', '58', { qr: 'upi://pay?pa=a%40ybl', below: loyaltyBox(inv).join('\n') }));
  assert.ok(under.indexOf('YOUR LOYALTY') > under.indexOf('upi://'), 'the points come after the code');
  assert.ok(!receiptText({ ...inv, points_earned: 0, points_balance: null }, 'Shop').includes('LOYALTY'), 'no points, no box');
  const out = String.fromCharCode(...escposBytes('x', '58', { qr: 'upi://pay?pa=a%40ybl', qrTitle: 'SCAN TO PAY THE BALANCE' }));
  assert.ok(out.indexOf('SCAN TO PAY') > 0 && out.indexOf('SCAN TO PAY') < out.indexOf('upi://'), 'the heading comes before the code');
});

test('a word too long for the name column takes the full width instead of being cut', () => {
  const inv: Invoice = { invoice_id: 1, invoice_number: 'INV-1', invoice_date: '2026-11-28', subtotal: 125000, discount: 0, tax: 0, round_off: 0, total: 125000, amount_paid: 125000, balance_due: 0, payments: [], items: [{ description: 'Hair Conditioner', quantity: 1, unit_price: 125000, discount: 0, line_total: 125000, tax_rate: 0 }] };
  assert.ok(receiptText(inv, 'Shop').split(String.fromCharCode(10)).includes('Hair Conditioner'));
});

test('the packaging charge prints under the Subtotal like a tax line and is not counted as an item', () => {
  const line = (description: string, price: number) => ({ description, quantity: 1, unit_price: price, discount: 0, line_total: price * 1.05, tax_amount: price * 0.05, tax_rate: 5 });
  const inv: Invoice = { invoice_id: 2, invoice_number: 'INV-2', invoice_date: '2026-11-28', subtotal: 120, discount: 0, tax: 6, round_off: 0, total: 126, amount_paid: 126, balance_due: 0, payments: [], items: [line('Butter Croissant', 110), line('Packaging charge', 10)] };
  const text = receiptText(inv, 'Cafe');
  assert.match(text, /Items: 1 +Total Qty: 1/);
  assert.match(text, /Subtotal +110[.]00.Packaging charge +10[.]00./s);
  const bytes = String.fromCharCode(...escposBytes(text, '58'));
  assert.ok(!bytes.includes(String.fromCharCode(0x1b, 0x4d, 1) + 'Packaging charge'), 'not in the small font');
  assert.match(bytes, /Packaging charge +10[.]00/);
});
