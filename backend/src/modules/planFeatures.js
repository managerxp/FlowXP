/*
 * Plan-level features an admin can turn on/off per plan, on top of the
 * numeric limits (users/outlets/ai_queries) already enforced elsewhere.
 *
 * Different axis from modules/permissions.js: a *permission* is per-user (can
 * this cashier see Reports); a *plan feature* is per-business (does this
 * business's plan include Reservations at all, whoever is signed in). Both
 * must say yes for a screen to work.
 *
 * Missing key = enabled. Only an explicit `false` in plans.feature_flags
 * turns a feature off, so TRIAL ("every feature on") needs no flags set, and
 * adding a new feature here later never silently locks out a plan nobody
 * has touched.
 */
export const PLAN_FEATURES = [
  ['loyalty', 'Loyalty & rewards', 'Visit card, points and tiers, coupons'],
  ['loyalty_wallet', 'Add loyalty cards to Google Wallet', 'Customers can save their loyalty card in Google Wallet from the card page (when the server has Google Wallet set up)'],
  ['loyalty_phone_check', 'Check the mobile number', 'A one-time WhatsApp code that proves a customer owns the mobile number when they scan a bill; asked once per phone'],
  ['loyalty_bill_qr', 'Scan the bill for a loyalty stamp', 'A QR on the receipt that customers scan after paying to get their stamp or points, and to join, with no staff step'],
  ['loyalty_tiers', 'Loyalty tiers', 'Silver, Gold and similar tiers on a points or spend card: a higher tier earns faster'],
  ['loyalty_programmes', 'Loyalty programmes and memberships', 'Several loyalty programmes (points, visits, stamps), each member with a membership number and card, redeemed and reversed at the till'],
  ['messaging', 'Messaging', 'WhatsApp/SMS bills, booking confirmations, offers'],
  ['reservations', 'Reservations & waitlist', 'Table bookings and the walk-in waitlist'],
  ['purchases', 'Purchasing & suppliers', 'Purchase orders, supplier price lists, debit notes'],
  ['expenses', 'Expenses', 'Recording and reporting business expenses'],
  ['starter_catalogue', 'Ready-made grocery list', 'In retail shops and supermarkets, tick the items you sell from a built-in Indian grocery list, type your prices and add them all at once'],
  ['category_suggest', 'Suggest a category from the item name', 'In retail shops and supermarkets, a new item gets its likely category picked from its name (Peanut butter: Sauces, spreads & pickles)'],
  ['barcode_name_lookup', 'Fill the name from a barcode', 'On the phone, a scanned barcode the shop does not sell yet gets its name filled in from the free Open Food Facts database'],
  ['shared_barcode_names', 'Shared barcode list', 'Shops that join share product names by barcode (never prices or stock), so a new barcode fills its own name'],
  ['barcode_labels', 'Barcode labels', 'Print barcode price tags for any product and give products without a barcode one of your own'],
  ['other_income', 'Other income', 'Money received that is not a sale (interest, rent, commission), counted in profit and loss'],
  ['day_close', 'End of Day', 'Count the cash drawer and close the day: what should be in it, what was counted, cash in and cash out'],
  ['recycle_bin', 'Recycle bin', 'Put back a deleted expense or other income for 30 days, and bring back archived products'],
  ['money_accounts', 'Cash, bank and loan accounts', 'Where money sits: cash, bank accounts and loans, with bank and loan statements, a trial balance and a balance sheet'],
  ['estimates', 'Estimates & quotations', 'Priced offers with a valid-until date that turn into an invoice in one tap'],
  ['ai', 'Flow AI', 'The AI manager chat, briefings and menu-photo import'],
  ['advanced_reports', 'Advanced reports', 'Profitability, revenue leakage and demand forecast'],
  ['integrations', 'Delivery integrations', 'Zomato/Swiggy/ONDC/Magicpin order sync and webhooks'],
  ['qr_ordering', 'QR table ordering', 'Customers order from their phone by scanning a table QR code'],
  ['reviews', 'Customer feedback & reviews', 'Post-bill star ratings, private feedback, AI reply drafts and a Google review prompt'],
  ['multi_brand', 'Multiple brands', 'Run several virtual brands from one kitchen — a brand tag on menu items and orders'],
  ['delivery_fleet', 'Delivery riders', 'Assign your own delivery staff to orders and track pickup, out-for-delivery and delivered'],
  ['tables', 'Tables & floor', 'The floor plan, table status and dine-in orders by table'],
  ['kitchen', 'Kitchen display', 'The kitchen screen: tickets by station, timing and the order board'],
  ['counter_token', 'Daily token slip', 'A numbered token slip printed after the bill for counter and takeaway orders, starting again at 1 each morning'],
  // Salon module. Each is its own switch so a plan (or a paid add-on) can include, say, appointments
  // without memberships. Missing key = on, like every feature above.
  ['salon_appointments', 'Appointments', 'Calendar, staff availability, walk-ins and double-booking protection'],
  ['salon_memberships', 'Memberships', 'Membership plans with discounts and free services, renewals and expiry reminders'],
  ['salon_packages', 'Service packages', 'Bundles of services sold at one price and used visit by visit'],
  ['salon_gift_cards', 'Gift cards', 'Sell and redeem stored-value gift cards'],
  ['salon_commission', 'Staff commission', 'Commission rules, approval and payouts for stylists and therapists'],
  ['salon_automation', 'Salon reminders', 'Appointment, birthday, membership, points and revisit reminders'],
  // Wholesale module — separate switches so a plan can include orders without the warehouse tools, and so on.
  ['wholesale_orders', 'Sales orders', 'B2B sales orders with stock reservation, partial fulfilment and back-orders'],
  ['wholesale_fulfilment', 'Warehouse fulfilment', 'Pick lists, packing, delivery challans and in-transit transfers'],
  ['wholesale_pricing', 'Wholesale pricing', 'Price lists, customer-specific prices, quantity breaks and promotions'],
  ['wholesale_batches', 'Batches and expiry', 'Batch and serial tracking with first-expiry-first-out and expiry alerts'],
  // Gym module. Each is its own switch, so a plan can sell the member desk without the self check-in page, classes or gate devices.
  ['gym_access', 'Gym access control', 'QR cards and phone passes, reception scanning and attendance'],
  ['gym_self_checkin', 'Member web check-in', 'Members sign in with a phone code, open their pass and check in from their own phone'],
  ['gym_classes', 'Trainers and classes', 'Class timetable and booking, personal-training packs and workout plans'],
  ['gym_rewards', 'Gym rewards and referrals', 'Points for visits and renewals, referral rewards, reward catalogue'],
  ['gym_wallet', 'Gym member wallet', 'Advance deposits, paying bills from the balance and refunds, with a ledger for every movement'],
  ['gym_enquiries', 'Gym enquiries and follow-ups', 'Write down who asked about joining, a call-today list with a note after each call, and one tap to make them a member'],
  ['gym_dues', 'Gym dues control', 'Who owes what and for how long, credit limits, payment promises, and the door stopping members over their limit'],
  ['gym_shop', 'Gym supplement desk', 'Sell supplements and other products to members or walk-ins, pay from the wallet, and see low stock and expiring batches'],
  ['gym_reports', 'Gym owner reports', 'Revenue split, renewal and churn, quiet members and wallet balances, with CSV downloads for Excel'],
  ['gym_devices', 'Gate and reader devices', 'QR readers and turnstile controllers that ask FlowXP whether to open'],
  // Gaming lounge module (PS5 / console lounges, pool and snooker). Separate switches so a plan can sell the timer and board without the wallet,
  // bookings or tournaments. Food and drink on a station's tab use the existing tables, kitchen and QR ordering features.
  ['gaming_stations', 'Gaming stations and timer', 'The live board, timed sessions, rates and bundles, billed together with food and drink'],
  ['gaming_wallet', 'Gaming wallet and packs', 'Prepaid wallet top-ups with bonus, prepaid hour packs and paying a bill from the balance'],
  ['gaming_bookings', 'Station bookings', 'Reserve a station for a time, with a hold and no-show handling'],
  ['gaming_tournaments', 'Tournaments', 'Events with an entry fee, registrations, results and prizes'],
  // Automotive spare parts module. Separate switches so a plan can sell the catalogue and counter without the warehouse tools.
  ['ap_catalog', 'Parts catalogue and fitment', 'Part numbers, OEM and alternate numbers, and which vehicles each part fits'],
  ['ap_racks', 'Racks and bins', 'Warehouse layout, bin quantities, put-away and bin-to-bin moves'],
  ['ap_grn', 'Receiving (GRN)', 'Goods receipts with accepted, damaged and rejected quantities and put-away'],
  ['ap_transfers', 'Parts transfers', 'Transfers between bins, warehouses and branches with dispatch and receipt'],
  ['ap_counts', 'Rack and bin counts', 'Counting stock by bin, with differences approved before they change stock'],
  ['ap_pricing', 'Trade pricing and credit', 'Price lists for garages and workshops, credit limits and reservations'],
  ['ap_intelligence', 'Parts intelligence', 'Fast, slow and dead stock, ageing, reorder suggestions and supplier performance'],
  ['ap_jobcards', 'Workshop job cards', 'Vehicles in for service: complaint, spare parts used and labour, status, and one bill when the job is done'],
  ['cl_catalog', 'Clothing catalogue', 'Styles with size and colour variants, a SKU and a barcode for every variant, and opening stock by size and colour'],
  ['ap_staff', 'Staff and payroll', 'Mechanics and counter staff: records, roster, attendance, leave and the monthly payroll sheet'],
  // Payroll add-on (any business type): off unless the business bought it (an add-on grants it) or is on the Enterprise plan.
  ['payroll', 'Payroll', 'Salary sheets with PF, ESI, professional tax and TDS, payslips, loans and advances, and the bank, PF and ESI files'],
  // Backup and restore (all business types). Missing key = on.
  ['backup_restore', 'Restore from a backup', 'Put the records of a downloaded backup back, adding only what is missing and never changing what is there'],
  // FlowBook link (all business types). Missing key = on.
  ['flowbook', 'FlowBook accounting link', 'Send every sale, return and payment to FlowBook so the books keep themselves'],
  // FlowBook's own features. The everyday ones (invoices, bills, customers, vendors, items, payments, expenses, profit and loss, settings) are always on;
  // these advanced ones can be switched off per plan, business type or business, and FlowBook stops serving them (flowbook/api/src/features.ts). Missing key = on.
  ['flowbook_app', 'FlowBook app', 'Open FlowBook at all. Off: the business cannot sign in to FlowBook and its API answers nothing'],
  ['flowbook_quotes_orders', 'FlowBook: quotes and orders', 'Quotes, sales orders and purchase orders'],
  ['flowbook_notes', 'FlowBook: credit and debit notes', 'Corrections to issued invoices and bills'],
  ['flowbook_recurring', 'FlowBook: recurring invoices', 'Invoices and bills that repeat every month'],
  ['flowbook_projects', 'FlowBook: projects', 'Time, costs and profit per project'],
  ['flowbook_bank', 'FlowBook: bank and reconciliation', 'Bank accounts, statement import and matching'],
  ['flowbook_stock', 'FlowBook: stock and warehouses', 'Stock counts, batches, serial numbers and warehouses'],
  ['flowbook_assets', 'FlowBook: fixed assets', 'Assets and their depreciation'],
  ['flowbook_gst', 'FlowBook: GST returns', 'GSTR-1 and GSTR-3B drafts'],
  ['flowbook_einvoice', 'FlowBook: e-invoice and e-way bill', 'IRN files and e-way bill details'],
  ['flowbook_currency', 'FlowBook: foreign currency', 'Invoices and bills in other currencies, exchange rates'],
  ['flowbook_tds_tcs', 'FlowBook: TDS and TCS', 'Tax deducted by customers and tax collected at source'],
  ['flowbook_journals', 'FlowBook: journals', 'Writing journal entries by hand'],
  ['flowbook_reports_more', 'FlowBook: balance sheet and statements', 'Balance sheet, trial balance and party statements'],
  ['flowbook_whatsapp', 'FlowBook: WhatsApp', 'Send invoices and payment reminders on WhatsApp'],
  ['flowbook_email', 'FlowBook: email', 'Send invoices by email'],
  ['flowbook_payroll', 'FlowBook: payroll', 'Pay staff each month with PF, ESI, professional tax and TDS, posted to the books'],
  ['flowbook_import', 'FlowBook: import from CSV', 'Bring customers and items in from a spreadsheet'],
  ['flowbook_ai', 'FlowBook assistant', 'Ask questions about your books in plain words inside FlowBook; each question counts against the monthly AI questions of the plan'],
  // Supermarket / retail. Missing key = on.
  ['auto_sku', 'Automatic SKU', 'FlowXP makes each new product\'s SKU (MILK-00001), so nobody has to invent one']
];

