/*
 * The billing engine.
 *
 * Everything the brief's workflow describes — SEARCH → CART → CUSTOMER →
 * DISCOUNT → GST → PAYMENT → INVOICE — happens in one database transaction in
 * create() below: the invoice number is claimed, stock is checked and locked,
 * GST is computed line by line, the invoice and its items are written, the
 * payment (if any) is recorded, and stock is decremented. Any failure rolls
 * every part of that back — a customer must never receive an invoice number
 * for a sale where the stock update failed, or lose stock for an invoice that
 * was never actually created.
 */
import { spendCard } from '../modules/loyaltyEngine.js';
import { offlineSeriesFor } from '../modules/offlineNumbers.js';
import { OFFLINE_SQL, REVIEW_SQL } from '../utils/offlineNote.js';
import { onInvoiceCancelled } from '../modules/salon/hooks.js';
import { onInvoiceCancelled as onGymInvoiceCancelled, onInvoicePaid as onGymInvoicePaid } from '../modules/gym/memberships.js';
import { returnForCancelled as returnGymWallet } from '../modules/gym/wallet.js';
import { returnWalletForCancelled } from '../modules/gaming/wallet.js';
import pool from '../config/database.js';
import { placeOfSupply, taxName } from '../modules/gst/states.js';
import { withDefaults } from '../modules/invoicePrint.js';
import { recordAudit } from '../modules/events.js';
import { toPaise, toRupees } from '../utils/money.js';
import { moveStock } from '../modules/stock.js';
import { restoreBatches } from '../modules/retailStock.js';
import { isRetail } from '../modules/retailSettings.js';
import { linkFor as claimLink } from '../modules/loyaltyBillClaim.js';
import { businessToday } from '../utils/dates.js';
import { branchFilter } from '../utils/scope.js';
import { ApprovalError, discountPolicy, ensureApproved, needsApproval } from '../modules/approvals.js';
import { asInvoice, BillingError, createInvoiceInTransaction, paymentReference, paymentStatus, recordInvoiceCreated } from '../modules/billing.js';
import { insertOrderItems, nextNumber, OrderItemsError, sendKotCore } from './orders.controller.js';
import { isParts } from '../modules/mechanic/types.js';
import { hasPlanFeature } from '../modules/planFeatures.js';
import { pushForCustomer } from '../modules/walletGoogle.js';
import { firstSaleCheer } from '../modules/cheer.js';

/* ==========================================================================
   POST /api/invoices

   The transactional core (tax, stock locking, payment) lives in
   modules/billing.js, shared with orders.controller.js's bill() so a KOT tab
   converts to an invoice through the identical logic a direct POS sale uses.
   ========================================================================== */
const KITCHEN_TYPES = ['RESTAURANT', 'CAFE', 'CLOUD_KITCHEN', 'GAMING_CAFE', 'RACING'];

/* A sale already made under this Idempotency-Key, answered as the original was. idempotency_keys forgets after 48 hours; the
   key is also kept on the invoice, so a phone that was offline for days and replays its sale still gets the same bill back. */
/* A sale the phone took with no connection says so in headers, not the body: the 48-hour duplicate guard compares bodies, and the retry of a
   sale whose first attempt timed out must still match the first attempt exactly. (The body's own `offline` / `invoice_date` still work.) */
const isOffline = (req) => req.get?.('X-Offline-Sale') === '1' || req.headers?.['x-offline-sale'] === '1' || req.body?.offline === true;
const saleDay = (req) => req.get?.('X-Sale-Date') || req.headers?.['x-sale-date'] || req.body?.invoice_date;
const keyOf = (req) => req.get?.('Idempotency-Key') || req.headers?.['idempotency-key'] || null;
const replayOf = async (req) => {
  const key = keyOf(req);
  if (!key) return null;
  const { rows } = await pool.query(
    `SELECT i.*, c.name AS customer_name FROM invoices i LEFT JOIN customers c ON c.customer_id = i.customer_id
     WHERE i.business_id = $1 AND i.client_key = $2`, [req.tenant.businessId, key]);
  if (!rows.length) return null;
  const paid = (await pool.query(`SELECT payment_method, amount_paise FROM payments WHERE invoice_id = $1 ORDER BY payment_id`, [rows[0].invoice_id])).rows;
  return { ...asInvoice(rows[0]), currency: req.tenant.currency, payments_taken: paid.map((p) => ({ method: p.payment_method, amount: toRupees(p.amount_paise) })) };
};
/* The day an offline sale was taken, as the phone says it: believed within the last 7 days (and not later than tomorrow, for a clock a little
   ahead). Anything else is a wrong phone clock, and the sale is dated today rather than put in a closed month or the future. */
const offlineDate = async (businessId, day) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day ?? ''))) return undefined;
  const age = (Date.parse(await businessToday(businessId)) - Date.parse(day)) / 86400000;
  return age >= -1 && age <= 7 ? day : undefined;
};
const sendReplay = (res, invoice) => { res.set('Idempotent-Replay', 'true'); return res.status(201).json({ success: true, data: invoice }); };

/* The number the phone printed on a bill it made with no connection. */
const printedNumber = (req) => (isOffline(req) ? req.get?.('X-Offline-Number') || req.headers?.['x-offline-number'] || null : null);

/* If the bill ended up under another number (the first attempt reached the server but its answer was lost, so it was numbered online), the number on the
   customer's paper is written on the bill. A step of its own in front of the duplicate guard, so it also sees the answers that guard replays. */
