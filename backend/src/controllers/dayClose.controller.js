/*
 * End of Day, per outlet. Nothing new is recorded at the till: what should be in the drawer is worked out from the cash payments, refunds,
 * expenses, supplier payments, other income and drawer moves made since the last closing, on top of what was counted then.
 * "Cash in" and "Cash out" are money transfers on the Cash account (the same rows Cash & bank reads), tagged with the outlet.
 *
 *   GET  /day-close            the figures since the last closing, and the last closings
 *   POST /day-close            { counted, note? }                      close the day
 *   POST /day-close/cash       { direction: 'IN'|'OUT', amount, note }  money put in or taken out of the drawer
 *   GET  /day-close/overdue    the trading day left open, or null
 *   PUT  /day-close/settings   { reminder_on, reminder_time, day_ends_at }   (needs the settings permission)
 * The sums, the reminder and the saved daily reports are in modules/dayEnd.js.
 */
import pool from '../config/database.js';
import { celebrate } from '../modules/cheer.js';
import { recordAudit } from '../modules/events.js';
import { loadAccounts } from '../modules/moneyAccounts.js';
import { toPaise, toRupees } from '../utils/money.js';
import { cleanSettings, figures, lastClose, loadSettings, overdueSince, savedDays, tradingNow, windowOf } from '../modules/dayEnd.js';
import { hasPermission } from '../middleware/auth.js';
import { businessToday } from '../utils/dates.js';

const fail = (res, status, message) => res.status(status).json({ success: false, message });

/* Where this period starts: the last closing, or the start of the trading day for an outlet that has never closed. Kept as text so no microsecond is lost. */
const periodOf = async (db, businessId, branchId) => {
  const last = await lastClose(db, businessId, branchId);
  const { day_ends_at: hour } = await loadSettings(db, businessId);
  const { date } = await tradingNow(db, businessId, hour);
  const today = (await windowOf(db, businessId, date, hour)).since;
  const upto = (await db.query(`SELECT CURRENT_TIMESTAMP::text AS now`)).rows[0].now;
  return { last, since: last ? last.at : today, upto };
};

const asClose = (r) => ({
  close_id: r.close_id, closed_at: r.closed_at, opening: toRupees(r.opening_paise), expected: toRupees(r.expected_paise), counted: toRupees(r.counted_paise),
  difference: toRupees(Number(r.counted_paise) - Number(r.expected_paise)), net_sales: toRupees(r.net_sales_paise), bills: r.bills, note: r.note, closed_by: r.closed_by_name ?? null
});

const asDay = (r) => ({
  date: r.date, bills: r.bills, counted: r.counted, net_sales: toRupees(r.net_sales_paise), cash_sales: toRupees(r.cash_sales_paise), cash_other_in: toRupees(r.cash_other_in_paise),
  cash_out: toRupees(r.cash_out_paise), pay_later: toRupees(r.pay_later_paise), methods: r.methods.map((m) => ({ method: m.method, bills: m.bills, amount: toRupees(m.paise) }))
});

/** Just the warning, for the screens that only need that. */
export const overdue = async (req, res) => res.json({ success: true, data: { overdue_since: await overdueSince(pool, req.tenant.businessId, req.tenant.branchId) } });

export const saveSettings = async (req, res) => {
  const { businessId } = req.tenant;
  const { settings, problem } = cleanSettings(req.body, await loadSettings(pool, businessId));
  if (problem) return fail(res, 400, problem);
  await pool.query(`UPDATE businesses SET day_end_settings = $2 WHERE business_id = $1`, [businessId, JSON.stringify(settings)]);
  recordAudit(req, { action: 'day.settings_changed', resource_type: 'business', resource_id: businessId, metadata: settings });
  res.json({ success: true, data: settings });
};

