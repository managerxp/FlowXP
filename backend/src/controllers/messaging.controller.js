/*
 * Customer messaging: settings, the message log, sending a bill by hand, campaigns, opt-out.
 * The rules (who may be messaged, what is recorded) live in modules/messaging; this file
 * validates input, applies outlet scope and shapes responses.
 */
import { walletSettings, balanceOf, gate } from '../modules/messaging/wallet.js';
import pool from '../config/database.js';
import { recordAudit } from '../modules/events.js';
import { branchFilter } from '../utils/scope.js';
import { channelsAvailable, isConnected, providerName } from '../modules/messaging/provider.js';
import { catalogueFor } from '../modules/messaging/catalogue.js';
import * as ledgerReports from './ledgerReports.controller.js';
import { addDaysISO, businessToday } from '../utils/dates.js';
import { statementShare } from '../modules/messaging/index.js';
import { segmentsFor, audience, balanceShare, billShare, cleanSettings, getSettings, resend, sendBalance, sendBill, startCampaign, trialUsage } from '../modules/messaging/index.js';

const bad = (res, message, status = 400) => res.status(status).json({ success: false, message });
const provider = async () => ({ name: await providerName(), connected: await isConnected(), channels: await channelsAvailable() });

/* GET /api/messaging/settings */
export const getSettingsHandler = async (req, res) => {
  res.json({ success: true, data: { settings: await getSettings(pool, req.tenant.businessId), provider: await provider(), segments: await segmentsFor(pool, req.tenant.businessId), trial: await trialUsage(pool, req.tenant.businessId) } });
};

/* PUT /api/messaging/settings */
export const putSettings = async (req, res) => {
  const current = await getSettings(pool, req.tenant.businessId);
  const { settings, error } = cleanSettings(req.body, current);
  if (error) return bad(res, error);
  await pool.query(`UPDATE businesses SET messaging_settings = $1 WHERE business_id = $2`, [JSON.stringify(settings), req.tenant.businessId]);
  recordAudit(req, { action: 'messaging.settings_updated', resource_type: 'business', resource_id: req.tenant.businessId, metadata: req.body });
  res.json({ success: true, data: { settings, provider: await provider(), segments: await segmentsFor(pool, req.tenant.businessId), trial: await trialUsage(pool, req.tenant.businessId) } });
};

/* GET /api/messaging/templates: the messages FlowXP sends for this business, with a sample of what the customer gets. Read only: a business cannot create or change them. */
export const templates = async (req, res) => {
  const b = (await pool.query(`SELECT name, business_type, receipt_settings->>'footer' AS shop_footer FROM businesses WHERE business_id = $1`, [req.tenant.businessId])).rows[0];
  res.json({ success: true, data: catalogueFor({ businessType: b?.business_type ?? req.tenant.businessType, businessName: b?.name, shopFooter: b?.shop_footer }) });
};

/* GET /api/messaging/messages?status=&kind=&limit= */
export const list = async (req, res) => {
  const values = [req.tenant.businessId];
  const clauses = [];
  if (req.query.status) { values.push(String(req.query.status).toUpperCase()); clauses.push(`m.status = $${values.length}`); }
  if (req.query.kind) { values.push(String(req.query.kind).toUpperCase()); clauses.push(`m.kind = $${values.length}`); }
  // an outlet sees its own messages plus business-wide ones (offers), which have no outlet
  const scope = req.tenant.scopeBranchId == null ? '' : ` AND (m.branch_id = $${values.push(req.tenant.scopeBranchId)} OR m.branch_id IS NULL)`;
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));
  const { rows } = await pool.query(
    `SELECT m.message_id, m.kind, m.channel, m.phone, m.body, m.status, m.error, m.batch, m.created_at, m.sent_at, c.name AS customer_name
     FROM messages m LEFT JOIN customers c ON c.customer_id = m.customer_id
     WHERE m.business_id = $1 ${clauses.map((c) => `AND ${c}`).join(' ')}${scope}
     ORDER BY m.message_id DESC LIMIT ${limit}`, values);
  res.json({ success: true, data: rows });
};

/* POST /api/messaging/messages/:id/resend */
export const resendHandler = async (req, res) => {
  const r = await resend(pool, req.tenant.businessId, req.params.id);
  if (r.problem) return bad(res, r.problem, r.code);
  res.json({ success: true, data: r.message });
};

