/*
 * A sale the phone took with no signal arrives later with X-Offline-Sale: 1, X-Sale-Date and (when the phone numbered it) X-Offline-Number, under the phone's own Idempotency-Key.
 * This is the small piece every till that is not the ordinary one shares: the options that go to the billing engine, and the answer when the same sale arrives twice.
 */
import pool from '../config/database.js';
import { businessToday } from '../utils/dates.js';

const header = (req, name) => req.get?.(name) || req.headers?.[name.toLowerCase()] || null;
export const isOfflineSale = (req) => header(req, 'X-Offline-Sale') === '1';

/* The phone's day is believed within the last 7 days (and not later than tomorrow, for a clock a little ahead); anything else is a wrong clock and the sale is dated today. */
const believedDay = async (businessId, day) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day ?? ''))) return undefined;
  const age = (Date.parse(await businessToday(businessId)) - Date.parse(day)) / 86400000;
  return age >= -1 && age <= 7 ? day : undefined;
};

/** What the billing engine is given for an offline sale ({} for an ordinary one): the phone's day, number and key, and no refusal for stock (the goods have gone). */
export const offlineOptions = async (req) => {
  if (!isOfflineSale(req)) return {};
  const printed = header(req, 'X-Offline-Number');
  return {
    invoiceDate: await believedDay(req.tenant.businessId, header(req, 'X-Sale-Date')),
    clientKey: header(req, 'Idempotency-Key') || undefined,
    offlineNumber: printed && /^[A-Z0-9-]{4,16}$/.test(printed) ? printed : undefined,
    allowNegativeStock: true
  };
};

/** The bill already made under this request's key (a phone offline for days sends it again after the 48-hour duplicate guard has forgotten it), shaped like a sale's answer. */
export const earlierSale = async (req) => {
  const key = header(req, 'Idempotency-Key');
  if (!key) return null;
  const row = (await pool.query(`SELECT invoice_id, invoice_number, total_paise, balance_due_paise FROM invoices WHERE business_id = $1 AND client_key = $2`, [req.tenant.businessId, key])).rows[0];
  if (!row) return null;
  return { invoice_id: row.invoice_id, invoice_number: row.invoice_number, total: Number(row.total_paise) / 100, still_owed: Number(row.balance_due_paise) / 100, invoice: { invoice_id: row.invoice_id, invoice_number: row.invoice_number } };
};

/** True for the error a second arrival of the same key raises. */
export const isSameSale = (error) => error?.code === '23505' && String(error.constraint) === 'uq_invoices_client_key';
