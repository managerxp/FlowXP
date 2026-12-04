/*
 * Prices by channel, editable from Super Admin (owner, 2026-12-04). The website price stays plans.price_yearly_paise /
 * addons.price_yearly_paise (versioned, so a paying business keeps its price). Two more yearly prices sit beside it:
 *  - price_bundle_yearly_paise: the website plus the phone app together.
 *  - price_mobile_yearly_paise: the phone app alone, bought on Google Play (no website login).
 * play_product_bundle / play_product_mobile: the Google Play product id each one is sold under (blank until it exists in Play Console).
 * 0 = not set (shown as "on request"). Seeded from the website price: bundle = website + 1,500, phone only = website price; add-ons the
 * same on every channel. What the phone app shows is the platform setting 'phone_pricing' (off until Play is ready).
 * Only additions: no existing row changes meaning.
 */
export const up = async (client) => {
  for (const table of ['plans', 'addons']) {
    await client.query(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS price_bundle_yearly_paise BIGINT NOT NULL DEFAULT 0`);
    await client.query(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS price_mobile_yearly_paise BIGINT NOT NULL DEFAULT 0`);
    await client.query(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS play_product_bundle VARCHAR(100)`);
    await client.query(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS play_product_mobile VARCHAR(100)`);
  }
  await client.query(`UPDATE plans SET price_mobile_yearly_paise = price_yearly_paise, price_bundle_yearly_paise = price_yearly_paise + 150000
                      WHERE price_yearly_paise > 0 AND price_mobile_yearly_paise = 0 AND price_bundle_yearly_paise = 0`);
  await client.query(`UPDATE addons SET price_mobile_yearly_paise = price_yearly_paise, price_bundle_yearly_paise = price_yearly_paise
                      WHERE price_yearly_paise > 0 AND price_mobile_yearly_paise = 0 AND price_bundle_yearly_paise = 0`);
};
