/*
 * Silent printing: the ESC/POS builders, the endpoints that serve them, the print agent that carries them
 * to a printer (against a real TCP "printer"), and the receipt logo.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { setupTestDb } from './helpers/db.js';

const { pool, skip, cleanup } = await setupTestDb();
const { runMigrations } = await import('../src/config/migrate.js');
const { ascii, prebillBytes, receiptBytes, kotSlips, testPage, drawerBytes, validLogoBits, RUPEE } = await import('../src/modules/escpos.js');
const { createAgent, send } = await import('../../print-agent/agent.js');
const invoices = await import('../src/controllers/invoices.controller.js');
const orders = await import('../src/controllers/orders.controller.js');
const escpos = await import('../src/controllers/escpos.controller.js');
const business = await import('../src/controllers/business.controller.js');

test.after(cleanup);

const fakeRes = () => ({ code: 200, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, set() { return this; } });
const has = (buf, ...bytes) => buf.includes(Buffer.from(bytes));
const textOf = (buf) => buf.toString('latin1');

/* ── the builders ───────────────────────────────────────────────────────── */

test('text is reduced to what a printer can show', () => {
  assert.equal(ascii('₹ 1,200 × 2 — café “ok”'), '₹ 1,200 x 2 - cafe "ok"');
  assert.equal(ascii('日本'), '??');
});

const invoice = (extra = {}) => ({
  invoice_number: 'INV-0042', invoice_date: '2026-09-26', created_at: '2026-09-26T13:05:00Z', table_name: 'T4', cashier: 'Sneha',
  customer_name: 'Asha', status: 'ISSUED', outlet: { name: 'MG Road', address: '12 MG Road', city: 'Bengaluru', phone: '99999', gstin: '29ABCDE1234F1Z5' },
  items: [{ description: 'Butter Chicken with a rather long description that must wrap', quantity: 2, unit_price: 320, line_total: 640 }, { description: 'Naan', quantity: 4, unit_price: 60, line_total: 240 }],
  subtotal: 880, cgst: 22, sgst: 22, igst: 0, discount: 50, coupon_discount: 0, coupon_code: null, loyalty_discount: 0, points_discount: 0, points_redeemed: 0, round_off: 0.5,
  total: 875, payments: [{ method: 'CASH', amount: 500 }], refunded: 0, balance_due: 375, loyalty_message: '3 more visits, then a free dessert', points_earned: 40, ...extra
});
const business1 = { name: 'Spice Hub', gstin: '29ABCDE1234F1Z5', gst_enabled: true, upi_vpa: 'spice@upi' };

test('a receipt has the shop, the lines, the totals, the payments and a cut', () => {
  const out = receiptBytes({ business: business1, settings: { footer: 'Thank you!' }, invoice: invoice() }, { cols: 32 });
  const text = textOf(out);
  for (const want of ['Spice Hub', 'MG Road', 'GSTIN: 29ABCDE1234F1Z5', 'Bill INV-0042', 'Table T4', 'Biller: Sneha', 'Naan', 'CGST', 'Round off', 'TOTAL', '875.00', 'Paid by Cash', 'BALANCE DUE', 'YOUR LOYALTY POINTS', 'Earned on this bill: 40', 'Thank you!']) {
    assert.ok(text.includes(want), `missing ${want}`);
  }
  assert.deepEqual([...out.subarray(0, 2)], [0x1b, 0x40]);                       // starts with a reset
  assert.ok(has(out, 0x1d, 0x56, 0x42, 0x03));                                    // ends with a cut
  assert.ok(!has(out, 0x1b, 0x70, 0x00, 0x19, 0xfa));                             // no drawer unless asked
});

test('a logo made of dots is printed first as a picture, only when it is valid and the logo is on', () => {
  const logo = { w: 16, h: 2, data: Buffer.from([0xff, 0x00, 0x0f, 0xf0]).toString('base64') };
  assert.ok(validLogoBits(logo));
  assert.ok(!validLogoBits({ ...logo, h: 3 }) && !validLogoBits({ ...logo, w: 12 }) && !validLogoBits({ ...logo, w: 392 }) && !validLogoBits(null));
  const withLogo = receiptBytes({ business: business1, settings: { logo_bits: logo }, invoice: invoice() }, { cols: 32 });
  const at = withLogo.indexOf(Buffer.from([0x1d, 0x76, 0x30, 0x00, 2, 0, 2, 0, 0xff, 0x00, 0x0f, 0xf0]));
  assert.ok(at >= 2 && at < 12, 'the picture comes right after the reset, the lead-in and the centring');
  assert.ok(!has(receiptBytes({ business: business1, settings: { logo_bits: logo, show_logo: false }, invoice: invoice() }, { cols: 32 }), 0x1d, 0x76, 0x30));
  assert.ok(!has(receiptBytes({ business: business1, settings: { logo_bits: { ...logo, h: 9 } }, invoice: invoice() }, { cols: 32 }), 0x1d, 0x76, 0x30));
});