export const keepPrintedNumber = (req, res, next) => {
  const printed = printedNumber(req); const key = keyOf(req);
  if (printed && key && /^[A-Z0-9-]{4,16}$/.test(printed)) res.on('finish', () => {
    if (res.statusCode !== 201) return;
    pool.query(
      `UPDATE invoices SET notes = concat_ws(' | ', NULLIF(notes, ''), 'Printed offline as ' || $3::text)
       WHERE business_id = $1 AND client_key = $2 AND invoice_number <> $3::text AND position($3::text IN COALESCE(notes, '')) = 0`, [req.tenant.businessId, key, printed]
    ).catch((error) => console.error('[invoices] could not keep the printed number:', error.message));
  });
  next();
};

/* POST /api/invoices/offline-series { device } -> { code, next }: this phone's own numbers for bills made with no connection. */
export const offlineSeries = async (req, res) => {
  const device = String(req.body?.device ?? '');
  if (!/^[A-Za-z0-9-]{12,64}$/.test(device)) return res.status(400).json({ success: false, message: 'Send the device id' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const series = await offlineSeriesFor(client, req.tenant.businessId, device, req.auth.userId);
    await client.query('COMMIT');
    if (!series) return res.status(409).json({ success: false, message: 'No offline series is left for this business' });
    res.json({ success: true, data: series });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[invoices] offline series failed:', error.message);
    res.status(500).json({ success: false, message: 'Could not set up offline bill numbers' });
  } finally {
    client.release();
  }
};

export const create = async (req, res) => {
  const body = req.body || {};
  const earlier = await replayOf(req).catch(() => null);
  if (earlier) return sendReplay(res, earlier);
  // a sale taken offline is billed only: its drink was made long ago, and a ticket arriving now would just clutter the kitchen screen
  const toKitchen = body.send_to_kitchen === true && !isOffline(req);
  if (toKitchen && !KITCHEN_TYPES.includes(req.tenant.businessType)) return res.status(400).json({ success: false, message: 'Kitchen tickets are only for restaurants and cafés' });
  if (toKitchen && !Array.isArray(body.items)) return res.status(400).json({ success: false, message: 'Add at least one item' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    /* A counter sale that the kitchen has to make (pay first, collect later, the
       café way): it becomes a takeaway order, sent to the kitchen and billed in
       this same transaction, so the kitchen screen shows it under its order
       number and the bill can never exist without its ticket, or the other way round. */
    let counterOrder = null;
    if (toKitchen) {
      const orderNumber = await nextNumber(client, req.tenant.businessId, 'order_prefix', 'order_next_number');
      counterOrder = (await client.query(
        `INSERT INTO orders (business_id, branch_id, order_number, order_type, customer_id, notes, created_by)
         VALUES ($1,$2,$3,'TAKEAWAY',$4,$5,$6) RETURNING order_id, order_number`,
        [req.tenant.businessId, req.tenant.branchId, orderNumber, body.customer_id || null, body.notes || null, req.auth.userId]
      )).rows[0];
      await insertOrderItems(client, req.tenant.businessId, counterOrder.order_id, body.items.map((i) => (i.product_id
        ? { product_id: i.product_id, quantity: i.quantity, modifier_ids: i.modifier_ids, kitchen_notes: i.kitchen_notes }
        : { description: i.description, unit_price: i.unit_price, quantity: i.quantity, kitchen_notes: i.kitchen_notes })));
      const sent = await sendKotCore(client, { businessId: req.tenant.businessId, orderId: counterOrder.order_id, createdBy: req.auth.userId, priority: body.priority });
      counterOrder.kot_id = sent.kot.kot_id;
      counterOrder.kot_number = sent.kot.kot_number;
    } else if (body.table_id && isOffline(req) && KITCHEN_TYPES.includes(req.tenant.businessType) && Array.isArray(body.items)) {
      /* A table's bill the phone made with no signal: the table's order is written down as already billed, so the bill and the table's history agree. No kitchen ticket
         (the food was served long ago). A table that no longer exists is not a reason to refuse a sale that has happened: the bill is kept without it. */
      const table = (await client.query(`SELECT table_id FROM dining_tables WHERE table_id = $1 AND business_id = $2 AND branch_id = $3`, [Number(body.table_id) || 0, req.tenant.businessId, req.tenant.branchId])).rows[0];
      if (table) {
        const orderNumber = await nextNumber(client, req.tenant.businessId, 'order_prefix', 'order_next_number');
        counterOrder = (await client.query(
          `INSERT INTO orders (business_id, branch_id, order_number, order_type, table_id, customer_id, notes, created_by)
           VALUES ($1,$2,$3,'DINE_IN',$4,$5,$6,$7) RETURNING order_id, order_number`,
          [req.tenant.businessId, req.tenant.branchId, orderNumber, table.table_id, body.customer_id || null, body.notes || null, req.auth.userId]
        )).rows[0];
        await insertOrderItems(client, req.tenant.businessId, counterOrder.order_id, body.items.map((i) => (i.product_id
          ? { product_id: i.product_id, quantity: i.quantity, modifier_ids: i.modifier_ids, kitchen_notes: i.kitchen_notes }
          : { description: i.description, unit_price: i.unit_price, quantity: i.quantity, kitchen_notes: i.kitchen_notes })));
      }
    }

    const invoice = await createInvoiceInTransaction(client, req.tenant, req.auth.userId, {
      orderId: counterOrder?.order_id,
      customerId: body.customer_id,
      items: body.items,
      packaging: body.packaging === true,
      discount: body.discount,
      discountPolicy: discountPolicy(req, body.approval),   // a typed-in discount above the cap needs a manager's PIN
      notes: body.notes,
      tcs: body.tcs === true, tds: body.tds === true, reverseCharge: body.reverse_charge === true,   // the GST options the till asked for on this bill (modules/gstOptions.js)
      payment: body.payment,
      payments: body.payments,
      couponCode: body.coupon_code,
      redeemPoints: body.redeem_points,
      spendMembershipId: body.spend_membership_id,   // the Loyalty card the points come from (set when the till's points card is a Loyalty card)
      rewardClaimId: body.reward_claim_id,   // a loyalty reward claimed at the Member desk
      applyPromotions: body.apply_promotions === true,
      exchangeCreditNoteId: body.exchange_credit_note_id ? Number(body.exchange_credit_note_id) : undefined,
      invoiceDate: isOffline(req) ? await offlineDate(req.tenant.businessId, saleDay(req)) : body.invoice_date,
      clientKey: keyOf(req) || undefined,
      offlineNumber: printedNumber(req) || undefined,
      // a sale the phone already made at the counter is never refused for stock: the goods have gone, so it is recorded and the shelf shows the shortfall
      allowNegativeStock: isOffline(req)
    });

    // the Tally invoice's consignee / dispatch details entered on the billing screen (same cleaning as the later "Edit invoice details")
    if (body.print_details && typeof body.print_details === 'object') {
      const { details, error } = cleanPrintExtra(body.print_details);
      if (error) throw new BillingError(400, error);
      if (Object.keys(details).length) await client.query(`UPDATE invoices SET print_extra = print_extra || $2::jsonb WHERE invoice_id = $1`, [invoice.invoice_id, JSON.stringify(details)]);
    }

    // a parts counter that sold offline: say so on the bill, and flag any part the sale left below zero so someone checks the shelf
    if (isOffline(req) && isParts(req.tenant.businessType)) {
      const short = (await client.query(
        `SELECT p.name, bs.quantity FROM invoice_items ii JOIN products p ON p.product_id = ii.product_id JOIN branch_stock bs ON bs.product_id = ii.product_id AND bs.branch_id = $2
         WHERE ii.invoice_id = $1 AND bs.quantity < 0`, [invoice.invoice_id, req.tenant.branchId])).rows;
      const note = `Taken offline${short.length ? `. Check: ${short.map((r) => `${r.name} is now ${Number(r.quantity)} in stock, check the shelf`).join('; ')}` : ''}`;
      await client.query(`UPDATE invoices SET notes = CASE WHEN notes IS NULL OR notes = '' THEN $2 ELSE notes || ' | ' || $2 END WHERE invoice_id = $1`, [invoice.invoice_id, note]);
    }

    if (counterOrder) {
      await client.query(`UPDATE order_items SET invoice_id = $1 WHERE order_id = $2`, [invoice.invoice_id, counterOrder.order_id]);
      await client.query(`UPDATE orders SET status = 'BILLED', invoice_id = $1, updated_at = CURRENT_TIMESTAMP WHERE order_id = $2`, [invoice.invoice_id, counterOrder.order_id]);
    }


    await client.query('COMMIT');
    pushForCustomer(Number(body.customer_id) || null);   // a saved Google Wallet card shows the new balance (nothing happens unless it is set up)
    recordInvoiceCreated(req, invoice);
    firstSaleCheer(pool, req.tenant.businessId, req.tenant.branchId);   // the first bill of the day gets a friendly pop-up; never waits, never fails the bill
    if (counterOrder) recordAudit(req, { action: 'order.counter_sale', resource_type: 'order', resource_id: counterOrder.order_id, metadata: { invoice_id: invoice.invoice_id, kot_number: counterOrder.kot_number } });
    res.status(201).json({ success: true, data: counterOrder ? { ...invoice, order: counterOrder } : invoice });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    if (error.code === '23505' && String(error.constraint) === 'uq_invoices_client_key') {   // the same sale arrived twice at once
      const again = await replayOf(req).catch(() => null);
      if (again) return sendReplay(res, again);
    }
    if (error instanceof BillingError || error instanceof OrderItemsError) {
      return res.status(error.status).json({ success: false, message: error.message, ...(error.code ? { code: error.code, data: error.data } : {}) });
    }
    if (error.message?.includes('positive number') || error.message?.includes('must be a number')) {
      return res.status(400).json({ success: false, message: error.message });
    }
    console.error('[invoices] create failed:', error.message);
    res.status(500).json({ success: false, message: 'Could not create the invoice' });
  } finally {
    client.release();
  }
};

/* ==========================================================================
   GET /api/invoices
   ========================================================================== */
const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v));

