/*
 * Day end: the closing-time reminder, the warning about a day left open, and a saved report of every day. Only additions: no existing row is changed.
 *  - businesses.day_end_settings: { reminder_on, reminder_time 'HH:MM', day_ends_at 0..6 (the hour one trading day ends) }. Empty = no reminder, midnight.
 *  - day_summaries: one row per outlet and trading day, saved after the day has ended, whether or not anyone closed it. Whether the cash was
 *    counted is not stored: it is read from day_closes, so a closing made the next morning shows at once.
 */
export const up = async (client) => {
  await client.query(`ALTER TABLE businesses ADD COLUMN IF NOT EXISTS day_end_settings JSONB NOT NULL DEFAULT '{}'::jsonb`);
  await client.query(`
    CREATE TABLE IF NOT EXISTS day_summaries (
      summary_id SERIAL PRIMARY KEY,
      business_id INT NOT NULL REFERENCES businesses(business_id) ON DELETE CASCADE,
      branch_id INT NOT NULL REFERENCES branches(branch_id) ON DELETE CASCADE,
      business_date DATE NOT NULL,
      ends_at TIMESTAMPTZ NOT NULL,
      last_activity_at TIMESTAMPTZ,
      bills INT NOT NULL,
      net_sales_paise BIGINT NOT NULL,
      cash_sales_paise BIGINT NOT NULL,
      cash_other_in_paise BIGINT NOT NULL,
      cash_out_paise BIGINT NOT NULL,
      pay_later_paise BIGINT NOT NULL,
      methods JSONB NOT NULL DEFAULT '[]'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (branch_id, business_date)
    )`);
  await client.query(`CREATE INDEX IF NOT EXISTS ix_day_summaries_outlet ON day_summaries (business_id, branch_id, business_date DESC)`);
};