test('a middle dot prints as a dash (not "?"); the tax lines can be switched off; a union territory prints UTGST', () => {
  assert.equal(ascii("Men's Belt · Brown · Free Size"), "Men's Belt - Brown - Free Size");
  const base = { business: business1, invoice: invoice({ items: [{ description: 'Belt · Brown', quantity: 1, unit_price: 100, line_total: 112 }], balance_due: 0 }) };
  const on = textOf(receiptBytes({ ...base, settings: {} }, { cols: 48 }));
  assert.ok(on.includes('Belt - Brown') && !on.includes('?') && on.includes('Subtotal') && on.includes('CGST') && on.includes('SGST'));
  const off = textOf(receiptBytes({ ...base, settings: { show_tax_lines: false } }, { cols: 32 }));
  assert.ok(!off.includes('Subtotal') && !off.includes('CGST') && !off.includes('SGST') && off.includes('TOTAL'));
  const ut = textOf(receiptBytes({ business: { ...business1, state: 'Chandigarh' }, invoice: { ...base.invoice, outlet: { ...base.invoice.outlet, state: 'Chandigarh' } }, settings: {} }, { cols: 32 }));
  assert.ok(ut.includes('UTGST') && !/\bSGST/.test(ut.replace('UTGST', '')));
});

test('items are in Qty / Rate / Amount columns, a line discount is shown, and the bill says what was saved', () => {
  const items = [
    { description: 'Belt · Brown · Free Size', quantity: 2, unit_price: 699, discount: 50, tax_amount: 162, cess: 0, line_total: 1510, unit: 'pc' },
    { description: 'Shirt', quantity: 0.75, unit_price: 1000, discount: 0, tax_amount: 90, cess: 0, line_total: 840, unit: 'kg' }
  ];
  const inv = invoice({ items, subtotal: 2098, discount: 0, cgst: 126, sgst: 126, total: 2350, balance_due: 0 });
  for (const cols of [32, 48]) {
    const lines = textOf(receiptBytes({ business: business1, settings: {}, invoice: inv }, { cols })).split('\n').map((l) => l.replace(/[^\x20-\x7e]/g, ''));
    assert.ok(lines.some((l) => /Item\s+Qty\s+Rate\s+Amount/.test(l)), 'the table has a heading');
    assert.ok(lines.some((l) => /2 pc\s+699\.00\s+1348\.00$/.test(l)), 'qty, rate and the amount before tax (1,398 less the 50 discount)');
    assert.ok(lines.some((l) => /Discount\s+-50\.00$/.test(l)), 'the line discount');
    assert.ok(lines.some((l) => /0\.75 kg\s+1000\.00\s+750\.00$/.test(l)), 'a decimal quantity with its unit');
    assert.ok(lines.some((l) => /Items: 2\s+Total Qty: 2\.75$/.test(l)), 'item count and total quantity');
    assert.ok(lines.some((l) => /You saved 50\.00$/.test(l)), 'the savings line');
    assert.ok(lines.every((l) => l.length <= cols + 12));
  }
  // tax lines off: the amounts include the tax, so they add up to the total
  const noTax = textOf(receiptBytes({ business: business1, settings: { show_tax_lines: false }, invoice: inv }, { cols: 48 }));
  assert.ok(/1510\.00/.test(noTax) && /840\.00/.test(noTax));
  // no discount anywhere: no "You saved" line
  assert.ok(!textOf(receiptBytes({ business: business1, settings: {}, invoice: invoice({ items: [{ ...items[1], discount: 0 }], discount: 0 }) }, { cols: 48 })).includes('You saved'));
});