export const list = async (req, res) => {
  const { from, to, customer_id, status, payment_status, search, owing, review } = req.query;
  if ((from && !isDay(from)) || (to && !isDay(to))) return res.status(400).json({ success: false, message: 'Enter valid dates' });
  const clauses = [];
  const values = [req.tenant.businessId];
  // still owed: an issued bill with something left to pay
  if (owing === 'true') clauses.push(`i.status = 'ISSUED' AND i.balance_due_paise > 0`);
  // taken offline on a phone and the server wants a person to look at it (short stock, a price that changed, over a credit limit)
  if (review === 'true') clauses.push(`${REVIEW_SQL('i.notes')} AND i.status = 'ISSUED'`);

  if (from) { values.push(from); clauses.push(`i.invoice_date >= $${values.length}`); }
  if (to) { values.push(to); clauses.push(`i.invoice_date <= $${values.length}`); }
  if (customer_id) { values.push(customer_id); clauses.push(`i.customer_id = $${values.length}`); }
  if (status) { values.push(status); clauses.push(`i.status = $${values.length}`); }
  if (payment_status) { values.push(payment_status); clauses.push(`i.payment_status = $${values.length}`); }
  if (search) { values.push(`%${search}%`); clauses.push(`(i.invoice_number ILIKE $${values.length} OR c.name ILIKE $${values.length} OR c.phone ILIKE $${values.length})`); }
  const scope = branchFilter(req.tenant, 'i.branch_id', values);

  const { rows } = await pool.query(
    `SELECT i.*, c.name AS customer_name, c.phone AS customer_phone, o.order_type, o.platform, t.name AS table_name
     FROM invoices i
     LEFT JOIN customers c ON c.customer_id = i.customer_id
     LEFT JOIN orders o ON o.order_id = i.order_id
     LEFT JOIN dining_tables t ON t.table_id = o.table_id
     WHERE i.business_id = $1 ${clauses.map((c) => `AND ${c}`).join(' ')}${scope}
     ORDER BY i.invoice_date DESC, i.invoice_id DESC LIMIT 200`,
    values
  );
  // where the sale came from, for the list: the counter, or an order (and its table)
  res.json({ success: true, data: rows.map((r) => ({ ...asInvoice(r), created_at: r.created_at, customer_phone: r.customer_phone, order_type: r.order_type || null, platform: r.platform || null, table_name: r.table_name || null })) });
};

