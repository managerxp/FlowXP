/* The ready-made grocery list: tick what you sell (typing a price ticks it), then add them all at once. Needs internet. */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { router } from 'expo-router';
import AddFromSearch from '../lib/AddFromSearch.tsx';
import { newFromSearch } from '../lib/newFromSearch.ts';
import { FlatList, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ApiError, newKey } from '../lib/api.ts';
import { api, currentBusiness, useSession } from '../lib/session.ts';
import { syncAll } from '../lib/sync.ts';
import { goBack } from '../lib/nav.ts';
import { t } from '../lib/i18n.ts';
import { Ionicons } from '../lib/icons.tsx';
import { Page } from '../lib/responsive.tsx';
import { SearchBox } from '../lib/SearchBox.tsx';
import { Button, Chips, Empty, ErrorText, Loading, Soft, Title, color, s, TextInput } from '../lib/ui.tsx';
import { canUseStarterList, starterBody, unpriced, type Picks, type StarterData, type StarterItem } from '../lib/starterList.ts';

const NUMBER = /^\d*\.?\d*$/;

export default function StarterItems() {
  const may = canUseStarterList(currentBusiness(useSession()));
  const [data, setData] = useState<StarterData | null>(null);
  const [category, setCategory] = useState('');
  const [text, setText] = useState('');
  const [picks, setPicks] = useState<Picks>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  const load = useCallback(() => {
    setError('');
    void api.get<StarterData>('/retail/starter-items').then(setData).catch((e) => setError(e instanceof Error ? e.message : 'Could not load'));
  }, []);
  useEffect(() => { if (may) load(); }, [may, load]);

  const categories = useMemo(() => [...new Set((data?.items ?? []).map((i) => i.category))], [data]);
  const current = category || categories[0] || '';
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  // a search looks through the whole list; otherwise one category at a time
  const shown = (data?.items ?? []).filter((i) => (words.length ? words.every((w) => i.name.toLowerCase().includes(w)) : i.category === current));
  const count = Object.keys(picks).length;

  const tick = (name: string) => setPicks((all) => { const next = { ...all }; if (next[name]) delete next[name]; else next[name] = { price: '', stock: '' }; return next; });
  const set = (name: string, change: Partial<Picks[string]>) => { setError(''); setPicks((all) => ({ ...all, [name]: { ...(all[name] ?? { price: '', stock: '' }), ...change } })); };
  const type = (name: string, field: 'price' | 'stock') => (v: string) => { const clean = v.replace(',', '.'); if (NUMBER.test(clean)) set(name, { [field]: clean }); };

  const add = async () => {
    setError(''); setDone('');
    const missing = unpriced(picks);
    if (missing.length) return setError(t('Enter your price for: {names}').replace('{names}', missing.slice(0, 5).join(', ')));
    setBusy(true);
    try {
      const result = await api.post<{ created: number }>('/retail/starter-items', starterBody(picks), { idempotencyKey: newKey() });
      setPicks({});
      setDone(t('Items added: {count}').replace('{count}', String(result.created)));
      load();
      void syncAll();
    } catch (e) { setError(e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'Could not save'); }
    finally { setBusy(false); }
  };

  const row = ({ item: i }: { item: StarterItem }) => {
    const pick = picks[i.name];
    const on = Boolean(pick) || i.have;
    return (
      <View style={{ paddingHorizontal: 16, paddingVertical: 8, gap: 8, borderBottomWidth: 1, borderBottomColor: color.line }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Pressable style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 }} disabled={i.have} onPress={() => tick(i.name)}
            accessibilityRole="checkbox" accessibilityState={{ checked: on, disabled: i.have }} accessibilityLabel={i.name}>
            <Ionicons name={on ? 'checkbox' : 'square-outline'} size={26} color={i.have ? color.soft : on ? color.action : color.soft} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: i.have ? color.soft : color.ink, fontSize: 16 }}>{i.name}</Text>
              <Text style={{ color: color.soft, fontSize: 12 }}>{i.have ? t('Already in your items') : [i.unit === 'kg' ? t('per kg') : '', data?.gst_enabled && !pick ? `GST ${i.tax_rate}%` : ''].filter(Boolean).join(' · ') || ' '}</Text>
            </View>
          </Pressable>
          {i.have ? null : <TextInput style={[s.input, { width: 96 }]} value={pick?.price ?? ''} onChangeText={type(i.name, 'price')} keyboardType="decimal-pad" placeholder="₹" accessibilityLabel={`${t('Price')}: ${i.name}`} />}
        </View>
        {pick ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 36 }}>
            <TextInput style={[s.input, { width: 96 }]} value={pick.stock} onChangeText={type(i.name, 'stock')} keyboardType="decimal-pad" placeholder={t('Stock')} accessibilityLabel={`${t('Stock')}: ${i.name}`} />
            {data?.gst_enabled ? <View style={{ flex: 1 }}><Chips items={data.rates.map((r) => ({ id: String(r), label: `GST ${r}%` }))} value={String(pick.tax_rate ?? i.tax_rate)} onChange={(v) => set(i.name, { tax_rate: Number(v) })} /></View> : null}
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <SafeAreaView style={s.screen}>
      <Page>
        <View style={{ padding: 16, paddingBottom: 4, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1 }}><Title>Ready-made grocery list</Title></View>
          <Button title="Close" kind="quiet" onPress={() => goBack()} />
        </View>
        {!may ? <Empty>Not available</Empty> : !data ? (
          error ? <View style={{ padding: 16, gap: 12 }}><ErrorText>{error}</ErrorText><Button title="Try again" onPress={load} /></View> : <Loading />
        ) : (
          <>
            <View style={{ paddingHorizontal: 16, paddingBottom: 8, gap: 6 }}>
              <Soft>{data.gst_enabled ? t('Tick what you sell and type your price. Prices include GST.') : t('Tick what you sell and type your price.')}</Soft>
              {data.gst_enabled ? <Soft>{t('Check the GST rates with your accountant. You can change them later.')}</Soft> : null}
              <SearchBox value={text} onChange={setText} placeholder="Search the list" label="Search the list" />
            </View>
            {words.length ? null : <Chips items={categories.map((c) => ({ id: c, label: c }))} value={current} onChange={setCategory} />}
            <FlatList style={{ flex: 1, marginTop: 6 }} data={shown} keyExtractor={(i) => i.name} renderItem={row} extraData={picks} keyboardShouldPersistTaps="handled" ListEmptyComponent={<Empty>{t('Nothing matches.')}</Empty>} ListFooterComponent={<AddFromSearch typed={words.length ? newFromSearch(text, shown) : null} onPress={(params) => router.push({ pathname: '/product/new', params })} />} />
            <View style={{ padding: 12, gap: 6 }}>
              {done ? <Text accessibilityRole="alert" style={{ color: color.ink, textAlign: 'center' }}>{done}</Text> : null}
              <ErrorText>{error}</ErrorText>
              {count ? <Button title={t('Add items ({count})').replace('{count}', String(count))} onPress={() => { void add(); }} busy={busy} /> : null}
            </View>
          </>
        )}
      </Page>
    </SafeAreaView>
  );
}
