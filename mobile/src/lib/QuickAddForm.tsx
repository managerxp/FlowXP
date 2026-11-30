import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { QUICK_GST, emptySize, type QuickForm, type QuickSize } from './stockCount.ts';
import { unitChips } from './units.ts';
import { NO_HIT, findName, nameSources, type NameHit } from './barcodeName.ts';
import CategoryPick, { useCategory } from './CategoryPick.tsx';
import { MRP_TYPES } from './cart.ts';
import { api, currentBusiness, useSession } from './session.ts';
import { newKey } from './api.ts';
import { Ionicons } from './icons.tsx';
import Sheet from './Sheet.tsx';
import { t } from './i18n.ts';
import { Button, Chips, ErrorText, Soft, TextInput, color, s } from './ui.tsx';

/** The name for a just-scanned barcode, asked once per code. '' while looking, when unknown, or when switched off. */
export const useBarcodeName = (code: string | null): { hit: NameHit; looking: boolean } => {
  const me = currentBusiness(useSession());
  const [state, setState] = useState({ code: '', hit: NO_HIT, looking: false });
  useEffect(() => {
    if (!code) return;
    let live = true;
    setState({ code, hit: NO_HIT, looking: true });
    void findName(code, nameSources(me, api.get)).then((hit) => { if (live) setState({ code, hit, looking: false }); });
    return () => { live = false; };
  }, [code]);   // eslint-disable-line react-hooks/exhaustive-deps
  return state.code === code ? state : { hit: NO_HIT, looking: false };
};

/** What goes with the new product besides the typed boxes: its category, and whether the price already has GST in it. */
export type QuickExtra = { category_id?: number; category_name?: string; price_includes_tax?: boolean };

/*
 * A product that is not in the system yet, made while scanning or selling: the barcode, name, category, unit and selling price on top;
 * MRP and stock under More details; other sizes if there are any. `key` stays the same while the panel is open, so saving twice makes one
 * product. `counting`: a stock count asks for no stock or sizes (the count itself says how many).
 */
