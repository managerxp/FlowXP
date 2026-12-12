/* A bill to print before the customer has paid by UPI, with a QR code for exactly what they owe. They scan the printed code, their UPI app opens with the shop's UPI ID and the
   amount already filled in, and they only confirm. The code is not shown on the phone's screen: it is on the paper. */
import { PACKAGING } from './escpos.ts';
import { qty, rupeesExact as rupees } from './money.ts';
/* As on the bill: only the amount to pay carries the rupee sign. */
const bare = (paise: number) => rupees(paise).replace(getCurrency().symbol, '');
import { two as twoWide, WIDTH } from './receipt.ts';
import { upiLink } from './cart.ts';
import type { Summary } from './billing.ts';
import { getCurrency } from './currency.ts';

/** The UPI payment link for this amount. Its text is what the printer turns into the QR code. */
/** The words printed above a receipt's code, so the customer knows what scanning it does. */
export const qrTitleFor = (owed: boolean): string => (owed ? 'SCAN TO PAY THE BALANCE' : 'LOYALTY SCANNER: SCAN FOR STAMP');

export const upiPayLink = (vpa: string, businessName: string, totalPaise: number, note = 'Bill'): string => upiLink(vpa, businessName || 'FlowXP', totalPaise, note);

/** The bill so far, with what to pay and how. `title` is the table or order it belongs to. */
/** `payNowPaise`: when only part of the bill is being paid now, the QR and the "scan to pay" line are for that, and the rest is shown as owed. */
export const payRequestLines = (a: { businessName: string; title?: string | null; customer?: string | null; summary: Summary; totalPaise: number; payNowPaise?: number | null; width?: number }): string[] => {
  const WIDTH_ = a.width ?? WIDTH;
  const two = (l: string, r: string) => twoWide(l, r, WIDTH_);
  const now = a.payNowPaise && a.payNowPaise > 0 && a.payNowPaise < a.totalPaise ? a.payNowPaise : a.totalPaise;
  const out: string[] = [a.businessName];
  if (a.title) out.push(a.title);
  if (a.customer) out.push(a.customer);
  out.push('-'.repeat(WIDTH_));
  const packing = a.summary.rows.filter((r) => r.name === PACKAGING).reduce((n, r) => n + r.paise, 0);
  for (const r of a.summary.rows.filter((x) => x.name !== PACKAGING)) { out.push(r.name); out.push(two(`  ${qty(r.qty)}`, bare(r.paise))); }
  out.push('-'.repeat(WIDTH_));
  out.push(two('Subtotal', bare(a.summary.subtotalPaise - packing)));
  if (packing > 0) out.push(two(PACKAGING, bare(packing)));
  if (a.summary.offersPaise > 0) out.push(two('Offer', `-${bare(a.summary.offersPaise)}`));
  if (a.summary.taxPaise > 0) out.push(two('GST', bare(a.summary.taxPaise)));
  if (now < a.totalPaise) { out.push(two('TOTAL', bare(a.totalPaise))); out.push(two('BALANCE LATER', bare(a.totalPaise - now))); out.push(two('TO PAY NOW', rupees(now))); }
  else out.push(two('TO PAY', rupees(a.totalPaise)));
  out.push('-'.repeat(WIDTH_));
  out.push(`Scan to pay ${bare(now)} by UPI`);
  return out;
};
