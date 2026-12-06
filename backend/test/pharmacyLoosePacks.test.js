/*
 * Loose selling: a strip of 15 tablets sold as whole strips or single tablets. Stock is counted in tablets; a whole strip bills the strip price to
 * the paisa (₹33.50, not 15 x the rounded ₹2.23), a loose tablet never bills above its share of the strip, and loose selling can only be switched
 * while no stock is on the shelf.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { setupTestDb } from './helpers/db.js';
import { addBatch, addProduct, addSupplier, makePharmacy, stockOf } from './helpers/pharmacy.js';

const { pool, skip, cleanup } = await setupTestDb();
const { runMigrations } = await import('../src/config/migrate.js');
const pos = (await import('../src/controllers/pharmacyPos.controller.js')).default;
const grn = (await import('../src/controllers/pharmacyGrn.controller.js')).default;
const catalog = (await import('../src/controllers/pharmacyCatalog.controller.js')).default;

test.after(cleanup);
if (!skip) await runMigrations(pool);
const t = (name, fn) => test(name, { skip }, fn);

/** A medicine in strips of 15: ₹33.50 a strip, so ₹2.23 a tablet (rounded down), GST off so the money is plain. */
const strip = async (p, { stock = 0 } = {}) => {
  const id = await addProduct(pool, p, { name: 'Azithromycin 500', unit: 'tablet', price: 2.23, cost: 1.5, tax: 0, batch: true, expiry: true });
  await pool.query(`UPDATE pharmacy_item_details SET pack_size = 15, pack_selling_paise = 3350, pack_mrp_paise = 3350, pack_cost_paise = 2250 WHERE product_id = $1`, [id]);
  if (stock) await addBatch(pool, p, id, { batchNo: 'A1', qty: stock, expiry: '2030-01-01' });
  return id;
};
const sale = (p, items) => p.call(pos.create, { body: { items, payment: { amount: 'FULL', method: 'CASH' } }, get: () => undefined });
const quote = (p, items) => p.call(pos.quote, { body: { items } });

t('single tablets bill the per-tablet price and take tablets off the shelf', async () => {
  const p = await makePharmacy(pool, 'lo1');
  const med = await strip(p, { stock: 150 });
  const res = await sale(p, [{ product_id: med, quantity: 3 }]);
  assert.equal(res.code, 201, JSON.stringify(res.body));
  assert.equal(res.body.data.invoice.total, 6.69);                                  // 3 x 2.23
  assert.deepEqual(res.body.data.lines[0].pack, { pack_size: 15, pack_name: 'strip', loose_name: 'tablet', packs: 0, loose: 3 });
  assert.equal((await stockOf(pool, p.branchId, med)).on_hand, 147);
});

t('a whole strip bills the strip price exactly, not 15 rounded tablets', async () => {
  const p = await makePharmacy(pool, 'lo2');
  const med = await strip(p, { stock: 150 });
  const whole = await quote(p, [{ product_id: med, quantity: 15 }]);
  assert.equal(whole.body.data.invoice.total, 33.5);                                // 15 x 2.23 would be 33.45
  const byPack = await sale(p, [{ product_id: med, quantity: 2, unit: 'PACK' }]);
  assert.equal(byPack.code, 201, JSON.stringify(byPack.body));
  assert.equal(byPack.body.data.invoice.total, 67);
  assert.equal((await stockOf(pool, p.branchId, med)).on_hand, 120);                // 2 strips = 30 tablets
  assert.equal(byPack.body.data.lines[0].quantity, 30);
});

t('a strip and some tablets together: the strip at its price, the rest per tablet', async () => {
  const p = await makePharmacy(pool, 'lo3');
  const med = await strip(p, { stock: 150 });
  const res = await quote(p, [{ product_id: med, quantity: 19 }]);
  assert.equal(res.body.data.invoice.total, 42.42);                                 // 33.50 + 4 x 2.23
  assert.deepEqual(res.body.data.lines[0].pack, { pack_size: 15, pack_name: 'strip', loose_name: 'tablet', packs: 1, loose: 4 });
});

t('a part of a tablet and more than is on the shelf are refused', async () => {
  const p = await makePharmacy(pool, 'lo4');
  const med = await strip(p, { stock: 20 });
  assert.equal((await sale(p, [{ product_id: med, quantity: 1.5 }])).code, 400);
  assert.equal((await sale(p, [{ product_id: med, quantity: 21 }])).code, 409);
  assert.equal((await stockOf(pool, p.branchId, med)).on_hand, 20, 'nothing was taken');
});

t('stock is taken from the earliest-expiring batch tablet by tablet', async () => {
  const p = await makePharmacy(pool, 'lo5');
  const med = await strip(p);
  await addBatch(pool, p, med, { batchNo: 'LATE', qty: 30, expiry: '2031-01-01' });
  await addBatch(pool, p, med, { batchNo: 'SOON', qty: 4, expiry: '2029-01-01' });
  const res = await sale(p, [{ product_id: med, quantity: 6 }]);
  assert.equal(res.code, 201, JSON.stringify(res.body));
  const left = Object.fromEntries((await pool.query(`SELECT batch_no, qty_on_hand FROM wholesale_batches WHERE product_id = $1`, [med])).rows.map((r) => [r.batch_no, Number(r.qty_on_hand)]));
  assert.deepEqual(left, { SOON: 0, LATE: 28 });
});

t('the pack size can be changed only with no stock on the shelf, and prices follow it', async () => {
  const p = await makePharmacy(pool, 'lo6');
  const med = await addProduct(pool, p, { name: 'Pantoprazole 40', price: 100, tax: 0, batch: true, expiry: true });
  await addBatch(pool, p, med, { batchNo: 'P1', qty: 10, expiry: '2030-01-01' });
  const refused = await p.call(catalog.update, { params: { id: med }, body: { pack_size: 10 } });
  assert.equal(refused.code, 409, JSON.stringify(refused.body));
  await pool.query(`UPDATE branch_stock SET quantity = 0 WHERE product_id = $1`, [med]);
  await pool.query(`UPDATE wholesale_batches SET qty_on_hand = 0 WHERE product_id = $1`, [med]);
  const res = await p.call(catalog.update, { params: { id: med }, body: { pack_size: 14, pack_selling_price: 100, pack_mrp: 100, pack_purchase_price: 70 } });
  assert.equal(res.code, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.selling_price, 7.14);                                  // 100 / 14 = 7.142..., rounded down
  assert.equal(res.body.data.pack_selling_price, 100);
  assert.equal(res.body.data.unit, 'tablet');
  assert.equal(res.body.data.mrp, 7.14);
});

t('a goods receipt in strips adds tablets and costs the supplier price exactly', async () => {
  const p = await makePharmacy(pool, 'lo7');
  const med = await strip(p);
  const supplier = await addSupplier(pool, p);
  const res = await p.call(grn.createGRN, { body: { supplier_id: supplier, grn_date: '2026-01-10', items: [{ product_id: med, received: 2, unit: 'PACK', unit_cost: 22.5, batch_no: 'G1', expiry_date: '2030-06-01' }] } });
  assert.equal(res.code, 201, JSON.stringify(res.body));
  assert.equal((await stockOf(pool, p.branchId, med)).on_hand, 30);
  const line = (await pool.query(`SELECT quantity, line_total_paise FROM purchase_order_items i JOIN purchase_orders o ON o.po_id = i.po_id WHERE o.business_id = $1`, [p.businessId])).rows[0];
  assert.equal(Number(line.quantity), 30);
  assert.equal(Number(line.line_total_paise), 4500);                                // 2 strips x ₹22.50, not 30 x rounded ₹1.50
});
