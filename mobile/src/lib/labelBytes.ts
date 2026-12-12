/*
 * Price tags on a receipt (ESC/POS) thermal printer, 58 or 80 mm: the name, the price (and the MRP when it is higher), and the code as a barcode or a QR the
 * printer draws itself. One tag after another with a gap, or a cut, between them. Label printers that only speak their own language (TSPL, ZPL) are not
 * covered by this: they print from the phone's print screen, through their maker's app.
 */
import { COLUMNS, escposBytes, fitLine, printable, qrBytes, RUPEE } from './escpos.ts';
import type { Paper } from './print.ts';
import { clampCopies, codeOf, type LabelLine } from './labels.ts';
import { printSymbol } from './currency.ts';

export type LabelStyle = 'barcode' | 'qr';

const ESC = 0x1b; const GS = 0x1d; const LF = 0x0a;
const DOTS: Record<Paper, number> = { '58': 384, '80': 576 };
const ascii = (s: string): number[] => [...s].map((c) => c.charCodeAt(0));

/** The printer's own Code 128 command, or null when the code cannot be drawn that wide on this paper (it is then printed as a QR). Digits in pairs (set C) are half as wide. */
export const barcodeBytes = (code: string, paper: Paper): number[] | null => {
  if (!/^[\x20-\x7e]{1,48}$/.test(code) || code.includes('{')) return null;
  const pairs = /^(\d\d){2,}$/.test(code);
  const symbols = pairs ? code.length / 2 : code.length;
  const modules = 11 * (symbols + 2) + 13;                       // start, the symbols, the check, the stop
  const module = modules * 3 <= DOTS[paper] ? 3 : modules * 2 <= DOTS[paper] ? 2 : 0;
  if (!module) return null;
  const data = pairs ? [...ascii('{C'), ...(code.match(/\d\d/g) as string[]).map(Number)] : [...ascii('{B'), ...ascii(code)];
  return [ESC, 0x61, 0x01, GS, 0x68, 64, GS, 0x77, module, GS, 0x48, 0x02, GS, 0x6b, 73, data.length, ...data, LF, ESC, 0x61, 0x00];   // 64 dots tall, digits under it
};

const money = (n: number) => (Math.round(n * 100) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const words = (text: string, rs: boolean): number[] => [...text].flatMap((c) => (c === '₹' ? (rs ? ascii('Rs.') : RUPEE) : [c.charCodeAt(0)]));

export type TagOptions = { style: LabelStyle; showMrp: boolean; cut: boolean; rs: boolean };

const tag = (p: LabelLine['product'], paper: Paper, { style, showMrp, cut, rs }: TagOptions): number[] => {
  const code = codeOf(p);
  const bars = style === 'barcode' ? barcodeBytes(code, paper) : null;
  const out: number[] = [ESC, 0x40, ESC, 0x61, 0x01, ESC, 0x45, 0x01];                       // centre, bold
  for (const line of fitLine(printable(p.name), COLUMNS[paper]).slice(0, 2)) out.push(...ascii(line), LF);
  out.push(GS, 0x21, 0x11, ...words(`${printSymbol()}${money(p.selling_price)}`, rs), LF, GS, 0x21, 0x00, ESC, 0x45, 0x00);   // the price at double size
  if (showMrp && p.mrp != null && p.mrp > p.selling_price) out.push(...words(`MRP ${printSymbol()}${money(p.mrp)}`, rs), LF);
  if (bars) out.push(...bars);
  else out.push(...qrBytes(code, paper), ESC, 0x61, 0x01, ...ascii(printable(code)), LF);
  out.push(ESC, 0x61, 0x00, LF, LF, LF);
  if (cut) out.push(GS, 0x56, 0x01);
  return out;
};

/** Every tag asked for, in order, `copies` of each; items with no code get none. */
export const labelBytes = (lines: LabelLine[], paper: Paper, options: TagOptions): Uint8Array => {
  const out: number[] = [];
  for (const l of lines) {
    if (!codeOf(l.product)) continue;
    const one = tag(l.product, paper, options);
    for (let i = 0; i < clampCopies(l.copies); i++) for (const b of one) out.push(b);
  }
  return out.length ? Uint8Array.from(out) : escposBytes('', paper, { extraLines: 0, cut: false });
};
