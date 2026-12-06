/*
 * Receive goods from a supplier — direct only, no purchase order anywhere in this flow (see
 * backend/src/controllers/pharmacyGrn.controller.js's header note). What arrives is split into accepted and
 * damaged, batch/expiry/serials captured where the product needs them, and posted straight to the shelf.
 */
import { useGstOn } from '../../context/AuthContext.jsx';
import { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { api } from '../../lib/api.js';
import { PAYMENT_METHODS, qty, todayIn } from '../../lib/pharmacy.js';
import { Alert, Button, Field, Input, Modal, Select, Textarea, useToast } from '../../components/ui.jsx';
import { useIdempotencyKey } from '../../lib/idempotency.js';
import { NumberField, ProductPicker, SupplierPicker } from './parts.jsx';
import { useT } from '../../i18n/useT.js';

let seq = 0;

const PharmacyGrnModal = ({ onClose, onDone }) => {
  const gstOn = useGstOn();
  const tr = useT();
  const toast = useToast();
  const key = useIdempotencyKey();
  const [supplier, setSupplier] = useState(null);
  const [lines, setLines] = useState([]);
  const [f, setF] = useState({ supplier_invoice_no: '', supplier_invoice_date: '', grn_date: todayIn(), notes: '', pay: '', method: 'CASH', reference: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));

  const addProduct = (p) => {
    setLines((ls) => [...ls, {
      key: `l${++seq}`, product_id: p.product_id, name: p.name, unit: p.unit, received: '1', damaged: '',
      // a medicine sold loose arrives in packs (strips) by default, at the pack's cost: pieces stay one tap away
      pack_size: p.pack_size || 1, pack_name: p.pack_name || 'strip', piece_cost: p.purchase_price || 0, pack_cost: p.pack_purchase_price ?? Math.round((p.purchase_price || 0) * (p.pack_size || 1) * 100) / 100, mode: (p.pack_size || 1) > 1 ? 'PACK' : 'LOOSE',
      unit_cost: String((p.pack_size || 1) > 1 ? (p.pack_purchase_price ?? Math.round((p.purchase_price || 0) * p.pack_size * 100) / 100) : (p.purchase_price || 0)), batch_no: '', mfg_date: '', expiry_date: '', serials: '',
      batch_tracking: p.batch_tracking, expiry_tracking: p.expiry_tracking, serial_tracking: p.serial_tracking
    }]);
  };
  const patch = (key, p) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...p } : l)));
  const unitOf = (l) => (l.pack_size > 1 && l.mode === 'PACK' ? l.pack_name : l.unit);
  const accepted = (l) => Math.max(0, Math.round(((Number(l.received) || 0) - (Number(l.damaged) || 0)) * 1000) / 1000);
  const total = useMemo(() => lines.reduce((s, l) => s + accepted(l) * (Number(l.unit_cost) || 0), 0), [lines]);

  const submit = async () => {
    setBusy(true); setError('');
    try {
      const body = {
        supplier_id: supplier?.supplier_id,
        grn_date: f.grn_date || undefined, supplier_invoice_no: f.supplier_invoice_no || undefined, supplier_invoice_date: f.supplier_invoice_date || undefined, notes: f.notes || undefined,
        ...(Number(f.pay) > 0 ? { payment: { amount: Number(f.pay), method: f.method, reference_number: f.reference || undefined } } : {}),
        items: lines.filter((l) => Number(l.received) > 0).map((l) => ({
          product_id: l.product_id, received: Number(l.received), damaged: Number(l.damaged) || 0, ...(l.pack_size > 1 && l.mode === 'PACK' ? { unit: 'PACK' } : {}), unit_cost: l.unit_cost === '' ? undefined : Number(l.unit_cost),
          batch_no: l.batch_no || undefined, mfg_date: l.mfg_date || undefined, expiry_date: l.expiry_date || undefined,
          serials: l.serials ? l.serials.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean) : undefined
        }))
      };
      const r = await api('/pharmacy/grn', { method: 'POST', body, idempotencyKey: key.get() });
      key.settle(null);
      toast.success(tr('{{grn_number}} posted', { grn_number: r.grn_number }));
      onDone(r);
    } catch (e) { key.settle(e); setError(e.message); } finally { setBusy(false); }
  };

  const ready = supplier && lines.some((l) => Number(l.received) > 0);

  return (
    <Modal title={tr('Receive goods')} onClose={onClose} wide>
      <div className="space-y-4">
        <Alert>{error}</Alert>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="g-sup" label={tr('Supplier')}><SupplierPicker value={supplier} onChange={setSupplier} id="g-sup" /></Field>
          <Field id="g-date" label={tr('Received on')}><Input id="g-date" type="date" value={f.grn_date} max={todayIn()} onChange={set('grn_date')} /></Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="g-inv" label={tr('Supplier invoice number')}><Input id="g-inv" value={f.supplier_invoice_no} onChange={set('supplier_invoice_no')} maxLength={40} /></Field>
          <Field id="g-invd" label={tr('Supplier invoice date')}><Input id="g-invd" type="date" value={f.supplier_invoice_date} max={todayIn()} onChange={set('supplier_invoice_date')} /></Field>
        </div>
        <ProductPicker onPick={addProduct} placeholder={tr('Scan or search a product to add')} />
        {lines.length === 0 ? <p className="py-6 text-center text-small text-ink-400">{tr('Add the products that arrived.')}</p> : (
          <div className="space-y-3">
            {lines.map((l) => (
              <div key={l.key} className="rounded-(--radius-card) border border-line p-4">
                <div className="mb-3 flex items-start justify-between gap-3">
                  <p className="font-medium text-ink-900">{l.name}</p>
                  <button type="button" aria-label={tr('Remove {{l_name}}', { l_name: l.name })} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} className="rounded-lg p-1.5 text-ink-400 hover:bg-surface-2 hover:text-danger"><X className="h-4 w-4" /></button>
                </div>
                {l.pack_size > 1 && (
                  <div role="group" aria-label={tr('Received in')} className="mb-3 inline-flex rounded-lg border border-line p-0.5">
                    {[['PACK', l.pack_name], ['LOOSE', l.unit]].map(([mode, label]) => (
                      <button key={mode} type="button" aria-pressed={l.mode === mode} onClick={() => patch(l.key, { mode, unit_cost: String(mode === 'PACK' ? l.pack_cost : l.piece_cost) })} className={`min-h-9 pointer-coarse:min-h-11 rounded-md px-3 text-small font-medium capitalize ${l.mode === mode ? 'bg-brand-600 text-white' : 'text-ink-700 hover:bg-surface-2'}`}>{label}</button>
                    ))}
                  </div>
                )}
                <div className="grid gap-3 sm:grid-cols-4">
                  <NumberField id={`r-${l.key}`} label={tr('Received')} suffix={unitOf(l)} min={0} value={l.received} onChange={(v) => patch(l.key, { received: v })} />
                  <NumberField id={`d-${l.key}`} label={tr('Damaged')} suffix={unitOf(l)} min={0} value={l.damaged} onChange={(v) => patch(l.key, { damaged: v })} />
                  <div className="self-end pb-2.5 text-small"><span className="text-caption text-ink-500">{tr('Accepted')}</span><br /><strong className="tabular">{qty(accepted(l))} {unitOf(l)}</strong></div>
                  <NumberField id={`c-${l.key}`} label={l.pack_size > 1 ? tr('Cost per {{unit}}', { unit: unitOf(l) }) : tr('Cost per unit')} prefix="₹" value={l.unit_cost} onChange={(v) => patch(l.key, { unit_cost: v })} />
                </div>
                {(l.batch_tracking || l.expiry_tracking) && (
                  <div className="mt-3 grid gap-3 sm:grid-cols-3">
                    <Field id={`b-${l.key}`} label={tr('Batch number')}><Input id={`b-${l.key}`} value={l.batch_no} onChange={(e) => patch(l.key, { batch_no: e.target.value })} maxLength={40} /></Field>
                    <Field id={`m-${l.key}`} label={tr('Manufactured')}><Input id={`m-${l.key}`} type="date" value={l.mfg_date} onChange={(e) => patch(l.key, { mfg_date: e.target.value })} /></Field>
                    {l.expiry_tracking && <Field id={`e-${l.key}`} label={tr('Expiry date')}><Input id={`e-${l.key}`} type="date" min={todayIn()} value={l.expiry_date} onChange={(e) => patch(l.key, { expiry_date: e.target.value })} /></Field>}
                  </div>
                )}
                {l.serial_tracking && <div className="mt-3"><Field id={`s-${l.key}`} label={tr('Serial numbers')} hint={tr('One per line, one for each unit accepted')}><Textarea id={`s-${l.key}`} rows={2} value={l.serials} onChange={(e) => patch(l.key, { serials: e.target.value })} /></Field></div>}
              </div>
            ))}
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-3">
          <NumberField id="g-pay" label={tr('Pay the supplier now')} prefix="₹" hint={tr('Optional')} value={f.pay} onChange={set('pay')} />
          {Number(f.pay) > 0 && <><Field id="g-method" label={tr('Method')}><Select id="g-method" value={f.method} onChange={set('method')}>{Object.entries(PAYMENT_METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field><Field id="g-ref" label={tr('Reference')}><Input id="g-ref" value={f.reference} onChange={set('reference')} /></Field></>}
        </div>
        <Field id="g-notes" label={tr('Notes')}><Input id="g-notes" value={f.notes} onChange={set('notes')} maxLength={300} /></Field>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <p className="text-small text-ink-500">{gstOn ? tr('Accepted value before GST:') : tr('Accepted value:')} <strong className="tabular text-ink-900">{Math.round(total * 100) / 100}</strong></p>
          <div className="flex gap-2"><Button variant="ghost" onClick={onClose}>{tr('Cancel')}</Button><Button onClick={submit} loading={busy} disabled={!ready}>{tr('Post goods receipt')}</Button></div>
        </div>
      </div>
    </Modal>
  );
};

export default PharmacyGrnModal;
