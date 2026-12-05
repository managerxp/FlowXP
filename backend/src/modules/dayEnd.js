/*
 * The trading day. Three things sit on top of End of Day (dayClose.controller.js), and none of them closes the cash by itself: only a person who has
 * counted the drawer can do that.
 *   1. a reminder at the time the owner picks, to whoever bills, when the day has sales or cash movements that no closing covers
 *   2. "not closed since ..." for a trading day that ended without a closing (the phone shows it with a button to close)
 *   3. a saved report of every trading day, closed or not
 * A trading day D runs from D at day_ends_at o'clock to the next day at the same hour, on the business's own clock (midnight unless changed).
 */
import pool from '../config/database.js';
import { loadAccounts } from './moneyAccounts.js';
import { notify } from './notifications.js';
import { effectiveFeatureFlags, hasPlanFeature } from './planFeatures.js';
import { addDaysISO } from '../utils/dates.js';
import { reminderLine } from './cheer.js';

export const DEFAULTS = { reminder_on: false, reminder_time: '22:30', day_ends_at: 0, playful: true };
export const settingsOf = (stored) => ({ ...DEFAULTS, ...(stored || {}) });

/** What the owner sent, checked. Returns { settings } or { problem }. */
export const cleanSettings = (body, old) => {
  const s = settingsOf(old);
  if (body?.reminder_on !== undefined) s.reminder_on = body.reminder_on === true;
  if (body?.reminder_time !== undefined) s.reminder_time = String(body.reminder_time);
  if (body?.day_ends_at !== undefined) s.day_ends_at = Number(body.day_ends_at);
  if (body?.playful !== undefined) s.playful = body.playful === true;
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(s.reminder_time)) return { problem: 'Choose the reminder time' };
  if (!Number.isInteger(s.day_ends_at) || s.day_ends_at < 0 || s.day_ends_at > 6) return { problem: 'A day can end between midnight and 6 am' };
  return { settings: { reminder_on: s.reminder_on, reminder_time: s.reminder_time, day_ends_at: s.day_ends_at, playful: s.playful !== false } };
};

export const loadSettings = async (db, businessId) => settingsOf((await db.query(`SELECT day_end_settings FROM businesses WHERE business_id = $1`, [businessId])).rows[0]?.day_end_settings);

/** Minutes since this trading day began, for a clock time given as minutes since midnight. */
const intoDay = (minutes, hour) => (minutes - hour * 60 + 1440) % 1440;
/** Has today's reminder time come? Pure. */
export const reminderDue = (settings, minutesNow) => {
  const [h, m] = settings.reminder_time.split(':').map(Number);
  return settings.reminder_on && intoDay(minutesNow, settings.day_ends_at) >= intoDay(h * 60 + m, settings.day_ends_at);
};

const TZ = `COALESCE((SELECT timezone FROM businesses WHERE business_id = $1), 'Asia/Kolkata')`;

/** The trading day it is now, and the clock (minutes since midnight). */
export const tradingNow = async (db, businessId, hour) => (await db.query(
  `SELECT to_char(n - make_interval(hours => $2::int), 'YYYY-MM-DD') AS date, (EXTRACT(HOUR FROM n) * 60 + EXTRACT(MINUTE FROM n))::int AS minutes
   FROM (SELECT CURRENT_TIMESTAMP AT TIME ZONE ${TZ} AS n) t`, [businessId, hour])).rows[0];

/* The edges of a trading day as text, each a microsecond early, because figures() counts after `since` up to and including `upto`. */
export const windowOf = async (db, businessId, date, hour) => (await db.query(
  `SELECT (s - interval '1 microsecond')::text AS since, (s + interval '1 day' - interval '1 microsecond')::text AS upto, (s + interval '1 day')::text AS ends
   FROM (SELECT ($2::date + make_interval(hours => $3::int)) AT TIME ZONE ${TZ} AS s) t`, [businessId, date, hour])).rows[0];

export const lastClose = async (db, businessId, branchId) => (await db.query(
  `SELECT closed_at::text AS at, closed_at, counted_paise FROM day_closes WHERE business_id = $1 AND branch_id = $2 ORDER BY close_id DESC LIMIT 1`, [businessId, branchId])).rows[0] || null;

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


