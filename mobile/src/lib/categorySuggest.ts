/*
 * "Peanut butter" -> "Sauces, spreads & pickles": which category a new grocery item probably belongs to, from its name. A built-in word
 * list, so it answers at once, costs nothing and works with no internet. It only ever SUGGESTS (one tap changes it), and a name it does not
 * know gets nothing rather than a guess. A copy of frontend/src/lib/categorySuggest.js with types: change both (a test keeps them equal).
 *
 * `is` words say what the thing IS and win over `has` words, which are often only an ingredient or flavour: "Milk Biscuit" is a biscuit,
 * "Masala Noodles" are noodles, "Chilli Sauce" is a sauce. Among equals, the longer phrase wins ("peanut butter" over "butter"), then the
 * one later in the name. `also` are names a shop may already use for the same category.
 */
export const SHOP_TYPES = ['RETAIL', 'SUPERMARKET'];

export type Rule = { name: string; also: string[]; is: string[]; has: string[] };
type Cat = { category_id: number; name: string };

export const RULES: Rule[] = [
  { name: 'Rice & grains', also: ['rice', 'grains'],
    is: ['basmati rice', 'sona masoori', 'ponni rice', 'idli rice', 'brown rice'],
    has: ['rice', 'wheat', 'ragi', 'jowar', 'bajra', 'millet', 'barley', 'quinoa', 'poha', 'aval', 'murmura'] },
  { name: 'Flour', also: ['flour', 'atta', 'atta and flour'],
    is: ['atta', 'flour', 'maida', 'besan', 'sooji', 'suji', 'rava', 'gram flour', 'rice flour', 'corn flour'], has: [] },
  { name: 'Dals & pulses', also: ['dal', 'dals', 'pulses'],
    is: ['dal', 'dhal', 'toor dal', 'urad dal', 'moong dal', 'chana dal', 'masoor dal', 'rajma', 'kabuli chana', 'chickpea', 'lentil', 'pulse', 'soya chunk'],
    has: ['toor', 'urad', 'moong', 'chana', 'masoor'] },
  { name: 'Sugar, salt & jaggery', also: ['sugar', 'salt', 'sugar and salt'],
    is: ['jaggery', 'mishri', 'rock salt', 'black salt', 'iodised salt', 'brown sugar'], has: ['sugar', 'salt', 'gur'] },
  { name: 'Edible oil & ghee', also: ['oil', 'oils', 'edible oil', 'oil and ghee'],
    is: ['ghee', 'vanaspati', 'cooking oil', 'edible oil', 'refined oil', 'sunflower oil', 'groundnut oil', 'mustard oil', 'soyabean oil', 'soybean oil', 'rice bran oil', 'olive oil', 'sesame oil', 'gingelly oil', 'palm oil', 'coconut oil'], has: [] },
  { name: 'Spices & masala', also: ['spices', 'masala', 'masalas'],
    is: ['garam masala', 'chilli powder', 'chili powder', 'turmeric', 'haldi', 'coriander powder', 'jeera', 'cumin', 'black pepper', 'cardamom', 'elaichi', 'clove', 'cinnamon', 'mustard seed', 'hing', 'asafoetida', 'sambar powder', 'rasam powder', 'chat masala'],
    has: ['masala', 'chilli', 'chili', 'coriander', 'pepper', 'methi', 'ajwain', 'saunf', 'tamarind'] },
  { name: 'Dry fruits & nuts', also: ['dry fruits', 'nuts'],
    is: ['dry fruit', 'cashew nut', 'raisin', 'kishmish', 'pista', 'pistachio', 'walnut', 'dried fig', 'anjeer'], has: ['cashew', 'kaju', 'almond', 'badam', 'peanut', 'groundnut', 'date'] },
  { name: 'Tea & coffee', also: ['tea', 'coffee'],
    is: ['tea powder', 'tea bag', 'green tea', 'chai patti', 'coffee powder', 'instant coffee', 'filter coffee'], has: ['tea', 'coffee', 'chai'] },
  { name: 'Biscuits & snacks', also: ['biscuits', 'snacks'],
    is: ['biscuit', 'cookie', 'chip', 'namkeen', 'bhujia', 'mixture', 'wafer', 'rusk', 'khari', 'popcorn', 'kurkure', 'murukku', 'cracker', 'parle g'], has: [] },
  { name: 'Breakfast & ready to cook', also: ['breakfast', 'ready to cook', 'noodles'],
    is: ['noodle', 'pasta', 'macaroni', 'vermicelli', 'semiya', 'oat', 'cornflake', 'corn flake', 'muesli', 'idli mix', 'dosa mix', 'dosa batter', 'upma mix', 'ready to eat', 'ready to cook', 'soup'], has: ['maggi'] },
  { name: 'Sauces, spreads & pickles', also: ['sauces', 'spreads', 'pickles', 'sauces and spreads'],
    is: ['peanut butter', 'sauce', 'ketchup', 'jam', 'pickle', 'achar', 'achaar', 'spread', 'mayonnaise', 'mayo', 'chutney', 'vinegar', 'honey', 'ginger garlic paste', 'tomato puree'], has: [] },
  { name: 'Dairy & eggs', also: ['dairy', 'dairy products', 'milk products'],
    is: ['paneer', 'curd', 'dahi', 'yogurt', 'yoghurt', 'cheese', 'buttermilk', 'lassi', 'egg', 'milk powder', 'fresh cream'], has: ['milk', 'butter'] },
  { name: 'Beverages', also: ['beverage', 'drinks', 'cold drinks', 'soft drinks'],
    is: ['juice', 'soft drink', 'cold drink', 'soda', 'cola', 'mineral water', 'drinking water', 'squash', 'sharbat', 'energy drink', 'coconut water'], has: ['drink'] },
  { name: 'Chocolates & sweets', also: ['chocolates', 'sweets', 'confectionery'],
    is: ['chocolate', 'candy', 'toffee', 'chewing gum', 'lollipop', 'mithai', 'soan papdi', 'laddu', 'barfi', 'dairy milk'], has: [] },
  { name: 'Personal care', also: ['cosmetics', 'toiletries'],
    is: ['soap', 'shampoo', 'toothpaste', 'toothbrush', 'tooth brush', 'tooth paste', 'face wash', 'hair oil', 'conditioner', 'body lotion', 'face cream', 'talcum', 'deodorant', 'shaving', 'razor', 'sanitary pad', 'diaper', 'hand wash', 'handwash', 'body wash'], has: [] },
  { name: 'Household & cleaning', also: ['household', 'cleaning', 'home care'],
    is: ['detergent', 'detergent soap', 'washing powder', 'washing soap', 'dishwash', 'dish wash', 'dishwash bar', 'floor cleaner', 'toilet cleaner', 'phenyl', 'bleach', 'scrubber', 'broom', 'garbage bag', 'tissue', 'napkin', 'mosquito', 'room freshener', 'fabric conditioner', 'matchbox', 'match box'], has: [] },
  { name: 'Pooja items', also: ['pooja', 'puja', 'puja items'],
    is: ['agarbatti', 'incense', 'camphor', 'kapur', 'kumkum', 'diya', 'cotton wick', 'dhoop', 'pooja oil', 'puja oil', 'sambrani'], has: [] }
];