test('no line is longer than the paper, and long names wrap', () => {
  for (const cols of [32, 48]) {
    const out = receiptBytes({ business: business1, settings: {}, invoice: invoice({ balance_due: 0 }) }, { cols });
    // strip the QR block (binary), then check the printable lines
    const lines = textOf(out).split('\n').map((l) => l.replace(/[^\x20-\x7e]/g, ''));
    assert.ok(lines.every((l) => l.length <= cols + 12), `a line is too long at ${cols} columns`);   // + the few command bytes that print as text
    // only the total carries the rupee sign: one picture, inside the TOTAL line, which still fills exactly the paper's width
    assert.equal(textOf(out).split(textOf(Buffer.from(RUPEE))).length, 2, 'one rupee sign on the bill');
    const total = textOf(out).split('\n').find((l) => /TOTAL +\x1b\*|TOTAL .*\x1b\*!/.test(l)).replace(textOf(Buffer.from(RUPEE)), '₹');
    assert.equal(total.slice(total.indexOf('TOTAL')).length, cols);
    assert.ok(textOf(out).startsWith('\x1b@\x1bJ\x10'), 'a 2 mm lead-in, not a whole blank line');
    assert.ok(textOf(out).includes('Chicken'));
  }
  const narrow = textOf(receiptBytes({ business: business1, settings: {}, invoice: invoice() }, { cols: 32 }));
  assert.ok(!narrow.includes('Butter Chicken with a rather long description'));   // wrapped, not on one line
});

test('the drawer pulse is added only when asked', () => {
  assert.ok(has(receiptBytes({ business: business1, settings: {}, invoice: invoice() }, { drawer: true }), 0x1b, 0x70, 0x00, 0x19, 0xfa));
  assert.deepEqual([...drawerBytes().subarray(-5)], [0x1b, 0x70, 0x00, 0x19, 0xfa]);
});

test('the QR for an unpaid balance is the printers own, and only when something is owed', () => {
  const due = receiptBytes({ business: business1, settings: { show_upi_qr: true }, invoice: invoice() });
  assert.ok(has(due, 0x1d, 0x28, 0x6b));                                            // GS ( k
  assert.ok(due.includes(Buffer.from('upi://pay?pa=spice%40upi')));
  assert.ok(!has(receiptBytes({ business: business1, settings: {}, invoice: invoice({ balance_due: 0 }) }), 0x1d, 0x28, 0x6b));
  assert.ok(!has(receiptBytes({ business: business1, settings: { show_upi_qr: false }, invoice: invoice() }), 0x1d, 0x28, 0x6b));
});

test('a cancelled bill says so; settings can hide the GSTIN', () => {
  const t = textOf(receiptBytes({ business: business1, settings: { show_gstin: false }, invoice: invoice({ status: 'CANCELLED' }) }));
  assert.ok(t.includes('*** CANCELLED ***'));
  assert.ok(!t.includes('GSTIN'));
});

test('a kitchen ticket is one slip per station, showing combos, options and notes', () => {
  const kot = {
    kot_number: 'KOT-0007', order_number: 'ORD-9', order_type: 'DINE_IN', table_name: 'T4', priority: 'RUSH', created_at: '2026-09-26T13:05:00Z', outlet: 'MG Road',
    stations: [
      { station_id: 1, name: 'Grill', items: [{ description: 'Meal Combo', quantity: 2, combo: ['1 x Burger', '1 x Fries'], modifiers: ['No onion'], kitchen_notes: 'allergy: nuts' }] },
      { station_id: null, name: 'Bar', items: [{ description: 'Lime soda', quantity: 1, modifiers: [] }] }
    ]
  };
  const slips = kotSlips(kot, { cols: 32 });
  assert.deepEqual(slips.map((s) => s.station), ['Grill', 'Bar']);
  const grill = textOf(slips[0].bytes);
  for (const want of ['KOT-0007', 'TABLE T4', 'RUSH', '2 x Meal Combo', '1 x Burger, 1 x Fries', '+ No onion', 'NOTE: allergy: nuts']) assert.ok(grill.includes(want), `missing ${want}`);
  assert.ok(!grill.includes('Lime soda'));
  assert.ok(textOf(slips[1].bytes).includes('Lime soda'));
});

test('the test page prints, and pops the drawer on request', () => {
  assert.ok(textOf(testPage()).includes('If you can read this'));
  assert.ok(!has(testPage(), 0x1b, 0x70));
  assert.ok(has(testPage({ drawer: true }), 0x1b, 0x70, 0x00, 0x19, 0xfa));
});

/* ── the endpoints ──────────────────────────────────────────────────────── */

