/*
 * The business's money: which currency its amounts are shown in. Amounts are stored the same way whatever the currency (whole minor units,
 * like paise), so changing it changes how they are written, never the numbers. India keeps its lakh grouping (12,34,567); other
 * currencies use thousands (1,234,567). The rupee sign written into texts and labels follows too (see i18n.t).
 * No React and no phone modules here: the session sets it when the business is known.
 */
import { createStore, useStore } from './store.ts';

export type CurrencyInfo = { code: string; symbol: string; name: string; lakh?: boolean };

/** The currencies offered. A symbol with a letter in it ("AED") carries its own space when an amount is written. */
export const CURRENCY_LIST: CurrencyInfo[] = [
  { code: 'INR', symbol: '₹', name: 'Indian rupee', lakh: true },
  { code: 'USD', symbol: '$', name: 'US dollar' },
  { code: 'AED', symbol: 'AED ', name: 'UAE dirham' },
  { code: 'GBP', symbol: '£', name: 'British pound' },
  { code: 'EUR', symbol: '€', name: 'Euro' },
  { code: 'SAR', symbol: 'SAR ', name: 'Saudi riyal' },
  { code: 'QAR', symbol: 'QAR ', name: 'Qatari riyal' },
  { code: 'KWD', symbol: 'KWD ', name: 'Kuwaiti dinar' },
  { code: 'OMR', symbol: 'OMR ', name: 'Omani rial' },
  { code: 'BHD', symbol: 'BHD ', name: 'Bahraini dinar' },
  { code: 'SGD', symbol: 'S$', name: 'Singapore dollar' },
  { code: 'MYR', symbol: 'RM', name: 'Malaysian ringgit' },
  { code: 'AUD', symbol: 'A$', name: 'Australian dollar' },
  { code: 'CAD', symbol: 'C$', name: 'Canadian dollar' },
  { code: 'NPR', symbol: 'Rs ', name: 'Nepalese rupee', lakh: true },
  { code: 'LKR', symbol: 'Rs ', name: 'Sri Lankan rupee', lakh: true },
  { code: 'BDT', symbol: '৳', name: 'Bangladeshi taka', lakh: true },
  { code: 'PKR', symbol: 'Rs ', name: 'Pakistani rupee', lakh: true }
];

const INR = CURRENCY_LIST[0];
const store = createStore<{ info: CurrencyInfo }>({ info: INR });

export const infoOf = (code: string | null | undefined): CurrencyInfo => CURRENCY_LIST.find((c) => c.code === String(code ?? '').toUpperCase()) ?? INR;
/** Set from the signed-in business. An unknown or missing code is the rupee, as before. */
export const setCurrency = (code: string | null | undefined) => { const info = infoOf(code); if (info !== store.get().info) store.set({ info }); };
export const getCurrency = (): CurrencyInfo => store.get().info;
export const useCurrency = (): CurrencyInfo => useStore(store).info;

/** The sign as shown on the screen. */
export const currencySymbol = (): string => store.get().info.symbol;
/** The sign as printed or sent: plain letters and digits only, since a thermal printer has no pound or euro sign. The rupee has its own byte, so it stays. */
export const printSymbol = (): string => { const { symbol, code } = store.get().info; return /^[\x20-\x7e]+$/.test(symbol) || symbol === '₹' ? symbol : `${code} `; };

/** Replace the rupee sign in a written text with this business's sign: "Amount (₹)" -> "Amount ($)". The rupee stays when the business uses rupees. */
export const withCurrency = (text: string): string => { const { symbol } = store.get().info; return symbol === '₹' || !text.includes('₹') ? text : text.replaceAll('₹', symbol.trim()); };
