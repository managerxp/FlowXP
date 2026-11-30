import { useState } from 'react';
import { Modal, View } from 'react-native';
import QuickAddForm, { useBarcodeName } from './QuickAddForm.tsx';
import { emptyQuick, quickBody, quickProblem, type QuickForm } from './stockCount.ts';
import { api, currentBusiness, useSession } from './session.ts';
import { hasFeature } from './access.ts';
import { useScope } from './local.ts';
import { add } from './sale.ts';
import { syncAll } from './sync.ts';
import { newKey } from './api.ts';
import { t } from './i18n.ts';
import { color } from './ui.tsx';
import { radius } from './theme.ts';

/* The till's "add this item": a box in the middle of the screen. Saving puts it in the products and on the bill. */
export default function QuickAddSheet({ start, gstOn, onAdded, onClose }: { start: { name: string; barcode: string }; gstOn: boolean; onAdded: (message: string) => void; onClose: () => void }) {
  const scope = useScope();
  const me = currentBusiness(useSession());
  const [form, setForm] = useState<QuickForm>(() => ({ ...emptyQuick(), name: start.name }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [key] = useState(newKey);   // saving twice (a double tap, a retry) makes one product
  const found = useBarcodeName(start.barcode || null, hasFeature(me, 'barcode_name_lookup'));

  const create = async (category: object) => {
    const bad = quickProblem(form);
    if (bad) { setError(t(bad)); return; }
    setBusy(true); setError('');
    try {
      const made = await api.post<{ product_id: number }>('/products/quick', { ...quickBody(form, start.barcode), ...category }, { idempotencyKey: key });
      await syncAll();
      let product = await scope?.catalog.byId(made.product_id);
      if (!product) { await syncAll(); product = await scope?.catalog.byId(made.product_id); }   // a sync already running had started before the save
      if (product) add(product);
      onAdded(t(product ? '{name} added to the bill. Scan the next one, or tap Done.' : '{name} is saved. It will show on this phone after the next update.', { name: form.name.trim() }));
    } catch (e) { setError(e instanceof Error ? e.message : t('Could not save. Check the connection and try again.')); } finally { setBusy(false); }
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: '#11172f99', justifyContent: 'center', padding: 16 }}>
        <View style={{ maxHeight: '100%', width: '100%', maxWidth: 520, alignSelf: 'center', borderRadius: radius.card, overflow: 'hidden', backgroundColor: color.card }}>
          <QuickAddForm fill code={start.barcode} form={form} onChange={setForm} found={found.name} photo={found.photo} looking={found.looking} gstOn={gstOn} error={error} busy={busy} submitLabel={t('Add and put on the bill')} onSubmit={(category) => { void create(category); }} onCancel={onClose} />
        </View>
      </View>
    </Modal>
  );
}