export const PLAN_FEATURE_KEYS = PLAN_FEATURES.map(([key]) => key);

/* Which kind of business a feature belongs to, so the Super Admin can show a restaurant its restaurant tools and a salon its salon tools. */
export const FEATURE_GROUPS = [
  ['common', 'Every business'], ['food', 'Restaurants and cafés'], ['salon', 'Salon'], ['gym', 'Gym'], ['gaming', 'Gaming lounge'],
  ['parts', 'Auto parts and garage'], ['clothing', 'Clothing and footwear'], ['wholesale', 'Wholesale and distribution'], ['flowbook', 'FlowBook']
];
const FOOD_TOOLS = ['reservations', 'integrations', 'qr_ordering', 'multi_brand', 'delivery_fleet', 'tables', 'kitchen', 'counter_token'];
export const featureGroup = (key) => {
  if (FOOD_TOOLS.includes(key)) return 'food';
  if (key.startsWith('salon_')) return 'salon';
  if (key.startsWith('gym_')) return 'gym';
  if (key.startsWith('gaming_')) return 'gaming';
  if (key.startsWith('ap_')) return 'parts';
  if (key.startsWith('cl_')) return 'clothing';
  if (key.startsWith('flowbook')) return 'flowbook';
  if (key.startsWith('wholesale_') && !['wholesale_orders', 'wholesale_fulfilment'].includes(key)) return 'wholesale';
  return 'common';
};

