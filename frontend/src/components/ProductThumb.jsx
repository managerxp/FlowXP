import { Wheat, Bean, Package, Droplet, Flame, Nut, Coffee, Cookie, UtensilsCrossed, Soup, Milk, CupSoda, Candy, HandHeart, SprayCan, Flower2 } from 'lucide-react';
import { firstLetter, lookFor } from '../lib/categoryIcon.js';

const ICONS = { wheat: Wheat, bean: Bean, package: Package, droplet: Droplet, flame: Flame, nut: Nut, coffee: Coffee, cookie: Cookie, 'utensils-crossed': UtensilsCrossed, soup: Soup, milk: Milk, 'cup-soda': CupSoda, candy: Candy, 'hand-heart': HandHeart, 'spray-can': SprayCan, 'flower-2': Flower2 };

/* The square beside a product: its photo, else its category's icon, else its first letter. `shop` (grocery shops) turns the icons on:
   the word list behind them is a grocery one, so a restaurant's dishes keep to photos and letters. */
const ProductThumb = ({ name, category, image, shop, className = 'h-10 w-10' }) => {
  if (image) return <img src={image} alt="" loading="lazy" className={`${className} shrink-0 rounded-lg object-cover`} />;
  const look = shop ? lookFor(category, name) : null;
  const Icon = look ? ICONS[look[0]] : null;
  return (
    <span aria-hidden="true" className={`${className} flex shrink-0 items-center justify-center rounded-lg ${look ? '' : 'bg-surface-3 text-small font-semibold text-ink-500'}`}
          style={look ? { backgroundColor: look[1], color: look[2] } : undefined}>
      {Icon ? <Icon className="h-1/2 w-1/2" strokeWidth={1.8} /> : firstLetter(name)}
    </span>
  );
};

export default ProductThumb;
