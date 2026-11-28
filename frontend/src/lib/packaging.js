/* The shop's set packaging charge, as the till previews it. The server adds the real line (modules/billing.js) the same way: taxed like the largest line. */
export const packagingStartsOn = (business, orderType) => business?.packaging_auto !== false && orderType !== 'DINE_IN';

/** `lines`: [{ value, tax_rate, inclusive }]. -> { subtotal, tax } the charge adds to the bill, in rupees. */
export const packagingAdds = (amount, lines, gstOn) => {
  if (!(amount > 0) || !lines.length) return { subtotal: 0, tax: 0 };
  const main = lines.reduce((a, b) => (b.value > a.value ? b : a));
  const rate = gstOn ? Number(main.tax_rate || 0) / 100 : 0;
  const tax = main.inclusive ? amount - amount / (1 + rate) : amount * rate;
  return { subtotal: amount - (main.inclusive ? tax : 0), tax };
};