let A; let B;
const makeBusiness = async (label) => {
  const user = (await pool.query(`INSERT INTO users (name, email, password_hash) VALUES ($1,$2,'x') RETURNING user_id`, [label, `${label}@esc.test`])).rows[0];
  const biz = (await pool.query(`INSERT INTO businesses (name, owner_user_id, business_type, gst_enabled) VALUES ($1,$2,'RESTAURANT',TRUE) RETURNING business_id`, [`${label} Kitchen`, user.user_id])).rows[0];
  const branchId = (await pool.query(`INSERT INTO branches (business_id, name, is_primary) VALUES ($1,'Main',TRUE) RETURNING branch_id`, [biz.business_id])).rows[0].branch_id;
  const tenant = { businessId: biz.business_id, branchId, scopeBranchId: branchId, role: 'OWNER', permissions: {} };
  const req = (extra = {}) => ({ tenant, auth: { userId: user.user_id }, params: {}, body: {}, query: {}, headers: {}, ip: '127.0.0.1', ...extra });
  const call = async (fn, extra) => { const res = fakeRes(); await fn(req(extra), res); return res; };
  const dish = (await pool.query(`INSERT INTO products (business_id, name, selling_price_paise, track_inventory, tax_rate) VALUES ($1,'Thali ₹',25000,FALSE,5) RETURNING product_id`, [biz.business_id])).rows[0].product_id;
  return { tenant, biz: biz.business_id, branchId, call, dish };
};
const decode = (res) => Buffer.from(res.body.data.data, 'base64');

test('setup', { skip }, async () => {
  await runMigrations(pool);
  A = await makeBusiness('a'); B = await makeBusiness('b');
});

test('a bill comes back as printer bytes built from the same data as the screen', { skip }, async () => {
  const inv = (await A.call(invoices.create, { body: { items: [{ product_id: A.dish, quantity: 2 }], payment: { amount: 200, method: 'CASH' } } })).body.data;
  const res = await A.call(escpos.receipt, { params: { id: inv.invoice_id }, query: {} });
  assert.equal(res.code, 200, JSON.stringify(res.body));
  const out = decode(res);
  const t = textOf(out);
  assert.ok(t.includes(inv.invoice_number));
  assert.ok(t.includes('Thali ') && !t.includes('Thali Rs') && has(out, ...RUPEE));   // a ₹ is printed as the sign, never "Rs"
  assert.ok(t.includes('BALANCE DUE'));
  assert.equal(res.body.data.bytes, out.length);
  assert.ok(!has(out, 0x1b, 0x70));
  assert.ok(has(decode(await A.call(escpos.receipt, { params: { id: inv.invoice_id }, query: { drawer: '1' } })), 0x1b, 0x70, 0x00, 0x19, 0xfa));

  await pool.query(`UPDATE businesses SET receipt_settings = receipt_settings || '{"paper_width":58}'::jsonb WHERE business_id = $1`, [A.biz]);
  const narrow = textOf(decode(await A.call(escpos.receipt, { params: { id: inv.invoice_id }, query: {} })));
  const wide = textOf(decode(await A.call(escpos.receipt, { params: { id: inv.invoice_id }, query: { cols: '48' } })));
  assert.ok(wide.includes('-'.repeat(48)) && !narrow.includes('-'.repeat(48)) && narrow.includes('-'.repeat(32)));   // paper width follows the setting unless overridden

  assert.equal((await B.call(escpos.receipt, { params: { id: inv.invoice_id }, query: {} })).code, 404);   // not another business's bill
});

test('a kitchen ticket comes back as one job per station', { skip }, async () => {
  const table = (await pool.query(`INSERT INTO dining_tables (business_id, branch_id, name, qr_token) VALUES ($1,$2,'T1','esc-t1') RETURNING table_id`, [A.biz, A.branchId])).rows[0].table_id;
  const order = (await A.call(orders.create, { body: { order_type: 'DINE_IN', table_id: table } })).body.data.order_id;
  await A.call(orders.addItems, { params: { id: order }, body: { items: [{ product_id: A.dish, quantity: 1, kitchen_notes: 'less spicy' }] } });
  await A.call(orders.sendKot, { params: { id: order }, body: {} });
  const kotId = (await pool.query(`SELECT kot_id FROM kot_tickets WHERE order_id = $1`, [order])).rows[0].kot_id;

  const res = await A.call(escpos.kot, { params: { id: kotId }, query: { cols: '32' } });
  assert.equal(res.code, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.slips.length, 1);
  const t = textOf(Buffer.from(res.body.data.slips[0].data, 'base64'));
  assert.ok(t.includes('TABLE T1') && t.includes('1 x Thali ') && t.includes('NOTE: less spicy'));
  assert.equal((await B.call(escpos.kot, { params: { id: kotId }, query: {} })).code, 404);
});

