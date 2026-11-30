import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { SHOP_TYPES, categoryBody, missingStandard, suggestedChoice } from './categorySuggest.ts';
import { hasFeature } from './access.ts';
import { api, currentBusiness, useSession } from './session.ts';
import { t } from './i18n.ts';
import { Chips, Soft } from './ui.tsx';

type Cat = { category_id: number; name: string };

/* The category of a new product: picked from the name in retail shops, until the person taps another. `body` goes with the new product. */
export const useCategory = (itemName: string, resetKey: string | null = '', start: string | null = null, shared = '') => {   // `shared`: what other shops file this barcode under
  const me = currentBusiness(useSession());
  const on = SHOP_TYPES.includes(me?.business_type ?? '') && hasFeature(me, 'category_suggest');
  const [categories, setCategories] = useState<Cat[]>([]);
  const [picked, setPicked] = useState<string | null>(null);   // null: nothing tapped yet, so follow the name
  const [all, setAll] = useState(false);
  useEffect(() => { setPicked(start); setAll(false); void api.get<Cat[]>('/categories').then(setCategories).catch(() => {}); }, [resetKey]);
  const theirs = shared && (on || categories.length) ? String(categories.find((c) => c.name.toLowerCase() === shared.toLowerCase())?.category_id ?? `new:${shared}`) : '';
  const suggested = theirs || (on ? suggestedChoice(itemName, categories) : '');
  const value = picked ?? suggested;
  return { on, categories, value, suggested, picked, setPicked, all, setAll, body: categoryBody(value) };
};

export default function CategoryPick({ cat }: { cat: ReturnType<typeof useCategory> }) {
  if (!cat.on && !cat.categories.length) return null;
  const own = cat.categories.map((c) => ({ id: String(c.category_id), label: c.name }));
  // a category that does not exist yet (suggested, or tapped) and the suggestion come first, where they can be seen
  const fresh = [...new Set([cat.suggested, cat.picked ?? ''].filter((v) => v.startsWith('new:')))].map((v) => ({ id: v, label: v.slice(4) }));
  const front = [...fresh, ...own.filter((c) => c.id === cat.suggested)];
  const rest = cat.on && cat.all ? missingStandard(cat.categories).map((n) => ({ id: `new:${n}`, label: n })).filter((c) => !front.some((f) => f.id === c.id)) : [];
  const items = [{ id: '', label: 'None' }, ...front, ...own.filter((c) => !front.some((f) => f.id === c.id)), ...rest, ...(cat.on && !cat.all ? [{ id: 'more', label: 'More categories' }] : [])];
  return (
    <View style={{ gap: 4 }}>
      <Soft>{t('Category')}</Soft>
      <Chips items={items} value={cat.value} onChange={(v) => { if (v === 'more') cat.setAll(true); else cat.setPicked(v); }} />
      {cat.picked === null && cat.value ? <Soft>{t('Picked from the name. Tap another to change it.')}</Soft> : null}
    </View>
  );
}