/* The first and last bill or money movement at an outlet in a stretch of time (both null when there was none). `after` and `upto` are timestamps as text. */
export const activity = async (db, businessId, branchId, after, upto, hour = 0) => {
  const win = `x.business_id = $1 AND x.created_at > $3::timestamptz AND x.created_at <= $4::timestamptz`;
  const mine = `(x.branch_id = $2 OR (x.branch_id IS NULL AND (SELECT COUNT(*) FROM branches WHERE business_id = $1) = 1))`;
  return (await db.query(
    `SELECT MIN(at)::text AS first, MAX(at)::text AS last, to_char(MIN(at) AT TIME ZONE ${TZ} - make_interval(hours => $5::int), 'YYYY-MM-DD') AS first_date
     FROM (
       SELECT x.created_at AS at FROM invoices x WHERE ${win} AND ${mine} AND x.status = 'ISSUED'
       UNION ALL SELECT x.created_at FROM payments x WHERE ${win} AND ${mine}
       UNION ALL SELECT x.created_at FROM expenses x WHERE ${win} AND ${mine}
       UNION ALL SELECT x.created_at FROM other_income x WHERE ${win} AND ${mine}
       UNION ALL SELECT x.created_at FROM money_transfers x WHERE ${win} AND ${mine} AND x.voided_at IS NULL
     ) t`, [businessId, branchId, after, upto, hour])).rows[0];
};

/**
 * The first trading day that ended with something no closing covers, or null. Only for a business that uses End of Day (it has closed before, or has
 * the reminder on), so a shop that never closes is not nagged. An outlet that has never closed is looked at for yesterday only.
 */
export const overdueSince = async (db, businessId, branchId) => {
  const settings = await loadSettings(db, businessId);
  const last = await lastClose(db, businessId, branchId);
  if (!last && !settings.reminder_on) return null;
  const { date } = await tradingNow(db, businessId, settings.day_ends_at);
  const today = await windowOf(db, businessId, date, settings.day_ends_at);
  const after = last ? last.at : (await windowOf(db, businessId, addDaysISO(date, -1), settings.day_ends_at)).since;
  return (await activity(db, businessId, branchId, after, today.since, settings.day_ends_at)).first_date;
};

export const KEEP_BACK_DAYS = 7;   // a server that was off for a few days still saves the days it missed

/** Save a report for every trading day that has ended and has none yet. Returns how many rows were added. Quiet days are saved too, so they are worked out once. */
export const saveSummaries = async (db, businessId) => {
  const { day_ends_at: hour } = await loadSettings(db, businessId);
  const { date } = await tradingNow(db, businessId, hour);
  const missing = (await db.query(
    `SELECT b.branch_id, to_char(d, 'YYYY-MM-DD') AS date
     FROM branches b CROSS JOIN generate_series($2::date - $3::int, $2::date - 1, interval '1 day') d
     WHERE b.business_id = $1 AND b.status = 'ACTIVE' AND d::date >= (SELECT created_at::date FROM businesses WHERE business_id = $1)
       AND NOT EXISTS (SELECT 1 FROM day_summaries s WHERE s.branch_id = b.branch_id AND s.business_date = d::date)
     ORDER BY d, b.branch_id`, [businessId, date, KEEP_BACK_DAYS])).rows;
  let saved = 0;
  for (const m of missing) {
    const w = await windowOf(db, businessId, m.date, hour);
    const seen = await activity(db, businessId, m.branch_id, w.since, w.upto, hour);
    const f = seen.last ? await figures(db, businessId, m.branch_id, { last: null, since: w.since, upto: w.upto }) : null;
    saved += (await db.query(
      `INSERT INTO day_summaries (business_id, branch_id, business_date, ends_at, last_activity_at, bills, net_sales_paise, cash_sales_paise, cash_other_in_paise, cash_out_paise, pay_later_paise, methods)
       VALUES ($1,$2,$3,$4::timestamptz,$5::timestamptz,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT (branch_id, business_date) DO NOTHING`,
      [businessId, m.branch_id, m.date, w.ends, seen.last, f?.bills ?? 0, f?.paise.net_sales ?? 0, f?.paise.cash_sales ?? 0, f?.paise.cash_other_in ?? 0, f?.paise.cash_out ?? 0, f?.due ?? 0, JSON.stringify(f?.methods ?? [])])).rowCount;
  }
  return saved;
};

/**
 * The saved days that had something in them, newest first. The cash counts as counted when a closing was made after the day's last entry and no later
 * than 12 hours after the day ended (counting the next morning before the rush still counts).
 */
