/*
 * End of Day and the recycle bin. Only additions: no existing row is changed.
 *  - day_closes: one row each time an outlet's cash drawer is counted and the day closed. The next day starts from that count.
 *  - money_transfers.branch_id: which outlet's drawer "Cash in" / "Cash out" was (NULL for transfers made on the website).
 *  - recycle_bin: a deleted expense or other income, whole, so it can be put back for 30 days.
 */
export const up = async (client) => {
  await client.query(`
    CREATE TABLE IF NOT EXISTS day_closes (
      close_id SERIAL PRIMARY KEY,
      business_id INT NOT NULL REFERENCES businesses(business_id) ON DELETE CASCADE,
      branch_id INT NOT NULL REFERENCES branches(branch_id) ON DELETE CASCADE,
      closed_at TIMESTAMPTZ NOT NULL,
      opening_paise BIGINT NOT NULL,
      cash_in_paise BIGINT NOT NULL,
      cash_out_paise BIGINT NOT NULL,
      expected_paise BIGINT NOT NULL,
      counted_paise BIGINT NOT NULL CHECK (counted_paise >= 0),
      net_sales_paise BIGINT NOT NULL,
      bills INT NOT NULL,
      note VARCHAR(200),
      closed_by INT REFERENCES users(user_id) ON DELETE SET NULL
    )`);
  await client.query(`CREATE INDEX IF NOT EXISTS ix_day_closes_outlet ON day_closes (business_id, branch_id, close_id DESC)`);
  await client.query(`ALTER TABLE money_transfers ADD COLUMN IF NOT EXISTS branch_id INT REFERENCES branches(branch_id) ON DELETE SET NULL`);
  await client.query(`
    CREATE TABLE IF NOT EXISTS recycle_bin (
      bin_id SERIAL PRIMARY KEY,
      business_id INT NOT NULL REFERENCES businesses(business_id) ON DELETE CASCADE,
      branch_id INT,
      kind VARCHAR(16) NOT NULL CHECK (kind IN ('EXPENSE','OTHER_INCOME')),
      label VARCHAR(120) NOT NULL,
      amount_paise BIGINT NOT NULL,
      data JSONB NOT NULL,
      deleted_by INT REFERENCES users(user_id) ON DELETE SET NULL,
      deleted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`);
  await client.query(`CREATE INDEX IF NOT EXISTS ix_recycle_bin_business ON recycle_bin (business_id, deleted_at DESC)`);
};
