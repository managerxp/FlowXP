/* A receipt as plain text from the server's own invoice (GET /invoices/:id), for the screen and for sharing. Printing comes later. */
import { todayISO } from './gymMembers.ts';
import { PACKAGING } from './escpos.ts';
import { rupeesExact as rupees, toPaise, qty } from './money.ts';
import { isBillNumber, type Preview } from './outbox.ts';
import { wholeInWords } from './taxInvoice.ts';
import { getCurrency } from './currency.ts';

/** 2120.34 becomes "Two Thousand One Hundred Twenty Rupees and Thirty Four Paise Only", the same wording as the thermal printer's receipt. */
export const rupeesInWords = (amount: number): string => { const paise = Math.round(Math.abs(amount) * 100); const p = paise % 100; const { code } = getCurrency(); if (code !== 'INR') return `${wholeInWords(Math.floor(paise / 100))} ${code}${p ? ` and ${String(p).padStart(2, '0')}/100` : ''} Only`; return `${wholeInWords(Math.floor(paise / 100))} Rupees${p ? ` and ${wholeInWords(p)} Paise` : ''} Only`; };

export type InvoiceLine = { description: string; quantity: number; unit_price: number; discount: number; tax_rate: number; line_total: number; tax_amount?: number; cess?: number; unit?: string | null; hsn?: string | null };
export type Invoice = { status?: string;
  invoice_id: number; invoice_number: string; invoice_date: string; created_at?: string | null; customer_name?: string | null; customer_phone?: string | null; customer_gstin?: string | null; eway_bill_no?: string | null; cashier?: string | null;
  /** the website's receipt: tax split by name (UTGST in a union territory) and the Show-the-tax-lines switch */ cgst?: number; sgst?: number; igst?: number; tax_name?: string; receipt?: { show_gstin?: boolean; print_token?: boolean; footer?: string; show_tax_lines?: boolean; show_upi_qr?: boolean; show_hsn?: boolean; header_text?: string; show_phone?: boolean; show_total_qty?: boolean; show_amount_words?: boolean; show_powered_by?: boolean; show_terms?: boolean; terms?: string };
  subtotal: number; discount: number; tax: number; /** GST options (website: GST options): cess and TCS are inside the total, TDS is held back by the customer */ cess?: number; tcs?: number; tds?: number; reverse_charge?: boolean; bill_of_supply?: boolean; round_off: number; total: number; amount_paid: number; balance_due: number;
  order_number?: string | null; table_name?: string | null; /** today's counter token (an order with no table), when the business prints one */ token?: number | null;
  outlet?: { name: string; address?: string | null; phone?: string | null; gstin?: string | null; city?: string | null } | null;
  seller?: { gstin?: string | null; address?: string | null; city?: string | null; phone?: string | null };
  items: InvoiceLine[]; payments: { method: string; amount: number }[];
  points_earned?: number; /** the client's loyalty points as they stand now */ points_balance?: number | null; points_worth?: number | null; points_min_redeem?: number | null;
  /** the bill's own QR for "scan the bill, get your loyalty stamp" (only when a card has it on and no customer is on the bill yet) */ loyalty_claim_url?: string | null;
};

/** Characters per line of a 58 mm receipt; an 80 mm one is 48 (COLUMNS in escpos.ts). Every layout function takes the width so the text fills the paper it is printed on. */
export const WIDTH = 32;
export const two = (left: string, right: string, width = WIDTH) => (left.length + right.length + 1 > width ? `${left}\n${' '.repeat(Math.max(1, width - right.length))}${right}` : `${left}${' '.repeat(width - left.length - right.length)}${right}`);
/* On a printed bill only the final total carries the rupee sign; every other amount is the bare number. */
const bare = (paise: number) => rupees(paise).replace(getCurrency().symbol, '');
const money = (r: number) => bare(toPaise(r));

