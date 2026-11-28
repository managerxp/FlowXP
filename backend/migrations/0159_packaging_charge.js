/*
 * The shop's set packaging charge (Rs 5, Rs 10 ...): 0 = none. The till says on each bill whether it is added; packaging_auto starts it ticked.
 * Forward only. To undo by hand: drop the two columns.
 */
export const up = async (client) => {
  await client.query(`ALTER TABLE businesses ADD COLUMN packaging_charge_paise INTEGER NOT NULL DEFAULT 0 CHECK (packaging_charge_paise >= 0), ADD COLUMN packaging_auto BOOLEAN NOT NULL DEFAULT TRUE`);
};
