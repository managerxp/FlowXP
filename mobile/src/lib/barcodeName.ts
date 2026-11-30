/*
 * "What is this?" for a barcode the shop does not sell yet: the name from Open Food Facts (a free, open database under the ODbL; food and,
 * by its own redirect, beauty and other products). The phone asks it directly: its limit (15 lookups a minute) is per internet address, so
 * through our server every shop would share one. Only a real printed product number is sent, never QR text, links or a shop's own codes.
 * It only fills the name box: the person checks it and types the price. Any failure just leaves the box empty.
 * Shops that joined the FlowXP shared barcode list also get names other shops use (backend modules/sharedBarcodes.js).
 */

/** A maker's printed number (EAN-8 / UPC / EAN-13 / ITF-14). 13 digits starting with 2 are numbers shops and scales make up themselves. */
export const isMakerBarcode = (code: string): boolean => /^(\d{8}|\d{12,14})$/.test(code) && !(code.length === 13 && code[0] === '2');

/** What a new product's barcode may be (the server's rule): printable, no spaces, up to 64. */
export const fitsBarcode = (code: string): boolean => /^[\x21-\x7E]{1,64}$/.test(code);

type Found = { product_name?: unknown; brands?: unknown; quantity?: unknown };

/** "Brand Name Size", without saying anything twice. '' when the database has no name for it. */
export const nameFrom = (p: Found | null | undefined): string => {
  const clean = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
  const name = clean(p?.product_name);
  if (!name) return '';
  const flat = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, '');
  const brand = clean(p?.brands).split(',')[0].trim();
  const size = clean(p?.quantity);
  const withBrand = brand && !flat(name).includes(flat(brand)) ? `${brand} ${name}` : name;
  // a size like "70 g" is worth keeping; "1 unit" or a bare number says nothing
  const real = /\d\s*(g|kg|ml|l|ltr|litre|gm|grm)\b/i.test(size) && !/\d\s*(g|kg|ml|l|ltr|litre|gm|grm)\b/i.test(withBrand);
  return (real ? `${withBrand} ${size}` : withBrand).slice(0, 160);
};

/** The name from Open Food Facts; '' when it has none, null when it could not be asked (offline, busy). */
const askOpenFoodFacts = async (code: string, get: typeof fetch, timeoutMs: number): Promise<string | null> => {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), timeoutMs);
  try {
    const res = await get(`https://world.openfoodfacts.org/api/v3/product/${code}?fields=product_name,brands,quantity&product_type=all`, { headers: { 'User-Agent': 'FlowXP-App/1.0' }, signal: stop.signal });
    if (res.status === 404) return '';
    return res.ok ? nameFrom(((await res.json()) as { product?: Found }).product) : null;
  } catch { return null; } finally { clearTimeout(timer); }
};

/** What was found for a barcode. `shops`: it came from the FlowXP shared barcode list, not Open Food Facts. */
export type NameHit = { name: string; shops: boolean; category: string };
export const NO_HIT: NameHit = { name: '', shops: false, category: '' };

/** Which sources this shop may use: Open Food Facts, and the shared list once the owner has joined it. */
export type NameSources = { off: boolean; shops?: (code: string) => Promise<{ name: string; category: string | null } | null> };
export const nameSources = (business: { share_barcode_names?: boolean; subscription?: { feature_flags?: Record<string, boolean> } } | null | undefined, get: <T>(path: string) => Promise<T>): NameSources => ({
  off: business?.subscription?.feature_flags?.barcode_name_lookup !== false,
  ...(business?.share_barcode_names && business.subscription?.feature_flags?.shared_barcode_names !== false ? { shops: (code: string) => get<{ name: string; category: string | null } | null>(`/products/shared-name/${code}`) } : {})
});

/** Open Food Facts first. The shared list is asked only when it answers that it has no such product, so the two stay separate. */
export const findName = async (code: string, from: NameSources, get: typeof fetch = fetch, timeoutMs = 5000): Promise<NameHit> => {
  if (!isMakerBarcode(code)) return NO_HIT;
  if (from.off) {
    const name = await askOpenFoodFacts(code, get, timeoutMs);
    if (name === null) return NO_HIT;
    if (name) return { name, shops: false, category: '' };
  }
  try {
    const mine = await from.shops?.(code);
    return mine?.name ? { name: mine.name.slice(0, 160), shops: true, category: mine.category ?? '' } : NO_HIT;
  } catch { return NO_HIT; }
};

/** Every fixed text this adds to the screens, so the language tests can check each is translated. */
export const SCAN_ADD_TEXTS: string[] = [
  'New product', 'Add', 'Skip', 'Add and put on the bill', 'Looking up the name…', 'Name from Open Food Facts (ODbL). Check it before saving.', 'Name used by other FlowXP shops. Check it before saving.',
  '{name} added to the bill. Scan the next one, or tap Done.', '{name} is saved. It will show on this phone after the next update.',
  'Added {name}. Scan the next one, or tap Done.', '{name} is not available at this outlet', '{code} is not in your products. Check the code, or add it under Products.', 'Point the camera at the barcode',
  'Category', 'None', 'More categories', 'Picked from the name. Tap another to change it.'
];
