/*
 * "What is this?" for a barcode the shop does not sell yet: the name from Open Food Facts (a free, open database under the ODbL; food and,
 * by its own redirect, beauty and other products). The phone asks it directly: its limit (15 lookups a minute) is per internet address, so
 * through our server every shop would share one. Only a real printed product number is sent, never QR text, links or a shop's own codes.
 * It only fills the name box: the person checks it and types the price. Any failure just leaves the box empty.
 */

/** A maker's printed number (EAN-8 / UPC / EAN-13 / ITF-14). 13 digits starting with 2 are numbers shops and scales make up themselves. */
export const isMakerBarcode = (code: string): boolean => /^(\d{8}|\d{12,14})$/.test(code) && !(code.length === 13 && code[0] === '2');

/** What a new product's barcode may be (the server's rule): printable, no spaces, up to 64. */
export const fitsBarcode = (code: string): boolean => /^[\x21-\x7E]{1,64}$/.test(code);

type Found = { product_name?: unknown; brands?: unknown; quantity?: unknown; image_front_url?: unknown };

/** Pack photos are CC BY-SA: wherever one is offered, and on the product's page, this credit goes with it. The same address rule as the server's. */
export const PHOTO_CREDIT = 'Photo: Open Food Facts (CC BY-SA)';
export const isOpenFoodPhoto = (url: unknown): url is string => typeof url === 'string' && url.length <= 300 && !url.includes('..')
  && /^https:\/\/images\.open(food|beauty|products|petfood)facts\.org\/images\/products\/[A-Za-z0-9_\-/]+(\.[A-Za-z0-9_-]+)*\.jpg$/.test(url);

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

export const lookupProduct = async (code: string, get: typeof fetch = fetch, timeoutMs = 5000): Promise<{ name: string; photo: string }> => {
  const nothing = { name: '', photo: '' };
  if (!isMakerBarcode(code)) return nothing;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), timeoutMs);
  try {
    const res = await get(`https://world.openfoodfacts.org/api/v3/product/${code}?fields=product_name,brands,quantity,image_front_url&product_type=all`, { headers: { 'User-Agent': 'FlowXP-App/1.0' }, signal: stop.signal });
    if (!res.ok) return nothing;
    const p = ((await res.json()) as { product?: Found }).product;
    return { name: nameFrom(p), photo: isOpenFoodPhoto(p?.image_front_url) ? p.image_front_url : '' };
  } catch { return nothing; } finally { clearTimeout(timer); }
};

export const lookupName = async (code: string, get: typeof fetch = fetch, timeoutMs = 5000): Promise<string> => (await lookupProduct(code, get, timeoutMs)).name;

/** Every fixed text this adds to the screens, so the language tests can check each is translated. */
export const SCAN_ADD_TEXTS: string[] = [
  'New product', 'Add', 'Skip', 'Add and put on the bill', 'Looking up the name…', 'Name from Open Food Facts. Check it before saving.',
  '{name} added to the bill. Scan the next one, or tap Done.', '{name} is saved. It will show on this phone after the next update.',
  'Added {name}. Scan the next one, or tap Done.', '{name} is not available at this outlet', '{code} is not in your products. Check the code, or add it under Products.', 'Point the camera at the barcode',
  'Category', 'None', 'More categories', 'Picked from the name. Tap another to change it.',
  PHOTO_CREDIT, 'Use this photo', 'No photo', 'Product photo'
];
