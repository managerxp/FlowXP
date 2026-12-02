/*
 * The bill being made. Everything here is a PREVIEW: price (plus the options chosen) x quantity plus GST, less any offers the server
 * reported, so the cashier sees about what the customer will pay. The server prices the sale for real (offers, round-off, coupons) and
 * its invoice is what the receipt shows.
 */
import type { CutsBody } from './billCuts.ts';
import { toPaise } from './money.ts';
import type { Product } from './catalog.ts';
import type { Picked } from './options.ts';
import { leviesBody, type GstView, type Levies } from './gst.ts';

/** `key` tells lines apart: the same drink with different options is a different line. */
export type Line = { key: string; product: Product; quantity: number; modifierIds: number[]; modifierNames: string[]; deltaPaise: number };
export type Cart = { lines: Line[] };

export const emptyCart = (): Cart => ({ lines: [] });

export const lineKey = (productId: number, modifierIds: number[]) => `${productId}:${[...modifierIds].sort((a, b) => a - b).join(',')}`;
export const lineName = (l: Line) => (l.modifierNames.length ? `${l.product.name} (${l.modifierNames.join(', ')})` : l.product.name);
export const linePricePaise = (l: Line) => toPaise(l.product.selling_price) + l.deltaPaise;

/** Add one (or `by`) of a product with the chosen options; adding the same again raises the quantity of its line. */
export const addProduct = (cart: Cart, product: Product, by = 1, options?: Picked): Cart => {
  const modifierIds = options?.ids ?? [];
  const key = lineKey(product.product_id, modifierIds);
  if (cart.lines.some((l) => l.key === key)) return { lines: cart.lines.map((l) => (l.key === key ? { ...l, quantity: l.quantity + by } : l)) };
  return { lines: [...cart.lines, { key, product, quantity: by, modifierIds, modifierNames: options?.names ?? [], deltaPaise: options?.deltaPaise ?? 0 }] };
};

/** A one-off line typed at the till: a name and a price, with the GST the person chose (0 when the shop does not charge GST). Billed by description, not by product. */
export const addCustom = (cart: Cart, name: string, pricePaise: number, quantity: number, taxRate: number, id = -Date.now()): Cart => ({
  lines: [...cart.lines, { key: `custom:${id}`, quantity, modifierIds: [], modifierNames: [], deltaPaise: 0,
    product: { product_id: id, name: name.trim() || 'Item', sku: null, barcodes: [], unit: null, selling_price: pricePaise / 100, mrp: null, tax_rate: taxRate, track_inventory: false, current_stock: null, category_name: null, is_available: true, modifier_group_ids: [], custom: true } }]
});

/** The bill with the shop's packaging charge on it, for the preview: taxed like the largest line, as the server does. The sale itself sends only `packaging: true`. */
export const withPackaging = (cart: Cart, paise: number): Cart => {
  if (!(paise > 0) || !cart.lines.length) return cart;
  const main = cart.lines.reduce((a, b) => (linePricePaise(b) * b.quantity > linePricePaise(a) * a.quantity ? b : a));
  const added = addCustom(cart, 'Packaging charge', paise, 1, main.product.tax_rate, 0);
  const line = added.lines[added.lines.length - 1]!;
  return { lines: [...added.lines.slice(0, -1), { ...line, product: { ...line.product, price_includes_tax: main.product.price_includes_tax } }] };
};

/** Set a line's quantity; zero or less removes it. */
export const setQuantity = (cart: Cart, key: string, quantity: number): Cart => ({
  lines: quantity > 0 ? cart.lines.map((l) => (l.key === key ? { ...l, quantity } : l)) : cart.lines.filter((l) => l.key !== key)
});

/** `cessPaise`, `tcsPaise` are inside `totalPaise`; `tdsPaise` is NOT: it is what the customer holds back, so they pay `totalPaise - tdsPaise` (the server records it as paid). */
export type Totals = { itemCount: number; subtotalPaise: number; offersPaise: number; taxPaise: number; cessPaise: number; tcsPaise: number; tdsPaise: number; totalPaise: number };

/**
 * `offers`: what the server said each line saves, in paise, by line key. An offer is taken off BEFORE GST, as the server does.
 * `gst` + `levies`: the business's GST options and what was ticked on this bill (cess, TCS, TDS, composite). Without `gst` the bill is previewed as it always was.
 */
