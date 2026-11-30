/* The sums behind the free tools on the public site. Pure, so they are tested (test/gst-tools.test.js). Money is worked in paise so nothing drifts. */

const paise = (rupees) => Math.round(Number(rupees) * 100);

/** GST on an amount. `inclusive`: the amount already has GST in it. `interState`: the buyer is in another state (all IGST). Null for amounts or rates that make no sense. */
export const gstSplit = ({ amount, rate, inclusive = false, interState = false }) => {
  const a = Number(amount); const r = Number(rate);
  if (String(amount).trim() === '' || !Number.isFinite(a) || !Number.isFinite(r) || a < 0 || r < 0 || r > 100) return null;
  const given = paise(a);
  const taxable = inclusive ? Math.round((given * 100) / (100 + r)) : given;
  const tax = inclusive ? given - taxable : Math.round((given * r) / 100);
  const cgst = interState ? 0 : Math.floor(tax / 2);
  return { taxable: taxable / 100, tax: tax / 100, total: (taxable + tax) / 100, cgst: cgst / 100, sgst: interState ? 0 : (tax - cgst) / 100, igst: interState ? tax / 100 : 0 };
};

/** Profit on one item. Margin is the profit as a share of the selling price; markup as a share of the cost. */
export const marginOf = (cost, price) => {
  const c = Number(cost); const p = Number(price);
  if (String(cost).trim() === '' || String(price).trim() === '' || !(c >= 0) || !(p > 0)) return null;
  const profit = (paise(p) - paise(c)) / 100;
  return { profit, margin: Math.round((profit / p) * 10000) / 100, markup: c > 0 ? Math.round((profit / c) * 10000) / 100 : null };
};

/** The selling price that gives a wanted margin (under 100%). */
export const priceForMargin = (cost, margin) => {
  const c = Number(cost); const m = Number(margin);
  if (String(cost).trim() === '' || String(margin).trim() === '' || !(c > 0) || !(m >= 0 && m < 100)) return null;
  return Math.ceil((paise(c) * 100) / (100 - m)) / 100;
};

/* The first two digits of a GSTIN (the same table as backend/src/modules/gst/states.js, with the two retired codes older numbers still carry). */
export const GSTIN_STATES = {
  '01': 'Jammu and Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh', '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi',
  '08': 'Rajasthan', '09': 'Uttar Pradesh', 10: 'Bihar', 11: 'Sikkim', 12: 'Arunachal Pradesh', 13: 'Nagaland', 14: 'Manipur',
  15: 'Mizoram', 16: 'Tripura', 17: 'Meghalaya', 18: 'Assam', 19: 'West Bengal', 20: 'Jharkhand', 21: 'Odisha', 22: 'Chhattisgarh',
  23: 'Madhya Pradesh', 24: 'Gujarat', 25: 'Daman and Diu (old code)', 26: 'Dadra and Nagar Haveli and Daman and Diu', 27: 'Maharashtra', 28: 'Andhra Pradesh (old code)',
  29: 'Karnataka', 30: 'Goa', 31: 'Lakshadweep', 32: 'Kerala', 33: 'Tamil Nadu', 34: 'Puducherry', 35: 'Andaman and Nicobar Islands',
  36: 'Telangana', 37: 'Andhra Pradesh', 38: 'Ladakh', 97: 'Other territory'
};

const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
/** The fifteenth character of a GSTIN, worked out from the first fourteen. */
export const gstinCheckChar = (first14) => {
  let sum = 0;
  for (let i = 0; i < 14; i += 1) { const product = ALPHABET.indexOf(first14[i]) * (i % 2 ? 2 : 1); sum += Math.floor(product / 36) + (product % 36); }
  return ALPHABET[(36 - (sum % 36)) % 36];
};

/** Is this GSTIN well formed, and what can be read from it? It cannot say whether the number is registered or active: only the GST portal can. */
export const checkGstinNumber = (value) => {
  const g = String(value ?? '').replace(/\s+/g, '').toUpperCase();
  if (g.length !== 15) return { ok: false, gstin: g, reason: `A GSTIN has 15 characters. This one has ${g.length}.` };
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z][A-Z][\dA-Z]$/.test(g)) return { ok: false, gstin: g, reason: 'The pattern is wrong: 2 digits for the state, then the 10-character PAN, then 3 more characters.' };
  const state = GSTIN_STATES[g.slice(0, 2)] ?? GSTIN_STATES[Number(g.slice(0, 2))];
  if (!state) return { ok: false, gstin: g, reason: `${g.slice(0, 2)} is not a state code.` };
  if (gstinCheckChar(g) !== g[14]) return { ok: false, gstin: g, reason: 'The last character does not match the rest, so a letter or digit has been typed wrong.' };
  return { ok: true, gstin: g, state, pan: g.slice(2, 12) };
};

/** Items of the HSN guide whose name or code matches every word typed. */
export const searchHsn = (groups, query) => {
  const words = String(query ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return groups;
  return groups.map((g) => ({ ...g, items: g.items.filter(([name, code]) => words.every((w) => `${name} ${code}`.toLowerCase().includes(w))) })).filter((g) => g.items.length);
};