/* POST /api/messaging/bill-share { invoice_id, phone? }: the message, link and WhatsApp address for sharing a bill by hand (no provider needed) */
export const billShareHandler = async (req, res) => {
  const id = Number(req.body?.invoice_id);
  if (!id) return bad(res, 'Choose an invoice');
  const values = [id, req.tenant.businessId];
  const own = (await pool.query(`SELECT 1 FROM invoices WHERE invoice_id = $1 AND business_id = $2${branchFilter(req.tenant, 'branch_id', values)}`, values)).rows.length;
  if (!own) return bad(res, 'Invoice not found', 404);
  const r = await billShare(pool, { businessId: req.tenant.businessId, invoiceId: id, phone: req.body?.phone || null });
  if (r.problem) return bad(res, r.problem, r.code);
  res.json({ success: true, data: r });
};

/* POST /api/messaging/balance-share { customer_id }: a payment reminder message and WhatsApp address for a customer who owes money */
export const balanceShareHandler = async (req, res) => {
  const id = Number(req.body?.customer_id);
  if (!id) return bad(res, 'Choose a customer');
  const r = await balanceShare(pool, { businessId: req.tenant.businessId, customerId: id });
  if (r.problem) return bad(res, r.problem, r.code);
  res.json({ success: true, data: r });
};

/* POST /api/messaging/statement-share { customer_id, days? }: the customer's statement of account (default the last 90 days) as a WhatsApp message to send from the shop's own number */
export const statementShareHandler = async (req, res) => {
  const id = Number(req.body?.customer_id);
  if (!id) return bad(res, 'Choose a customer');
  const days = Math.min(400, Math.max(1, Number(req.body?.days) || 90));
  const to = await businessToday(req.tenant.businessId);
  let out = null;
  const fake = { status(code) { out = { code }; return fake; }, json(body) { out = { ...(out || { code: 200 }), body }; return fake; } };
  await ledgerReports.partyStatement({ ...req, query: { kind: 'customer', id: String(id), from: addDaysISO(to, -days), to } }, fake);
  if (out?.code !== 200) return bad(res, out?.body?.message || 'Could not make the statement', out?.code || 500);
  const biz = (await pool.query('SELECT name FROM businesses WHERE business_id = $1', [req.tenant.businessId])).rows[0];
  res.json({ success: true, data: statementShare(out.body.data, biz?.name || '', out.body.data.party.phone) });
};

/* POST /api/messaging/send-balance { customer_id }: the payment reminder, sent from the business's own number */
export const sendBalanceHandler = async (req, res) => {
  const id = Number(req.body?.customer_id);
  if (!id) return bad(res, 'Choose a customer');
  const r = await sendBalance(pool, { businessId: req.tenant.businessId, customerId: id, createdBy: req.auth.userId });
  if (r.problem) return bad(res, r.problem, r.code);
  if (r.skipped === 'OFF') return bad(res, 'Turn messaging on first (Messaging settings)', 409);
  if (r.skipped === 'TRIAL_LIMIT') return bad(res, 'Your free trial includes a limited number of WhatsApp messages and they are used up. Upgrade to keep sending.', 402);
  if (r.skipped === 'MARKETING_OFF') return bad(res, 'Offers and reminders are switched off in Messaging settings.', 409);
  if (r.skipped === 'NO_CREDIT') return bad(res, 'Your WhatsApp credit has run out. Ask FlowXP to top it up.', 402);
  if (r.skipped === 'NO_PHONE') return bad(res, 'This customer has no mobile number to send to');
  recordAudit(req, { action: 'messaging.balance_sent', resource_type: 'customer', resource_id: id, metadata: { status: r.status } });
  res.status(201).json({ success: true, data: r });
};

/* POST /api/messaging/send-bill { invoice_id, phone? } */
export const sendBillHandler = async (req, res) => {
  const id = Number(req.body?.invoice_id);
  if (!id) return bad(res, 'Choose an invoice');
  const values = [id, req.tenant.businessId];
  const own = (await pool.query(`SELECT 1 FROM invoices WHERE invoice_id = $1 AND business_id = $2${branchFilter(req.tenant, 'branch_id', values)}`, values)).rows.length;
  if (!own) return bad(res, 'Invoice not found', 404);
  const r = await sendBill(pool, { businessId: req.tenant.businessId, invoiceId: id, phone: req.body?.phone || null, createdBy: req.auth.userId });
  if (r.problem) return bad(res, r.problem, r.code);
  if (r.skipped === 'OFF') return bad(res, 'Turn messaging on first (Messaging settings)', 409);
  if (r.skipped === 'TRIAL_LIMIT') return bad(res, 'Your free trial includes a limited number of WhatsApp messages and they are used up. Upgrade to keep sending.', 402);
  if (r.skipped === 'MARKETING_OFF') return bad(res, 'Offers and reminders are switched off in Messaging settings.', 409);
  if (r.skipped === 'NO_CREDIT') return bad(res, 'Your WhatsApp credit has run out. Ask FlowXP to top it up.', 402);
  if (r.skipped === 'NO_PHONE') return bad(res, 'Enter a valid 10-digit mobile number');
  recordAudit(req, { action: 'messaging.bill_sent', resource_type: 'invoice', resource_id: id, metadata: { status: r.status } });
  res.status(201).json({ success: true, data: r });
};