export const current = async (req, res) => {
  const { businessId, branchId } = req.tenant;
  const period = await periodOf(pool, businessId, branchId);
  const f = await figures(pool, businessId, branchId, period);
  const history = (await pool.query(
    `SELECT d.*, u.name AS closed_by_name FROM day_closes d LEFT JOIN users u ON u.user_id = d.closed_by
     WHERE d.business_id = $1 AND d.branch_id = $2 ORDER BY d.close_id DESC LIMIT 14`, [businessId, branchId])).rows;
  res.json({
    success: true,
    data: {
      today: await businessToday(businessId), last_closed_at: period.last?.closed_at ?? null,
      net_sales: toRupees(f.paise.net_sales), bills: f.bills, items: f.items,
      opening: toRupees(f.paise.opening), cash_sales: toRupees(f.paise.cash_sales), cash_other_in: toRupees(f.paise.cash_other_in),
      cash_out: toRupees(f.paise.cash_out), expected: toRupees(f.paise.expected),
      methods: f.methods.map((m) => ({ method: m.method, bills: m.bills, amount: toRupees(m.paise) })),
      pay_later: { bills: f.due_bills, amount: toRupees(f.due) }, dues_open: toRupees(f.dues),
      history: history.map(asClose),
      settings: await loadSettings(pool, businessId), can_set: hasPermission(req.tenant, 'settings'), overdue_since: await overdueSince(pool, businessId, branchId),
      days: (await savedDays(pool, businessId, branchId)).map(asDay)
    }
  });
};

export const close = async (req, res) => {
  const { businessId, branchId } = req.tenant;
  const raw = req.body?.counted;
  let counted;
  try { counted = toPaise(raw); } catch { counted = -1; }
  if (raw === '' || raw == null || counted < 0) return fail(res, 400, 'Enter the cash you counted');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock($1, $2)', [businessId, branchId]);   // two people closing at once: one after the other
    const period = await periodOf(client, businessId, branchId);
    const f = await figures(client, businessId, branchId, period);
    const p = f.paise;
    const { rows } = await client.query(
      `INSERT INTO day_closes (business_id, branch_id, closed_at, opening_paise, cash_in_paise, cash_out_paise, expected_paise, counted_paise, net_sales_paise, bills, note, closed_by)
       VALUES ($1,$2,$3::timestamptz,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
      [businessId, branchId, period.upto, p.opening, p.cash_in, p.cash_out, p.expected, counted, p.net_sales, f.bills, String(req.body.note || '').trim().slice(0, 200) || null, req.auth.userId]);
    await client.query('COMMIT');
    recordAudit(req, { action: 'day.closed', resource_type: 'day_close', resource_id: rows[0].close_id, metadata: { expected: toRupees(p.expected), counted: toRupees(counted) } });
    celebrate(pool, businessId, branchId, rows[0]);   // a cheer for a good moment; never waits, never fails the closing
    res.status(201).json({ success: true, data: asClose(rows[0]) });
  } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; } finally { client.release(); }
};

export const moveCash = async (req, res) => {
  const { businessId, branchId } = req.tenant;
  const direction = String(req.body?.direction || '').toUpperCase();
  if (!['IN', 'OUT'].includes(direction)) return fail(res, 400, 'Choose cash in or cash out');
  let paise;
  try { paise = toPaise(req.body.amount); } catch { paise = 0; }
  if (!(paise > 0)) return fail(res, 400, 'Enter an amount');
  const note = String(req.body.note || '').trim().slice(0, 200);
  if (!note) return fail(res, 400, 'Say what it was for');
  const { accounts, map } = await loadAccounts(pool, businessId);
  const cashId = Number(map.CASH ?? accounts.find((a) => a.kind === 'CASH')?.account_id ?? 0);
  if (!cashId) return fail(res, 400, 'Add a cash account first, on the website under Cash and bank');
  const { rows } = await pool.query(
    `INSERT INTO money_transfers (business_id, branch_id, kind, from_account_id, to_account_id, amount_paise, transfer_date, note, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING transfer_id`,
    [businessId, branchId, direction === 'IN' ? 'CAPITAL_IN' : 'DRAWINGS', direction === 'IN' ? null : cashId, direction === 'IN' ? cashId : null, paise, await businessToday(businessId), note, req.auth.userId]);
  recordAudit(req, { action: direction === 'IN' ? 'drawer.cash_in' : 'drawer.cash_out', resource_type: 'money_transfer', resource_id: rows[0].transfer_id, metadata: { amount: toRupees(paise) } });
  res.status(201).json({ success: true, data: { transfer_id: rows[0].transfer_id } });
};
