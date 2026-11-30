import { useEffect, useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { QUICK_GST, QUICK_UNITS, type QuickForm } from './stockCount.ts';
import { lookupName } from './barcodeName.ts';
import CategoryPick, { useCategory } from './CategoryPick.tsx';
import { t } from './i18n.ts';
import { Button, Chips, ErrorText, Soft, TextInput, color, s } from './ui.tsx';

/** The name for a just-scanned barcode, asked once per code. '' while looking, when unknown, or when switched off. */
export const useBarcodeName = (code: string | null, on: boolean): { name: string; looking: boolean } => {
  const [state, setState] = useState({ code: '', name: '', looking: false });
  useEffect(() => {
    if (!code || !on) return;
    let live = true;
    setState({ code, name: '', looking: true });
    void lookupName(code).then((name) => { if (live) setState({ code, name, looking: false }); });
    return () => { live = false; };
  }, [code, on]);
  return state.code === code ? state : { name: '', looking: false };
};

/* A product that is not in the system yet, made while scanning: name (filled from the barcode when it is known), price, MRP, GST, unit. */
export default function QuickAddForm({ code, form, onChange, found, looking, gstOn, error, busy, submitLabel, onSubmit, onCancel }: {
  code: string; form: QuickForm; onChange: (f: QuickForm) => void; found: string; looking: boolean; gstOn: boolean;
  error: string; busy: boolean; submitLabel: string; onSubmit: (category: { category_id?: number; category_name?: string }) => void; onCancel: () => void;
}) {
  const category = useCategory(form.name, code);
  const latest = useRef(form);
  latest.current = form;
  // fill the name once it arrives, never over something already typed
  useEffect(() => { if (found && !latest.current.name.trim()) onChange({ ...latest.current, name: found }); }, [found]);   // eslint-disable-line react-hooks/exhaustive-deps
  // a shop that does not charge GST is not asked about it
  useEffect(() => { if (!gstOn && latest.current.tax_rate !== '0') onChange({ ...latest.current, tax_rate: '0' }); }, [gstOn, code]);   // eslint-disable-line react-hooks/exhaustive-deps
  const set = (patch: Partial<QuickForm>) => onChange({ ...latest.current, ...patch });
  const money = (v: string) => v.replace(/[^\d.]/g, '');

  return (
    <ScrollView style={{ maxHeight: '70%', backgroundColor: color.card }} contentContainerStyle={{ padding: 16, gap: 8 }} keyboardShouldPersistTaps="handled">
      <Text style={{ fontWeight: '700', color: color.ink }}>{t('Add this product')}</Text>
      <Soft>{t('Barcode {code} will be attached to the new product.', { code })}</Soft>
      <TextInput style={s.input} value={form.name} onChangeText={(name) => set({ name })} placeholder={t('Product name')} maxLength={160} accessibilityLabel={t('Product name')} />
      {looking ? <Soft>{t('Looking up the name…')}</Soft> : found && form.name === found ? <Soft>{t('Name from Open Food Facts. Check it before saving.')}</Soft> : null}
      <CategoryPick cat={category} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput style={[s.input, { flex: 1 }]} value={form.selling_price} onChangeText={(v) => set({ selling_price: money(v) })} keyboardType="decimal-pad" placeholder={t('Selling price (₹)')} accessibilityLabel={t('Selling price (₹)')} />
        <TextInput style={[s.input, { flex: 1 }]} value={form.mrp} onChangeText={(v) => set({ mrp: money(v) })} keyboardType="decimal-pad" placeholder={t('MRP (₹)')} accessibilityLabel={t('MRP (₹)')} />
      </View>
      {gstOn ? (
        <>
          <Text style={{ color: color.soft, fontSize: 13 }}>{t('GST')}</Text>
          <Chips items={QUICK_GST.map((g) => ({ id: g, label: `${g}%` }))} value={form.tax_rate} onChange={(tax_rate) => set({ tax_rate })} />
        </>
      ) : null}
      <Text style={{ color: color.soft, fontSize: 13 }}>{t('Sold in')}</Text>
      <Chips items={QUICK_UNITS.map((u) => ({ id: u, label: u }))} value={form.unit} onChange={(unit) => set({ unit })} />
      <ErrorText>{error}</ErrorText>
      <Button title={submitLabel} onPress={() => onSubmit(category.body)} busy={busy} />
      <Button title="Cancel" kind="quiet" onPress={onCancel} />
    </ScrollView>
  );
}