/** True unless this plan explicitly switched the feature off. */
export const hasPlanFeature = (tenant, feature) => tenant?.planFeatures?.[feature] !== false;

/*
 * Three gates decide whether a business actually has a feature, in
 * precedence order:
 *
 *  1. `overrides` (business_feature_overrides) — a super admin's explicit
 *     per-business decision. `true` forces the feature on no matter what the
 *     plan or business type say; `false` forces it off the same way. Wins
 *     outright, in either direction — this is the "Business X stays on Basic
 *     but also gets Advanced Reports" case.
 *  2. `sources` (plans.feature_flags — did they pay for this — and
 *     business_type_features.feature_flags for this exact (business type,
 *     plan) pair — does this apply to a Salon at all, on this plan) — any
 *     source saying `false` turns a key off; every source unset ({}) = on.
 *     Collapses to "just the plan's flags" when that (type, plan) pair
 *     hasn't been configured, the same as before that axis existed.
 *
 * Missing everywhere = on, so a plan, business type or business nobody has
 * touched here keeps working exactly as it did before each axis existed.
 */
/*
 * Which features each kind of business has no use for. This is the starting point per industry, so a salon is not
 * offered Reservations or QR table ordering, a pharmacy is not offered the kitchen display, and so on, without an admin
 * having to switch each one off by hand for every business type and plan.
 *
 * It is a default, not a lock: the business-type switch for that (type, plan) in the admin console can turn any of
 * these back ON with an explicit `true`, and a per-business override still wins over everything. Types not listed
 * (OTHER) have no defaults, so everything stays on for them.
 */
