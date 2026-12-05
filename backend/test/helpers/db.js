/*
 * A throwaway Postgres database per test file. Reads DATABASE_URL (via .env),
 * creates flowxp_test_<random> on the same server, points the app at it, and
 * drops it afterwards. `skip` is a reason string when no Postgres is reachable
 * so the tests can skip instead of failing on a machine without one.
 */
import crypto from 'node:crypto';
import pg from 'pg';
import 'dotenv/config';

export const setupTestDb = async () => {
  const baseUrl = process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/flowxp';
  const dbName = `flowxp_test_${crypto.randomBytes(4).toString('hex')}`;
  const url = new URL(baseUrl);
  url.pathname = `/${dbName}`;

  let admin; let skip = false;
  try {
    admin = new pg.Client({ connectionString: baseUrl });
    await admin.connect();
    await admin.query(`CREATE DATABASE ${dbName}`);
  } catch (error) {
    skip = `no Postgres available (${error.message})`;
    // A client that never connected queues queries forever, so cleanup must not touch it.
    admin?.end().catch(() => {});
    admin = null;
  }

  process.env.DATABASE_URL = url.toString();
  process.env.JWT_SECRET ||= 'test-secret-not-used-for-signing-anything-real';
  // The developer's .env may hold live WhatsApp and mail settings. A test must never send a real message or email, so every test file runs on the
  // quiet drivers: messages are only recorded (SKIPPED) and mail is only logged. A test that needs a "sent" message installs its own test double.
  process.env.MESSAGING_PROVIDER = 'log';
  for (const key of ['WHATSAPP_TOKEN', 'WHATSAPP_PHONE_ID', 'TWILIO_SID', 'TWILIO_TOKEN', 'TWILIO_FROM', 'SMTP_HOST', 'SMTP_USER', 'SMTP_PASS']) process.env[key] = '';

  const { default: pool } = await import('../../src/config/database.js');
  // a test file with a static import that reaches config/database.js opens the pool before this point, on the developer's own database
  if (pool.options.connectionString !== url.toString()) throw new Error('The database pool was opened before the test database was set up. Import that code with await import() after setupTestDb().');
  const cleanup = async () => {
    await pool.end().catch(() => {});
    if (admin) {
      await admin.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`).catch(() => {});
      await admin.end().catch(() => {});
    }
  };
  return { pool, skip, cleanup };
};