/* words in lower case, plurals folded ("Chips" and "chip" are the same word, on both sides of the comparison) */
const words = (text: string): string[] => String(text ?? '').toLowerCase().replace(/&/g, ' and ').split(/[^a-z0-9]+/).filter(Boolean)
  .map((w: string) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w));

const PHRASES = RULES.flatMap((r) => [...r.is.map((p) => ({ name: r.name, strong: 1, w: words(p) })), ...r.has.map((p) => ({ name: r.name, strong: 0, w: words(p) }))]);

/** The standard category an item name belongs to, or null. */
export const suggestCategory = (itemName: string): string | null => {
  const hay = words(itemName);
  let best: { name: string; score: number[] } | null = null;
  for (const p of PHRASES) {
    for (let i = hay.length - p.w.length; i >= 0; i--) {
      if (!p.w.every((w, k) => hay[i + k] === w)) continue;
      const score = [p.strong, p.w.length, i + p.w.length];
      const better: number = !best ? 1 : score[0] - best.score[0] || score[1] - best.score[1] || score[2] - best.score[2];
      if (better > 0) best = { name: p.name, score };
      break;
    }
  }
  return best?.name ?? null;
};

const key = (name: string) => words(name).join(' ');

/** The shop's own category for a standard one: the same name, else one of the usual other names for it. */
export const ownCategory = (standard: string, categories: Cat[]): Cat | null => {
  const rule = RULES.find((r) => r.name === standard);
  for (const wanted of [standard, ...(rule?.also ?? [])]) {
    const found = categories.find((c) => key(c.name) === key(wanted));
    if (found) return found;
  }
  return null;
};

/** Standard categories the shop has no equivalent of yet. */
export const missingStandard = (categories: Cat[]): string[] => RULES.map((r) => r.name).filter((n) => !ownCategory(n, categories));

/*
 * A choice in a category picker is '' (none), a category id, or 'new:<name>' (made when the product is saved).
 * suggestedChoice is what the picker shows until the person picks something themselves.
 */
export const suggestedChoice = (itemName: string, categories: Cat[]): string => {
  const standard = suggestCategory(itemName);
  if (!standard) return '';
  const own = ownCategory(standard, categories);
  return own ? String(own.category_id) : `new:${standard}`;
};

/** What to send with the new product. */
export const categoryBody = (choice: string): { category_id?: number; category_name?: string } => (!choice ? {} : choice.startsWith('new:') ? { category_name: choice.slice(4) } : { category_id: Number(choice) });
