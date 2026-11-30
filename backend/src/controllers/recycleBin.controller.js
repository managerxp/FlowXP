/*
 * The recycle bin. A deleted expense or other income is kept whole for 30 days and can be put back exactly as it was.
 * Products are never deleted (old bills point at them): "deleting" one archives it, so the bin lists archived products too and can bring them back.
 */
import pool from '../config/database.js';
import { recordAudit } from '../modules/events.js';
import { toRupees } from '../utils/money.js';
import { branchFilter } from '../utils/scope.js';
import { hasPermission } from '../middleware/auth.js';

export const KEEP_DAYS = 30;
const SOURCES = {
  EXPENSE: { table: 'expenses', id: 'expense_id', permission: 'expenses' },
  OTHER_INCOME: { table: 'other_income', id: 'income_id', permission: 'expenses' }
};
const fail = (res, status, message) => res.status(status).json({ success: false, message });

/** Delete one row of `kind` and keep it in the bin, in one statement. Returns whether a row was there. */
export const binDelete = async (req, kind) => {
  const s = SOURCES[kind];
  const values = [req.tenant.businessId, req.params.id];
  const scope = branchFilter(req.tenant, 'branch_id', values);
  values.push(kind, req.auth.userId);
  const { rowCount } = await pool.query(
    `WITH gone AS (DELETE FROM ${s.table} WHERE business_id = $1 AND ${s.id} = $2${scope} RETURNING *)
     INSERT INTO recycle_bin (business_id, branch_id, kind, label, amount_paise, data, deleted_by)
     SELECT business_id, branch_id, $${values.length - 1}, left(category, 120), amount_paise, to_jsonb(gone), $${values.length} FROM gone`, values);
  return rowCount > 0;
};

const may = (req, permission) => hasPermission(req.tenant, permission);

export const list = async (req, res) => {
  await pool.query(`DELETE FROM recycle_bin WHERE business_id = $1 AND deleted_at < CURRENT_TIMESTAMP - make_interval(days => $2)`, [req.tenant.businessId, KEEP_DAYS]);
  const rows = [];
  if (may(req, 'expenses')) {
    const values = [req.tenant.businessId, KEEP_DAYS];
    const found = await pool.query(
      `SELECT b.bin_id, b.kind, b.label, b.amount_paise, b.deleted_at, u.name AS by_name,
              GREATEST(0, $2 - EXTRACT(DAY FROM CURRENT_TIMESTAMP - b.deleted_at))::int AS days_left
       FROM recycle_bin b LEFT JOIN users u ON u.user_id = b.deleted_by
       WHERE b.business_id = $1${branchFilter(req.tenant, 'b.branch_id', values)} ORDER BY b.deleted_at DESC LIMIT 200`, values);
    rows.push(...found.rows.map((r) => ({ id: r.bin_id, kind: r.kind, label: r.label, amount: toRupees(r.amount_paise), deleted_at: r.deleted_at, deleted_by: r.by_name, days_left: r.days_left })));
  }
  if (may(req, 'products')) {
    const found = await pool.query(
      `SELECT product_id, name, updated_at FROM products WHERE business_id = $1 AND status = 'ARCHIVED' ORDER BY updated_at DESC LIMIT 100`, [req.tenant.businessId]);
    rows.push(...found.rows.map((r) => ({ id: r.product_id, kind: 'PRODUCT', label: r.name, amount: null, deleted_at: r.updated_at, deleted_by: null, days_left: null })));
  }
  rows.sort((a, b) => new Date(b.deleted_at) - new Date(a.deleted_at));
  res.json({ success: true, data: { keep_days: KEEP_DAYS, rows } });
};

const binRow = async (req) => {
  const values = [req.tenant.businessId, Number(req.params.id) || 0];
  return (await pool.query(`SELECT * FROM recycle_bin WHERE business_id = $1 AND bin_id = $2${branchFilter(req.tenant, 'branch_id', values)}`, values)).rows[0];
};

export const restore = async (req, res) => {
  if (!may(req, 'expenses')) return fail(res, 403, 'You do not have access to this.');
  const row = await binRow(req);
  if (!row) return fail(res, 404, 'Not found');
  const s = SOURCES[row.kind];
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const gone = await client.query(`DELETE FROM recycle_bin WHERE bin_id = $1`, [row.bin_id]);
    if (gone.rowCount) await client.query(`INSERT INTO ${s.table} SELECT * FROM jsonb_populate_record(NULL::${s.table}, $1::jsonb)`, [JSON.stringify(row.data)]);
    await client.query('COMMIT');
    if (!gone.rowCount) return fail(res, 404, 'Not found');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    if (error.code === '23503') return fail(res, 409, 'This cannot be put back: something it belonged to has been removed since.');
    throw error;
  } finally { client.release(); }
  recordAudit(req, { action: 'recycle.restored', resource_type: row.kind.toLowerCase(), resource_id: row.data[s.id] });
  res.json({ success: true });
};

export const destroy = async (req, res) => {
  if (!may(req, 'expenses')) return fail(res, 403, 'You do not have access to this.');
  const row = await binRow(req);
  if (!row) return fail(res, 404, 'Not found');
  await pool.query(`DELETE FROM recycle_bin WHERE bin_id = $1`, [row.bin_id]);
  recordAudit(req, { action: 'recycle.removed', resource_type: row.kind.toLowerCase(), resource_id: row.bin_id });
  res.json({ success: true });
};

export const restoreProduct = async (req, res) => {
  if (!may(req, 'products')) return fail(res, 403, 'You do not have access to this.');
  try {
    const { rowCount } = await pool.query(
      `UPDATE products SET status = 'ACTIVE', updated_at = CURRENT_TIMESTAMP WHERE business_id = $1 AND product_id = $2 AND status = 'ARCHIVED'`, [req.tenant.businessId, Number(req.params.id) || 0]);
    if (!rowCount) return fail(res, 404, 'Not found');
  } catch (error) {
    if (error.code === '23505') return fail(res, 409, 'Another product now uses its barcode or SKU. Change that one first.');
    throw error;
  }
  recordAudit(req, { action: 'product.restored', resource_type: 'product', resource_id: req.params.id });
  res.json({ success: true });
};
