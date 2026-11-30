/*
 * The ready-made grocery list for a new retail shop or supermarket: tick what you sell, type your price, done.
 * It holds names, units and GST rates only. NO prices (they differ shop to shop and pack to pack) and NO barcodes or HSN codes
 * (a wrong one is worse than none). The website and the phone both read it from here.
 *
 * GST: the rates in force from 22 September 2025 (56th GST Council; PIB releases 2163555 and 2164586). Loose, unpackaged rice, flour,
 * dals and jaggery are nil; the same goods pre-packed and labelled are 5%. The shop can change any rate before adding, and later.
 * Categories are the standard ones of the category suggestions (frontend/src/lib/categorySuggest.js).
 */
import { importProducts } from './retailImport.js';
import { StockError } from './retailStock.js';

export const STARTER_TYPES = ['RETAIL', 'SUPERMARKET'];
export const STARTER_RATES = [0, 5, 18, 40];

/* 'name|gst' sold by the piece; a third part 'kg' means loose, by weight */
const LIST = {
  'Rice & grains': ['Sona Masoori Rice (loose)|0|kg', 'Basmati Rice (loose)|0|kg', 'Ponni Rice (loose)|0|kg', 'Idli Rice (loose)|0|kg', 'Wheat (loose)|0|kg', 'Ragi (loose)|0|kg', 'Jowar (loose)|0|kg', 'Bajra (loose)|0|kg', 'Poha (loose)|0|kg',
    'India Gate Basmati Rice 1 kg|5', 'India Gate Basmati Rice 5 kg|5', 'Daawat Basmati Rice 1 kg|5', 'Sona Masoori Rice 5 kg|5', 'Sona Masoori Rice 25 kg|5'],
  'Flour': ['Wheat Atta (loose)|0|kg', 'Maida (loose)|0|kg', 'Besan (loose)|0|kg', 'Sooji Rava (loose)|0|kg', 'Rice Flour (loose)|0|kg',
    'Aashirvaad Atta 1 kg|5', 'Aashirvaad Atta 5 kg|5', 'Aashirvaad Atta 10 kg|5', 'Fortune Chakki Atta 5 kg|5', 'Pillsbury Atta 5 kg|5', 'Maida 500 g|5', 'Besan 500 g|5', 'Sooji Rava 500 g|5', 'Rice Flour 500 g|5', 'Ragi Flour 500 g|5', 'Corn Flour 100 g|5'],
  'Dals & pulses': ['Toor Dal (loose)|0|kg', 'Urad Dal (loose)|0|kg', 'Moong Dal (loose)|0|kg', 'Chana Dal (loose)|0|kg', 'Masoor Dal (loose)|0|kg', 'Whole Moong (loose)|0|kg', 'Rajma (loose)|0|kg', 'Kabuli Chana (loose)|0|kg', 'Kala Chana (loose)|0|kg',
    'Toor Dal 1 kg|5', 'Urad Dal 1 kg|5', 'Moong Dal 500 g|5', 'Chana Dal 500 g|5', 'Rajma 500 g|5', 'Kabuli Chana 500 g|5', 'Nutrela Soya Chunks 200 g|5'],
  'Sugar, salt & jaggery': ['Sugar (loose)|5|kg', 'Jaggery (loose)|0|kg', 'Sugar 1 kg|5', 'Sugar 5 kg|5', 'Brown Sugar 500 g|5', 'Jaggery 500 g|5', 'Jaggery Powder 500 g|5', 'Tata Salt 1 kg|0', 'Aashirvaad Salt 1 kg|0', 'Tata Rock Salt 1 kg|0', 'Crystal Salt 1 kg|0', 'Black Salt 100 g|0'],
  'Edible oil & ghee': ['Fortune Sunflower Oil 1 L|5', 'Fortune Sunflower Oil 5 L|5', 'Saffola Gold Oil 1 L|5', 'Sundrop Heart Oil 1 L|5', 'Gemini Sunflower Oil 1 L|5', 'Fortune Mustard Oil 1 L|5', 'Groundnut Oil 1 L|5', 'Fortune Soyabean Oil 1 L|5', 'Fortune Rice Bran Oil 1 L|5', 'Parachute Coconut Oil 500 ml|5', 'Gingelly Oil 500 ml|5', 'Palm Oil 1 L|5', 'Dalda Vanaspati 1 L|5',
    'Amul Ghee 500 ml|5', 'Amul Ghee 1 L|5', 'Nandini Ghee 500 ml|5', 'GRB Ghee 500 ml|5'],
  'Spices & masala': ['Turmeric Powder 100 g|5', 'Red Chilli Powder 100 g|5', 'Red Chilli Powder 500 g|5', 'Coriander Powder 100 g|5', 'Cumin Seeds (Jeera) 100 g|5', 'Mustard Seeds 100 g|5', 'Black Pepper 50 g|5', 'Green Cardamom 10 g|5', 'Cloves 50 g|5', 'Cinnamon 50 g|5', 'Fenugreek Seeds (Methi) 100 g|5', 'Fennel Seeds (Saunf) 100 g|5', 'Ajwain 100 g|5', 'LG Hing 50 g|5', 'Tamarind 500 g|5', 'Dry Red Chilli 100 g|5',
    'MDH Garam Masala 100 g|5', 'Everest Garam Masala 100 g|5', 'Everest Sambhar Masala 100 g|5', 'MTR Sambar Powder 100 g|5', 'MTR Rasam Powder 100 g|5', 'Everest Chicken Masala 100 g|5', 'Everest Meat Masala 100 g|5', 'Everest Chaat Masala 100 g|5', 'MDH Kitchen King Masala 100 g|5', 'Everest Pav Bhaji Masala 100 g|5', 'MDH Chana Masala 100 g|5'],
  'Dry fruits & nuts': ['Cashew Nuts 100 g|5', 'Cashew Nuts 500 g|5', 'Almonds 100 g|5', 'Almonds 500 g|5', 'Raisins 100 g|5', 'Pistachios 100 g|5', 'Walnuts 100 g|5', 'Dates 500 g|5', 'Dried Figs (Anjeer) 100 g|5', 'Peanuts 500 g|5'],
  'Tea & coffee': ['Tata Tea Gold 250 g|5', 'Tata Tea Premium 500 g|5', 'Red Label Tea 250 g|5', 'Red Label Tea 500 g|5', 'Taj Mahal Tea 250 g|5', 'Wagh Bakri Tea 250 g|5', '3 Roses Tea 250 g|5', 'Tetley Green Tea 25 bags|5',
    'Bru Instant Coffee 50 g|5', 'Bru Instant Coffee 100 g|5', 'Nescafe Classic Coffee 50 g|5', 'Nescafe Sunrise Coffee 50 g|5', 'Filter Coffee Powder 200 g|5'],
  'Biscuits & snacks': ['Parle-G Biscuit|5', 'Parle Monaco Biscuit|5', 'Parle Krackjack Biscuit|5', 'Britannia Marie Gold Biscuit|5', 'Britannia Good Day Biscuit|5', 'Britannia Milk Bikis Biscuit|5', 'Britannia 50-50 Biscuit|5', 'Britannia Bourbon Biscuit|5', 'Oreo Biscuit|5', 'Sunfeast Dark Fantasy Biscuit|5', 'Britannia Rusk|5',
    "Lay's Potato Chips|5", 'Kurkure|5', 'Bingo Mad Angles|5', 'Haldiram Aloo Bhujia 200 g|5', 'Haldiram Moong Dal Namkeen 200 g|5', 'Haldiram Mixture 200 g|5', 'Banana Chips 200 g|5', 'Act II Popcorn|5'],
  'Breakfast & ready to cook': ['Maggi Noodles 70 g|5', 'Maggi Noodles 280 g|5', 'Yippee Noodles 70 g|5', 'Top Ramen Noodles|5', 'Macaroni Pasta 500 g|5', 'Vermicelli 400 g|5', "Kellogg's Corn Flakes 250 g|5", "Kellogg's Chocos 250 g|5", 'Quaker Oats 1 kg|5', 'Saffola Oats 1 kg|5', 'Muesli 500 g|5', 'MTR Rava Idli Mix 500 g|5', 'MTR Dosa Mix 500 g|5', 'Gits Gulab Jamun Mix 200 g|5', 'Idli Dosa Batter 1 kg|5', 'Knorr Soup|5', 'Papad 200 g|0'],
  'Sauces, spreads & pickles': ['Kissan Tomato Ketchup 500 g|5', 'Maggi Tomato Ketchup 500 g|5', 'Maggi Hot & Sweet Sauce 500 g|5', 'Ching\'s Schezwan Chutney 250 g|5', 'Soya Sauce 200 g|5', 'Green Chilli Sauce 200 g|5', 'Vinegar 500 ml|5', 'Veg Mayonnaise 250 g|5',
    'Peanut Butter 350 g|5', 'Kissan Mixed Fruit Jam 500 g|5', 'Nutella 350 g|5', 'Dabur Honey 250 g|5', 'Dabur Honey 500 g|5', 'Mango Pickle 400 g|5', 'Lime Pickle 400 g|5', 'Mixed Pickle 400 g|5', 'Ginger Garlic Paste 200 g|5'],
  'Dairy & eggs': ['Milk Pouch 500 ml|0', 'Milk Pouch 1 L|0', 'Amul Taaza UHT Milk 1 L|0', 'Eggs (1 piece)|0', 'Paneer 200 g|0', 'Curd 400 g|5', 'Buttermilk 200 ml|5', 'Lassi 200 ml|5', 'Amul Butter 100 g|5', 'Amul Butter 500 g|5', 'Amul Cheese Slices 200 g|5', 'Amul Cheese Cubes 200 g|5', 'Amul Fresh Cream 250 ml|5', 'Milkmaid Condensed Milk 400 g|5', 'Amulya Milk Powder 500 g|5', 'Bread|0'],
  'Beverages': ['Packaged Drinking Water 1 L|5', 'Packaged Drinking Water 500 ml|5', 'Club Soda 750 ml|5', 'Coca-Cola 750 ml|40', 'Thums Up 750 ml|40', 'Pepsi 750 ml|40', 'Sprite 750 ml|40', 'Fanta 750 ml|40', 'Mountain Dew 750 ml|40', 'Red Bull 250 ml|40', 'Sting Energy Drink 250 ml|40',
    'Maaza 600 ml|5', 'Frooti 200 ml|5', 'Real Fruit Juice 1 L|5', 'Tropicana Juice 1 L|5', 'Rasna|5', 'Rooh Afza 750 ml|5', 'Horlicks 500 g|5', 'Bournvita 500 g|5', 'Boost 500 g|5', 'Glucon-D 450 g|5'],
  'Chocolates & sweets': ['Cadbury Dairy Milk|5', 'Cadbury 5 Star|5', 'Cadbury Perk|5', 'Nestle KitKat|5', 'Nestle Munch|5', 'Cadbury Gems|5', 'Eclairs Toffee (pack)|5', 'Alpenliebe Candy (pack)|5', 'Chewing Gum|5', 'Haldiram Soan Papdi 250 g|5', 'Gulab Jamun Tin 1 kg|5'],
  'Personal care': ['Lux Soap|5', 'Lifebuoy Soap|5', 'Dettol Soap|5', 'Santoor Soap|5', 'Dove Soap|5', 'Pears Soap|5', 'Mysore Sandal Soap|5', 'Clinic Plus Shampoo Sachet|5', 'Clinic Plus Shampoo 175 ml|5', 'Sunsilk Shampoo 180 ml|5', 'Head & Shoulders Shampoo 180 ml|5',
    'Parachute Hair Oil 200 ml|5', 'Dabur Amla Hair Oil 180 ml|5', 'Bajaj Almond Hair Oil 190 ml|5', 'Colgate Toothpaste 100 g|5', 'Pepsodent Toothpaste 100 g|5', 'Closeup Toothpaste 80 g|5', 'Colgate Toothbrush|5', 'Colgate Tooth Powder 100 g|5', "Pond's Talcum Powder 100 g|5", 'Shaving Cream 70 g|5',
    'Gillette Razor|18', 'Himalaya Face Wash 100 ml|18', 'Fair & Lovely Face Cream 50 g|18', 'Vaseline Body Lotion 100 ml|18', 'Fogg Deodorant 150 ml|18', 'Dettol Handwash 200 ml|18', 'Whisper Sanitary Pads|0', 'Stayfree Sanitary Pads|0', 'Baby Diapers (pack)|5'],
  'Household & cleaning': ['Surf Excel Detergent Powder 1 kg|18', 'Ariel Detergent Powder 1 kg|18', 'Tide Detergent Powder 1 kg|18', 'Wheel Detergent Powder 1 kg|18', 'Rin Detergent Bar|18', 'Comfort Fabric Conditioner 200 ml|18', 'Vim Dishwash Bar|18', 'Vim Dishwash Liquid 250 ml|18', 'Lizol Floor Cleaner 500 ml|18', 'Harpic Toilet Cleaner 500 ml|18', 'Phenyl 1 L|18', 'Good Knight Mosquito Refill|18', 'All Out Mosquito Refill|18', 'Odonil Room Freshener|18', 'Garbage Bags (pack)|18', 'Paper Napkins (pack)|18', 'Broom|0', 'Match Box (pack)|5', 'Candles (pack)|5'],
  'Pooja items': ['Cycle Agarbatti|5', 'Mangaldeep Agarbatti|5', 'Dhoop Sticks|5', 'Sambrani Cups|5', 'Kumkum 100 g|0']
};

