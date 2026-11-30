import { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { goBack } from '../lib/nav.ts';
import { router, useLocalSearchParams } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useScope } from '../lib/local.ts';
import { add } from '../lib/sale.ts';
import { setCaptured } from '../lib/capture.ts';
import { markDone } from '../lib/learn.tsx';
import { scanFeedback } from '../lib/scanFeedback.ts';
import { Button, Screen, Soft, color } from '../lib/ui.tsx';
import ScanFrame from '../lib/ScanFrame.tsx';
import QuickAddForm, { useBarcodeName } from '../lib/QuickAddForm.tsx';
import { fitsBarcode } from '../lib/barcodeName.ts';
import { canQuickAdd, emptyQuick, quickBody, quickProblem, type QuickForm } from '../lib/stockCount.ts';
import { newKey } from '../lib/api.ts';
import { api, currentBusiness, useSession } from '../lib/session.ts';
import { allowed, hasFeature } from '../lib/access.ts';
import { syncAll } from '../lib/sync.ts';
import { t } from '../lib/i18n.ts';

/* Scan one item after another; the camera stays open until Done. The same code twice in a row within a moment is one scan. */
export default function Scan() {
  const scope = useScope();
  const { capture, then } = useLocalSearchParams<{ capture?: string; then?: string }>();
  const [permission, ask] = useCameraPermissions();
  const [message, setMessage] = useState(() => t('Point the camera at the barcode'));
  const last = useRef({ code: '', at: 0 });
  const me = currentBusiness(useSession());
  const canAdd = canQuickAdd((p) => allowed(me, p)) && allowed(me, 'billing');
  const [unknown, setUnknown] = useState<string | null>(null);   // a scanned barcode that is not in the products
  const [adding, setAdding] = useState(false);
  const [quick, setQuick] = useState<QuickForm>(emptyQuick());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const found = useBarcodeName(unknown, hasFeature(me, 'barcode_name_lookup'));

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

  const onCode = async ({ data }: { data: string }) => {
    if (adding) return;   // the form is open: the camera must not change what is being typed
    const now = Date.now();
    if (data === last.current.code && now - last.current.at < 1500) return;
    last.current = { code: data, at: now };
    scanFeedback();   // heard and felt even in a noisy shop: the code was read
    if (capture) { setCaptured(data.trim()); goBack(); return; }   // for a form: hand the code back and close
    const code = data.trim();
    const product = await scope?.catalog.findByBarcode(code);
    if (!product) {
      if (canAdd && fitsBarcode(code)) { setUnknown(code); setQuick(emptyQuick()); setError(''); return; }
      setUnknown(null); setMessage(t('{code} is not in your products. Check the code, or add it under Products.', { code })); return;
    }
    setUnknown(null);
    if (!product.is_available) { setMessage(t('{name} is not available at this outlet', { name: product.name })); return; }
    if (product.modifier_group_ids?.length) { router.push({ pathname: '/options', params: { id: String(product.product_id) } }); return; }
    add(product); markDone('first_scan');
    setMessage(t('Added {name}. Scan the next one, or tap Done.', { name: product.name }));
  };

  const close = () => { setUnknown(null); setAdding(false); setError(''); };
  const create = async (category: object) => {
    const bad = quickProblem(quick);
    if (bad) { setError(t(bad)); return; }
    setBusy(true); setError('');
    try {
      const code = unknown ?? '';
      await api.post('/products/quick', { ...quickBody(quick, code), ...category }, { idempotencyKey: newKey() });
      await syncAll();
      let product = await scope?.catalog.findByBarcode(code);
      if (!product) { await syncAll(); product = await scope?.catalog.findByBarcode(code); }   // a sync already running had started before the save
      if (product) { add(product); markDone('first_scan'); }
      setMessage(t(product ? '{name} added to the bill. Scan the next one, or tap Done.' : '{name} is saved. It will show on this phone after the next update.', { name: quick.name.trim() }));
      last.current = { code, at: Date.now() };
      close();
    } catch (e) { setError(e instanceof Error ? e.message : t('Could not save. Check the connection and try again.')); } finally { setBusy(false); }
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <View style={{ flex: 1 }}>
        <CameraView style={{ flex: 1 }} facing="back" onBarcodeScanned={onCode} barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39', 'qr'] }} />
        <ScanFrame />
      </View>
      {unknown && adding ? (
        <QuickAddForm code={unknown} form={quick} onChange={setQuick} found={found.name} looking={found.looking} gstOn={Boolean(me?.gst_enabled)} error={error} busy={busy} submitLabel={t('Add and put on the bill')} onSubmit={(category) => { void create(category); }} onCancel={close} />
      ) : unknown ? (
        <View accessibilityLiveRegion="polite" style={{ padding: 16, gap: 10, backgroundColor: color.card }}>
          <Text style={{ fontSize: 18, fontWeight: '800', color: color.ink }}>{found.name || t('New product')}</Text>
          <Soft>{found.looking ? `${unknown} · ${t('Looking up the name…')}` : unknown}</Soft>
          <Button title={t('Add')} onPress={() => setAdding(true)} />
          <Button title={t('Skip')} kind="quiet" onPress={close} />
        </View>
      ) : (
        <View style={{ padding: 16, gap: 10, backgroundColor: color.card }}>
          <Text accessibilityLiveRegion="polite" style={{ fontSize: 16, color: color.ink }}>{message}</Text>
          <Button title="Done" onPress={() => { if (then === 'sell') router.dismissTo('/sell'); else goBack(); }} />
        </View>
      )}
    </View>
  );
}
