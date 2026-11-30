/*
 * End of Day, per outlet. Nothing new is recorded at the till: what should be in the drawer is worked out from the cash payments, refunds,
 * expenses, supplier payments, other income and drawer moves made since the last closing, on top of what was counted then.
 * "Cash in" and "Cash out" are money transfers on the Cash account (the same rows Cash & bank reads), tagged with the outlet.
 *
 *   GET  /day-close            the figures since the last closing, and the last closings
 *   POST /day-close            { counted, note? }                      close the day
 *   POST /day-close/cash       { direction: 'IN'|'OUT', amount, note }  money put in or taken out of the drawer
 */
import pool from '../config/database.js';
import { recordAudit } from '../modules/events.js';
import { loadAccounts } from '../modules/moneyAccounts.js';
import { toPaise, toRupees } from '../utils/money.js';
import { businessToday } from '../utils/dates.js';

const fail = (res, status, message) => res.status(status).json({ success: false, message });

const lastClose = async (db, businessId, branchId) => (await db.query(
  `SELECT closed_at::text AS at, closed_at, counted_paise FROM day_closes WHERE business_id = $1 AND branch_id = $2 ORDER BY close_id DESC LIMIT 1`, [businessId, branchId])).rows[0] || null;

/* Where this period starts: the last closing, or the start of today for an outlet that has never closed. Kept as text so no microsecond is lost. */
const periodOf = async (db, businessId, branchId) => {
  const last = await lastClose(db, businessId, branchId);
  const now = (await db.query(
    `SELECT CURRENT_TIMESTAMP::text AS now,
            (((CURRENT_TIMESTAMP AT TIME ZONE COALESCE(timezone, 'Asia/Kolkata'))::date::timestamp AT TIME ZONE COALESCE(timezone, 'Asia/Kolkata')) - interval '1 microsecond')::text AS today
     FROM businesses WHERE business_id = $1`, [businessId])).rows[0];
  return { last, since: last ? last.at : now.today, upto: now.now };
};

export const figures = async (db, businessId, branchId, { last, since, upto }) => {
  const { accounts, map } = await loadAccounts(db, businessId);
  const cashId = Number(map.CASH ?? accounts.find((a) => a.kind === 'CASH')?.account_id ?? 0);
  // a row with no outlet belongs to the drawer only when the business has just one
  const single = Number((await db.query(`SELECT COUNT(*) AS n FROM branches WHERE business_id = $1`, [businessId])).rows[0].n) === 1;
  const args = [businessId, branchId, since, upto, single];
  const mine = (c) => `(${c}.branch_id = $2 OR (${c}.branch_id IS NULL AND $5))`;
  const win = (c) => `${c}.business_id = $1 AND ${c}.created_at > $3::timestamptz AND ${c}.created_at <= $4::timestamptz`;

  const cash = (await db.query(
    `SELECT COALESCE(SUM(amount_paise) FILTER (WHERE k = 'sales'), 0)::bigint AS sales, COALESCE(SUM(amount_paise) FILTER (WHERE k = 'in'), 0)::bigint AS other_in,
            COALESCE(SUM(amount_paise) FILTER (WHERE k = 'out'), 0)::bigint AS out
     FROM (
       SELECT CASE WHEN x.po_id IS NOT NULL OR x.supplier_id IS NOT NULL THEN 'out' WHEN x.invoice_id IS NOT NULL THEN 'sales' ELSE 'in' END AS k, x.amount_paise
       FROM payments x WHERE ${win('x')} AND ${mine('x')} AND upper(x.payment_method) = 'CASH'
       UNION ALL SELECT 'out', x.amount_paise FROM expenses x WHERE ${win('x')} AND ${mine('x')} AND upper(COALESCE(x.payment_method, 'CASH')) = 'CASH'
       UNION ALL SELECT 'in', x.amount_paise FROM other_income x WHERE ${win('x')} AND ${mine('x')} AND upper(COALESCE(x.payment_method, 'CASH')) = 'CASH'
       UNION ALL SELECT 'out', x.amount_paise FROM refunds x JOIN invoices i ON i.invoice_id = x.invoice_id WHERE ${win('x')} AND ${mine('i')} AND upper(COALESCE(x.method, 'CASH')) = 'CASH'
       UNION ALL SELECT 'in', x.amount_paise FROM money_transfers x WHERE ${win('x')} AND ${mine('x')} AND x.voided_at IS NULL AND x.to_account_id = $6
       UNION ALL SELECT 'out', x.amount_paise + x.interest_paise FROM money_transfers x WHERE ${win('x')} AND ${mine('x')} AND x.voided_at IS NULL AND x.from_account_id = $6
     ) t`, [...args, cashId])).rows[0];

  const sales = (await db.query(
    `SELECT COUNT(*)::int AS bills, COALESCE(SUM(x.total_paise - x.refunded_paise), 0)::bigint AS net, COALESCE(SUM(x.balance_due_paise), 0)::bigint AS due,
            COUNT(*) FILTER (WHERE x.balance_due_paise > 0)::int AS due_bills,
            COALESCE(SUM((SELECT COUNT(*) FROM invoice_items ii WHERE ii.invoice_id = x.invoice_id)), 0)::int AS items
     FROM invoices x WHERE ${win('x')} AND ${mine('x')} AND x.status = 'ISSUED'`, args)).rows[0];
  const methods = (await db.query(
    `SELECT upper(x.payment_method) AS method, COUNT(DISTINCT x.invoice_id)::int AS bills, SUM(x.amount_paise)::bigint AS paise
     FROM payments x WHERE ${win('x')} AND ${mine('x')} AND x.invoice_id IS NOT NULL GROUP BY 1 ORDER BY 3 DESC, 1`, args)).rows;
  const dues = Number((await db.query(
    `SELECT COALESCE(SUM(balance_due_paise), 0)::bigint AS p FROM invoices WHERE business_id = $1 AND branch_id = $2 AND status = 'ISSUED'`, [businessId, branchId])).rows[0].p);

  const opening = last ? Number(last.counted_paise) : 0;
  const inP = Number(cash.sales) + Number(cash.other_in);
  return {
    cashId,
    paise: { opening, cash_sales: Number(cash.sales), cash_other_in: Number(cash.other_in), cash_out: Number(cash.out), cash_in: inP, expected: opening + inP - Number(cash.out), net_sales: Number(sales.net) },
    bills: sales.bills, items: sales.items, due: Number(sales.due), due_bills: sales.due_bills, methods, dues
  };
};

const asClose = (r) => ({
  close_id: r.close_id, closed_at: r.closed_at, opening: toRupees(r.opening_paise), expected: toRupees(r.expected_paise), counted: toRupees(r.counted_paise),
  difference: toRupees(Number(r.counted_paise) - Number(r.expected_paise)), net_sales: toRupees(r.net_sales_paise), bills: r.bills, note: r.note, closed_by: r.closed_by_name ?? null
});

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
      history: history.map(asClose)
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
