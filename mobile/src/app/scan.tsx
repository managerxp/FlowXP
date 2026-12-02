import { useEffect, useRef, useState } from 'react';
import { Alert, BackHandler, Text, View } from 'react-native';
import { goBack } from '../lib/nav.ts';
import { router, useLocalSearchParams } from 'expo-router';
import { useCameraPermissions } from 'expo-camera';
import { useScope } from '../lib/local.ts';
import { add, saleStore, useSale } from '../lib/sale.ts';
import { rupees } from '../lib/money.ts';
import { setCaptured } from '../lib/capture.ts';
import { markDone } from '../lib/learn.tsx';
import { scanFeedback } from '../lib/scanFeedback.ts';
import { Button, Screen, Soft, color } from '../lib/ui.tsx';
import ScanView from '../lib/ScanView.tsx';
import ScanScreen from '../lib/ScanScreen.tsx';
import ScanTray from '../lib/ScanTray.tsx';
import ScanBill, { useBillTotal } from '../lib/ScanBill.tsx';
import QuickAddForm, { type QuickExtra } from '../lib/QuickAddForm.tsx';
import { NO_HIT, findName, fitsBarcode, nameSources } from '../lib/barcodeName.ts';
import { canQuickAdd, quickProblem, saveQuick, type QuickForm } from '../lib/stockCount.ts';
import { addToTray, dropItem, isReady, named, nextToFill, patchItem, trayItem, type TrayItem } from '../lib/scanTray.ts';
import { newKey } from '../lib/api.ts';
import { api, currentBusiness, useSession } from '../lib/session.ts';
import { allowed } from '../lib/access.ts';
import { syncAll } from '../lib/sync.ts';
import { t } from '../lib/i18n.ts';

/* Scan one item after another; the camera never stops. Known items go on the bill; new ones wait in a list (lib/scanTray.ts) until
   each has a name and price. The same code twice in a row within a moment is one scan. */