test('the test page and the drawer kick are served', { skip }, async () => {
  assert.ok(textOf(decode(await A.call(escpos.test, { query: {} }))).includes('Print test'));
  assert.deepEqual([...Buffer.from((await A.call(escpos.drawer)).body.data.data, 'base64').subarray(-5)], [0x1b, 0x70, 0x00, 0x19, 0xfa]);
});

/* ── the print agent ────────────────────────────────────────────────────── */

const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
const TOKEN = 'a-long-test-token';

test('the agent sends bytes to a network printer exactly as given', async () => {
  const got = [];
  const printer = net.createServer((s) => { const chunks = []; s.on('data', (c) => chunks.push(c)); s.on('end', () => got.push(Buffer.concat(chunks))); });
  const printerPort = await listen(printer);
  const agent = createAgent({ token: TOKEN, origins: ['https://app.example.com'] });
  const port = await listen(agent);
  try {
    const payload = Buffer.from([0x1b, 0x40, 0x41, 0x42, 0x0a, 0x1d, 0x56, 0x42, 0x03]);
    const post = (body, headers = {}) => fetch(`http://127.0.0.1:${port}/print`, { method: 'POST', headers: { authorization: `Bearer ${TOKEN}`, origin: 'https://app.example.com', ...headers }, body: JSON.stringify(body) });

    const ok = await post({ target: `tcp://127.0.0.1:${printerPort}`, data: payload.toString('base64') });
    assert.equal(ok.status, 200);
    assert.equal((await ok.json()).bytes, payload.length);
    await new Promise((r) => setTimeout(r, 50));
    assert.deepEqual(got[0], payload);

    assert.equal((await post({ target: `tcp://127.0.0.1:${printerPort}`, data: '' })).status, 400);                   // nothing to print
    const dead = await post({ target: 'tcp://127.0.0.1:1', data: payload.toString('base64') });
    assert.equal(dead.status, 502);
    assert.match((await dead.json()).error, /Could not reach the printer/);
    assert.equal((await post({ target: 'ftp://x', data: payload.toString('base64') })).status, 502);
    assert.equal((await post({ target: 'file:///etc/passwd', data: payload.toString('base64') })).status, 502);       // only /dev devices
    assert.equal((await fetch(`http://127.0.0.1:${port}/nope`, { headers: { authorization: `Bearer ${TOKEN}` } })).status, 404);
  } finally { agent.close(); printer.close(); }
});

test('the agent refuses the wrong token and websites that are not allowed, and answers the browser preflight', async () => {
  const agent = createAgent({ token: TOKEN, origins: ['https://app.example.com'] });
  const port = await listen(agent);
  const url = `http://127.0.0.1:${port}`;
  try {
    assert.equal((await fetch(`${url}/status`)).status, 401);
    assert.equal((await fetch(`${url}/status`, { headers: { authorization: 'Bearer wrong-token-here' } })).status, 401);
    assert.equal((await fetch(`${url}/status`, { headers: { authorization: `Bearer ${TOKEN}`, origin: 'https://evil.example.com' } })).status, 403);
    const ok = await fetch(`${url}/status`, { headers: { authorization: `Bearer ${TOKEN}`, origin: 'https://app.example.com' } });
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get('access-control-allow-origin'), 'https://app.example.com');
    assert.equal((await ok.json()).ok, true);

    const pre = await fetch(`${url}/print`, { method: 'OPTIONS', headers: { origin: 'https://app.example.com', 'access-control-request-method': 'POST' } });
    assert.equal(pre.status, 204);
    assert.equal(pre.headers.get('access-control-allow-private-network'), 'true');
    assert.match(pre.headers.get('access-control-allow-headers'), /authorization/);
    assert.equal((await fetch(`${url}/print`, { method: 'OPTIONS', headers: { origin: 'https://evil.example.com' } })).status, 403);
  } finally { agent.close(); }
  assert.throws(() => createAgent({ token: 'short' }), /at least 8/);
});

test('printer types that do not apply on this computer say so', async () => {
  await assert.rejects(send('share://PC/Printer', Buffer.from('x')), process.platform === 'win32' ? /./ : /for Windows/);
  await assert.rejects(send('nonsense', Buffer.from('x')), /not valid/);
  await assert.rejects(send('lp://bad;name', Buffer.from('x')), /not allowed/);
});

