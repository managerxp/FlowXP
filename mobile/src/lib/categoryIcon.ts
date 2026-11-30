/*
 * A picture for a product with no photo: its category's icon on a soft square, so a list is easy to read at a glance, even by someone who
 * reads slowly. The shop's own category decides; with none (or one we do not know), the product's name does. Nothing known: no icon, and the
 * screen shows the first letter. The icons are Lucide, the set the app already uses.
 */
import { RULES, ownCategory, suggestCategory } from './categorySuggest.ts';

export type Look = [icon: string, back: string, ink: string];
export const LOOKS: Record<string, Look> = {
  'Rice & grains': ['wheat', '#fdf3d7', '#8a6100'],
  'Flour': ['wheat', '#efeaff', '#5b45b8'],
  'Dals & pulses': ['bean', '#fdeadf', '#a8461a'],
  'Sugar, salt & jaggery': ['package', '#fff1d6', '#9a5b00'],
  'Edible oil & ghee': ['droplet', '#ddf5f8', '#0b6c7a'],
  'Spices & masala': ['flame', '#e2f5e9', '#1d6b3f'],
  'Dry fruits & nuts': ['nut', '#f4ebe2', '#7a4b21'],
  'Tea & coffee': ['coffee', '#fde6ef', '#a12a63'],
  'Biscuits & snacks': ['cookie', '#e8e9fd', '#3a3fae'],
  'Breakfast & ready to cook': ['utensils-crossed', '#e0f4ec', '#14684a'],
  'Sauces, spreads & pickles': ['soup', '#fde8e4', '#a53422'],
  'Dairy & eggs': ['milk', '#e3f0fd', '#1d5a99'],
  'Beverages': ['cup-soda', '#e4ecff', '#2b4fb0'],
  'Chocolates & sweets': ['candy', '#e7e8f6', '#33387a'],
  'Personal care': ['hand-heart', '#fde7ea', '#a62f45'],
  'Household & cleaning': ['spray-can', '#fff0db', '#935500'],
  'Pooja items': ['flower-2', '#f6e8fb', '#7b2f93']
};

export const kindOf = (category: string | null | undefined, name: string): string | null => {
  if (category) {
    const own = [{ category_id: 0, name: category }];
    const rule = RULES.find((r) => ownCategory(r.name, own));
    if (rule) return rule.name;
  }
  return suggestCategory(category ?? '') ?? suggestCategory(name);
};

export const lookFor = (category: string | null | undefined, name: string): Look | null => LOOKS[kindOf(category, name) ?? ''] ?? null;
export const firstLetter = (name: string): string => (Array.from(name.trim())[0] ?? '?').toUpperCase();