export const savedDays = async (db, businessId, branchId, limit = 14) => (await db.query(
  `SELECT to_char(s.business_date, 'YYYY-MM-DD') AS date, s.bills, s.net_sales_paise, s.cash_sales_paise, s.cash_other_in_paise, s.cash_out_paise, s.pay_later_paise, s.methods,
          EXISTS (SELECT 1 FROM day_closes c WHERE c.branch_id = s.branch_id AND c.closed_at >= s.last_activity_at AND c.closed_at < s.ends_at + interval '12 hours') AS counted
   FROM day_summaries s WHERE s.business_id = $1 AND s.branch_id = $2 AND s.last_activity_at IS NOT NULL ORDER BY s.business_date DESC LIMIT $3`,
  [businessId, branchId, limit])).rows;

/** Tell whoever bills at each outlet that its day is still open. Once per outlet per day. Returns how many people were told. */
export const sendReminders = async (db, businessId, settings, now) => {
  if (!reminderDue(settings, now.minutes)) return 0;
  const today = await windowOf(db, businessId, now.date, settings.day_ends_at);
  const upto = (await db.query(`SELECT CURRENT_TIMESTAMP::text AS t`)).rows[0].t;
  const outlets = (await db.query(`SELECT branch_id, name FROM branches WHERE business_id = $1 AND status = 'ACTIVE' ORDER BY branch_id`, [businessId])).rows;
  let told = 0;
  for (const outlet of outlets) {
    const last = await lastClose(db, businessId, outlet.branch_id);
    // only what today has that no closing covers: nothing sold since the closing means nothing to remind about
    const after = last && (await db.query(`SELECT $1::timestamptz > $2::timestamptz AS later`, [last.at, today.since])).rows[0].later ? last.at : today.since;
    if (!(await activity(db, businessId, outlet.branch_id, after, upto)).first) continue;
    // once per outlet per 20 hours, kept here because a person with the inbox switched off has no inbox row to stop a repeat
    const first = (await db.query(
      `INSERT INTO scan_state (business_id, scan, last_run_at) VALUES ($1,$2,CURRENT_TIMESTAMP)
       ON CONFLICT (business_id, scan) DO UPDATE SET last_run_at = CURRENT_TIMESTAMP WHERE scan_state.last_run_at <= CURRENT_TIMESTAMP - interval '20 hours'
       RETURNING business_id`, [businessId, `dayrem:${outlet.branch_id}`])).rowCount > 0;
    if (!first) continue;
    const line = reminderLine({ outlet: outlet.name, date: now.date, playful: settings.playful !== false });
    told += await notify(businessId, {
      category: 'dayclose', type: 'day_not_closed', severity: 'warning', title: line.title,
      body: line.body, branchId: outlet.branch_id, route: '/day-close', dedupeKey: `dayclose:${outlet.branch_id}:${now.date}`
    }, db);
  }
  return told;
};

const hasEndOfDay = async (db, businessId) => {
  const b = (await db.query(
    `SELECT b.business_type, b.workshop_mode, b.subscription_status, COALESCE(pv.feature_flags, p.feature_flags, '{}'::jsonb) AS plan_flags, btf.feature_flags AS type_flags,
            COALESCE((SELECT jsonb_object_agg(feature_key, enabled) FROM business_feature_overrides o WHERE o.business_id = b.business_id AND (o.expires_at IS NULL OR o.expires_at > now())), '{}'::jsonb) AS overrides
       FROM businesses b LEFT JOIN plans p ON p.plan_code = b.plan_code LEFT JOIN plan_versions pv ON pv.plan_version_id = b.plan_version_id
       LEFT JOIN business_type_features btf ON btf.business_type = b.business_type AND btf.plan_code = b.plan_code
      WHERE b.business_id = $1`, [businessId])).rows[0];
  if (!b || !['TRIAL', 'ACTIVE'].includes(b.subscription_status)) return false;
  return hasPlanFeature({ planFeatures: effectiveFeatureFlags([b.plan_flags, b.type_flags], b.overrides, b.business_type, b.workshop_mode) }, 'day_close');
};

/** The background check for one business (modules/scans.js). */
export const scanDayEnd = async (businessId, db = pool) => {
  if (!(await hasEndOfDay(db, businessId))) return;
  await saveSummaries(db, businessId);
  const settings = await loadSettings(db, businessId);
  await sendReminders(db, businessId, settings, await tradingNow(db, businessId, settings.day_ends_at));
};