const SALON_KEYS = PLAN_FEATURE_KEYS.filter((k) => k.startsWith('salon_'));
// Sales orders and delivery challans are for every kind of business (an admin can still switch them off for a plan, a business type or one business);
// the rest of the wholesale tools (price lists, batches) stay with wholesalers and the shops that use them.
const SHARED_ORDER_KEYS = ['wholesale_orders', 'wholesale_fulfilment'];
const WHOLESALE_KEYS = PLAN_FEATURE_KEYS.filter((k) => k.startsWith('wholesale_') && !SHARED_ORDER_KEYS.includes(k));
const GYM_KEYS = PLAN_FEATURE_KEYS.filter((k) => k.startsWith('gym_'));
const GAMING_KEYS = PLAN_FEATURE_KEYS.filter((k) => k.startsWith('gaming_'));
const AP_KEYS = PLAN_FEATURE_KEYS.filter((k) => k.startsWith('ap_'));
const CL_KEYS = PLAN_FEATURE_KEYS.filter((k) => k.startsWith('cl_'));
// FlowBook is its own product: an industry business (restaurant, clothing, salon...) does not get it inside FlowXP. Only a FlowBook business has it; an admin can still switch it on for one business or one type.
const FLOWBOOK_KEYS = PLAN_FEATURE_KEYS.filter((k) => k.startsWith('flowbook'));
const NOT_FOOD = ['reservations', 'integrations', 'qr_ordering', 'multi_brand', 'delivery_fleet', 'tables', 'kitchen', 'counter_token'];
const SHOP_OFF = [...NOT_FOOD, ...SALON_KEYS, ...GYM_KEYS, ...GAMING_KEYS, ...AP_KEYS, ...CL_KEYS, 'wholesale_pricing', ...FLOWBOOK_KEYS];
const FOOD_OFF = ['estimates', ...SALON_KEYS, ...WHOLESALE_KEYS, ...GYM_KEYS, ...GAMING_KEYS, ...AP_KEYS, ...CL_KEYS, ...FLOWBOOK_KEYS];
export const INDUSTRY_OFF = {
  RESTAURANT: FOOD_OFF, CAFE: FOOD_OFF, RACING: FOOD_OFF,
  GAMING_CAFE: FOOD_OFF.filter((k) => !GAMING_KEYS.includes(k)),                    // a lounge keeps the table floor, kitchen and QR menu for its food and drink
  CLOUD_KITCHEN: [...FOOD_OFF, 'reservations', 'qr_ordering', 'tables'],           // no dining room
  SALON: [...NOT_FOOD, ...WHOLESALE_KEYS, ...GYM_KEYS, ...GAMING_KEYS, ...AP_KEYS, ...CL_KEYS, ...FLOWBOOK_KEYS],                             // appointments, not table bookings
  GYM: [...NOT_FOOD, ...SALON_KEYS, ...WHOLESALE_KEYS, ...GAMING_KEYS, ...AP_KEYS, ...CL_KEYS, 'integrations', ...FLOWBOOK_KEYS],
  MECHANIC: SHOP_OFF.filter((k) => !AP_KEYS.includes(k)),                           // a garage runs on the parts engines with the workshop always on
  AUTO_PARTS: SHOP_OFF.filter((k) => !AP_KEYS.includes(k)),                         // a parts shop is a shop: the till, stock center and batches stay; the parts tools are its own             // members and access; the till and loyalty stay
  RETAIL: SHOP_OFF, SUPERMARKET: SHOP_OFF, PHARMACY: SHOP_OFF,                      // these keep batches and expiry
  ELECTRONICS: [...SHOP_OFF, 'wholesale_batches'], CLOTHING: [...SHOP_OFF.filter((k) => !CL_KEYS.includes(k)), 'wholesale_batches'], SERVICES: [...SHOP_OFF, 'wholesale_batches'],
  WHOLESALE: [...NOT_FOOD, ...SALON_KEYS, ...GYM_KEYS, ...GAMING_KEYS, ...AP_KEYS, ...CL_KEYS, 'loyalty', 'estimates', ...FLOWBOOK_KEYS], DISTRIBUTOR: [...NOT_FOOD, ...SALON_KEYS, ...GYM_KEYS, ...GAMING_KEYS, ...AP_KEYS, ...CL_KEYS, 'loyalty', 'estimates', ...FLOWBOOK_KEYS],
  OTHER: FLOWBOOK_KEYS
};

