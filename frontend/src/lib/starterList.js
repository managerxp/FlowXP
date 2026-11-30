import { SHOP_TYPES } from './categorySuggest.js';

/* Who gets the ready-made grocery list: the same rules the server holds it to. */
export const canUseStarterList = ({ business, can, hasFeature }) =>
  SHOP_TYPES.includes(business?.business_type) && hasFeature('starter_catalogue') && can('products') && can('inventory');