export default function Scan() {
  const scope = useScope();
  const { capture, then } = useLocalSearchParams<{ capture?: string; then?: string }>();
  const [permission, ask] = useCameraPermissions();
  const [message, setMessage] = useState(() => t('Point the camera at the barcode'));
  const last = useRef({ code: '', at: 0 });
  const me = currentBusiness(useSession());
  const canAdd = canQuickAdd((p) => allowed(me, p)) && allowed(me, 'billing');
  const gstOn = Boolean(me?.gst_enabled);
  const [tray, setTray] = useState<TrayItem[]>([]);
  const [editing, setEditing] = useState<string | null>(null);   // the new item whose form is open
  const [draft, setDraft] = useState<QuickForm | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const billed = useSale().cart.lines.length;
  const billTotal = useBillTotal();
  const open = tray.find((x) => x.code === editing) ?? null;
  const ready = tray.filter(isReady);

  // leaving would lose the new items typed so far: ask first, for the back button too
  const leave = (go: () => void) => {
    if (!tray.length) return go();
    Alert.alert(t('Leave without these new items?'), t('They are not saved yet.'), [{ text: t('Stay'), style: 'cancel' }, { text: t('Leave'), style: 'destructive', onPress: go }]);
  };
  const back = () => leave(() => goBack());
  const backRef = useRef(back); backRef.current = back;
  const waiting = tray.length > 0;
  useEffect(() => {
    if (!waiting) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { backRef.current(); return true; });
    return () => sub.remove();
  }, [waiting]);

  if (!permission) return <Screen><Soft>Checking camera…</Soft></Screen>;
  if (!permission.granted) {
    return (
      <Screen>
        <View style={{ flex: 1, justifyContent: 'center', gap: 12 }}>
          <Text style={{ fontSize: 18, color: color.ink }}>Allow the camera so FlowXP can read barcodes. It does not take or keep photos.</Text>
          <Button title="Allow the camera" onPress={() => { void ask(); }} />
          <Button title="Not now" kind="quiet" onPress={() => goBack()} />
        </View>
      </Screen>
    );
  }

  const onCode = async (data: string) => {
    if (editing || busy) return;   // a form is open or items are being saved: the camera changes nothing
    const now = Date.now();
    if (data === last.current.code && now - last.current.at < 1500) return;
    last.current = { code: data, at: now };
    scanFeedback();   // heard and felt even in a noisy shop: the code was read
    if (capture) { setCaptured(data.trim()); goBack(); return; }   // for a form: hand the code back and close
    const code = data.trim();
    const product = await scope?.catalog.findByBarcode(code);
    if (!product) {
      if (!canAdd || !fitsBarcode(code)) { setMessage(t('{code} is not in your products. Check the code, or add it under Products.', { code })); return; }
      if (tray.some((x) => x.code === code)) { setMessage(t('Already in the new items list.')); return; }
      const from = nameSources(me, api.get);
      const lookup = from.off || Boolean(from.shops);
      setTray((list) => addToTray(list, trayItem(code, newKey(), gstOn, lookup)));
      setMessage(t('Scan more, or tap an item to fill it in.'));
      if (lookup) void findName(code, from).then((hit) => setTray((list) => named(list, code, hit)));
      return;
    }
    if (!product.is_available) { setMessage(t('{name} is not available at this outlet', { name: product.name })); return; }
    if (product.modifier_group_ids?.length) { router.push({ pathname: '/options', params: { id: String(product.product_id) } }); return; }
    const had = saleStore.get().cart.lines.filter((l) => l.product.product_id === product.product_id).reduce((n, l) => n + l.quantity, 0);
    add(product); markDone('first_scan');
    setMessage(had ? t('{name} is now {n}. Scan the next one, or tap Done.', { name: product.name, n: had + 1 }) : t('Added {name}. Scan the next one, or tap Done.', { name: product.name }));
  };

  const edit = (item: TrayItem | null) => { setEditing(item?.code ?? null); setDraft(item?.form ?? null); setError(''); };
  // the form keeps what was typed in the list, then moves to the next item still missing something
  const keep = (extra: QuickExtra) => {
    if (!open || !draft) return;
    const bad = quickProblem(draft);
    if (bad) { setError(t(bad)); return; }
    const next = patchItem(tray, open.code, { form: draft, extra, error: undefined });
    setTray(next);
    edit(nextToFill(next, open.code));
  };

  const addAll = async () => {
    setBusy(true);
    const made: number[] = [];
    for (const item of ready) {
      try {
        const saved = await saveQuick((body, k) => api.post<{ product_id: number }>('/products/quick', body, { idempotencyKey: k }), item.form, item.code, item.extra ?? {}, item.key);
        made.push(saved.product_id);
        setTray((list) => dropItem(list, item.code));
      } catch (e) {
        setTray((list) => patchItem(list, item.code, { error: e instanceof Error ? e.message : t('Could not save. Check the connection and try again.') }));
      }
    }
    if (made.length) {
      await syncAll();
      let missing = 0;
      for (const id of made) {
        let product = await scope?.catalog.byId(id);
        if (!product) { await syncAll(); product = await scope?.catalog.byId(id); }   // a sync already running had started before the save
        if (product) add(product); else missing++;
      }
      markDone('first_scan');
      setMessage(missing ? t('{n} new items are saved. Some will show on this phone after the next update.', { n: made.length }) : t('{n} new items added to the bill.', { n: made.length }));
    } else setMessage('');
    setBusy(false);
  };

  const done = () => leave(() => { if (then === 'sell') router.dismissTo('/sell'); else goBack(); });

  return (
    <ScanScreen camera={<ScanView onCode={(code) => { void onCode(code); }} onBack={back} />} panel={<>
        {tray.length ? <ScanTray items={tray} onOpen={(code) => edit(tray.find((x) => x.code === code) ?? null)} onRemove={(code) => setTray((list) => dropItem(list, code))} /> : null}
        {capture ? null : <ScanBill />}
        <Text accessibilityLiveRegion="polite" style={{ fontSize: 15, color: color.ink, textAlign: 'center' }}>{message}</Text>
        {tray.length ? (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><Button title="Done" kind="quiet" onPress={done} disabled={busy} /></View>
            <View style={{ flex: 2 }}><Button title={t('Add {n} to the bill', { n: ready.length })} onPress={() => { void addAll(); }} busy={busy} disabled={!ready.length} /></View>
          </View>
        ) : capture || !billed ? <Button title="Done" onPress={done} /> : (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><Button title="Done" kind="quiet" onPress={done} /></View>
            <View style={{ flex: 2 }}><Button title={`${t('Take payment')} · ${rupees(billTotal)}`} onPress={() => router.push('/pay')} /></View>
          </View>
        )}
    </>}>
      {open && draft ? (
        <QuickAddForm key={open.code} code={open.code} form={draft} onChange={setDraft} hit={open.found ?? NO_HIT} looking={Boolean(open.looking)} gstOn={gstOn} initial={open.extra as QuickExtra | undefined} error={error} busy={false}
          submitLabel={t(nextToFill(tray, open.code) ? 'Save and next' : 'Save')} onSubmit={(extra) => keep(extra)} onCancel={() => edit(null)} />
      ) : null}
    </ScanScreen>
  );
}