/* GET /api/invoices/summary?from=&to= : exact figures for the bills raised in a period
   (the list is capped at 200). Cancelled bills are counted apart, never in the totals. */
export const summary = async (req, res) => {
  const { from, to } = req.query;
  if ((from && !isDay(from)) || (to && !isDay(to))) return res.status(400).json({ success: false, message: 'Enter valid dates' });
  const values = [req.tenant.businessId];
  const range = [];
  if (from) { values.push(from); range.push(`invoice_date >= $${values.length}`); }
  if (to) { values.push(to); range.push(`invoice_date <= $${values.length}`); }
  const scope = branchFilter(req.tenant, 'branch_id', values);
  const { rows } = await pool.query(
    `SELECT COUNT(*) FILTER (WHERE status = 'ISSUED')::int AS bills,
            COALESCE(SUM(total_paise) FILTER (WHERE status = 'ISSUED'), 0) AS billed,
            COALESCE(SUM(amount_paid_paise) FILTER (WHERE status = 'ISSUED'), 0) AS paid,
            COALESCE(SUM(refunded_paise) FILTER (WHERE status = 'ISSUED'), 0) AS refunded,
            COALESCE(SUM(balance_due_paise) FILTER (WHERE status = 'ISSUED'), 0) AS due,
            COUNT(*) FILTER (WHERE status = 'ISSUED' AND balance_due_paise > 0)::int AS owing,
            COUNT(*) FILTER (WHERE status = 'ISSUED' AND payment_status = 'PAID')::int AS paid_bills,
            COUNT(*) FILTER (WHERE status = 'CANCELLED')::int AS cancelled,
            COALESCE(SUM(total_paise) FILTER (WHERE status = 'CANCELLED'), 0) AS cancelled_value,
            COUNT(*) FILTER (WHERE status = 'ISSUED' AND ${OFFLINE_SQL('notes')})::int AS offline,
            COUNT(*) FILTER (WHERE status = 'ISSUED' AND ${REVIEW_SQL('notes')})::int AS to_check
     FROM invoices WHERE business_id = $1 ${range.map((c) => `AND ${c}`).join(' ')}${scope}`, values);
  const r = rows[0];
  res.json({
    success: true,
    data: {
      bills: r.bills, billed: toRupees(r.billed), paid: toRupees(r.paid), refunded: toRupees(r.refunded), due: toRupees(r.due),
      owing: r.owing, paid_bills: r.paid_bills, cancelled: r.cancelled, cancelled_value: toRupees(r.cancelled_value), offline: r.offline, to_check: r.to_check,
      average: r.bills ? toRupees(Math.round(Number(r.billed) / r.bills)) : 0
    }
  });
};

/* ==========================================================================
   GET /api/invoices/:id
   ========================================================================== */
