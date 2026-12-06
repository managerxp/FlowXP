/*
 * Loose selling for pharmacy: a strip of tablets sold as whole strips or as single tablets.
 *
 * pack_size > 1 means the product's STOCK UNIT is the loose one (a tablet): stock, batches, invoice quantities and the per-unit prices in
 * `products` are all per tablet, so every existing report and total keeps adding up. The pack (strip) is a way to receive and sell n x pack_size
 * tablets, with its own exact prices kept here so a whole strip still bills the printed price to the paisa.
 * Switching it on or off is only allowed with no stock on the shelf (see controllers/pharmacyCatalog.controller.js).
 */
export const up = async (client) => {
  await client.query(`ALTER TABLE pharmacy_item_details
    ADD COLUMN pack_size INTEGER NOT NULL DEFAULT 1 CHECK (pack_size BETWEEN 1 AND 1000),
    ADD COLUMN pack_name VARCHAR(16) NOT NULL DEFAULT 'strip',
    ADD COLUMN loose_name VARCHAR(16) NOT NULL DEFAULT 'tablet',
    ADD COLUMN pack_mrp_paise BIGINT CHECK (pack_mrp_paise IS NULL OR pack_mrp_paise >= 0),
    ADD COLUMN pack_selling_paise BIGINT CHECK (pack_selling_paise IS NULL OR pack_selling_paise >= 0),
    ADD COLUMN pack_cost_paise BIGINT CHECK (pack_cost_paise IS NULL OR pack_cost_paise >= 0)`);
};