/* ── the logo ───────────────────────────────────────────────────────────── */

test('a logo is stored, replaced and removed, and shows in the receipt settings', { skip }, async () => {
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
  const up = await A.call(business.uploadLogo, { file: { buffer: png, mimetype: 'image/png' } });
  assert.equal(up.code, 200, JSON.stringify(up.body));
  assert.match(up.body.data.logo_url, /logos\/\d+\/logo-\d+(-[0-9a-f]+)?\.png$/);
  const stored = (await pool.query(`SELECT receipt_settings FROM businesses WHERE business_id = $1`, [A.biz])).rows[0].receipt_settings;
  assert.equal(stored.logo_url, up.body.data.logo_url);
  assert.equal(stored.paper_width, 58);                                     // other receipt settings survive

  assert.equal((await A.call(business.uploadLogo, {})).code, 400);           // no file
  const again = await A.call(business.uploadLogo, { file: { buffer: png, mimetype: 'image/png' } });
  assert.notEqual(again.body.data.logo_url, up.body.data.logo_url);
  assert.equal(up.body.data.thermal, false);                                // no dots sent: the thermal copy is missing, and the answer says so
  const dots = { w: 8, h: 2, data: Buffer.from([0xf0, 0x0f]).toString('base64') };
  const withDots = await A.call(business.uploadLogo, { file: { buffer: png, mimetype: 'image/png' }, body: { bits: JSON.stringify(dots) } });
  assert.equal(withDots.body.data.thermal, true);
  assert.deepEqual((await pool.query(`SELECT receipt_settings->'logo_bits' AS b FROM businesses WHERE business_id = $1`, [A.biz])).rows[0].b, dots);
  const bad = await A.call(business.uploadLogo, { file: { buffer: png, mimetype: 'image/png' }, body: { bits: JSON.stringify({ ...dots, h: 5 }) } });
  assert.equal(bad.body.data.thermal, false);
  assert.equal((await pool.query(`SELECT receipt_settings->'logo_bits' AS b FROM businesses WHERE business_id = $1`, [A.biz])).rows[0].b, null);   // old dots never outlive their picture

  assert.equal((await A.call(business.removeLogo)).body.data.logo_url, null);
  const after = (await pool.query(`SELECT receipt_settings FROM businesses WHERE business_id = $1`, [A.biz])).rows[0].receipt_settings;
  assert.equal('logo_url' in after, false);
  assert.equal('logo_bits' in after, false);
  assert.equal(business.cleanReceiptSettings({ show_logo: false }).settings.show_logo, false);
});

test('a UPI payment being taken prints a QR for exactly that amount, even when the balance QR is switched off', () => {
  const qrOf = (out) => /upi:\/\/pay\?[^\x00-\x1f]*/.exec(textOf(out))?.[0] ?? null;
  // the setting that shows the balance QR is off: no QR unless a UPI payment is being taken
  assert.equal(qrOf(receiptBytes({ business: business1, settings: { show_upi_qr: false }, invoice: invoice() })), null);
  const part = qrOf(receiptBytes({ business: business1, settings: { show_upi_qr: false }, invoice: invoice() }, { upi: 100 }));
  assert.match(part, /am=100\.00/, 'a part payment: the QR is for what is being collected');
  assert.match(part, /pa=spice%40upi/);
  assert.match(textOf(receiptBytes({ business: business1, settings: {}, invoice: invoice() }, { upi: 100 })), /SCAN TO PAY 100\.00 BY UPI/);
  // more than is owed is cut down to what is owed; nothing owed means no QR at all
  assert.match(qrOf(receiptBytes({ business: business1, settings: {}, invoice: invoice() }, { upi: 9999 })), /am=375\.00/);
  assert.equal(qrOf(receiptBytes({ business: business1, settings: {}, invoice: invoice({ balance_due: 0 }) }, { upi: 100 })), null);
  // with no amount given, the balance QR works as before
  assert.match(qrOf(receiptBytes({ business: business1, settings: {}, invoice: invoice() })), /am=375\.00/);
});