export const get = async (req, res) => {
  const scopeValues = [req.tenant.businessId, req.params.id];
  const scope = branchFilter(req.tenant, 'i.branch_id', scopeValues);
  const { rows } = await pool.query(
    `SELECT i.*, c.name AS customer_name, c.phone AS customer_phone, c.gstin AS customer_gstin, c.address AS customer_address, c.state AS customer_state, c.email AS customer_email, b.state AS business_state,
            br.name AS outlet_name, br.address AS outlet_address, br.phone AS outlet_phone, br.gstin AS outlet_gstin, br.city AS outlet_city,
            u.name AS cashier_name, o.order_number, o.order_id AS ord_id, o.table_id AS ord_table, o.branch_id AS ord_branch, o.created_at AS ord_at, b.timezone AS biz_tz, o.platform, o.external_order_number, t.name AS table_name,
            b.receipt_settings AS business_receipt, b.gst_enabled AS business_gst_on, b.gstin AS business_gstin, b.address AS business_address, b.city AS business_city, b.phone AS business_phone
     FROM invoices i JOIN businesses b ON b.business_id = i.business_id
     LEFT JOIN customers c ON c.customer_id = i.customer_id
     LEFT JOIN branches br ON br.branch_id = i.branch_id LEFT JOIN users u ON u.user_id = i.created_by
     LEFT JOIN orders o ON o.order_id = i.order_id LEFT JOIN dining_tables t ON t.table_id = o.table_id
     WHERE i.business_id = $1 AND i.invoice_id = $2${scope}`,
    scopeValues
  );
  if (!rows.length) return res.status(404).json({ success: false, message: 'Not found' });

  // the counter token: this order's place among today's orders with no table at this outlet (1, 2, 3 ...), starting again each morning in the shop's time zone
  let token = null;
  if (rows[0].ord_id && !rows[0].ord_table) {
    const tz = rows[0].biz_tz || 'Asia/Kolkata';
    token = Number((await pool.query(
      `SELECT COUNT(*) AS n FROM orders o2 WHERE o2.business_id = $1 AND o2.branch_id IS NOT DISTINCT FROM $2::int AND o2.table_id IS NULL AND o2.order_id <= $3::int
         AND (o2.created_at AT TIME ZONE $4)::date = ($5::timestamptz AT TIME ZONE $4)::date`,
      [req.tenant.businessId, rows[0].ord_branch, rows[0].ord_id, tz, rows[0].ord_at])).rows[0].n);
  }

  const items = (await pool.query(
    `SELECT ii.item_id, ii.product_id, ii.description, ii.quantity, ii.unit_price_paise, ii.discount_paise, ii.tax_rate, ii.tax_amount_paise, ii.line_total_paise, ii.cess_paise, ii.modifiers,
            COALESCE(ii.hsn_sac, p.hsn_sac) AS hsn, ii.unit_name AS unit, ii.tax_name, ii.tax_kind
     FROM invoice_items ii LEFT JOIN products p ON p.product_id = ii.product_id WHERE ii.invoice_id = $1 ORDER BY ii.item_id`,
    [req.params.id]
  )).rows;

  const payments = (await pool.query(
    `SELECT payment_id, payment_method, amount_paise, reference_number, payment_date, notes
     FROM payments WHERE invoice_id = $1 ORDER BY payment_date, payment_id`,
    [req.params.id]
  )).rows;

  const refunds = (await pool.query(
    `SELECT refund_id, amount_paise, method, reason, created_at FROM refunds WHERE invoice_id = $1 ORDER BY refund_id`,
    [req.params.id]
  )).rows;

  const loyaltyCard = null;   // the older visit card is gone; Loyalty cards show on the customer's own page

  const customerBalance = rows[0].customer_id
    ? Number((await pool.query(`SELECT COALESCE(SUM(balance_due_paise), 0) AS due FROM invoices WHERE business_id = $1 AND customer_id = $2 AND status = 'ISSUED'`, [req.tenant.businessId, rows[0].customer_id])).rows[0].due)
    : 0;
  // the client's loyalty points as they stand now, for the box on the receipt (null: no client, or no points ever).
  // A card whose points can pay a bill also says what they are worth, from the same lookup the till uses to spend them.
  const spend = rows[0].customer_id ? await spendCard(pool, req.tenant.businessId, rows[0].customer_id) : null;
  const pointsBalance = spend ? spend.balance : rows[0].customer_id
    ? (await pool.query(`SELECT SUM(points)::int AS balance FROM points_ledger WHERE business_id = $1 AND customer_id = $2 AND voided_at IS NULL`, [req.tenant.businessId, rows[0].customer_id])).rows[0].balance
    : null;
  const creditNotes = (await pool.query(`SELECT cn_id, cn_number, cn_date, total_paise, reason FROM credit_notes WHERE invoice_id = $1 ORDER BY cn_id`, [req.params.id])).rows;

  res.json({
    success: true,
    data: {
      ...asInvoice(rows[0]),
      credit_notes: creditNotes.map((c) => ({ cn_id: c.cn_id, cn_number: c.cn_number, date: c.cn_date, total: toRupees(c.total_paise), reason: c.reason })),
      created_at: rows[0].created_at,
      customer_balance: toRupees(customerBalance),
      points_balance: pointsBalance,
      points_worth: spend ? spend.balance_value : null,
      points_min_redeem: spend ? spend.min_redeem_points : null,
      cashier: rows[0].cashier_name, order_number: rows[0].order_number, table_name: rows[0].table_name, token,
      // the delivery platform's own order id (e.g. Zomato's #6350), so a receipt can be matched back to their app
      platform: rows[0].platform, platform_order_number: rows[0].external_order_number,
      outlet: rows[0].outlet_name ? { name: rows[0].outlet_name, address: rows[0].outlet_address, phone: rows[0].outlet_phone, gstin: rows[0].outlet_gstin, city: rows[0].outlet_city } : null,
      // the seller's details for the printed bill when the outlet has none of its own (as on the receipt)
      seller: { state: rows[0].business_state, state_code: placeOfSupply(rows[0].outlet_gstin || rows[0].business_gstin, rows[0].business_state), gstin: rows[0].business_gstin, address: rows[0].business_address, city: rows[0].business_city, phone: rows[0].business_phone },
      print_extra: rows[0].print_extra || {},
      customer_address: rows[0].customer_address, customer_email: rows[0].customer_email, customer_state: rows[0].customer_state,
      customer_state_code: placeOfSupply(rows[0].customer_gstin, rows[0].print_extra?.buyer_state ?? rows[0].customer_state),
      consignee_state_code: placeOfSupply(null, rows[0].print_extra?.consignee_state),
      loyalty_message: rows[0].business_receipt?.show_loyalty !== false ? loyaltyCard : null,
      // the QR for "scan the bill, get your stamp" (only when a card has it on, the plan includes it, and this bill has no customer yet)
      loyalty_claim_url: rows[0].business_receipt?.show_loyalty !== false && hasPlanFeature(req.tenant, 'loyalty_programmes') && hasPlanFeature(req.tenant, 'loyalty_bill_qr') ? await claimLink(pool, rows[0].invoice_id, req.tenant.businessId).catch(() => null) : null,
      // how the receipt names the state tax (UTGST in a union territory) and whether it lists the tax lines, so the phone prints the same bill as the website
      tax_name: taxName(rows[0].business_state),
      receipt: {
        show_upi_qr: rows[0].business_receipt?.show_upi_qr !== false,
        // the owner's switch; a bill that charged GST (or a Bill of Supply) keeps the GSTIN even if GST is switched off later
        show_gstin: rows[0].business_receipt?.show_gstin !== false && Boolean(rows[0].business_gst_on || rows[0].bill_of_supply || Number(rows[0].cgst_paise) + Number(rows[0].sgst_paise) + Number(rows[0].igst_paise) > 0),
        show_tax_lines: rows[0].business_receipt?.show_tax_lines !== false, show_hsn: rows[0].business_receipt?.show_hsn === true,
        // the extra receipt options (Business settings > Receipts), so the phone prints the same bill as the website and the thermal printer
        header_text: rows[0].business_receipt?.header_text || '', show_phone: rows[0].business_receipt?.show_phone !== false, show_total_qty: rows[0].business_receipt?.show_total_qty !== false,
        footer: rows[0].business_receipt?.footer ?? 'Thank you! Visit again.',
        show_powered_by: rows[0].business_receipt?.show_powered_by !== false,
        print_token: rows[0].business_receipt?.print_token === true && hasPlanFeature(req.tenant, 'counter_token'),   // the owner's switch and the plan's feature, both
        show_amount_words: rows[0].business_receipt?.show_amount_words === true, show_terms: rows[0].business_receipt?.show_terms === true, terms: rows[0].business_receipt?.terms || ''
      },
      // what a tax invoice prints besides the bill: PAN, bank details, terms (Business settings > Receipts)
      invoice_print: withDefaults(rows[0].business_receipt?.invoice_print),
      print_details: Object.fromEntries(['pan', 'bank_name', 'bank_account', 'bank_ifsc', 'bank_branch', 'terms'].map((k) => [k, rows[0].business_receipt?.[k] || ''])),
      refunds: refunds.map((r) => ({ refund_id: r.refund_id, amount: toRupees(r.amount_paise), method: r.method, reason: r.reason, created_at: r.created_at })),
      customer_phone: rows[0].customer_phone,
      irn: rows[0].irn ?? null,
      irn_ack_no: rows[0].irn_ack_no ?? null,
      eway_bill_no: rows[0].eway_bill_no ?? null,
      customer_gstin: rows[0].customer_gstin,
      items: items.map((i) => ({
        item_id: i.item_id, product_id: i.product_id, description: i.description,
        modifiers: i.modifiers || [], quantity: Number(i.quantity), unit_price: toRupees(i.unit_price_paise),
        discount: toRupees(i.discount_paise), tax_rate: Number(i.tax_rate),
        // the named GST rate it was billed under ("Exempt", "GST 5%"), when it had one
        tax_name: i.tax_name ?? null, tax_kind: i.tax_kind ?? null,
        tax_amount: toRupees(i.tax_amount_paise), cess: toRupees(i.cess_paise || 0), line_total: toRupees(i.line_total_paise), hsn: i.hsn || null, unit: i.unit || null
      })),
      payments: payments.map((p) => ({
        payment_id: p.payment_id, method: p.payment_method, amount: toRupees(p.amount_paise),
        reference_number: p.reference_number, date: p.payment_date, notes: p.notes
      }))
    }
  });
};

