import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from './icons.tsx';
import ProductThumb from './ProductThumb.tsx';
import { useScope } from './local.ts';
import { useSyncState } from './sync.ts';
import { add } from './sale.ts';
import { pname, type Product } from './catalog.ts';
import { rupees, toPaise } from './money.ts';
import { t } from './i18n.ts';
import { SectionTitle, color } from './ui.tsx';
import { radius, shadow } from './theme.ts';

/* "The same again": the last things sold, each one tap from the bill. Names and prices come from this phone's own product list, so the
   price is today's. Nothing to show: nothing is drawn. */
export default function RecentlySold({ ids, shop }: { ids: number[]; shop: boolean }) {
  const scope = useScope();
  const sync = useSyncState();
  const [items, setItems] = useState<Product[]>([]);
  const [added, setAdded] = useState('');
  const wanted = ids.join(',');

  useEffect(() => {
    let alive = true;
    if (!scope) return;
    void Promise.all(ids.map((id) => scope.catalog.byId(id))).then((found) => { if (alive) setItems(found.filter((p): p is Product => !!p && p.is_available !== false)); });
    return () => { alive = false; };
  }, [scope, wanted, sync.syncedAt]);   // eslint-disable-line react-hooks/exhaustive-deps

  if (!items.length) return null;
  const pick = (p: Product) => {
    if (p.modifier_group_ids?.length) { router.push({ pathname: '/options', params: { id: String(p.product_id) } }); return; }   // size, milk, sugar... first
    add(p); setAdded(pname(p));
  };
  return (
    <>
      <SectionTitle>{t('Recently sold')}</SectionTitle>
      <View style={{ marginHorizontal: 16, borderRadius: radius.card, borderCurve: 'continuous', borderWidth: 1, borderColor: color.line, backgroundColor: color.card, overflow: 'hidden', boxShadow: shadow.card }}>
        {items.map((p, k) => (
          <View key={p.product_id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: k ? 1 : 0, borderTopColor: color.line }}>
            <ProductThumb name={p.name} category={p.category_name} image={p.image_url} shop={shop} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text numberOfLines={1} style={{ color: color.ink, fontSize: 15, fontWeight: '600' }}>{pname(p)}</Text>
              <Text style={{ color: color.soft, fontSize: 13, fontVariant: ['tabular-nums'] }}>{rupees(toPaise(p.selling_price))}</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={t('Add {name} to the bill', { name: pname(p) })} onPress={() => pick(p)}
              style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: color.action, opacity: pressed ? 0.7 : 1 })}>
              <Ionicons name="add" size={24} color={color.onAction} />
            </Pressable>
          </View>
        ))}
      </View>
      {added ? (
        <Pressable accessibilityRole="button" accessibilityLiveRegion="polite" onPress={() => router.navigate('/sell')} style={{ marginHorizontal: 16, minHeight: 48, justifyContent: 'center' }}>
          <Text style={{ color: color.ok, fontWeight: '600' }}>{t('{name} added to the bill.', { name: added })} <Text style={{ color: color.brand, fontWeight: '700' }}>{t('Open the bill')}</Text></Text>
        </Pressable>
      ) : null}
    </>
  );
}
