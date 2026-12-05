/* Shared between AdminFeatures.jsx and AdminAddons.jsx, both of which need the same
   "business type -> a human label" map. Mirrors backend/src/utils/validate.js's BUSINESS_TYPES. */
export const BUSINESS_TYPE_LABEL = {
  RESTAURANT: 'Restaurant', CAFE: 'Café', CLOUD_KITCHEN: 'Cloud kitchen', RETAIL: 'Retail', SUPERMARKET: 'Supermarket',
  PHARMACY: 'Pharmacy', SALON: 'Salon', GYM: 'Gym', SERVICES: 'Services', ELECTRONICS: 'Electronics',
  CLOTHING: 'Clothing and footwear', GAMING_CAFE: 'Gaming café', AUTO_PARTS: 'Automobile / Hardware', MECHANIC: 'Mechanic garage', RACING: 'Racing', WHOLESALE: 'Wholesale and distribution',
  DISTRIBUTOR: 'Distributor (older type)', OTHER: 'Other'
};

export const BUSINESS_TYPES = Object.keys(BUSINESS_TYPE_LABEL);
