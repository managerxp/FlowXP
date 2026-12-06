/*
 * Settings → Business → GST options: switch composite scheme, cess, TCS, TDS and reverse charge on or off (backend modules/gstOptions.js).
 * Every option starts disabled. What each one does on a bill is described under it; TCS and TDS also take a rate. The abbreviations (TCS, TDS)
 * are the statutory ones and stay as they are in every language.
 */
import { useState } from 'react';
import { useDirty, useUnsavedWarning } from '../lib/unsaved.js';
import { api } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Alert, Button, Card, Field, Input, useToast } from '../components/ui.jsx';
import { Toggle } from './salon/parts.jsx';
import { useT, T } from '../i18n/useT.js';

const OPTIONS = [
  { key: 'composite', label: T('Composite scheme'), rate: 'composite_rate', rateLabel: T('Composite tax rate (% of turnover)'),
    text: T('You pay a flat share of your turnover instead of charging GST. Bills become Bills of Supply with no tax on them.') },
  { key: 'cess', label: T('Cess'), text: T('Compensation cess on top of GST. Set the cess rate on each product (Products → edit); it is added to the line and the bill.') },
  { key: 'tcs', label: T('TCS (tax collected at source)'), rate: 'tcs_rate', rateLabel: T('TCS rate (%)'),
    text: T('A "Collect TCS" tick appears on the billing screen. When ticked, the TCS is added to that bill.') },
  { key: 'tds', label: T('TDS (tax deducted by the customer)'), rate: 'tds_rate', rateLabel: T('TDS rate (%)'),
    text: T('A "Customer deducts TDS" tick appears on the billing screen. When ticked, the TDS is taken off what the customer pays and noted on the bill.') },
  { key: 'reverse_charge', label: T('Reverse charge'), text: T('A "Tax payable on reverse charge" tick appears on the billing screen and prints on the invoice.') }
];

export default function GstOptionsSettings() {
  const toast = useToast();
  const tr = useT();
  const { business, refresh } = useAuth();
  const [s, setS] = useState(() => ({ ...business?.gst_options }));
  const [gst, setGst] = useState(Boolean(business?.gst_enabled));   // charging GST at all; the options below only apply when it is on
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const unsaved = useDirty({ s, gst });
  useUnsavedWarning(unsaved.dirty);
  const set = (patch) => setS((x) => ({ ...x, ...patch }));
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await api('/businesses/current', { method: 'PATCH', body: { gst_enabled: gst, gst_settings: s } }); await refresh(); toast.success(tr('GST options saved')); unsaved.clean(); }
    catch (caught) { setError(caught.message); }
    finally { setBusy(false); }
  };
  return (
    <Card>
      <h2 className="text-base font-semibold text-ink-900">{tr('GST on your bills')}</h2>
      <p className="mt-1 text-small text-ink-500">{gst ? tr('Enable only what applies to your business. Everything is disabled until you switch it on, and your bills stay as they are until then.') : tr('Leave this off if you are not registered for GST. Nothing about GST is shown while it is off.')}</p>
      <form onSubmit={save} className="mt-4">
        <Alert>{error}</Alert>
        <div className="rounded-lg border border-line bg-surface-2 p-4">
          <Toggle id="gst_charge" checked={gst} onChange={setGst} label={T('Charge GST on my bills')}
                  hint={business?.gst_enabled ? T('Switch on only if you are registered. Your GSTIN is set above.') : T('Switch on only if you are registered. After saving, add your GSTIN above.')} />
        </div>
        {gst && (
          <>
            <p className="mb-1 mt-5 text-small font-medium text-ink-900">{tr('Extras, only if they apply to you')}</p>
            <ul className="divide-y divide-line rounded-lg border border-line">
              {OPTIONS.map((o) => (
                <li key={o.key} className="p-4">
                  <Toggle id={`gst_${o.key}`} checked={Boolean(s[o.key])} onChange={(on) => set({ [o.key]: on })} label={o.label} hint={o.text} />
                  {o.rate && s[o.key] && (
                    <div className="mt-3 max-w-xs pl-7">
                      <Field id={`gst_${o.rate}`} label={tr(o.rateLabel)}>
                        <Input id={`gst_${o.rate}`} type="number" min="0" max="30" step="0.01" value={s[o.rate] ?? ''} onChange={(e) => set({ [o.rate]: e.target.value })} />
                      </Field>
                    </div>
                  )}
                  {o.key === 'composite' && s.composite && <p className="mt-3 pl-7 text-caption text-warning">{tr('Only choose this if you are registered under the composite scheme. While it is enabled no GST is charged on any bill.')}</p>}
                </li>
              ))}
            </ul>
          </>
        )}
        <div className="mt-5"><Button type="submit" disabled={busy}>{busy ? tr('Saving…') : tr('Save GST options')}</Button></div>
      </form>
    </Card>
  );
}
