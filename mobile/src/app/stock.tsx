import { memo, useCallback, useMemo, useRef, useState } from 'react';
import { tick } from '../lib/haptic';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '../lib/icons.tsx';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ApiError, NetworkError, newKey } from '../lib/api.ts';
import { api, currentBusiness, useSession } from '../lib/session.ts';
import { useScope } from '../lib/local.ts';
import { refreshCounts, syncAll } from '../lib/sync.ts';
import { goBack } from '../lib/nav.ts';
import { useLoad } from '../lib/useLoad.ts';
import type { StockRow } from '../lib/types.ts';
import { MODE_LABEL, REASONS, STATUS_LABEL, adjustBody, afterText, counts, moveBody, startPlace, statusOf, stockProblem, urgent, visible, type Filter, type Mode, type Place, type Status } from '../lib/inventory.ts';
import Sheet from '../lib/Sheet.tsx';
import { WHOLESALE_TYPES } from '../lib/retail.ts';
import { qty } from '../lib/money.ts';
import { t } from '../lib/i18n.ts';
import { Page, ColumnList } from '../lib/responsive.tsx';
import { SearchBox } from '../lib/SearchBox.tsx';
import { Button, Chips, Empty, ErrorText, Failed, Loading, SavedNote, Soft, Title, color, s, TextInput } from '../lib/ui.tsx';

const ASK = { add: 'How many came in?', remove: 'How many to take out?', set: 'How many are there now?', move: 'How many to move?' } as const;
const DO: Record<Mode, string> = { add: 'Add to stock', remove: 'Take out of stock', set: 'Save the count', move: 'Move the stock' };

/* getters, so the colours follow the theme when it is switched */
const LOOK: Record<Status, { icon: React.ComponentProps<typeof Ionicons>['name']; tone: string; bg: string }> = {
  out: { icon: 'close-circle', get tone() { return color.danger; }, get bg() { return color.dangerBg; } },
  low: { icon: 'warning', get tone() { return color.warn; }, get bg() { return color.warnBg; } },
  in: { icon: 'checkmark-circle', get tone() { return color.ok; }, get bg() { return color.okBg; } }
};

