/*
 * The shared barcode list (modules/sharedBarcodes.js). A shop joins by its owner's choice (off until then). No catalogue table: answers are
 * worked out from joined shops' own products, so leaving stops a shop's names counting at once.
 * Forward only. To undo by hand: drop the column and the index.
 */
export const up = async (client) => {
  await client.query(`ALTER TABLE businesses ADD COLUMN share_barcode_names BOOLEAN NOT NULL DEFAULT FALSE`);
  await client.query(`CREATE INDEX idx_product_barcodes_barcode ON product_barcodes (barcode)`);
};