export default function QuickAddForm({ code, form, onChange, hit, looking, gstOn, error, busy, submitLabel, onSubmit, onCancel, counting = false, initial }: {
  code: string; form: QuickForm; onChange: (f: QuickForm) => void; hit: NameHit; looking: boolean; gstOn: boolean;
  error: string; busy: boolean; submitLabel: string; onSubmit: (extra: QuickExtra, key: string) => void; onCancel: () => void; counting?: boolean; initial?: QuickExtra;   // what was chosen the last time this item's form was open
}) {
  const me = currentBusiness(useSession());
  const category = useCategory(form.name, code, initial?.category_id ? String(initial.category_id) : initial?.category_name ? `new:${initial.category_name}` : null, hit.category);
  const [allUnits, setAllUnits] = useState(false);
  const [more, setMore] = useState(false);
  const [key] = useState(newKey);
  const price = useRef<TextInput>(null);
  const [pickingCategory, setPickingCategory] = useState(false);
  useEffect(() => { setPickingCategory(false); }, [category.picked]);   // a tap on a category closes the list again
  const latest = useRef(form);
  latest.current = form;
  // fill the name once it arrives, never over something already typed
  useEffect(() => { if (hit.name && !latest.current.name.trim()) onChange({ ...latest.current, name: hit.name }); }, [hit.name]);   // eslint-disable-line react-hooks/exhaustive-deps
  // a shop that does not charge GST is not asked about it
  useEffect(() => { if (!gstOn && latest.current.tax_rate !== '0') onChange({ ...latest.current, tax_rate: '0' }); }, [gstOn, code]);   // eslint-disable-line react-hooks/exhaustive-deps
  const set = (patch: Partial<QuickForm>) => onChange({ ...latest.current, ...patch });
  const setSize = (i: number, patch: Partial<QuickSize>) => set({ sizes: latest.current.sizes.map((x, n) => (n === i ? { ...x, ...patch } : x)) });
  const money = (v: string) => v.replace(/[^\d.]/g, '');
  // goods with a printed MRP: the price already includes GST, as on the full product form and the website
  const submit = () => onSubmit({ ...category.body, ...(gstOn && MRP_TYPES.includes(me?.business_type ?? '') ? { price_includes_tax: true } : {}) }, key);

  const label = (text: string) => <Text style={{ color: color.soft, fontSize: 13, fontWeight: '600' }}>{t(text)}</Text>;

  return (
    <Sheet title={t('Add this product')} onClose={onCancel} footer={<><ErrorText>{error}</ErrorText><Button title={submitLabel} onPress={submit} busy={busy} /></>}>
      <TextInput style={s.input} value={form.name} onChangeText={(name) => set({ name })} placeholder={t('Product name')} maxLength={160} autoFocus={!form.name} returnKeyType="next" onSubmitEditing={() => price.current?.focus()} accessibilityLabel={t('Product name')} />
      {looking ? <Soft>{t('Looking up the name…')}</Soft> : hit.name && form.name === hit.name ? <Soft>{t(hit.shops ? 'Name used by other FlowXP shops. Check it before saving.' : 'Name from Open Food Facts (ODbL). Check it before saving.')}</Soft> : null}
      {category.on || category.categories.length ? (
        pickingCategory ? <CategoryPick cat={category} /> : (
          <Pressable accessibilityRole="button" onPress={() => setPickingCategory(true)} style={[s.input, { flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
            <Ionicons name="grid-outline" size={20} color={color.brand} />
            <Text style={{ flex: 1, fontSize: 16, color: category.value ? color.ink : color.soft }}>{category.value.startsWith('new:') ? category.value.slice(4) : category.categories.find((c) => String(c.category_id) === category.value)?.name ?? t('Category')}</Text>
            <Ionicons name="chevron-down" size={20} color={color.soft} />
          </Pressable>
        )
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, padding: 4, borderRadius: 24, backgroundColor: color.bg }}>
        {unitChips(form.unit, allUnits).map((u) => {
          const on = u.id === form.unit;
          return (
            <Pressable key={u.id} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => { if (u.id === 'more') setAllUnits(true); else set({ unit: u.id }); }} style={{ flexGrow: 1, minWidth: 64, minHeight: 44, paddingHorizontal: 10, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? color.action : 'transparent' }}>
              <Text style={{ fontSize: 15, fontWeight: '600', color: on ? color.onAction : color.soft }}>{t(u.label)}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={[s.input, { flexDirection: 'row', alignItems: 'center', gap: 8 }]}>
        <TextInput ref={price} autoFocus={Boolean(form.name) && !form.selling_price} style={{ flex: 1, minHeight: 48, fontSize: 20, fontWeight: '600', color: color.ink, padding: 0 }} value={form.selling_price} onChangeText={(v) => set({ selling_price: money(v) })} keyboardType="decimal-pad" placeholder={t('Selling price')} accessibilityLabel={t('Selling price')} />
        <Text style={{ fontSize: 18, color: color.soft }}>₹</Text>
      </View>
      {code ? (
        <View accessible accessibilityLabel={t('Barcode {code} will be attached to the new product.', { code })} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 14, borderRadius: 14, backgroundColor: color.tint }}>
          <Ionicons name="barcode-outline" size={22} color={color.brand} />
          <Text selectable style={{ flex: 1, color: color.ink, fontSize: 17, fontWeight: '600', letterSpacing: 1, fontVariant: ['tabular-nums'] }}>{code}</Text>
          <Ionicons name="checkmark-circle" size={20} color={color.ok} />
        </View>
      ) : null}
      {code ? null : <TextInput style={s.input} value={form.barcode} onChangeText={(barcode) => set({ barcode })} placeholder={t('Barcode (optional)')} autoCapitalize="characters" autoCorrect={false} accessibilityLabel={t('Barcode (optional)')} />}
      {gstOn ? <>{label('GST')}<Chips items={QUICK_GST.map((g) => ({ id: g, label: `${g}%` }))} value={form.tax_rate} onChange={(tax_rate) => set({ tax_rate })} /></> : null}

      <Pressable accessibilityRole="button" accessibilityState={{ expanded: more }} onPress={() => setMore((v) => !v)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: color.lineStrong }}>
        <Ionicons name="options-outline" size={22} color={color.brand} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: color.brand, fontWeight: '600', fontSize: 15 }}>{t('More details')}</Text>
          <Soft>{t(counting ? 'MRP' : 'MRP, stock, other sizes')}</Soft>
        </View>
        <Ionicons name={more ? 'chevron-up' : 'chevron-down'} size={20} color={color.soft} />
      </Pressable>
      {more ? <>
        <TextInput style={s.input} value={form.mrp} onChangeText={(v) => set({ mrp: money(v) })} keyboardType="decimal-pad" placeholder={t('MRP (₹)')} accessibilityLabel={t('MRP (₹)')} />
        {counting ? null : <>
          <TextInput style={s.input} value={form.stock} onChangeText={(v) => set({ stock: money(v) })} keyboardType="decimal-pad" placeholder={t('How many do you have now?')} accessibilityLabel={t('How many do you have now?')} />
          {label('Other sizes of this item')}
          {form.sizes.map((x, i) => (
            <View key={i} style={{ gap: 8, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: color.line }}>
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                <TextInput style={[s.input, { flex: 1 }]} value={x.size} onChangeText={(size) => setSize(i, { size })} placeholder={t('Size, like 500 g')} maxLength={40} autoFocus={!x.size} accessibilityLabel={t('Size, like 500 g')} />
                <TextInput style={[s.input, { flex: 1 }]} value={x.price} onChangeText={(v) => setSize(i, { price: money(v) })} keyboardType="decimal-pad" placeholder={t('Price (₹)')} accessibilityLabel={t('Price (₹)')} />
                <Pressable accessibilityRole="button" accessibilityLabel={t('Remove')} onPress={() => set({ sizes: latest.current.sizes.filter((_, n) => n !== i) })} style={{ width: 40, height: 48, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="close-circle" size={24} color={color.soft} /></Pressable>
              </View>
              <TextInput style={s.input} value={x.barcode} onChangeText={(barcode) => setSize(i, { barcode })} placeholder={t('Barcode (optional)')} autoCapitalize="characters" autoCorrect={false} accessibilityLabel={t('Barcode (optional)')} />
            </View>
          ))}
          <Button title="Add a size" kind="quiet" onPress={() => set({ sizes: [...latest.current.sizes, emptySize()] })} />
          {form.sizes.length ? <Soft>{t('Each size is saved as its own item, with its own price and stock.')}</Soft> : null}
        </>}
      </> : null}
    </Sheet>
  );
}
