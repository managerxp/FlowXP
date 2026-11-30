/*
 * A supplier's bill, read by the server from photos or a PDF (the same reading as the website's), turned into lines for Receive stock. Reading changes nothing:
 * the person sees each line beside the wording on the bill, and stock goes up only when they record the delivery. Pure, so it can be tested.
 */
import type { ReceiveLine } from './buying.ts';

export const MAX_PAGES = 5;

export type Via = 'barcode' | 'supplier_code' | 'alias' | 'name' | 'picked';
export type BillProduct = { product_id: number; name: string; via?: Via };
export type BillLine = {
  description: string; quantity: number | null; rate: number | null; tax_rate: number | null; barcode?: string | null; supplier_code?: string | null; expiry_date?: string | null; batch_no?: string | null; unsure?: boolean;
  match: BillProduct | null; suggestions: BillProduct[];
};
export type BillDraft = {
  lines: BillLine[]; notes?: string | null; supplier?: { supplier_id: number; name: string } | null; supplier_name?: string | null; invoice_no?: string | null; invoice_date?: string | null;
  duplicate_of?: string | null; total_mismatch?: { printed: number; lines: number } | null;
};
/** What is remembered once the stock is in: the bill's wording (and its codes) against the product the person kept. */
export type Learn = { product_id: number; description: string; barcode?: string; supplier_code?: string };
export type ScannedLine = ReceiveLine & { batch?: string; onBill: string; via: Via; check: boolean; learn: Learn };

/** How a line was matched, in the words beside it. A match by name alone is a guess, and says so. */
export const VIA_LABEL: Record<Via, string> = { barcode: 'Matched by barcode', supplier_code: 'Matched by supplier code', alias: 'Matched before', name: 'Name guess: check it', picked: 'Chosen by you' };

const text = (v: number | null): string => (v == null ? '' : String(v));
/** With GST off, the supplier's GST is still money paid: it goes into each item's cost, so what is owed stays the bill's own total. */
const costOf = (l: BillLine, gstOn: boolean): string => (l.rate == null ? '' : gstOn ? String(l.rate) : String(Math.round(l.rate * (1 + (l.tax_rate ?? 0) / 100) * 100) / 100));

export const lineFor = (l: BillLine, product: BillProduct, gstOn: boolean, productTax = 0): ScannedLine => ({
  product_id: product.product_id, name: product.name, quantity: text(l.quantity), unit_cost: costOf(l, gstOn), tax_rate: gstOn ? l.tax_rate ?? productTax : 0, expiry: l.expiry_date ?? '',
  ...(l.batch_no ? { batch: l.batch_no } : {}),
  onBill: l.description, via: product.via ?? 'picked', check: product.via === 'name' || Boolean(l.unsure),
  learn: { product_id: product.product_id, description: l.description, ...(l.barcode ? { barcode: l.barcode } : {}), ...(l.supplier_code ? { supplier_code: l.supplier_code } : {}) }
});

/** The same product on two lines of a bill becomes one line: the quantities added, the later cost kept. */
export const addScanned = <T extends ReceiveLine>(lines: T[], next: T): T[] => {
  const same = lines.find((x) => x.product_id === next.product_id);
  if (!same) return [...lines, next];
  const total = (Number(same.quantity) || 0) + (Number(next.quantity) || 0);
  return lines.map((x) => (x === same ? { ...x, ...next, quantity: total ? String(total) : '' } : x));
};

/** Every fixed text this adds to a screen, so the language tests can check each is translated. */
export const BILL_TEXTS: string[] = [
  'Matched by barcode', 'Matched by supplier code', 'Matched before', 'Name guess: check it', 'Chosen by you',
  "Scan the supplier's bill", 'Take a photo or choose a PDF. FlowXP reads the items; you check each one before the stock goes in.', 'Take a photo', 'Choose photos', 'Choose a PDF', 'Read the bill', 'Reading the bill…',
  'Pages added: {n}', 'Remove the pages', 'Use at most 5 pages at a time.', 'Allow the camera to photograph a bill, or choose a photo.', 'Could not read the bill. Check the connection and try again.',
  'No item lines were found. Try a clearer, closer photo of the whole bill.', 'Read {n} lines. Check each one below.', 'On the bill: {text}',
  'This supplier\'s bill is already recorded as {po}. Receiving it again would double the stock and what you owe.', 'It is a different delivery',
  'The bill says {printed} but the lines add up to {lines}. A line may have been misread or missed.', 'The bill says the supplier is “{name}”. Choose who that is above.',
  'Not matched yet', 'Match or leave out the lines that are not matched yet.', 'Tap the right item, or search for it above and add it by hand. If it is new, add it under Products first.', 'Leave out'
];