test('copies, blank lines and auto-cut follow the receipt settings', () => {
  const make = (settings, opts = {}) => receiptBytes({ business: business1, settings, invoice: invoice({ balance_due: 0 }) }, { cols: 32, ...opts });
  const cuts = (b) => b.toString('latin1').split(String.fromCharCode(0x1d, 0x56)).length - 1;
  assert.equal(cuts(make({})), 1, 'one cut by default');
  assert.equal(cuts(make({ copies: 3 })), 3, 'three copies, three cuts');
  assert.equal(cuts(make({ auto_cut: false })), 0, 'no cut when turned off');
  assert.equal(make({ copies: 2 }).length, make({}).length * 2, 'a copy is the whole receipt');
  assert.ok(has(make({ extra_lines: 8 }), 0x1b, 0x64, 8, 0x1d, 0x56), 'eight lines are fed just before the cut');
  assert.ok(has(make({ extra_lines: 0 }), 0x1b, 0x64, 0, 0x1d, 0x56), 'and none when set to none');
  assert.equal(make({ top_lines: 4 }).length, make({}).length + 3, 'blank space before the receipt is one feed command, ESC d 4');
  assert.equal(make({ top_lines: 0 }).length, make({}).length, 'none by default');
  const withDrawer = make({ copies: 2 }, { drawer: true });
  assert.equal(withDrawer.toString('latin1').split(String.fromCharCode(0x1b, 0x70)).length - 1, 1, 'the drawer opens once');
});

test('the print agent zip holds the agent files and the origin it was asked for', async () => {
  const { agentZip } = await import('../src/modules/agentZip.js');
  const z = agentZip('https://shop.example.com');
  assert.equal(z.readUInt32LE(0), 0x04034b50);
  const s = z.toString('latin1');
  for (const f of ['agent.js', 'install-windows.cmd', 'winprint.ps1', '.origins', 'https://shop.example.com']) assert.ok(s.includes(f), f);
  assert.ok(!agentZip('javascript:alert(1)').toString('latin1').includes('print-agent/.origins'));   // only a plain web address is accepted
});

test('receipt extras: a line under the name, the phone, total quantity, amount in words and terms can each be switched', async () => {
  const { rupeesInWords } = await import('../src/modules/amountWords.js');
  assert.equal(rupeesInWords(2120.34), 'Two Thousand One Hundred Twenty Rupees and Thirty Four Paise Only');
  assert.equal(rupeesInWords(0), 'Zero Rupees Only');
  assert.equal(rupeesInWords(1234567), 'Twelve Lakh Thirty Four Thousand Five Hundred Sixty Seven Rupees Only');
  const base = { business: { ...business1, phone: '9876543210' }, invoice: invoice({ items: [{ description: 'Tea', quantity: 2, unit_price: 100, line_total: 224 }], total: 224, balance_due: 0 }) };
  const plain = textOf(receiptBytes({ ...base, settings: {} }, { cols: 48 }));
  assert.ok(plain.includes('Ph: 99999') && plain.includes('Total Qty: 2') && !plain.includes('Rupees') && !plain.includes('Terms:'));   // defaults: the bill is as it was
  const full = textOf(receiptBytes({ ...base, settings: { header_text: 'Pure Veg since 1985', show_phone: false, show_total_qty: false, show_amount_words: true, show_terms: true, terms: 'No returns on food.' } }, { cols: 48 }));
  assert.ok(full.includes('Pure Veg since 1985') && !full.includes('Ph:') && !full.includes('Total Qty') && full.includes('Two Hundred Twenty Four Rupees Only') && full.includes('Terms: No returns on food.'));
  assert.ok(!textOf(receiptBytes({ ...base, settings: { show_terms: true } }, { cols: 48 })).includes('Terms:'));                        // switched on with nothing written: nothing printed
});

test('the time on a printed slip is the shop clock, not the server clock', async () => {
  const { stamp } = await import('../src/modules/escpos.js');
  // 00:30 UTC is 06:00 in India; a server on UTC used to print 12:30 am
  assert.match(stamp('2026-11-14T00:30:00Z'), /14 Nov.*0?6:00/i);
  assert.match(stamp('2026-11-14T00:30:00Z', 'UTC'), /0?12:30 am/i);
  assert.equal(stamp(null), '');
});

