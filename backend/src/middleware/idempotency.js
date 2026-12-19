/*
 * Idempotency for money-moving POSTs.
 *
 * A client sends `Idempotency-Key: <uuid>` once per user action and reuses it on
 * a retry. The first request runs and its response is stored; a retry with the
 * same key gets that stored response back instead of writing a second invoice,
 * payment or order. Without the header the request runs as before, so nothing
 * that doesn't send one breaks.
 *
 * `twin: true` (money entries: payments, expenses, income) also guards against the same entry sent again under another key, or none:
 *   - the same person sending the identical entry within 8 seconds is the same tap: they get the first answer back, nothing is written twice;
 *   - the identical entry again within 3 minutes is probably a mistake, but maybe a second real one: it is refused with POSSIBLE_DUPLICATE until the
 *     client sends `X-Confirm-Duplicate: yes` (the person said "yes, save it again"; a queued entry re-sent later sends it too).
 *
 * ponytail: the key row is marked DONE after the handler's own COMMIT, not
 * inside it. A crash between the two leaves an IN_PROGRESS row, and a retry
 * gets 409 until cleanup rather than a duplicate write — the safe direction.
 * True exactly-once would insert the key inside each handler's transaction.
 */
import crypto from 'node:crypto';
import pool from '../config/database.js';

const defaultScope = (req) => (req.tenant ? `b:${req.tenant.businessId}` : null);

/** The same guard, plus the twin check above, for entries that record money. */
export const idempotentTwin = (scopeOf) => idempotent(scopeOf, { twin: true });

export const idempotent = (scopeOf = defaultScope, { twin = false } = {}) => async (req, res, next) => {
  let key = req.get('Idempotency-Key');
  if (!key && !twin) return next();
  if (key && key.length > 128) return res.status(400).json({ success: false, message: 'Idempotency-Key is too long' });

  const scope = scopeOf(req);
  if (!scope) return next();

  const requestHash = crypto.createHash('sha256')
    .update(`${req.method} ${req.originalUrl} ${JSON.stringify(req.body ?? null)}${twin ? ` u${req.auth?.userId ?? ''}` : ''}`)
    .digest('hex');

  try {
    if (twin && req.get('X-Confirm-Duplicate') !== 'yes') {
      const { rows } = await pool.query(
        `SELECT status, response_status, response_body, created_at > now() - interval '8 seconds' AS same_tap FROM idempotency_keys
          WHERE scope = $1 AND request_hash = $2 AND key <> $3 AND created_at > now() - interval '3 minutes'
            AND (status = 'IN_PROGRESS' OR response_status < 400)
          ORDER BY created_at DESC LIMIT 1`, [scope, requestHash, key ?? '']);
      const before = rows[0];
      if (before?.same_tap && before.status === 'DONE') { res.set('Idempotent-Replay', 'true'); return res.status(before.response_status).json(before.response_body); }
      if (before?.same_tap) return res.status(409).json({ success: false, message: 'This request is already being processed' });
      if (before) return res.status(409).json({ success: false, code: 'POSSIBLE_DUPLICATE', message: 'This exact entry was saved a moment ago. Save it again only if it is a second, different one.' });
    }
    if (!key) key = `auto-${crypto.randomUUID()}`;
    const inserted = await pool.query(
      `INSERT INTO idempotency_keys (scope, key, method, path, request_hash, status)
       VALUES ($1,$2,$3,$4,$5,'IN_PROGRESS') ON CONFLICT (scope, key) DO NOTHING RETURNING key`,
      [scope, key, req.method, req.originalUrl, requestHash]
    );

    if (!inserted.rows.length) {
      const { rows } = await pool.query(
        `SELECT request_hash, status, response_status, response_body FROM idempotency_keys WHERE scope = $1 AND key = $2`,
        [scope, key]
      );
      const existing = rows[0];
      if (!existing) return next(); // expired between the two queries; run it fresh
      if (existing.request_hash !== requestHash) {
        return res.status(422).json({ success: false, message: 'This Idempotency-Key was already used for a different request' });
      }
      if (existing.status === 'IN_PROGRESS') {
        return res.status(409).json({ success: false, message: 'This request is already being processed' });
      }
      res.set('Idempotent-Replay', 'true');
      return res.status(existing.response_status).json(existing.response_body);
    }

    pool.query(`DELETE FROM idempotency_keys WHERE created_at < now() - interval '48 hours'`).catch(() => {});

    const send = res.json.bind(res);
    res.json = (body) => {
      // 5xx: the write may not have happened, so free the key and let the client retry safely.
      const done = res.statusCode >= 500
        ? pool.query(`DELETE FROM idempotency_keys WHERE scope = $1 AND key = $2`, [scope, key])
        : pool.query(
            `UPDATE idempotency_keys SET status = 'DONE', response_status = $3, response_body = $4 WHERE scope = $1 AND key = $2`,
            [scope, key, res.statusCode, JSON.stringify(body ?? null)]
          );
      done.catch((error) => console.error('[idempotency] store failed:', error.message)).finally(() => send(body));
      return res;
    };
    next();
  } catch (error) {
    console.error('[idempotency] check failed:', error.message);
    next(); // never block a sale because the guard failed
  }
};