/** What the industry's own defaults say for this business type, in the same shape as a feature_flags object: { key: false }. */
export const industryDefaults = (businessType) => Object.fromEntries((INDUSTRY_OFF[String(businessType || '').toUpperCase()] || []).map((key) => [key, false]));

/**
 * `sources` is [plan flags, business-type flags for this plan]; `businessType` adds that industry's defaults, which
 * the business-type flags can turn back on with an explicit `true`.
 */
/** Features nobody has until they buy the add-on (or the Enterprise plan turns them on for the business type): the add-on grants it as a per-business override. */
export const ADDON_ONLY = ['payroll'];
export const WORKSHOP_KEYS = ['ap_jobcards', 'ap_staff'];   // what "mechanic mode" switches on for a spare parts shop
/* onTrial: add-on-only features (payroll) are on for every industry while the business is on its free trial; an admin's explicit off still wins. */
export const effectiveFeatureFlags = (sources, overrides, businessType, workshopMode, onTrial = false) => {
  overrides ??= {};
  const typeFlags = sources?.[1] || {};
  const off = new Set([...Object.keys(industryDefaults(businessType)), ...(onTrial ? [] : ADDON_ONLY)].filter((key) => typeFlags[key] !== true));
  // mechanic mode is the owner's own switch: off hides the workshop tools (an admin override that forces one on still wins). Unknown (not loaded) leaves them as they are.
  if (String(businessType).toUpperCase() === 'AUTO_PARTS' && workshopMode === false) WORKSHOP_KEYS.forEach((k) => off.add(k));
  const merged = {};
  for (const key of PLAN_FEATURE_KEYS) {
    if (overrides[key] === true) continue;   // forced on — skip the off-check below entirely
    if (overrides[key] === false || off.has(key) || sources.some((flags) => flags?.[key] === false)) merged[key] = false;
  }
  return merged;
};