/* ==========================================================================
   POST /api/invoices/:id/payments — clearing a balance after the fact
   ========================================================================== */
const CUSTOMER_PAYMENT_METHODS = ['CASH', 'UPI', 'CARD', 'BANK_TRANSFER', 'CREDIT', 'OTHER', 'CHEQUE'];
const rupeesText = (paise) => `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const addPayment = async (req, res) => {
  const body = req.body || {};
  const payScope = [req.tenant.businessId, req.params.id];
  let amountPaise = 0; let discountPaise = 0;
  // an optional discount given at payment: it clears part of the balance without being money received
  if (body.discount != null && body.discount !== '' && Number(body.discount) !== 0) {
    try { discountPaise = toPaise(body.discount); } catch { return res.status(400).json({ success: false, message: 'Enter the discount as an amount' }); }
    if (discountPaise < 0) return res.status(400).json({ success: false, message: 'The discount cannot be negative' });
  }
  if (!(discountPaise > 0 && (body.amount == null || body.amount === '' || Number(body.amount) === 0))) {
    try { amountPaise = toPaise(body.amount); } catch { return res.status(400).json({ success: false, message: 'Enter a payment amount' }); }
    if (amountPaise <= 0) return res.status(400).json({ success: false, message: 'Payment amount must be greater than zero' });
  }
  const method = String(body.method || 'CASH').toUpperCase();
  if (!CUSTOMER_PAYMENT_METHODS.includes(method)) return res.status(400).json({ success: false, message: `Unknown payment method: ${body.method}` });
  let reference;
  try { reference = paymentReference(body.reference_number); } catch (error) { return res.status(error.status || 400).json({ success: false, message: error.message }); }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows } = await client.query(
      `SELECT invoice_id, branch_id, customer_id, total_paise, amount_paid_paise, balance_due_paise, status
       FROM invoices WHERE business_id = $1 AND invoice_id = $2${branchFilter(req.tenant, 'branch_id', payScope)} FOR UPDATE`,
      payScope
    );
    if (!rows.length) { await client.query('ROLLBACK'); return res.status(404).json({ success: false, message: 'Not found' }); }
    const invoice = rows[0];
    if (invoice.status === 'CANCELLED') { await client.query('ROLLBACK'); return res.status(400).json({ success: false, message: 'This invoice is cancelled' }); }
    const duePaise = discountPaise
      ? Math.max(0, Number(invoice.balance_due_paise))   // what is still owed, after any credit note or earlier discount
      : Math.max(0, Number(invoice.total_paise) - Number(invoice.amount_paid_paise));
    if (amountPaise + discountPaise > duePaise) {
      await client.query('ROLLBACK');
      return res.status(400).json({ success: false, message: duePaise ? `That is more than the ${rupeesText(duePaise)} still due` : 'This bill is already paid' });
    }

    const newPaid = Number(invoice.amount_paid_paise) + amountPaise;
    const newBalance = discountPaise ? duePaise - amountPaise - discountPaise : Math.max(0, Number(invoice.total_paise) - newPaid);

    if (amountPaise > 0) {
      await client.query(
        `INSERT INTO payments (business_id, branch_id, invoice_id, customer_id, payment_method, amount_paise, reference_number, notes, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [req.tenant.businessId, invoice.branch_id, invoice.invoice_id, invoice.customer_id,
         method, amountPaise, reference, body.notes || null, req.auth.userId]
      );
    }
    if (discountPaise > 0) {
      await client.query(
        `INSERT INTO invoice_discounts (business_id, branch_id, invoice_id, amount_paise, given_on, created_by)
         VALUES ($1,$2,$3,$4,(CURRENT_TIMESTAMP AT TIME ZONE COALESCE((SELECT timezone FROM businesses WHERE business_id = $1), 'Asia/Kolkata'))::date,$5)`,
        [req.tenant.businessId, invoice.branch_id, invoice.invoice_id, discountPaise, req.auth.userId]
      );
    }
    await client.query(
      `UPDATE invoices SET amount_paid_paise = $1, balance_due_paise = $2, payment_status = $3 WHERE invoice_id = $4`,
      [newPaid, newBalance, newBalance === 0 && (newPaid > 0 || discountPaise > 0) ? 'PAID' : paymentStatus(Number(invoice.total_paise), newPaid), invoice.invoice_id]
    );
    // a gym membership paid off by this payment earns its reward points now
    if (req.tenant.businessType === 'GYM' && newBalance <= 0) await onGymInvoicePaid(client, { businessId: req.tenant.businessId, invoiceId: invoice.invoice_id });

    await client.query('COMMIT');
    recordAudit(req, { action: 'payment.recorded', resource_type: 'invoice', resource_id: invoice.invoice_id, metadata: { amount: toRupees(amountPaise), discount: toRupees(discountPaise) } });
    res.status(201).json({ success: true, data: { amount_paid: toRupees(newPaid), balance_due: toRupees(newBalance) } });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[invoices] addPayment failed:', error.message);
    res.status(500).json({ success: false, message: 'Could not record the payment' });
  } finally {
    client.release();
  }
};