export const STARTER_ITEMS = Object.entries(LIST).flatMap(([category, rows]) => rows.map((row) => {
  const [name, rate, unit = 'pc'] = row.split('|');
  return { name, category, unit, tax_rate: Number(rate) };
}));

const key = (name) => String(name ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const BY_NAME = new Map(STARTER_ITEMS.map((i) => [key(i.name), i]));

const haveNames = async (db, businessId) => new Set((await db.query(`SELECT name FROM products WHERE business_id = $1 AND status = 'ACTIVE'`, [businessId])).rows.map((r) => key(r.name)));
const gstOn = async (db, businessId) => Boolean((await db.query(`SELECT gst_enabled FROM businesses WHERE business_id = $1`, [businessId])).rows[0]?.gst_enabled);

export const starterList = async (db, businessId) => {
  const [have, gst] = [await haveNames(db, businessId), await gstOn(db, businessId)];
  return { gst_enabled: gst, rates: STARTER_RATES, items: STARTER_ITEMS.map((i) => ({ ...i, tax_rate: gst ? i.tax_rate : 0, have: have.has(key(i.name)) })) };
};

/*
 * picks: [{ name (from the list), price, stock?, tax_rate? }]. Run inside a transaction: all of them or none.
 * An item the shop already has (by name) is skipped, so a double tap or two devices never make it twice.
 */
export const addStarterItems = async (db, { tenant, userId, picks }) => {
  if (!Array.isArray(picks) || !picks.length) throw new StockError(400, 'Choose at least one item');
  if (picks.length > STARTER_ITEMS.length) throw new StockError(400, 'Too many items at once');
  await db.query(`SELECT pg_advisory_xact_lock(7312, $1)`, [tenant.businessId]);
  const have = await haveNames(db, tenant.businessId);
  const gst = await gstOn(db, tenant.businessId);
  const rows = []; let skipped = 0;
  for (const pick of picks) {
    const item = BY_NAME.get(key(pick?.name));
    if (!item) throw new StockError(400, 'That item is not in the ready-made list');
    const price = Number(pick.price);
    if (!(price > 0 && price <= 1000000)) throw new StockError(400, `${item.name}: enter your selling price`);
    const stock = pick.stock === undefined || pick.stock === null || pick.stock === '' ? 0 : Number(pick.stock);
    if (!(stock >= 0 && stock <= 1000000)) throw new StockError(400, `${item.name}: stock must be zero or more`);
    const rate = pick.tax_rate === undefined || pick.tax_rate === null ? item.tax_rate : Number(pick.tax_rate);
    if (!STARTER_RATES.includes(rate)) throw new StockError(400, `${item.name}: GST must be ${STARTER_RATES.join(', ')}`);
    if (have.has(key(item.name))) { skipped += 1; continue; }
    have.add(key(item.name));
    rows.push({ name: item.name, category: item.category, unit: item.unit, selling_price: price, tax_rate: gst ? rate : 0, opening_stock: stock || '' });
  }
  if (!rows.length) return { created: 0, skipped };
  const done = await importProducts(db, { tenant, userId, rows, mode: 'create', apply: true, shelfPrice: true });
  if (!done.applied) throw new StockError(400, done.errors[0]?.message || 'Could not add these items');
  return { created: done.created, skipped };
};