/* POST /api/messaging/campaigns/preview { segment, days? } */
export const preview = async (req, res) => {
  const a = await audience(pool, req.tenant.businessId, req.body || {});
  if (a.error) return bad(res, a.error);
  res.json({ success: true, data: { count: Math.min(a.customers.length, 1000), capped: a.customers.length > 1000, sample: a.customers.slice(0, 5).map((c) => c.name) } });
};

/* POST /api/messaging/campaigns { segment, days?, text } — an offer to that audience; one campaign per hour */
export const campaign = async (req, res) => {
  const text = String(req.body?.text ?? '').trim();
  if (text.length < 5 || text.length > 300) return bad(res, 'Write the offer in 5 to 300 characters');
  if (/https?:\/\//i.test(text) && !req.body?.allow_links) return bad(res, 'Links in offers are often blocked by WhatsApp; leave the link out or confirm you want it');
  const settings = await getSettings(pool, req.tenant.businessId);
  if (settings.channel === 'OFF') return bad(res, 'Turn messaging on first (Messaging settings)', 409);

  const recent = (await pool.query(`SELECT 1 FROM messages WHERE business_id = $1 AND kind = 'OFFER' AND created_at > CURRENT_TIMESTAMP - INTERVAL '1 hour' LIMIT 1`, [req.tenant.businessId])).rows.length;
  if (recent) return bad(res, 'An offer was sent in the last hour. Wait before sending another so customers are not flooded.', 429);

  const a = await audience(pool, req.tenant.businessId, req.body || {});
  if (a.error) return bad(res, a.error);
  if (!a.customers.length) return bad(res, 'Nobody matches that audience');
  const { batch, recipients } = await startCampaign(pool, { businessId: req.tenant.businessId, customers: a.customers, text, createdBy: req.auth.userId });
  recordAudit(req, { action: 'messaging.campaign_sent', resource_type: 'campaign', resource_id: batch, metadata: { segment: req.body.segment, recipients } });
  res.status(202).json({ success: true, data: { batch, recipients } });
};

/* GET /api/messaging/campaigns/:batch — how a campaign is going */
export const campaignStatus = async (req, res) => {
  const { rows } = await pool.query(`SELECT status, COUNT(*)::int AS n FROM messages WHERE business_id = $1 AND batch = $2 GROUP BY status`, [req.tenant.businessId, req.params.batch]);
  res.json({ success: true, data: Object.fromEntries(rows.map((r) => [r.status.toLowerCase(), r.n])) });
};

/* POST /api/customers/:id/marketing { opt_out } — stop (or resume) offers and reminders to one customer */
export const setOptOut = async (req, res) => {
  const optOut = req.body?.opt_out === true;
  const { rowCount } = await pool.query(`UPDATE customers SET marketing_opt_out = $1 WHERE customer_id = $2 AND business_id = $3`, [optOut, req.params.id, req.tenant.businessId]);
  if (!rowCount) return bad(res, 'Not found', 404);
  recordAudit(req, { action: 'customer.marketing_opt_out', resource_type: 'customer', resource_id: req.params.id, metadata: { opt_out: optOut } });
  res.json({ success: true, data: { customer_id: Number(req.params.id), marketing_opt_out: optOut } });
};

/* GET /api/messaging/wallet: the balance the owner can spend on WhatsApp, and the latest entries */
export const wallet = async (req, res) => {
  const id = req.tenant.businessId;
  const [s, bal, rows] = await Promise.all([walletSettings(id), balanceOf(pool, id), pool.query(`SELECT amount_paise, kind, note, balance_after_paise, created_at FROM wallet_ledger WHERE business_id = $1 ORDER BY entry_id DESC LIMIT 30`, [id])]);
  res.json({ success: true, data: { required: (await gate(pool, id, 'BILL')) !== null, balance_paise: bal, prices_paise: s.prices, entries: rows.rows } });
};