/* ==========================================================================
   POST /api/invoices/:id/cancel
   ========================================================================== */
export const cancel = async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const scope = [req.tenant.businessId, req.params.id];
    const { rows } = await client.query(
      `SELECT invoice_id, status, credited_paise FROM invoices WHERE business_id = $1 AND invoice_id = $2${branchFilter(req.tenant, 'branch_id', scope)} FOR UPDATE`,
      scope
    );
    if (!rows.length) { await client.query('ROLLBACK'); return res.status(404).json({ success: false, message: 'Not found' }); }
    if (rows[0].status === 'CANCELLED') { await client.query('ROLLBACK'); return res.status(400).json({ success: false, message: 'Already cancelled' }); }
    // cancelling a bill needs a manager's PIN (and a reason) from anyone who does not hold the approvals right
    if (req.tenant.cancelNeedsApproval && needsApproval(req.tenant)) {
      const reason = String(req.body?.reason ?? '').trim();
      if (reason.length < 3) { await client.query('ROLLBACK'); return res.status(400).json({ success: false, message: 'Say why the bill is being cancelled.' }); }
      await ensureApproved(req, req.body?.approval, { kind: 'CANCEL_BILL', message: 'Cancelling a bill needs a manager\'s PIN.', detail: { invoice_id: Number(req.params.id), reason } });
    }
    if (Number(rows[0].credited_paise) > 0) { await client.query('ROLLBACK'); return res.status(409).json({ success: false, message: 'This invoice has credit notes, so it can’t be cancelled. Issue a credit note for the rest instead.' }); }

    /* Stock comes back; money already collected does not — reversing a
       payment is a refund decision for a person to make, not something this
       endpoint should do silently. The balance simply stops being collectable
       from a cancelled invoice going forward. */
    /* Reverse what the ledger says this invoice took out — dishes and the
       ingredients their recipes consumed alike — rather than re-deriving it
       from the invoice lines, so cancellation can never disagree with the sale. */
    const taken = (await client.query(
      `SELECT product_id, branch_id, SUM(quantity) AS qty FROM inventory_transactions
       WHERE business_id = $1 AND reference_type = 'invoice' AND reference_id = $2 AND transaction_type = 'SALE'
       GROUP BY product_id, branch_id ORDER BY product_id`,
      [req.tenant.businessId, req.params.id]
    )).rows;

    for (const row of taken) {
      const restore = -Number(row.qty);
      if (!restore) continue;
      // Stock goes back to the outlet that sold it, whichever outlet the canceller is viewing.
      await moveStock(client, { businessId: req.tenant.businessId, branchId: row.branch_id, productId: row.product_id, delta: restore });
      await client.query(
        `INSERT INTO inventory_transactions (business_id, branch_id, product_id, transaction_type, quantity, reference_type, reference_id, created_by)
         VALUES ($1,$2,$3,'RETURN',$4,'invoice',$5,$6)`,
        [req.tenant.businessId, row.branch_id, row.product_id, restore, req.params.id, req.auth.userId]
      );
    }

    if (isRetail(req.tenant)) await restoreBatches(client, { businessId: req.tenant.businessId, invoiceId: Number(req.params.id) });   // expiry batches get their stock back too
    // what the bill did to loyalty and coupons comes back: card points on it, a claimed reward, the coupon use
    await client.query(`UPDATE points_ledger SET voided_at = CURRENT_TIMESTAMP WHERE business_id = $1 AND invoice_id = $2 AND voided_at IS NULL`, [req.tenant.businessId, req.params.id]);
    await client.query(`UPDATE loyalty_redemptions SET applied_invoice_id = NULL, applied_paise = NULL WHERE business_id = $1 AND applied_invoice_id = $2`, [req.tenant.businessId, req.params.id]);
    await client.query(`UPDATE coupon_redemptions SET voided_at = CURRENT_TIMESTAMP WHERE business_id = $1 AND invoice_id = $2 AND voided_at IS NULL`, [req.tenant.businessId, req.params.id]);
    // a salon bill also hands back package visits and gift card money, and withdraws what it sold (or refuses if that was used)
    if (req.tenant.businessType === 'GYM') await onGymInvoiceCancelled(client, { businessId: req.tenant.businessId, invoiceId: Number(req.params.id), userId: req.auth.userId });
    if (req.tenant.businessType === 'GYM') await returnGymWallet(client, { businessId: req.tenant.businessId, invoiceId: Number(req.params.id), userId: req.auth.userId });   // what the member's wallet paid goes back to it
    if (req.tenant.businessType === 'GAMING_CAFE') await returnWalletForCancelled(client, { businessId: req.tenant.businessId, invoiceId: Number(req.params.id), userId: req.auth.userId });   // what the wallet paid goes back to it
    if (req.tenant.businessType === 'SALON') await onInvoiceCancelled(client, { businessId: req.tenant.businessId, invoiceId: Number(req.params.id), userId: req.auth.userId });
    await client.query(`UPDATE invoices SET status = 'CANCELLED' WHERE invoice_id = $1`, [req.params.id]);
    await client.query('COMMIT');

    recordAudit(req, { action: 'invoice.cancelled', resource_type: 'invoice', resource_id: req.params.id, metadata: req.body?.reason ? { reason: String(req.body.reason).trim().slice(0, 200) } : {} });
    res.json({ success: true });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    if (error.name === 'SalonError') return res.status(error.status).json({ success: false, message: error.message });
    if (error instanceof ApprovalError) return res.status(error.status).json({ success: false, message: error.message, code: error.code, data: error.data });
    console.error('[invoices] cancel failed:', error.message);
    res.status(500).json({ success: false, message: 'Could not cancel the invoice' });
  } finally {
    client.release();
  }
};

