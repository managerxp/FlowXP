import { useCallback, useEffect, useState } from 'react';
import { tick } from '../../lib/haptic';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { PLATFORMS_ON } from '../../lib/platforms.ts';
import { Ionicons } from '../../lib/icons.tsx';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ApiError, newKey } from '../../lib/api.ts';
import { api, currentBusiness, useSession } from '../../lib/session.ts';
import { useLoad } from '../../lib/useLoad.ts';
import { setTable } from '../../lib/sale.ts';
import { unreachable } from '../../lib/till.ts';
import { STATE_LABEL, byZone, tableState, type Order, type TableRow, type TableState } from '../../lib/orders.ts';
import { rupees, toPaise } from '../../lib/money.ts';
import { ago } from '../../lib/ranges.ts';
import { Page, useWide } from '../../lib/responsive.tsx';
import { Hint, markDone } from '../../lib/learn.tsx';
import { printRunningBill } from '../../lib/printBill.ts';
import { readFailed } from '../../lib/printerLink.ts';
import { t as tr } from '../../lib/i18n.ts';
import { Button, Empty, ErrorText, Failed, Group, Loading, SavedNote, SectionTitle, Soft, Title, color, s } from '../../lib/ui.tsx';

/* getters, so the colours follow the theme when it is switched */
const TONE: Record<TableState, { bg: string; border: string; ink: string }> = {
  free: { get bg() { return color.card; }, get border() { return color.line; }, get ink() { return color.ink; } },
  reserved: { get bg() { return color.warnBg; }, get border() { return color.warnLine; }, get ink() { return color.warn; } },
  new: { get bg() { return color.tint; }, get border() { return color.brand; }, get ink() { return color.brand; } },
  cooking: { get bg() { return color.tint; }, get border() { return color.brand; }, get ink() { return color.brand; } },
  ready: { get bg() { return color.okBg; }, get border() { return color.ok; }, get ink() { return color.ok; } },
  served: { get bg() { return color.wash; }, get border() { return color.soft; }, get ink() { return color.soft; } }
};

