/*
 * The shared barcode list: what other shops call a product whose barcode this shop does not know yet.
 *
 *   - only shops that joined (businesses.share_barcode_names) are read, and only they may ask
 *   - only a name, category and unit ever leave a shop: never a price, stock or who sells it
 *   - only a maker's printed number (real check digit, not one of the ranges shops and scales make up themselves)
 *   - a name counts when shops of two different owners wrote it the same way (spaces, capitals and punctuation aside)
 *
 * The phone asks this only after Open Food Facts said it has no such product, so the two sources stay separate.
 */

/** A maker's printed GTIN (EAN-8, UPC-A, EAN-13, ITF-14) that is safe to match across shops. */
export const isSharableBarcode = (code) => {
  if (typeof code !== 'string' || !/^(\d{8}|\d{12,14})$/.test(code)) return false;
  let sum = 0;
  for (let i = code.length - 2, weight = 3; i >= 0; i--, weight = 4 - weight) sum += Number(code[i]) * weight;
  if ((10 - (sum % 10)) % 10 !== Number(code[code.length - 1]) || /^0+$/.test(code)) return false;
  if (code.length === 8) return !/^[02]/.test(code);                       // in-store EAN-8
  const ean13 = code.length === 14 ? code.slice(1) : code.padStart(13, '0'); // a UPC-A is an EAN-13 with a leading 0
  return !/^(2|02|04)/.test(ean13);                                          // in-store and weighing-scale numbers
};

/** The same product number as a scanner may write it: a UPC-A with or without the leading 0. */
const forms = (code) => (code.length === 12 ? [code, `0${code}`] : code.length === 13 && code[0] === '0' ? [code, code.slice(1)] : [code]);

const flat = (name) => name.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');
const mostUsed = (values) => {
  const count = new Map();
  for (const v of values) if (v) count.set(v, (count.get(v) || 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
};

/** From rows { name, category, unit, owner }: the name most owners agree on (two at least), or null. A tie is no answer. */
export const agreedName = (rows) => {
  const groups = new Map();
  for (const r of rows) {
    const key = flat(r.name || '');
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  const ranked = [...groups.values()].map((g) => ({ g, owners: new Set(g.map((r) => r.owner)).size })).sort((a, b) => b.owners - a.owners);
  const best = ranked[0];
  if (!best || best.owners < 2 || ranked[1]?.owners === best.owners) return null;
  return { name: mostUsed(best.g.map((r) => r.name.trim())), category: mostUsed(best.g.map((r) => r.category)), unit: mostUsed(best.g.map((r) => r.unit)) };
};

// ponytail: reads every joined shop's row for one barcode (indexed) and groups here; keep a summary table only if a barcode reaches many thousands of shops.
// ponytail: two accounts of one person can still agree with themselves; ask for more owners, or verified shops, if wrong names ever show up.
export const sharedName = async (db, code, businessId) => {
  if (!isSharableBarcode(code)) return null;
  const { rows } = await db.query(
    `SELECT p.name, c.name AS category, p.unit, b.owner_user_id AS owner
       FROM product_barcodes pb
       JOIN products p ON p.product_id = pb.product_id AND p.business_id = pb.business_id
       JOIN businesses b ON b.business_id = pb.business_id
       LEFT JOIN categories c ON c.category_id = p.category_id
      WHERE pb.barcode = ANY($1) AND b.share_barcode_names AND b.business_id <> $2 AND p.status = 'ACTIVE'
        AND b.owner_user_id IS DISTINCT FROM (SELECT owner_user_id FROM businesses WHERE business_id = $2)`,
    [forms(code), businessId]
  );
  return agreedName(rows);
};