/* ==========================================================================
   POST /api/invoices/:id/refund

   Refunds are their own explicit record — cancelling an invoice never pays
   anything back (see cancel()). A refund can't exceed what was actually
   collected less what has already been refunded.
   ========================================================================== */
const REFUND_METHODS = ['CASH', 'CARD', 'UPI', 'OTHER'];

export const refund = async (req, res) => {
  const body = req.body || {};
  let amountPaise;
  try { amountPaise = toPaise(body.amount); } catch { return res.status(400).json({ success: false, message: 'Enter a refund amount' }); }
  if (amountPaise <= 0) return res.status(400).json({ success: false, message: 'Refund must be more than zero' });
  if (!body.reason || !String(body.reason).trim()) return res.status(400).json({ success: false, message: 'Say why you are refunding' });
  const method = String(body.method || 'CASH').toUpperCase();
  if (!REFUND_METHODS.includes(method)) return res.status(400).json({ success: false, message: 'Unknown refund method' });

  const refundScope = [req.tenant.businessId, req.params.id];
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `SELECT invoice_id, amount_paid_paise, refunded_paise FROM invoices WHERE business_id = $1 AND invoice_id = $2${branchFilter(req.tenant, 'branch_id', refundScope)} FOR UPDATE`,
      refundScope
    );
    if (!rows.length) { await client.query('ROLLBACK'); return res.status(404).json({ success: false, message: 'Not found' }); }

    const refundable = Number(rows[0].amount_paid_paise) - Number(rows[0].refunded_paise);
    if (amountPaise > refundable) {
      await client.query('ROLLBACK');
      return res.status(400).json({ success: false, message: `At most ${toRupees(refundable)} can still be refunded on this invoice` });
    }

    const { rows: created } = await client.query(
      `INSERT INTO refunds (business_id, invoice_id, amount_paise, method, reason, created_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING refund_id`,
      [req.tenant.businessId, req.params.id, amountPaise, method, String(body.reason).trim(), req.auth.userId]
    );
    await client.query(`UPDATE invoices SET refunded_paise = refunded_paise + $1 WHERE invoice_id = $2`, [amountPaise, req.params.id]);
    await client.query('COMMIT');

    recordAudit(req, { action: 'invoice.refunded', resource_type: 'invoice', resource_id: req.params.id, metadata: { amount: toRupees(amountPaise), method, reason: body.reason } });
    res.status(201).json({ success: true, data: { refund_id: created[0].refund_id, refundable: toRupees(refundable - amountPaise) } });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
};

/* PATCH /api/invoices/:id/print-details: the free-text fields a tax invoice prints (consignee, delivery, dispatch, payment terms). Merged, so one edit never wipes the others; an empty value clears it. */
export const PRINT_EXTRA_FIELDS = {
  consignee_name: 160, consignee_address: 300, consignee_state: 80, buyer_address: 300, buyer_state: 80, buyer_email: 160,
  delivery_note: 120, reference_no: 120, buyer_order_no: 120, dispatch_doc_no: 120, dispatched_through: 120, destination: 120,
  terms_of_delivery: 200, payment_terms: 120, other_references: 120
};
export const cleanPrintExtra = (input) => {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: 'Details must be an object' };
  const out = {};
  for (const [key, max] of Object.entries(PRINT_EXTRA_FIELDS)) {
    if (!(key in input)) continue;
    const v = String(input[key] ?? '').trim();
    if (v.length > max) return { error: `${key.replace(/_/g, ' ')} is too long (${max} characters at most)` };
    out[key] = v;
  }
  return { details: out };
};
export const updatePrintDetails = async (req, res) => {
  const { details, error } = cleanPrintExtra(req.body);
  if (error) return res.status(400).json({ success: false, message: error });
  const values = [req.tenant.businessId, req.params.id, JSON.stringify(details)];
  const scope = branchFilter(req.tenant, 'branch_id', values);
  const { rowCount } = await pool.query(`UPDATE invoices SET print_extra = print_extra || $3::jsonb WHERE business_id = $1 AND invoice_id = $2${scope}`, values);
  if (!rowCount) return res.status(404).json({ success: false, message: 'Not found' });
  res.json({ success: true });
};

