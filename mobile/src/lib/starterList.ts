/* The ready-made grocery list on the phone: who gets it, what is sent, and its words. The list itself comes from the server. */
import { allowed, hasFeature } from './access.ts';
import { SHOP_TYPES } from './categorySuggest.ts';
import type { Business } from './session.ts';

export type StarterItem = { name: string; category: string; unit: string; tax_rate: number; have: boolean };
export type StarterData = { gst_enabled: boolean; rates: number[]; items: StarterItem[] };
/** name -> what was typed. An entry means the item is ticked. */
export type Picks = Record<string, { price: string; stock: string; tax_rate?: number }>;

export const canUseStarterList = (me: Business | null | undefined): boolean =>
  Boolean(me) && SHOP_TYPES.includes(me?.business_type ?? '') && hasFeature(me, 'starter_catalogue') && allowed(me, 'products') && allowed(me, 'inventory');

export const unpriced = (picks: Picks): string[] => Object.keys(picks).filter((n) => !(Number(picks[n].price) > 0));

export const starterBody = (picks: Picks) => ({ items: Object.entries(picks).map(([name, p]) => ({ name, ...p })) });

export const STARTER_TEXTS: string[] = [
  'Ready-made list', 'Ready-made grocery list', 'Tick what you sell and type your price. Prices include GST.', 'Tick what you sell and type your price.', 'Search the list',
  'Already in your items', 'per kg', 'Price', 'Stock', 'Enter your price for: {names}', 'Add items ({count})', 'Items added: {count}',
  'Check the GST rates with your accountant. You can change them later.', 'Nothing matches.'
];