const StockRowView = memo(({ r, onOpen }: { r: StockRow; onOpen: (r: StockRow) => void }) => {
  const st = statusOf(r); const look = LOOK[st];
  return (
              <Pressable accessibilityRole="button" accessibilityLabel={`${r.name}, ${STATUS_LABEL[st]}, ${qty(r.current_stock)} ${r.unit ?? ''}`} onPress={() => onOpen(r)} android_ripple={{ color: '#0b57ff22' }}
                style={({ pressed }) => ({ minHeight: 64, paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1, borderColor: color.line, backgroundColor: pressed ? color.tint : color.card, flexDirection: 'row', alignItems: 'center', gap: 12 })}>
                <View style={{ width: 44, height: 44, borderRadius: 14, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', backgroundColor: look.bg }}><Ionicons name={look.icon} size={24} color={look.tone} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 16, fontWeight: '600', color: color.ink }}>{r.name}</Text>
                  <Text style={{ fontSize: 13, color: look.tone, fontWeight: '600' }}>{STATUS_LABEL[st]}{st !== 'in' && r.min_stock > 0 ? ` · reorder at ${qty(r.min_stock)}` : ''}</Text>
                </View>
                <Text style={{ fontSize: 17, fontWeight: '600', color: color.ink, fontVariant: ['tabular-nums'] }}>{qty(r.current_stock)} {r.unit ?? ''}</Text>
              </Pressable>
  );
});

/* Everything you count, worst first, in plain words: out of stock, low, in stock. Tap an item to add what came in, or correct the count. */
export default function Stock() {
  const session = useSession();
  const scope = useScope();
  const business = currentBusiness(session);
  const [filter, setFilter] = useState<Filter>('all');
  const [text, setText] = useState('');
  const { data, savedAt, error, busy, refresh } = useLoad<StockRow[]>(`stock:${session.businessId}:${session.branchId}:all`, () => api.get<StockRow[]>('/inventory'));
  const [local, setLocal] = useState<Record<number, number>>({});   // changes kept on this phone while there is no signal
  const rows = useMemo(() => urgent((data ?? []).map((r) => ({ ...r, current_stock: r.current_stock + (local[r.product_id] ?? 0) }))), [data, local]);
  const n = counts(rows);
  const shown = visible(rows, filter, text);

  const [item, setItem] = useState<StockRow | null>(null);
  const [mode, setMode] = useState<Mode>('add');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState('');
  const [done, setDone] = useState('');
  const key = useRef(newKey());   // one key per change: a double tap, or a retry after a dropped signal, changes the stock once

  const [places, setPlaces] = useState<Place[]>([]);   // where the item is: every outlet and warehouse (empty without signal)
  const [at, setAt] = useState<number | null>(null);
  const [to, setTo] = useState<number | null>(null);
  const openId = useRef(0);

  const open = (r: StockRow, m: Mode) => {
    setItem(r); setMode(m); setAmount(''); setReason(''); setProblem(''); setPlaces([]); setAt(null); setTo(null); key.current = newKey();
    openId.current = r.product_id;
    void api.get<Place[]>(`/inventory/${r.product_id}/locations`).then((list) => { if (openId.current !== r.product_id) return; setPlaces(list); setAt(startPlace(list, session.branchId)?.branch_id ?? null); }).catch(() => {});
  };
  const close = () => { setItem(null); setProblem(''); openId.current = 0; };
  // a new action or place is a new change: a new key
  const change = (apply: () => void) => { apply(); setProblem(''); key.current = newKey(); };
  const several = places.length > 1;
  const place = places.find((x) => x.branch_id === at) ?? null;
  const here = item == null ? 0 : place?.quantity ?? item.current_stock + (local[item.product_id] ?? 0);
  const bad = stockProblem(mode, amount, reason, here, to);

  const save = async () => {
    if (!item) return;
    if (bad) return setProblem(t(bad));
    setWorking(true); setProblem('');
    try {
      if (mode === 'move') {
        if (at == null || to == null) return;
        await api.call('/inventory/transfer', { method: 'POST', body: moveBody(item.product_id, at, to, amount), idempotencyKey: key.current });
        setDone(`${item.name}: ${t('Moved {n} to {place}.', { n: amount, place: places.find((x) => x.branch_id === to)?.name ?? '' })}`); void refresh(); close();
        return;
      }
      const body = adjustBody(item.product_id, mode, amount, reason, here);
      const elsewhere = at != null && at !== (session.branchId ?? places.find((x) => x.is_primary)?.branch_id);
      try { await api.call('/inventory/adjust', { method: 'POST', body, idempotencyKey: key.current, ...(at != null ? { headers: { 'X-Branch-Id': String(at) } } : {}) }); setDone(t('{name}: stock updated.', { name: item.name })); void refresh(); }
      catch (e) {
        if (!(e instanceof NetworkError) || !scope) throw e;
        // a counted number is only right against the number on the server, and another outlet's stock is not on this phone
        if (mode === 'set' || elsewhere) throw new Error(t('Setting a count and moving stock need the internet.'));
        // no signal: kept on this phone with the SAME key, so if the first try did reach the server, sending it again changes the stock only once
        const kept = await scope.actions.add({ id: key.current, label: `Stock of ${item.name}: ${body.quantity > 0 ? '+' : ''}${body.quantity}`, method: 'POST', path: '/inventory/adjust', body });
        if (!kept) throw new Error('Too many changes are waiting on this phone. Connect to the internet so they can be sent.');
        await scope.catalog.setLocal(item.product_id, { stockDelta: body.quantity }); await refreshCounts(); void syncAll();
        setLocal((l) => ({ ...l, [item.product_id]: (l[item.product_id] ?? 0) + body.quantity }));
        setDone(`${item.name}: saved on this phone. It will be sent when you are online.`);
      }
      close();
    } catch (e) { setProblem(e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'Could not change the stock'); }
    finally { setWorking(false); }
  };

  const openRef = useRef(open); openRef.current = open;
  const onOpen = useCallback((r: StockRow) => openRef.current(r, 'add'), []);
  const renderRow = useCallback(({ item }: { item: StockRow }) => <StockRowView r={item} onOpen={onOpen} />, [onOpen]);
  const buy = () => router.push(WHOLESALE_TYPES.includes(business?.business_type ?? '') ? '/purchasing' : '/suppliers');

  return (
    <SafeAreaView style={s.screen}>
      <Page grid>
        <View style={{ padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1 }}><Title>Stock</Title><Soft>{n.out || n.low ? `${n.out ? `${n.out} out of stock` : ''}${n.out && n.low ? ', ' : ''}${n.low ? `${n.low} running low` : ''}` : 'Everything is in stock'}</Soft></View>
          <Button title="Back" kind="quiet" onPress={() => goBack()} />
        </View>
        <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
          {n.out || n.low ? <Button title="Order more" onPress={buy} /> : (
            <Pressable accessibilityRole="button" onPress={buy} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 12, borderCurve: 'continuous', backgroundColor: color.card, borderWidth: 1, borderColor: color.line }}>
              <Ionicons name="download-outline" size={20} color={color.brand} />
              <Text style={{ flex: 1, color: color.brand, fontWeight: '600' }}>{t('Order more')}</Text>
              <Ionicons name="chevron-forward" size={18} color={color.soft} />
            </Pressable>
          )}
        </View>
        <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
          <SearchBox value={text} onChange={setText} placeholder="Search for an item" label="Search stock" />
        </View>
        <Chips<Filter> items={[{ id: 'all', label: `All ${n.all}` }, { id: 'out', label: `Out ${n.out}` }, { id: 'low', label: `Low ${n.low}` }, { id: 'in', label: `In stock ${n.in}` }]} value={filter} onChange={setFilter} />
        <SavedNote at={savedAt} />
        {done ? <Text accessibilityLiveRegion="polite" style={{ color: color.ok, fontWeight: '600', paddingHorizontal: 16, paddingTop: 6 }}>{done}</Text> : null}
        {error && !data ? <Failed message={error} onRetry={() => { void refresh(); }} /> : null}
        {busy && !data ? <Loading /> : null}
        <ColumnList keyboardShouldPersistTaps="handled"
          style={{ flex: 1, marginTop: 8 }} data={shown} keyExtractor={(r) => String(r.product_id)} refreshing={busy} onRefresh={() => { tick(); void refresh(); }}
          ListEmptyComponent={data ? <Empty>{filter === 'all' && !text ? 'No stock is being counted yet. Turn on "Count the stock" for an item to see it here.' : 'Nothing here.'}</Empty> : null}
          renderItem={renderRow}
        />
      </Page>

      {item ? (
        <Sheet title={item.name} onClose={close} footer={<><ErrorText>{problem}</ErrorText><Button title={DO[mode]} onPress={() => { void save(); }} busy={working} disabled={Boolean(bad)} /></>}>
          {several ? (
            <View style={{ gap: 8 }}>
              <Soft>{t('Where it is')}</Soft>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {places.map((x) => {
                  const on = x.branch_id === at;
                  return (
                    <Pressable key={x.branch_id} accessibilityRole="button" accessibilityState={{ selected: on, disabled: !x.can_change }} disabled={!x.can_change} onPress={() => change(() => { setAt(x.branch_id); if (to === x.branch_id) setTo(null); })}
                      style={{ flexGrow: 1, flexBasis: '46%', minHeight: 64, padding: 12, borderRadius: 16, borderCurve: 'continuous', borderWidth: on ? 2 : 1, borderColor: on ? color.brand : color.line, backgroundColor: on ? color.tint : color.card, opacity: x.can_change ? 1 : 0.6 }}>
                      <Text numberOfLines={1} style={{ color: color.soft, fontSize: 13, fontWeight: '600' }}>{x.name}</Text>
                      <Text style={{ color: color.ink, fontSize: 20, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{x.quantity == null ? '–' : qty(x.quantity)} <Text style={{ fontSize: 13, color: color.soft }}>{item.unit ?? ''}</Text></Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : <Soft>{`Now ${qty(here)} ${item.unit ?? ''}`}</Soft>}
          <Chips<Mode> items={(['add', 'remove', 'set', ...(several ? ['move' as const] : [])] as Mode[]).map((m) => ({ id: m, label: MODE_LABEL[m] }))} value={mode} onChange={(m) => change(() => { setMode(m); setReason(''); })} />
          <TextInput style={[s.input, { fontSize: 22, fontWeight: '600' }]} value={amount} onChangeText={(v) => change(() => setAmount(v.replace(/[^\d.]/g, '')))} keyboardType="decimal-pad" autoFocus placeholder={t(ASK[mode])} accessibilityLabel={t(ASK[mode])} />
          {mode === 'remove' ? (
            <>
              <Chips items={REASONS.map((x) => ({ id: x, label: x }))} value={reason} onChange={(x) => change(() => setReason(x))} />
              <TextInput style={s.input} value={reason} onChangeText={(v) => change(() => setReason(v))} placeholder={t('Why? (or choose above)')} accessibilityLabel={t('Why? (or choose above)')} />
            </>
          ) : null}
          {mode === 'move' ? (
            <>
              <Soft>{t('Move to')}</Soft>
              <Chips items={places.filter((x) => x.branch_id !== at).map((x) => ({ id: String(x.branch_id), label: x.name }))} value={to == null ? '' : String(to)} onChange={(x) => change(() => setTo(Number(x)))} />
            </>
          ) : null}
          <Text accessibilityLiveRegion="polite" style={{ color: color.ink, fontWeight: '600' }}>{afterText(mode, here, amount, item.unit)}</Text>
          <Button title="More about this item" kind="quiet" onPress={() => { const id = item.product_id; close(); router.push({ pathname: '/product/[id]', params: { id: String(id) } }); }} />
        </Sheet>
      ) : null}
    </SafeAreaView>
  );
}