test('a footer keeps its lines and Powered by FlowXP can be switched off', async () => {
  const base = { business: { ...business1, phone: '9876543210' }, invoice: invoice({ items: [{ description: 'Tea', quantity: 1, unit_price: 100, line_total: 100 }], total: 100 }) };
  const on = textOf(receiptBytes({ ...base, settings: { footer: 'Line one\nLine two\nLine three' } }, { cols: 48 }));
  const at = (t, s) => t.split('\n').findIndex((l) => l.includes(s));
  assert.ok(at(on, 'Line one') >= 0 && at(on, 'Line two') === at(on, 'Line one') + 1 && at(on, 'Line three') === at(on, 'Line two') + 1 && on.includes('Powered by FlowXP'));
  assert.ok(!textOf(receiptBytes({ ...base, settings: { footer: 'Bye', show_powered_by: false } }, { cols: 48 })).includes('Powered by'));
});

test('the daily token slip follows the bill as its own cut piece, only when switched on', async () => {
  const base = { business: { ...business1, phone: '9876543210' }, invoice: { ...invoice({ items: [{ description: 'Tea', quantity: 1, unit_price: 100, line_total: 100 }], total: 100 }), token: 17 } };
  const cuts = (b) => b.toString('latin1').split('\x1dVB').length - 1;
  const off = receiptBytes({ ...base, settings: {} }, { cols: 48 });
  const on = receiptBytes({ ...base, settings: { print_token: true } }, { cols: 48 });
  assert.equal(cuts(on), cuts(off) + 1);
  assert.ok(textOf(on).includes('TOKEN') && !textOf(off).includes('TOKEN'));
  assert.equal(cuts(receiptBytes({ ...base, invoice: { ...base.invoice, token: null }, settings: { print_token: true } }, { cols: 48 })), cuts(off));   // a table order has no token
});

test('a bill with a loyalty claim link prints its QR and the line under it; one without prints neither', () => {
  const paid = { ...invoice(), status: 'ISSUED', balance_due: 0, payments: [{ method: 'CASH', amount: 100 }] };
  const withLink = receiptBytes({ business: business1, settings: {}, invoice: { ...paid, loyalty_claim_url: 'https://flowxp.test/card/bill/abcdef0123456789' } });
  assert.ok(withLink.includes(Buffer.from('https://flowxp.test/card/bill/abcdef0123456789'))); assert.ok(textOf(withLink).includes('Scan for your loyalty stamp'));
  const without = receiptBytes({ business: business1, settings: {}, invoice: paid });
  assert.ok(!textOf(without).includes('Scan for your loyalty stamp'));
});

test('on 58 mm paper an item name is not broken in the middle of a word', () => {
  const out = prebillBytes({ business: { name: 'Cafe' }, order: { order_number: 'T1', order_type: 'TAKEAWAY', created_at: '2026-11-28T10:00:00Z', items: [{ description: 'Butter Croissant', quantity: 1, unit_price: 110 }, { description: 'Packaging charge', quantity: 1, unit_price: 10 }] } }, { cols: 32 });
  for (const row of [/Butter +1 +110.00 +110.00\nCroissant\n/, /Packaging +1 +10.00 +10.00\ncharge\n/]) assert.match(textOf(out), row);
});

test('a word too long for the name column takes the full width instead of being cut', () => {
  const out = prebillBytes({ business: { name: 'Cafe' }, order: { order_number: 'T2', order_type: 'TAKEAWAY', created_at: '2026-11-28T10:00:00Z', items: [{ description: 'Hair Conditioner', quantity: 1, unit_price: 125000, tax_rate: 0 }] } }, { cols: 32 });
  assert.ok(textOf(out).includes('Hair Conditioner' + String.fromCharCode(10)));
});

test('the packaging charge prints under the Subtotal like a tax line and is not counted as an item', () => {
  const line = (description, price) => ({ description, quantity: 1, unit_price: price, discount: 0, line_total: price * 1.05, tax_amount: price * 0.05, cess: 0 });
  const invoice = { invoice_number: 'INV-2', invoice_date: '2026-11-28', status: 'ISSUED', subtotal: 120, cgst: 3, sgst: 3, igst: 0, discount: 0, coupon_discount: 0, round_off: 0, total: 126, balance_due: 0, payments: [], items: [line('Butter Croissant', 110), line('Packaging charge', 10)] };
  const out = textOf(receiptBytes({ business: { name: 'Cafe' }, invoice }, { cols: 32 }));
  assert.match(out, /Items: 1 +Total Qty: 1/);
  assert.match(out, /Subtotal +110[.]00.{1,5}Packaging charge {11}10[.]00/s);
  assert.ok(!out.includes(String.fromCharCode(0x1b, 0x4d, 1) + 'Packaging charge'), 'not in the small font');
  assert.equal(out.split('Packaging').length, 2, 'once only, not in the item list too');
});
