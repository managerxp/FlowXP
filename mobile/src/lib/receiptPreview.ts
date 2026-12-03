/*
 * A sample receipt for Settings > Business > Receipt: built from the switches on that screen (not yet saved) and a made-up
 * bill, so the owner sees what will print before saving, and can print the same page as a test.
 * Width is the printer's paper: 32 characters for 58 mm, 48 for 80 mm.
 */
import type { BusinessRecord, Receipt } from './bizSettings.ts';
import { rupeesInWords } from './receipt.ts';

const wrap = (text: string, width: number): string[] => {
  const out: string[] = []; let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (line && line.length + 1 + word.length > width) { out.push(line); line = word; } else line = line ? `${line} ${word}` : word;
  }
  if (line) out.push(line);
  return out;
};
const centre = (s: string, width: number) => ' '.repeat(Math.max(0, Math.floor((width - s.length) / 2))) + s;
const two = (l: string, r: string, width: number) => l + ' '.repeat(Math.max(1, width - l.length - r.length)) + r;

const ITEMS: [string, number, number][] = [['Masala Dosa', 2, 90], ['Filter Coffee', 2, 40], ['Paneer Butter Masala', 1, 240]];

export const sampleReceipt = (rec: Pick<BusinessRecord, 'name' | 'phone' | 'address' | 'gstin' | 'gst_enabled'>, r: Receipt, width: number, food: boolean): string => {
  const out: string[] = [];
  const mid = (s: string) => wrap(s, width).forEach((l) => out.push(centre(l, width)));
  const rule = '-'.repeat(width);
  if (r.show_logo) mid('[ your logo ]');
  mid((rec.name || 'Your business').toUpperCase());
  if (r.header_text) mid(r.header_text);
  if (rec.address) mid(rec.address);
  if (r.show_phone && rec.phone) mid(`Ph: ${rec.phone}`);
  if (rec.gst_enabled && r.show_gstin && rec.gstin) mid(`GSTIN: ${rec.gstin}`);
  out.push(rule, two('Bill INV-0001', '2 Dec 7:42 pm', width), rule);
  let qty = 0; let sub = 0;
  for (const [name, q, rate] of ITEMS) {
    qty += q; sub += q * rate;
    wrap(name, width - 12).forEach((l, i, a) => out.push(i === a.length - 1 ? two(l, `${q} x ${rate}  ${(q * rate).toFixed(2)}`.slice(0, 20), width) : l));
  }
  out.push(rule);
  if (r.show_total_qty) out.push(two('Total qty', String(qty), width));
  out.push(two('Subtotal', sub.toFixed(2), width));
  const gst = rec.gst_enabled ? Math.round(sub * 0.05 * 100) / 100 : 0;
  if (gst && r.show_tax_lines) out.push(two('CGST 2.5%', (gst / 2).toFixed(2), width), two('SGST 2.5%', (gst / 2).toFixed(2), width));
  else if (gst) out.push(two('GST 5%', gst.toFixed(2), width));
  const total = sub + gst;
  out.push(two('TOTAL', `Rs ${total.toFixed(2)}`, width));
  if (r.show_amount_words) wrap(rupeesInWords(total), width).forEach((l) => out.push(l));
  out.push(two('Paid by UPI', total.toFixed(2), width), rule);
  if (r.show_upi_qr) mid('[ UPI QR code ]');
  if (r.show_loyalty) mid('You earned 13 points. Balance 142');
  if (!food && r.show_terms && r.terms) wrap(r.terms, width).forEach((l) => out.push(l));
  if (r.footer) r.footer.split(/\r?\n/).forEach((line) => mid(line));
  if (r.show_powered_by) mid('Billing powered by FlowXP');
  return out.join('\n');
};