const plain = (r: number) => (Math.round(r * 100) / 100).toFixed(2);
type Cells = [qty: string, rate: string, amount: string];
/** The item table fits itself to the bill: Qty, Rate and Amount are each only as wide as their longest entry, and the name gets all the rest. */
const itemTable = (width: number, all: Cells[]) => {
  const w = ['Qty', 'Rate', 'Amount'].map((head, i) => Math.max(head.length, ...all.map((c) => c[i]!.length)) + (width >= 48 ? 3 : 1));
  const leftW = width - w[0]! - w[1]! - w[2]!;
  const numbers = (c: Cells) => c.map((v, i) => v.padStart(w[i]!)).join('');
  return {
    head: 'Item'.padEnd(Math.max(leftW, 0)) + numbers(['Qty', 'Rate', 'Amount']),
    /** The numbers sit on the item's first line; a long name carries on underneath, inside its own column. When huge figures leave no room, or a word does not fit the column, the name takes full lines of its own, so no word is cut in half. */
    rows: (name: string, c: Cells): string[] => {
      if (leftW < 8 || name.split(/\s+/).some((word) => word.length > leftW)) return [...wordWrap(name, width), ' '.repeat(Math.max(leftW, 0)) + numbers(c)];
      const [first = '', ...rest] = wordWrap(name, leftW);
      return [first.padEnd(leftW) + numbers(c), ...rest];
    }
  };
};
/** " 2:35 PM", on the phone's own clock (the shop's); nothing when the bill came without a time. */
const clock = (at?: string | number | null): string => {
  const d = new Date(at ?? NaN);
  if (Number.isNaN(d.getTime())) return '';
  return ` ${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
};
/** The end of every bill: the shop's footer (its own lines kept, centred) and Powered by FlowXP unless the business switched it off. */
export const footerRows = (footer: string | undefined, width: number, powered = true): string[] => {
  const centre = (s: string) => ' '.repeat(Math.max(0, Math.floor((width - s.length) / 2))) + s;
  const own = String(footer ?? '').split(/\r?\n/).flatMap((l) => (l.trim() ? wordWrap(l, width) : [])).map(centre);
  return powered ? [...own, centre('Powered by FlowXP')] : own;
};
/** The day's token slip, printed on its own after the bill (double size): null when the business has it off or the order has no token. */
export const tokenText = (inv: Invoice, businessName: string): string | null =>
  inv.receipt?.print_token === true && inv.token ? `${businessName.slice(0, 16)}\nTOKEN\n${inv.token}\n${inv.order_number ? `Order ${inv.order_number}` : ''}` : null;
/** Break text into rows of at most `width` characters; a longer word is split. */
const wordWrap = (text: string, width: number): string[] => {
  const rows: string[] = []; let row = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (word.length > width) { if (row) { rows.push(row); row = ''; } for (let i = 0; i < word.length; i += width) rows.push(word.slice(i, i + width)); continue; }
    if ((row + ' ' + word).trim().length > width) { rows.push(row); row = word; } else row = (row + ' ' + word).trim();
  }
  if (row) rows.push(row);
  return rows;
};

/** The client's loyalty points, set apart: how many, and what they take off a bill. Empty when there is nothing to show.
    On a bill printed with a QR it goes below the code, so it is passed to the printer by itself. */
export const loyaltyBox = (inv: Invoice, width = WIDTH): string[] => {
  const earned = inv.points_earned ?? 0; const have = inv.points_balance ?? 0;
  if (!(earned > 0 || have > 0)) return [];
  const lines = ['YOUR LOYALTY POINTS'];
  if (earned > 0) lines.push(`Earned on this bill: ${earned}`);
  if (inv.points_balance != null) lines.push(`You have ${have} points`);
  if (have > 0 && (inv.points_worth ?? 0) > 0) lines.push(have >= (inv.points_min_redeem ?? 0) ? `Worth ${bare(toPaise(inv.points_worth!))} off a bill` : `Use them from ${inv.points_min_redeem} points`);
  const centred = lines.flatMap((l) => wordWrap(l, width)).map((l) => ' '.repeat(Math.max(0, Math.floor((width - l.length) / 2))) + l);
  return ['='.repeat(width), ...centred, '='.repeat(width)];
};

/** What the shop prints at the top and bottom of every bill. Kept on the phone from the last bill it made online, so a bill made with no internet prints the same head and foot. */
export type ShopPrint = Pick<Invoice, 'outlet' | 'seller' | 'receipt' | 'bill_of_supply'>;
export const shopOf = (inv: Invoice): ShopPrint => ({ outlet: inv.outlet, seller: inv.seller, receipt: inv.receipt, bill_of_supply: inv.bill_of_supply });

/** The shop's name, address, phone and GST number, centred. */
const shopHead = (inv: ShopPrint, businessName: string, width: number): string[] => {
  const out: string[] = [businessName];
  if (inv.bill_of_supply) out.push('BILL OF SUPPLY');   // a composite dealer's bill: no tax on it
  if (inv.outlet?.name && inv.outlet.name !== businessName) out.push(inv.outlet.name);
  const place = [inv.outlet?.address || inv.seller?.address, inv.outlet?.city || inv.seller?.city].filter(Boolean).join(', ');
  if (place) out.push(place);
  if (inv.receipt?.header_text) out.push(...wordWrap(inv.receipt.header_text, width));
  const phone = inv.outlet?.phone || inv.seller?.phone;
  if (phone && inv.receipt?.show_phone !== false) out.push(`Ph: ${phone}`);
  const gstin = inv.outlet?.gstin || inv.seller?.gstin;
  if (gstin && inv.receipt?.show_gstin !== false) out.push(`GSTIN ${gstin}`);
  // the shop's own details sit in the middle of the paper, each wrapped to it
  return out.flatMap((l) => wordWrap(l, width)).map((l) => ' '.repeat(Math.floor((width - l.length) / 2)) + l);
};

export const receiptLines = (inv: Invoice, businessName: string, width = WIDTH, withPoints = true): string[] => {
  const out: string[] = shopHead(inv, businessName, width);
  const row = (l: string, r: string) => two(l, r, width);
  out.push('-'.repeat(width));
  out.push(row(inv.invoice_number, String(inv.invoice_date).slice(0, 10) + clock(inv.created_at)));
  // a table's bill says which table, plainly; only a counter order has a token to call out
  if (inv.table_name) { out.push(...wordWrap(`TABLE: ${inv.table_name.replace(/^table\s*/i, '')}`, width)); if (inv.order_number) out.push(`Order ${inv.order_number}`); }
  else if (inv.order_number) out.push(`TOKEN ${inv.order_number}`);
  if (inv.cashier) out.push(...wordWrap(`Biller: ${inv.cashier}`, width));   // who made the bill; the customer's name is left off the slip
  out.push('-'.repeat(width));
  // Item / Qty / Rate / Amount, as on the website's receipt: the name wraps inside its own column and the numbers sit on its last row.
  // The amount is before tax while the tax lines are shown (rows add up to the Subtotal), and with tax when they are hidden (rows add up to the Total).
  const showTax = inv.receipt?.show_tax_lines !== false;
  // the packaging charge is not one of the goods: it is left out of the list and the counts, and printed under the Subtotal like a tax line
  const amountOf = (l: InvoiceLine) => (showTax ? l.line_total - (l.tax_amount || 0) - (l.cess || 0) : l.line_total);
  const goods = inv.items.filter((l) => l.description !== PACKAGING);
  const packing = inv.items.filter((l) => l.description === PACKAGING).reduce((n, l) => n + toPaise(amountOf(l)), 0) / 100;
  const numbersOf = goods.map((l): Cells => [`${qty(l.quantity)}${l.unit && l.unit.length <= 3 ? ` ${l.unit}` : ''}`, plain(l.unit_price), plain(amountOf(l))]);
  const table = itemTable(width, numbersOf);
  out.push(table.head);
  out.push('-'.repeat(width));
  let totalQty = 0; let lineSaved = 0;
  for (const [i, l] of goods.entries()) {
    totalQty += l.quantity; lineSaved += l.discount || 0;
    out.push(...table.rows(l.description, numbersOf[i]!));
    if (inv.receipt?.show_hsn === true && l.hsn) out.push(`  HSN ${l.hsn}`);
    if (l.discount > 0) out.push(row('  Discount', `-${plain(l.discount)}`));
  }
  out.push('-'.repeat(width));
  out.push(row(`Items: ${goods.length}`, inv.receipt?.show_total_qty === false ? '' : `Total Qty: ${qty(totalQty)}`));
  const split: [string, number | undefined][] = [['CGST', inv.cgst], [inv.tax_name || 'SGST', inv.sgst], ['IGST', inv.igst]];
  if (showTax) {
    out.push(row('Subtotal', money((toPaise(inv.subtotal) - toPaise(packing)) / 100)));
    if (packing > 0) out.push(row(PACKAGING, money(packing)));
    if (!inv.bill_of_supply) {
      if (split.some(([, v]) => (v ?? 0) > 0)) for (const [label, v] of split) { if ((v ?? 0) > 0) out.push(row(label, money(v as number))); }
      else if (inv.tax > 0) out.push(row('GST', money(inv.tax)));   // a bill that came without the split
    }
  }
  if (!showTax && packing > 0) out.push(row(PACKAGING, money(packing)));
  if (inv.discount > 0) out.push(row('Discount', `-${money(inv.discount)}`));
  if (inv.cess) out.push(row('Cess', money(inv.cess)));
  if (inv.tcs) out.push(row('TCS', money(inv.tcs)));
  if (inv.round_off) out.push(row('Round off', money(inv.round_off)));
  out.push(row('TOTAL', rupees(toPaise(inv.total))));
  if (inv.receipt?.show_amount_words === true) out.push(...wordWrap(rupeesInWords(inv.total), width));
  if (lineSaved + inv.discount > 0) out.push(`You saved ${plain(lineSaved + inv.discount)}`);
  if (inv.tds) out.push(row('TDS held back', money(inv.tds)));
  if (inv.reverse_charge) out.push('Tax payable on reverse charge');
  out.push(...paidRows(inv.payments, inv.balance_due, width));
  if (inv.balance_due > 0) out.push(row('Balance due', money(inv.balance_due)));
  out.push('-'.repeat(width));
  if (withPoints) out.push(...loyaltyBox(inv, width));
  if (inv.receipt?.show_terms === true && inv.receipt.terms) { out.push(...wordWrap(`Terms: ${inv.receipt.terms}`, width)); out.push('-'.repeat(width)); }
  out.push(...footerRows(inv.receipt?.footer ?? 'Thank you', width, inv.receipt?.show_powered_by !== false));
  return out;
};

export const receiptText = (inv: Invoice, businessName: string, width = WIDTH, withPoints = true): string => receiptLines(inv, businessName, width, withPoints).join('\n');

/** "Paid by Cash". The amount is only repeated when it says something the total does not: a split, or a bill partly paid. */
const paidRows = (payments: { method: string; amount: number }[], due: number, width: number): string[] => {
  const name = (m: string) => (m === 'UPI' ? m : m.charAt(0) + m.slice(1).toLowerCase().replace(/_/g, ' '));
  return payments.map((p) => (payments.length === 1 && due <= 0 ? `Paid by ${name(p.method)}` : two(`Paid by ${name(p.method)}`, money(p.amount), width)));
};

/** The receipt for a sale made with no internet. It prints exactly like the bill made online (the shop's own head and foot, the same table), in every kind of business: nothing on the paper
    says it was offline. Only a bill with no number from this phone's own series (a P- number) is marked, because its amounts are still the phone's working. */
export const pendingReceiptLines = (e: { local_no: string; taken_at: number; preview: Preview }, businessName: string, width = WIDTH, biller?: string | null, shop: ShopPrint = {}): string[] => {
  const row = (l: string, r: string) => two(l, r, width);
  const numbered = isBillNumber(e); const about = numbered ? '' : ' (about)';
  const out: string[] = [...shopHead(shop, businessName, width), '-'.repeat(width)];
  out.push(row(e.local_no, todayISO(new Date(e.taken_at)) + clock(e.taken_at)));
  if (e.preview.table) out.push(...wordWrap(`TABLE: ${e.preview.table.replace(/^table\s*/i, '')}`, width));   // as on the bill made online
  if (biller) out.push(...wordWrap(`Biller: ${biller}`, width));
  out.push('-'.repeat(width));
  // the same Item / Qty / Rate / Amount table as the real bill (amounts before tax, as worked out on this phone)
  const goods = e.preview.lines.filter((l) => l.name !== PACKAGING);
  const packing = e.preview.lines.filter((l) => l.name === PACKAGING).reduce((n, l) => n + Math.round(l.unitPricePaise * l.quantity), 0);
  const numbersOf = goods.map((l): Cells => [qty(l.quantity), plain(l.unitPricePaise / 100), plain(Math.round(l.unitPricePaise * l.quantity) / 100)]);
  const table = itemTable(width, numbersOf);
  out.push(table.head);
  out.push('-'.repeat(width));
  let totalQty = 0;
  for (const [i, l] of goods.entries()) {
    totalQty += l.quantity;
    out.push(...table.rows(l.name, numbersOf[i]!));
  }
  out.push('-'.repeat(width));
  out.push(row(`Items: ${goods.length}`, `Total Qty: ${qty(totalQty)}`));
  out.push(row('Subtotal', bare(e.preview.subtotalPaise - packing)));
  if (packing > 0) out.push(row(PACKAGING, bare(packing)));
  if (e.preview.taxPaise) out.push(row(`GST${about}`, bare(e.preview.taxPaise)));
  if (e.preview.cessPaise) out.push(row(`Cess${about}`, bare(e.preview.cessPaise)));
  if (e.preview.tcsPaise) out.push(row(`TCS${about}`, bare(e.preview.tcsPaise)));
  out.push(row(`TOTAL${about}`, rupees(e.preview.totalPaise)));
  if (e.preview.tdsPaise) out.push(row(`TDS held back${about}`, bare(e.preview.tdsPaise)));
  const paid = e.preview.paidPaise ?? e.preview.totalPaise - (e.preview.tdsPaise ?? 0);   // not recorded = the whole bill
  if (paid > 0) out.push(...paidRows([{ method: e.preview.method, amount: Math.min(paid, e.preview.totalPaise) / 100 }], (e.preview.totalPaise - paid) / 100, width));
  if (paid < e.preview.totalPaise) out.push(row('BALANCE DUE', bare(e.preview.totalPaise - paid)));
  out.push('-'.repeat(width));
  out.push(...footerRows(shop.receipt?.footer ?? 'Thank you', width, shop.receipt?.show_powered_by !== false));
  return out;
};
export const pendingReceiptText = (e: { local_no: string; taken_at: number; preview: Preview }, businessName: string, width = WIDTH, biller?: string | null, shop?: ShopPrint): string => pendingReceiptLines(e, businessName, width, biller, shop).join('\n');
