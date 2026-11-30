import { Image, Text, View } from 'react-native';
import Wheat from 'lucide-react-native/icons/wheat';
import Bean from 'lucide-react-native/icons/bean';
import Package from 'lucide-react-native/icons/package';
import Droplet from 'lucide-react-native/icons/droplet';
import Flame from 'lucide-react-native/icons/flame';
import Nut from 'lucide-react-native/icons/nut';
import Coffee from 'lucide-react-native/icons/coffee';
import Cookie from 'lucide-react-native/icons/cookie';
import UtensilsCrossed from 'lucide-react-native/icons/utensils-crossed';
import Soup from 'lucide-react-native/icons/soup';
import Milk from 'lucide-react-native/icons/milk';
import CupSoda from 'lucide-react-native/icons/cup-soda';
import Candy from 'lucide-react-native/icons/candy';
import HandHeart from 'lucide-react-native/icons/hand-heart';
import SprayCan from 'lucide-react-native/icons/spray-can';
import Flower2 from 'lucide-react-native/icons/flower-2';
import { API_URL } from './session.ts';
import { logoSrc } from './logo.ts';
import { firstLetter, lookFor } from './categoryIcon.ts';
import { color } from './ui.tsx';

const ICONS: Record<string, typeof Wheat> = { wheat: Wheat, bean: Bean, package: Package, droplet: Droplet, flame: Flame, nut: Nut, coffee: Coffee, cookie: Cookie, 'utensils-crossed': UtensilsCrossed, soup: Soup, milk: Milk, 'cup-soda': CupSoda, candy: Candy, 'hand-heart': HandHeart, 'spray-can': SprayCan, 'flower-2': Flower2 };

/* The square beside a product: its photo, else its category's icon, else its first letter. `shop` (grocery shops) turns the icons on:
   the word list behind them is a grocery one, so a restaurant's dishes keep to photos and letters. */
export default function ProductThumb({ name, category, image, shop, size = 44 }: { name: string; category?: string | null; image?: string | null; shop: boolean; size?: number }) {
  const box = { width: size, height: size, borderRadius: size / 4, borderCurve: 'continuous' as const, alignItems: 'center' as const, justifyContent: 'center' as const };
  const src = logoSrc(image, API_URL);
  if (src) return <Image source={{ uri: src }} accessibilityIgnoresInvertColors style={[box, { backgroundColor: color.wash }]} resizeMode="cover" />;
  const look = shop ? lookFor(category, name) : null;
  const Icon = look ? ICONS[look[0]] : null;
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[box, { backgroundColor: look ? look[1] : color.wash }]}>
      {Icon && look ? <Icon size={size / 2} color={look[2]} strokeWidth={1.8} /> : <Text style={{ fontSize: size * 0.4, fontWeight: '700', color: color.brand }}>{firstLetter(name)}</Text>}
    </View>
  );
}
