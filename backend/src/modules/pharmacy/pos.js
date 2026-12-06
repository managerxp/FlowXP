/*
 * The pharmacy till: turns a cart of products into one invoice, with batch-aware FEFO stock deduction.
 *
 * Deliberately NOT built on modules/billing.js's createInvoiceInTransaction — that engine (shared by the
 * restaurant/retail POS and, through modules/salon/pos.js, the salon till) locks products and decrements
 * branch_stock directly; it has no concept of a batch at all. A pharmacy sale needs to know WHICH batch
 * each unit came from (FEFO, traceability, "which customer got batch X"), so this module adds that layer
 * using the same wholesale batch/lock engine the pharmacy GRN already posts through
 * (modules/pharmacy/stock.js) and reuses modules/billing.js's number series and payment-splitting helpers
 * rather than re-deriving them — see createGRN's own header note on reuse-not-fork for the GRN side.
 *
 * Quote-then-commit: run(dryRun=true) runs this exact function inside a transaction the caller rolls back,
 * so what the till shows before "Charge" is pressed is what charging will actually do — no second
 * implementation of the maths to drift (same pattern as modules/salon/pos.js).
 *
 * Cart lines: { product_id, quantity, batch_id?, unit_price?, discount? }
 *   batch_id is optional: omitted, the earliest-expiry ACTIVE batch is picked automatically (FEFO); given,
 *   that specific batch is used instead (an authorised override — see spec §15), still checked for
 *   status/expiry/quantity exactly as FEFO would check it.
 */
import { computeLineTax, isInterState, sumLines } from '../tax.js';
import { toPaise, toQuantity, toRupees } from '../../utils/money.js';
import { nextInvoiceNumber, paymentStatus, plannedPayments } from '../billing.js';
import { redeem as spendCardPoints, spendQuote, LoyaltyError } from '../loyaltyEngine.js';
import { PharmacyError, getSettings, today } from './common.js';
import { allocateBatches, assertSellable, batchTracked, consumeBatches, lockProducts, q3, stockOut } from './stock.js';

const MAX_LINES = 60;

/** One batch's status/expiry row, locked, for an explicit (non-FEFO) pick. */
const lockBatch = async (client, { businessId, branchId, productId, batchId }) => {
  const row = (await client.query(
    `SELECT batch_id, qty_on_hand, status, expiry_date FROM wholesale_batches
     WHERE batch_id = $1 AND business_id = $2 AND branch_id = $3 AND product_id = $4 FOR UPDATE`,
    [batchId, businessId, branchId, productId])).rows[0];
  if (!row) throw new PharmacyError(400, 'That batch was not found for this product');
  return row;
};

/** Stock at this branch for non-batch-tracked products, locked for the duration of the sale. */
const lockBranchStock = async (client, branchId, productId) => {
  await client.query(`INSERT INTO branch_stock (branch_id, product_id, quantity) VALUES ($1,$2,0) ON CONFLICT DO NOTHING`, [branchId, productId]);
  return (await client.query(`SELECT quantity, reserved_qty FROM branch_stock WHERE branch_id = $1 AND product_id = $2 FOR UPDATE`, [branchId, productId])).rows[0];
};

