/*
 * Settings, GST: how tax is split on a bill, worked out from this business's own state. The bill decides it by itself from the customer's state
 * (backend modules/tax.js isInterState): same state gives CGST plus the state tax (SGST, or UTGST in a union territory), another state gives IGST.
 * Read only: nothing here is a setting, it only explains what the bill will show.
 */
import { Card } from '../components/ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { stateTaxName } from '../lib/gstNames.js';
import { useT } from '../i18n/useT.js';

const Row = ({ who, tax, note }) => (
  <li className="grid gap-1 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:gap-6">
    <span className="text-small text-ink-900">{who}</span>
    <span><span className="text-small font-semibold text-ink-900">{tax}</span><span className="block text-caption text-ink-500">{note}</span></span>
  </li>
);

export default function GstHow({ state = '' }) {
  const tr = useT();
  const { business } = useAuth();
  if (!business?.gst_enabled) return null;
  const second = stateTaxName(state);   // SGST, or UTGST for a union territory
  return (
    <Card>
      <h2 className="text-base font-semibold text-ink-900">{tr('Which tax appears on a bill')}</h2>
      <p className="mt-1 text-small text-ink-500">
        {state ? tr('Your business is in {{place}}. FlowXP picks the right tax on every bill from the customer\'s state. You do not have to choose.').replace('{{place}}', state) : tr('Add your state under Business to see how tax is split. FlowXP picks the right tax on every bill from the customer\'s state.')}
      </p>
      <ul className="mt-3 divide-y divide-line border-t border-line">
        <Row who={state ? tr('Customer in {{place}}, or a walk-in with no state').replace('{{place}}', state) : tr('Customer in your own state, or a walk-in with no state')} tax={`CGST + ${second}`} note={tr('The tax is split in half between the two.')} />
        <Row who={tr('Customer in another state or union territory')} tax="IGST" note={tr('The whole tax is charged as IGST.')} />
      </ul>
      {second === 'UTGST' && <p className="mt-3 rounded-lg bg-surface-2 px-3 py-2 text-caption text-ink-700">{tr('Your state is a union territory, so the second half is called UTGST instead of SGST.')}</p>}
    </Card>
  );
}
