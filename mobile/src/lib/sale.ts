/*
 * The sale in progress, kept outside any screen so it survives going to the scanner and back. `key` is the Idempotency-Key for THIS
 * sale: made when the cashier taps to take payment and kept until the server has accepted it, so a retry after a dropped connection
 * (the first attempt may have reached the server) returns the same invoice instead of billing twice. Any change to the cart makes a
 * new sale, so a new key.
 */
import { createStore, useStore } from './store.ts';
import { addCustom, addProduct, emptyCart, setQuantity, type Cart } from './cart.ts';
import type { Picked } from './options.ts';
import type { Product } from './catalog.ts';
import { newKey } from './api.ts';
import { noCuts, type Cuts } from './billCuts.ts';
import { noOffers, type OffersResult } from './offers.ts';

export type SaleCustomer = { id: number; name: string; phone: string | null };
export type SaleTable = { id: number; name: string };
type Sale = { cart: Cart; key: string | null; kitchen: boolean; offers: OffersResult; customer: SaleCustomer | null; cuts: Cuts; /** a table billed from the counter till because the table's order could not be opened (no signal) */ table: SaleTable | null };
export const saleStore = createStore<Sale>({ cart: emptyCart(), key: null, kitchen: true, offers: noOffers(), customer: null, cuts: noCuts(), table: null });
/** Bill this table from the counter till (no kitchen ticket: there is no signal to send one). */
export const setTable = (table: SaleTable | null) => saleStore.set({ table, key: null, ...(table ? { kitchen: false } : {}) });
/** Put a customer on this bill (changes what is sent, so it is a new sale with a new key). */
export const setCustomer = (customer: SaleCustomer | null) => saleStore.set({ customer, key: null });
/** What the server says the offers save on the cart as it is now (asked by the till; cleared whenever the cart changes). */
export const setOffers = (offers: OffersResult) => saleStore.set({ offers });

export const add = (product: Product, by = 1, options?: Picked) => saleStore.set((s) => ({ cart: addProduct(s.cart, product, by, options), key: null, offers: noOffers() }));
/** A one-off line (name, price, quantity, GST rate). */
export const addCustomItem = (name: string, pricePaise: number, quantity: number, taxRate: number) => saleStore.set((s) => ({ cart: addCustom(s.cart, name, pricePaise, quantity, taxRate), key: null, offers: noOffers() }));
export const setQty = (lineKey: string, quantity: number) => saleStore.set((s) => ({ cart: setQuantity(s.cart, lineKey, quantity), key: null, offers: noOffers() }));
/** A new sale. Whether it goes to the kitchen is the cashier's setting and stays. */
export const clearSale = () => saleStore.set((s) => ({ cart: emptyCart(), key: null, offers: noOffers(), customer: null, cuts: noCuts(), table: null, ...(s.table ? { kitchen: true } : {}) }));   // a table bill turned the kitchen switch off: the next counter bill starts as usual
/** The discount and coupon typed on this bill. The key stays: a retry after a dropped signal must not bill twice (a refusal gets a new key, see pay.tsx). */
export const setCuts = (cuts: Cuts) => saleStore.set({ cuts });
/** Send the sale to the kitchen or barista screen (changes what is sent, so it is a new sale with a new key). */
export const setKitchen = (kitchen: boolean) => saleStore.set({ kitchen, key: null });
/** The key for this sale, made once. */
export const keyForSale = (): string => {
  const existing = saleStore.get().key;
  if (existing) return existing;
  const key = newKey();
  saleStore.set({ key });
  return key;
};
export const useSale = () => useStore(saleStore);
