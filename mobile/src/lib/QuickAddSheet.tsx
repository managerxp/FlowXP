import { useState } from 'react';
import QuickAddForm, { useBarcodeName, type QuickExtra } from './QuickAddForm.tsx';
import { emptyQuick, quickProblem, saveQuick, type QuickForm } from './stockCount.ts';
import { api, currentBusiness, useSession } from './session.ts';
import { hasFeature } from './access.ts';
import { useScope } from './local.ts';
import { add } from './sale.ts';
import { syncAll } from './sync.ts';
import { t } from './i18n.ts';

/* The till's "add this item". Saving puts it in the products and on the bill. */
export default function QuickAddSheet({ start, gstOn, onAdded, onClose }: { start: { name: string; barcode: string }; gstOn: boolean; onAdded: (message: string) => void; onClose: () => void }) {
  const scope = useScope();
  const me = currentBusiness(useSession());
  const [form, setForm] = useState<QuickForm>(() => ({ ...emptyQuick(), name: start.name }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const found = useBarcodeName(start.barcode || null, hasFeature(me, 'barcode_name_lookup'));

  const create = async (extra: QuickExtra, key: string) => {
    const bad = quickProblem(form);
    if (bad) { setError(t(bad)); return; }
    setBusy(true); setError('');
    try {
      const made = await saveQuick((body, k) => api.post<{ product_id: number }>('/products/quick', body, { idempotencyKey: k }), form, start.barcode, extra, key);
      await syncAll();
      let product = await scope?.catalog.byId(made.product_id);
      if (!product) { await syncAll(); product = await scope?.catalog.byId(made.product_id); }   // a sync already running had started before the save
      if (product) add(product);
      onAdded(t(product ? '{name} added to the bill. Scan the next one, or tap Done.' : '{name} is saved. It will show on this phone after the next update.', { name: form.name.trim() }));
    } catch (e) { setError(e instanceof Error ? e.message : t('Could not save. Check the connection and try again.')); } finally { setBusy(false); }
  };

  return <QuickAddForm code={start.barcode} form={form} onChange={setForm} found={found.name} looking={found.looking} gstOn={gstOn} error={error} busy={busy} submitLabel={t('Add and put on the bill')} onSubmit={(extra, key) => { void create(extra, key); }} onCancel={onClose} />;
}