export const totals = (cart: Cart, offers: Map<string, number> = new Map(), gst?: GstView, levies?: Levies): Totals => {
  let subtotal = 0; let saved = 0; let tax = 0; let cess = 0; let count = 0;
  const taxOn = gst ? gst.on && !gst.composite : true;   // a composite dealer charges no tax; a business not registered charges none either
  for (const l of cart.lines) {
    const line = Math.round(linePricePaise(l) * l.quantity);
    const off = Math.min(line, offers.get(l.key) ?? 0);
    subtotal += line; saved += off;
    const rate = taxOn ? l.product.tax_rate / 100 : 0;
    // a price that includes GST (goods sold at MRP): the tax is inside the price, so it comes out of the subtotal instead of going on top
    const taxable = l.product.price_includes_tax ? Math.round((line - off) / (1 + rate)) : line - off;
    const lineTax = l.product.price_includes_tax ? line - off - taxable : Math.round(taxable * rate);
    if (l.product.price_includes_tax) subtotal -= lineTax;
    tax += lineTax;
    if (taxOn && gst?.cess) cess += Math.round(taxable * ((l.product.cess_rate ?? 0) / 100));
    count += l.quantity;
  }
  const taxable = Math.max(0, subtotal - saved);
  const tcs = gst?.tcs && levies?.tcs ? Math.round(taxable * gst.tcsRate / 100) : 0;
  const tds = gst?.tds && levies?.tds ? Math.round(taxable * gst.tdsRate / 100) : 0;
  return { itemCount: count, subtotalPaise: subtotal, offersPaise: saved, taxPaise: tax, cessPaise: cess, tcsPaise: tcs, tdsPaise: tds, totalPaise: subtotal - saved + tax + cess + tcs };
};

/** What POST /invoices takes: ids, quantities and chosen option ids only. The server prices every line itself. */
/** `payNowPaise`: undefined = the whole bill; 0 = nothing now (the bill is left unpaid, the customer's credit); else what is taken now and the rest is owed. */
export const saleBody = (cart: Cart, payment: { method: string; reference?: string; payNowPaise?: number | null; /** several methods on one bill: the last part (amountPaise null) takes the rest */ parts?: { method: string; amountPaise: number | null }[] }, { kitchen = false, customerId, levies, gst, printDetails, sendWhatsapp = true, redeem = null, packaging = false, cuts = {}, tableId = null }: { /** the table this bill is for, made with no signal: the server writes the table's order as billed (restaurants and cafes) */ tableId?: number | null; /** a discount, coupon or member-desk reward on this bill, and the manager's PIN when asked (lib/billCuts.ts) */ cuts?: CutsBody; /** the shop's packaging charge goes on this bill */ packaging?: boolean; /** loyalty points spent on this bill */ redeem?: { points: number; membershipId?: number | null } | null; kitchen?: boolean; customerId?: number | null; /** false = this bill is not sent to the customer on WhatsApp (plans with messaging) */ sendWhatsapp?: boolean; levies?: Levies; gst?: GstView; /** consignee / dispatch details for the GST tax invoice (hardware shops); see lib/taxInvoice.ts */ printDetails?: Record<string, string> | null } = {}) => ({
  items: cart.lines.map((l) => (l.product.custom
    ? { description: l.product.name, quantity: l.quantity, unit_price: l.product.selling_price, tax_rate: l.product.tax_rate }
    : { product_id: l.product.product_id, quantity: l.quantity, ...(l.modifierIds.length ? { modifier_ids: l.modifierIds } : {}) })),
  ...(payment.parts?.length ? { payments: payment.parts.map((p) => ({ method: p.method, amount: p.amountPaise == null ? 'REST' : p.amountPaise / 100 })) }  : {}),
  ...(payment.parts?.length || payment.payNowPaise === 0 ? {} : { payment: { method: payment.method, amount: payment.payNowPaise ? payment.payNowPaise / 100 : 'FULL', ...(payment.reference ? { reference_number: payment.reference } : {}) } }),
  apply_promotions: true,
  ...(packaging ? { packaging: true } : {}),
  ...(customerId ? { customer_id: customerId } : {}),
  ...(kitchen ? { send_to_kitchen: true } : {}),
  ...(tableId && !kitchen ? { table_id: tableId } : {}),
  ...(sendWhatsapp ? {} : { send_whatsapp: false }),
  ...(redeem && redeem.points > 0 ? { redeem_points: redeem.points, ...(redeem.membershipId ? { spend_membership_id: redeem.membershipId } : {}) } : {}),
  ...cuts,
  ...leviesBody(levies, gst),   // TCS, TDS, reverse charge: only the ticks that count
  ...(printDetails ? { print_details: printDetails } : {})
});

/** A UPI payment link for the customer's phone to scan: the business's UPI ID, the amount, and the bill as the note. */
export const upiLink = (vpa: string, name: string, totalPaise: number, note: string): string =>
  `upi://pay?pa=${encodeURIComponent(vpa)}&pn=${encodeURIComponent(name)}&am=${(totalPaise / 100).toFixed(2)}&cu=INR&tn=${encodeURIComponent(note)}`;

/** The shops that make food to order: their counter sale can go to the kitchen (or barista) screen and comes back with a token. */
export const KITCHEN_TYPES = ['RESTAURANT', 'CAFE', 'CLOUD_KITCHEN', 'GAMING_CAFE', 'RACING'];
/** shops whose goods carry a printed MRP that includes GST: a new product starts with "Price includes GST" on (same list as the server's) */
export const MRP_TYPES = ['RETAIL', 'SUPERMARKET', 'CLOTHING', 'PHARMACY', 'ELECTRONICS'];