export const createPharmacySale = async (client, tenant, userId, input, { dryRun = false } = {}) => {
  const items = Array.isArray(input.items) ? input.items : [];
  if (!items.length) throw new PharmacyError(400, 'Add at least one item');
  if (items.length > MAX_LINES) throw new PharmacyError(400, `A bill can have at most ${MAX_LINES} lines`);

  const settings = await getSettings(client, tenant.businessId);
  const business = (await client.query(`SELECT gst_enabled, state FROM businesses WHERE business_id = $1`, [tenant.businessId])).rows[0];
  let customer = null;
  if (input.customerId) {
    const row = (await client.query(`SELECT customer_id, name, state FROM customers WHERE customer_id = $1 AND business_id = $2`, [input.customerId, tenant.businessId])).rows[0];
    if (!row) throw new PharmacyError(400, 'Customer not found');
    customer = row;
  }
  const outlet = (await client.query(`SELECT state FROM branches WHERE branch_id = $1 AND business_id = $2`, [tenant.branchId, tenant.businessId])).rows[0];
  const interState = isInterState(outlet?.state || business.state, customer?.state);
  // A sale the phone took with no connection (the medicine is already handed over) is recorded, never refused for stock, and dated the day it was
  // taken if that is believable (within the last 7 days, not later than tomorrow); anything else is a wrong phone clock and is dated today.
  const offline = input.offline === true;
  const flags = [];
  const todayDate = await today(client, tenant.businessId);
  let date = input.invoiceDate ? String(input.invoiceDate).slice(0, 10) : todayDate;
  if (offline) {
    const age = /^\d{4}-\d{2}-\d{2}$/.test(String(input.saleDay ?? '')) ? (Date.parse(todayDate) - Date.parse(input.saleDay)) / 86400000 : NaN;
    date = age >= -1 && age <= 7 ? input.saleDay : todayDate;
  }

  // lock every product row FIRST, in one call sorted by id — the chain that makes two cashiers selling the
  // last unit of the same product never both succeed (see modules/pharmacy/stock.js's header note)
  const ids = [...new Set(items.map((i) => Number(i.product_id)))];
  const products = await lockProducts(client, tenant.businessId, ids);
  const tracked = await batchTracked(client, tenant.businessId, ids);

  const lines = [];
  let typedDiscountPaise = 0; let typedGrossPaise = 0;
  for (const raw of items) {
    let quantity = toQuantity(raw.quantity);
    if (!(quantity > 0)) throw new PharmacyError(400, 'Each line needs a quantity above zero');
    const product = products.get(Number(raw.product_id));
    if (!product) throw new PharmacyError(400, `Product ${raw.product_id} not found`);
    if (product.status !== 'ACTIVE') throw new PharmacyError(400, `${product.name} is archived`);
    const tr = tracked.get(product.product_id) || {};
    // Loose selling: stock is counted in the loose piece (a tablet). A line may be sold in packs (unit 'PACK': 2 strips = 2 x pack_size pieces) or in pieces, whole numbers only.
    const pack = Number(tr.pack_size) || 1;
    const byPack = raw.unit === 'PACK' && pack > 1;
    if (byPack) quantity = toQuantity(quantity * pack);
    if (pack > 1 && !Number.isInteger(quantity)) throw new PharmacyError(400, `${product.name} is sold in whole ${tr.loose_name || 'piece'}s`);
    // a prescription medicine is sold only after the prescription has been checked (the till says so in the request); this holds offline too
    if (!dryRun && tr.prescription_required && input.prescription_checked !== true) throw new PharmacyError(400, `${product.name} needs a prescription: check it before selling`, { code: 'PRESCRIPTION_NOT_CHECKED' });
    let unitPricePaise = raw.unit_price != null ? (byPack ? Math.floor(toPaise(raw.unit_price) / pack) : toPaise(raw.unit_price)) : Number(product.selling_price_paise);
    // whole packs bill the pack price to the paisa; the loose pieces after them bill the per-piece price (which is never above their share of the MRP)
    let grossPaise = null;
    if (pack > 1 && raw.unit_price == null && tr.pack_selling_paise != null && unitPricePaise === Number(product.selling_price_paise)) {
      const packs = Math.floor(quantity / pack);
      grossPaise = packs * Number(tr.pack_selling_paise) + (quantity - packs * pack) * unitPricePaise;
    }
    const taxRate = Number(product.tax_rate);
    const discountPaise = raw.discount != null ? toPaise(raw.discount) : 0;
    if (unitPricePaise < 0) throw new PharmacyError(400, 'The price cannot be negative');
    if (discountPaise < 0) throw new PharmacyError(400, 'A discount cannot be negative');
    if (discountPaise > Math.round(quantity * unitPricePaise)) throw new PharmacyError(400, 'The discount cannot be more than the price of the item');
    // what was typed in (a discount, or a price below the shelf price) against what is being sold, for the manager-approval cap (modules/approvals.js)
    typedDiscountPaise += discountPaise + Math.round(Math.max(0, Number(product.selling_price_paise) - unitPricePaise) * quantity);
    typedGrossPaise += Math.round(quantity * Math.max(Number(product.selling_price_paise), unitPricePaise));

    let pickedBatches = [];
    if (product.track_inventory && (tr.batch_tracking || tr.expiry_tracking)) {
      if (raw.batch_id != null) {
        const batch = await lockBatch(client, { businessId: tenant.businessId, branchId: tenant.branchId, productId: product.product_id, batchId: Number(raw.batch_id) });
        assertSellable(batch);
        if (batch.expiry_date && batch.expiry_date < date) throw new PharmacyError(409, `That batch of ${product.name} has expired`);
        if (Number(batch.qty_on_hand) < quantity - 1e-9) throw new PharmacyError(409, `Only ${batch.qty_on_hand} of that batch is left`);
        pickedBatches = [{ batch_id: batch.batch_id, qty: quantity }];
      } else {
        const { allocations, unbatched } = await allocateBatches(client, { branchId: tenant.branchId, productId: product.product_id, qty: quantity, fefo: settings.fefo, today: date });
        if (unbatched > 1e-9 && settings.negative_stock === 'BLOCK' && !offline) throw new PharmacyError(409, `Not enough stock for ${product.name} (short by ${unbatched})`);
        if (unbatched > 1e-9 && offline) flags.push(`${product.name}: ${unbatched} more sold than the batches held`);
        pickedBatches = allocations;
      }
    } else if (product.track_inventory && !input.allowNegativeStock) {
      const row = await lockBranchStock(client, tenant.branchId, product.product_id);
      const available = q3(Number(row.quantity) - Number(row.reserved_qty));
      if (available < quantity - 1e-9 && settings.negative_stock === 'BLOCK' && !offline) throw new PharmacyError(409, `Not enough stock for ${product.name} (${available} left here)`);
      if (available < quantity - 1e-9 && offline) flags.push(`${product.name}: ${q3(quantity - Math.max(0, available))} more sold than the shelf held`);
    }

    // medicines are sold at the MRP on the strip: with "price includes GST" the tax is taken out of it, not added
    const tax = computeLineTax({ quantity, unitPricePaise, grossPaise, discountPaise, taxRatePercent: business.gst_enabled ? taxRate : 0, gstEnabled: business.gst_enabled, interState, inclusive: product.price_includes_tax === true });
    lines.push({ product, quantity, unitPricePaise: grossPaise != null ? Math.round(grossPaise / quantity) : unitPricePaise, discountPaise, taxRate, tax, batches: pickedBatches, pack: pack > 1 ? { pack_size: pack, pack_name: tr.pack_name || 'strip', loose_name: tr.loose_name || 'tablet', packs: Math.floor(quantity / pack), loose: quantity - Math.floor(quantity / pack) * pack } : null });
  }

  const invoiceDiscountPaise = input.discount != null ? toPaise(input.discount) : 0;
  const totals = sumLines(lines.map((l) => l.tax));
  if (invoiceDiscountPaise < 0) throw new PharmacyError(400, 'A discount cannot be negative');
  if (invoiceDiscountPaise > totals.total_paise) throw new PharmacyError(400, 'The discount cannot be more than the bill');
  if (input.discountPolicy && typedDiscountPaise + invoiceDiscountPaise > 0) await input.discountPolicy.check({ discountPaise: typedDiscountPaise + invoiceDiscountPaise, grossPaise: typedGrossPaise });
  totals.discount_paise = lines.reduce((s, l) => s + l.discountPaise, 0) + invoiceDiscountPaise;
  totals.total_paise = Math.max(0, totals.total_paise - invoiceDiscountPaise);

  // Loyalty points spent on this bill (the customer's card; the same rules and ledger as every other till): they come off like a discount.
  let spend = null;
  if (input.redeemPoints) {
    if (!customer) throw new PharmacyError(400, 'Choose a customer to use their points');
    if (!input.spendMembershipId) throw new PharmacyError(400, 'Choose which Loyalty card to spend points from');
    try {
      const points = Number(input.redeemPoints); const membershipId = Number(input.spendMembershipId);
      spend = { membershipId, points, ...(await spendQuote(client, { businessId: tenant.businessId, customerId: customer.customer_id, membershipId, points, payablePaise: totals.total_paise, branchId: tenant.branchId })) };
    } catch (error) {
      if (error instanceof LoyaltyError) throw new PharmacyError(error.status, error.message);
      throw error;
    }
    totals.discount_paise += spend.value_paise;
    totals.total_paise = Math.max(0, totals.total_paise - spend.value_paise);
  }

  // the phone showed the customer a total; if the server's price (changed since the phone last synced) comes to something else, say so for review
  if (offline && input.expected_total != null && Math.abs(toPaise(input.expected_total) - totals.total_paise) > 100) {
    flags.push(`the phone showed ₹${input.expected_total}, the server priced it at ₹${toRupees(totals.total_paise)}`);
  }
  const billNotes = [input.notes || null, offline ? `Taken offline${flags.length ? `. Check: ${flags.join('; ')}` : ''}` : null].filter(Boolean).join(' | ') || null;

  const plan = plannedPayments(input, totals.total_paise);
  const paidPaise = plan.reduce((s, p) => s + p.amountPaise, 0);

  if (dryRun) {
    return {
      invoice: {
        subtotal: toRupees(totals.subtotal_paise), discount: toRupees(totals.discount_paise), tax: toRupees(totals.tax_paise),
        cgst: toRupees(totals.cgst_paise), sgst: toRupees(totals.sgst_paise), igst: toRupees(totals.igst_paise),
        total: toRupees(totals.total_paise), amount_paid: toRupees(paidPaise), balance_due: toRupees(Math.max(0, totals.total_paise - paidPaise)), points_discount: spend ? toRupees(spend.value_paise) : 0
      },
      lines: lines.map((l) => ({
        product_id: l.product.product_id, name: l.product.name, quantity: l.quantity, unit_price: toRupees(l.unitPricePaise),
        discount: toRupees(l.discountPaise), tax: toRupees(l.tax.tax_paise), line_total: toRupees(l.tax.line_total_paise),
        batches: l.batches.map((b) => ({ batch_id: b.batch_id, qty: b.qty })), ...(l.pack ? { pack: l.pack } : {})
      }))
    };
  }

  const invoiceNumber = await nextInvoiceNumber(client, tenant.businessId, tenant.branchId);
  const invoice = (await client.query(
    `INSERT INTO invoices (business_id, branch_id, customer_id, invoice_number, invoice_date, subtotal_paise, discount_paise, cgst_paise, sgst_paise, igst_paise, tax_paise, total_paise, amount_paid_paise, balance_due_paise, payment_status, status, notes, created_by, client_key)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'ISSUED',$16,$17,$18) RETURNING *`,
    [tenant.businessId, tenant.branchId, customer?.customer_id ?? null, invoiceNumber, date, totals.subtotal_paise, totals.discount_paise, totals.cgst_paise, totals.sgst_paise, totals.igst_paise, totals.tax_paise, totals.total_paise, paidPaise, Math.max(0, totals.total_paise - paidPaise), paymentStatus(totals.total_paise, paidPaise), billNotes, userId, input.clientKey || null])).rows[0];

  for (const l of lines) {
    await client.query(
      `INSERT INTO invoice_items (invoice_id, product_id, description, quantity, unit_price_paise, discount_paise, tax_rate, tax_amount_paise, line_total_paise, batch_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [invoice.invoice_id, l.product.product_id, l.product.name, l.quantity, l.unitPricePaise, l.discountPaise, l.taxRate, l.tax.tax_paise, l.tax.line_total_paise, l.batches[0]?.batch_id ?? null]);
    if (l.product.track_inventory) {
      await stockOut(client, { businessId: tenant.businessId, branchId: tenant.branchId, productId: l.product.product_id, qty: l.quantity, type: 'SALE', refType: 'invoice', refId: invoice.invoice_id, notes: invoiceNumber, userId });
      if (l.batches.length) await consumeBatches(client, { businessId: tenant.businessId, allocations: l.batches, refType: 'invoice', refId: invoice.invoice_id });
    }
  }
  if (spend) {
    spend.balance = (await spendCardPoints(client, { businessId: tenant.businessId, membershipId: spend.membershipId, points: spend.points, branchId: tenant.branchId, invoiceId: invoice.invoice_id, key: `spend:inv:${invoice.invoice_id}`, createdBy: userId })).balance;
    await client.query('UPDATE invoices SET points_discount_paise = $2, points_redeemed = $3 WHERE invoice_id = $1', [invoice.invoice_id, spend.value_paise, spend.points]);
  }
  for (const p of plan) {
    await client.query(`INSERT INTO payments (business_id, branch_id, invoice_id, customer_id, payment_method, amount_paise, reference_number, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [tenant.businessId, tenant.branchId, invoice.invoice_id, customer?.customer_id ?? null, p.method, p.amountPaise, p.reference, userId]);
  }
  return {
    invoice: {
      invoice_id: invoice.invoice_id, invoice_number: invoiceNumber, invoice_date: date,
      subtotal: toRupees(totals.subtotal_paise), discount: toRupees(totals.discount_paise), tax: toRupees(totals.tax_paise),
      cgst: toRupees(totals.cgst_paise), sgst: toRupees(totals.sgst_paise), igst: toRupees(totals.igst_paise),
      total: toRupees(totals.total_paise), amount_paid: toRupees(paidPaise), balance_due: toRupees(Math.max(0, totals.total_paise - paidPaise)),
      payment_status: invoice.payment_status,
      ...(spend ? { points_discount: toRupees(spend.value_paise), loyalty_spend: { card: spend.programme.name, points: spend.points, balance: spend.balance } } : {})
    },
    review: flags,
    lines: lines.map((l) => ({
      product_id: l.product.product_id, name: l.product.name, quantity: l.quantity, unit_price: toRupees(l.unitPricePaise),
      discount: toRupees(l.discountPaise), tax: toRupees(l.tax.tax_paise), line_total: toRupees(l.tax.line_total_paise),
      batches: l.batches.map((b) => ({ batch_id: b.batch_id, qty: b.qty })), ...(l.pack ? { pack: l.pack } : {})
    }))
  };
};