/* The floor: every table, free or busy, and what the kitchen has done for each. Tap a free table to open an order, a busy one to carry on. */
export default function Tables() {
  const session = useSession();
  const wide = useWide();
  const scopeKey = `${session.businessId}:${session.branchId}`;
  // a cloud kitchen has no dining room (the server has tables switched off for it): this screen is just its open takeaway and delivery orders
  const diningRoom = currentBusiness(session)?.business_type !== 'CLOUD_KITCHEN';
  const floor = useLoad<TableRow[]>(`floor:${scopeKey}`, () => (diningRoom ? api.get<TableRow[]>('/tables') : Promise.resolve([])));
  const open = useLoad<Order[]>(`open-orders:${scopeKey}`, () => api.get<Order[]>('/orders?open_only=true'));
  const waiting = useLoad<{ order_id: number }[]>(`incoming-count:${scopeKey}`, () => api.get<{ order_id: number }[]>('/orders/pending-deliveries'));
  const [busy, setBusy] = useState<number | 'new' | null>(null);
  const [problem, setProblem] = useState('');
  const [zone, setZone] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [printing, setPrinting] = useState<number | null>(null);
  const printBill = async (orderId: number) => {
    setPrinting(orderId); setProblem(''); setNote('');
    try { setNote(await printRunningBill(orderId)); void floor.refresh(); void open.refresh(); }
    catch (e) { setProblem(e instanceof Error ? e.message : tr('Could not print.')); }
    finally { setPrinting(null); }
  };

  // the kitchen moves while you stand there: refresh every 15 seconds while this tab is showing
  const [focused, setFocused] = useState(false);
  const [unprinted, setUnprinted] = useState(0);   // kitchen slips that never reached a printer: the kitchen may not know about them
  useFocusEffect(useCallback(() => { setFocused(true); void readFailed().then((l) => setUnprinted(l.filter((j) => j.kind === 'kot').length)); return () => setFocused(false); }, []));
  useEffect(() => {
    if (!focused) return;
    const t = setInterval(() => { void floor.refresh(); void open.refresh(); void waiting.refresh(); }, 15000);
    return () => clearInterval(t);
  }, [focused]);   // eslint-disable-line react-hooks/exhaustive-deps

  const go = (id: number) => { markDone('first_table'); router.push({ pathname: '/order/[id]', params: { id: String(id) } }); };

  const tap = async (t: TableRow) => {
    if (t.open_order_id) return go(t.open_order_id);
    setBusy(t.table_id); setProblem('');
    try {
      const order = await api.post<{ order_id: number }>('/orders', { order_type: 'DINE_IN', table_id: t.table_id }, { idempotencyKey: newKey() });
      void floor.refresh(); go(order.order_id);
    } catch (e) {
      // no signal: the table's order cannot be opened, so the table is billed from the counter till and kept on the phone to send later
      if (unreachable(e)) { setTable({ id: t.table_id, name: t.name }); router.navigate('/(tabs)/sell'); return; }
      setProblem(e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'Could not open the table'); void floor.refresh();
    }
    finally { setBusy(null); }
  };

  const takeaway = async () => {
    setBusy('new'); setProblem('');
    try { const order = await api.post<{ order_id: number }>('/orders', { order_type: 'TAKEAWAY' }, { idempotencyKey: newKey() }); void open.refresh(); go(order.order_id); }
    catch (e) { setProblem(e instanceof Error ? e.message : 'Could not start the order'); }
    finally { setBusy(null); }
  };

  const groups = byZone(floor.data ?? []);
  const shown = zone === null ? groups : groups.filter((g) => g.zone === zone);
  const cols = wide ? 4 : 2;
  const away = (open.data ?? []).filter((o) => !o.table_id);

  return (
    <SafeAreaView style={s.screen} edges={['top']}>
      <Page max={1000}>
        <ScrollView refreshControl={<RefreshControl refreshing={floor.busy} onRefresh={() => { tick(); void floor.refresh(); void open.refresh(); }} />} contentContainerStyle={{ paddingBottom: 24 }}>
          <View style={{ padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <View style={{ flex: 1, minWidth: 120 }}><Title>{diningRoom ? 'Tables' : 'Orders'}</Title><Soft>Updates by itself</Soft></View>
            <Button title="Takeaway order" onPress={() => { void takeaway(); }} busy={busy === 'new'} />
            {diningRoom ? <Button title="Manage tables" kind="quiet" onPress={() => router.push('/table-setup')} /> : null}
          </View>
          <SavedNote at={floor.savedAt} />
          {diningRoom ? <Hint id="tables" /> : null}
          {diningRoom ? (
            <Pressable accessibilityRole="button" onPress={() => router.push('/reservations')}
              style={{ marginHorizontal: 16, marginBottom: 8, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 12, borderCurve: 'continuous', backgroundColor: color.card, borderWidth: 1, borderColor: color.line }}>
              <Ionicons name="calendar-outline" size={20} color={color.brand} />
              <Text style={{ flex: 1, color: color.brand, fontWeight: '600' }}>{tr('Bookings')}</Text>
              <Ionicons name="chevron-forward" size={18} color={color.soft} />
            </Pressable>
          ) : null}
          {floor.error && !floor.data ? <Failed message={floor.error} onRetry={() => { void floor.refresh(); }} /> : null}
          <View style={{ paddingHorizontal: 16 }}><ErrorText>{problem}</ErrorText>{note ? <Text accessibilityLiveRegion="polite" style={{ color: color.ok, fontWeight: '600' }}>{note}</Text> : null}</View>
          {floor.busy && !floor.data ? <Loading what="Loading the floor" /> : null}

          {groups.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingBottom: 8 }} style={{ flexGrow: 0 }}>
              {[{ id: null as string | null, label: 'All' }, ...groups.map((g) => ({ id: g.zone as string | null, label: g.zone || 'Main' }))].map((z) => (
                <Pressable key={String(z.id)} accessibilityRole="button" accessibilityState={{ selected: zone === z.id }} onPress={() => setZone(z.id)}
                  style={{ minHeight: 48, paddingHorizontal: 16, justifyContent: 'center', borderRadius: 22, borderWidth: 1, borderColor: zone === z.id ? color.brand : color.line, backgroundColor: zone === z.id ? color.brand : color.card }}>
                  <Text style={{ fontWeight: '600', color: zone === z.id ? color.onAction : color.ink }}>{z.label}</Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}

          {!diningRoom && open.data && away.length === 0 ? <Empty>No takeaway or delivery orders are open. Tap Takeaway order to start one.</Empty> : null}
          {diningRoom && floor.data && floor.data.length === 0 ? <><Empty>No tables are set up at this outlet yet. Add them here, then pull down to refresh.</Empty><View style={{ paddingHorizontal: 16 }}><Button title="Add tables" onPress={() => router.push('/table-setup')} /></View></> : null}
          {shown.map((g) => (
            <View key={g.zone}>
              {groups.length > 1 ? <SectionTitle>{g.zone || 'Main'}</SectionTitle> : null}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16 }}>
                {g.tables.map((t) => {
                  const st = tableState(t); const tone = TONE[st]; const o = t.open_order;
                  return (
                    <Pressable
                      key={t.table_id} accessibilityRole="button" accessibilityLabel={`${t.name}, ${STATE_LABEL[st]}${o ? `, ${o.items} items, ${rupees(toPaise(o.estimate))}` : ''}`}
                      onPress={() => { void tap(t); }} disabled={busy !== null}
                      style={({ pressed }) => ({ width: `${100 / cols - 2}%`, flexGrow: 1, minWidth: 140, minHeight: 104, padding: 14, borderRadius: 18, borderCurve: 'continuous', borderWidth: st === 'free' ? 1 : 2, borderColor: tone.border, backgroundColor: pressed ? color.tint : tone.bg, justifyContent: 'space-between', opacity: busy !== null && busy !== t.table_id ? 0.6 : 1 })}
                    >
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={{ fontSize: 18, fontWeight: '600', color: color.ink }}>{t.name}</Text>
                        {t.seats ? <Text style={{ color: color.soft }}>{t.seats} seats</Text> : null}
                      </View>
                      <View>
                        <Text style={{ fontWeight: '600', color: tone.ink }}>{busy === t.table_id ? 'Opening…' : STATE_LABEL[st]}</Text>
                        {o ? <Text style={{ color: color.soft }}>{o.items} items · {rupees(toPaise(o.estimate))} · {ago(new Date(o.opened_at).getTime())}</Text> : null}
                        {o && o.ready > 0 ? <Text style={{ color: color.ok, fontWeight: '600' }}>{o.ready} ready to serve</Text> : null}
                        {o?.bill_printed_at ? <Text style={{ color: color.warn, fontWeight: '600' }}>{tr('Bill printed. Waiting for payment')}</Text> : null}
                        {o && t.open_order_id ? <Pressable accessibilityRole="button" accessibilityLabel={tr('Print the bill')} onPress={() => { void printBill(t.open_order_id as number); }} style={{ marginTop: 6, minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: color.line, backgroundColor: color.card, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontWeight: '600', color: color.brand }}>{printing === t.open_order_id ? '…' : tr('Print the bill')}</Text></Pressable> : null}
                        {!o && t.next_reservation ? <Text style={{ color: color.warn }}>{t.next_reservation.guest_name ?? 'Booked'} at {new Date(t.next_reservation.reserved_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text> : null}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))}

          {unprinted > 0 ? (
            <Pressable accessibilityRole="button" accessibilityLabel={tr('Kitchen slips did not print')} onPress={() => router.push('/printers')} style={{ margin: 16, minHeight: 56, borderRadius: 12, backgroundColor: color.danger, paddingHorizontal: 16, justifyContent: 'center' }}>
              <Text style={{ color: '#fff', fontWeight: '600', fontSize: 16 }}>{tr('Kitchen slips did not print')}</Text>
              <Text style={{ color: '#fff' }}>{tr('Tap to open Printers and print them again')}</Text>
            </Pressable>
          ) : null}

          {PLATFORMS_ON && waiting.data && waiting.data.length > 0 ? (
            <Pressable accessibilityRole="button" accessibilityLabel={`${waiting.data.length} new online orders waiting`} onPress={() => router.push('/incoming')} style={{ margin: 16, minHeight: 56, borderRadius: 12, backgroundColor: color.danger, paddingHorizontal: 16, justifyContent: 'center' }}>
              <Text style={{ color: '#fff', fontWeight: '600', fontSize: 16 }}>{waiting.data.length === 1 ? '1 new online order is waiting' : `${waiting.data.length} new online orders are waiting`}</Text>
              <Text style={{ color: '#fff' }}>Tap to accept or turn down</Text>
            </Pressable>
          ) : null}

          {away.length ? (
            <>
              <SectionTitle>Takeaway and delivery, open now</SectionTitle>
              <Group>{away.map((o) => (
                <Pressable key={o.order_id} accessibilityRole="button" onPress={() => go(o.order_id)} style={({ pressed }) => ({ minHeight: 56, paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1, borderColor: color.line, backgroundColor: pressed ? color.tint : color.card, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' })}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 16, color: color.ink }}>{o.order_number} · {o.order_type === 'DELIVERY' ? 'Delivery' : 'Takeaway'}</Text>
                    <Soft>{o.summary ? `${o.summary.items} items${o.summary.ready ? ` · ${o.summary.ready} ready` : ''}${o.summary.not_sent ? ` · ${o.summary.not_sent} not sent` : ''}` : o.status}{o.customer_name ? ` · ${o.customer_name}` : ''}</Soft>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <Text style={{ fontWeight: '600', color: color.ink }}>{o.summary ? rupees(toPaise(o.summary.estimate)) : ''}</Text>
                    {o.bill_printed_at ? <Text style={{ color: color.warn, fontSize: 12, fontWeight: '600' }}>{tr('Bill printed')}</Text> : null}
                    <Pressable accessibilityRole="button" accessibilityLabel={tr('Print the bill')} onPress={() => { void printBill(o.order_id); }} style={{ minHeight: 40, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: color.line, justifyContent: 'center' }}><Text style={{ fontWeight: '600', color: color.brand }}>{printing === o.order_id ? '…' : tr('Print the bill')}</Text></Pressable>
                  </View>
                </Pressable>
              ))}</Group>
            </>
          ) : null}
        </ScrollView>
      </Page>
    </SafeAreaView>
  );
}
