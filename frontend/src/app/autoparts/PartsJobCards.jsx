/* Workshop job cards: a vehicle in for service, the spare parts fitted (held for the customer) and the labour, and one bill when the work is done. */
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Wrench } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useAuth, useGstOn } from '../../context/AuthContext.jsx';
import { FIT, VEHICLE_TYPES, applySeen, n3, qs, rsPaise, useDebounced, useLoad } from '../../lib/autoparts.js';
import { Alert, Badge, Button, Field, Input, ListState, Modal, PageHeader, Select, Table, Td, Th, Thead, Tr, useDialog } from '../../components/ui.jsx';
import { Chips, NumberField, Panel, Tabs, useAction } from '../salon/parts.jsx';
import { T, useT } from '../../i18n/useT.js';
import { PointsPanel } from '../../components/LoyaltyCard.jsx';
import { WorkshopToday } from './PartsHome.jsx';
import PlateScan from './PlateScan.jsx';
import Suggest from './Suggest.jsx';
import { printJobCard } from './printJobCard.js';
import { autoReceipt, printReceipt } from '../../lib/printing.js';
import { localISO } from '../../lib/dates.js';

const STATUS = {
  OPEN: [T('Waiting'), 'neutral'], CHECKING: [T('Checking'), 'brand'], IN_PROGRESS: [T('Being worked on'), 'brand'], WAITING_PARTS: [T('Waiting for parts'), 'warning'], READY: [T('Ready'), 'success'], BILLED: [T('Billed'), 'neutral'], CANCELLED: [T('Cancelled'), 'danger']
};
const LIVE = ['OPEN', 'CHECKING', 'IN_PROGRESS', 'WAITING_PARTS', 'READY'];
const METHODS = [['CASH', T('Cash')], ['UPI', T('UPI')], ['CARD', T('Card')], ['BANK_TRANSFER', T('Bank transfer')], ['CREDIT', T('Pay later')]];
const StatusBadge = ({ s }) => { const tr = useT(); return <Badge tone={STATUS[s]?.[1] || 'neutral'}>{STATUS[s]?.[0] ? tr(STATUS[s][0]) : s}</Badge>; };
const vehicleName = (j) => [j.make, j.model].filter(Boolean).join(' ');

/* ── new card ───────────────────────────────────────────────────────────── */
const CustomerFind = ({ value, onChange }) => {
  const tr = useT();
  const [term, setTerm] = useState(''); const q = useDebounced(term, 250);
  const found = useLoad(q.trim().length >= 2 && !value ? `/customers${qs({ search: q, limit: 6 })}` : null);
  const [adding, setAdding] = useState(false); const [name, setName] = useState(''); const [phone, setPhone] = useState('');
  const [busy, run] = useAction();
  if (value) return <div className="flex items-center justify-between rounded-lg border border-line px-3 py-2 text-small"><span><span className="font-medium">{value.name}</span> <span className="text-ink-500">{value.phone}</span></span><button type="button" className="text-caption text-brand-600" onClick={() => onChange(null)}>{tr('Change')}</button></div>;
  const rows = Array.isArray(found.data) ? found.data : [];
  return (
    <div className="space-y-2">
      <Input aria-label={tr('Find the customer')} placeholder={tr('Customer name or phone')} value={term} onChange={(e) => setTerm(e.target.value)} />
      {rows.map((c) => <button key={c.customer_id} type="button" onClick={() => onChange(c)} className="block w-full rounded-lg border border-line px-3 py-2 text-left text-small hover:bg-surface-2">{c.name} <span className="text-ink-500">{c.phone}</span></button>)}
      {!adding ? <button type="button" className="text-caption font-medium text-brand-700" onClick={() => { setAdding(true); setName(term); }}>{tr('New customer')}</button> : (
        <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <Input aria-label={tr('Customer name')} placeholder={tr('Name')} value={name} onChange={(e) => setName(e.target.value)} /><Input aria-label={tr('Customer phone')} placeholder={tr('Phone')} value={phone} onChange={(e) => setPhone(e.target.value)} />
          <Button loading={busy} disabled={name.trim().length < 2} onClick={() => run(async () => { onChange(await api('/customers', { method: 'POST', body: { name: name.trim(), phone: phone.trim() || undefined } })); }, null)}>{tr('Add')}</Button>
        </div>
      )}
    </div>
  );
};

const NewJob = ({ onClose, onSaved }) => {
  const tr = useT();
  const [customer, setCustomer] = useState(null);
  const { business } = useAuth();
  const garage = business?.business_type === 'MECHANIC';
  const kinds = garage ? (business.garage_kind === 'BIKE' ? ['BIKE'] : business.garage_kind === 'CAR' ? ['CAR'] : ['CAR', 'BIKE']) : null;   // what this garage repairs
  const [f, setF] = useState({ vehicle_reg: '', vehicle_type: kinds ? kinds[0] : 'CAR', make: '', model: '', variant: '', vehicle_year: '', odometer_km: '', complaint: '', mechanic_id: '', promised_on: '' });
  const veh = useLoad('/autoparts/vehicles'); const mech = useLoad('/autoparts/jobcards/mechanics');
  const [error, setError] = useState(''); const [busy, run] = useAction();
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  // a vehicle that has been here before fills in its customer and model as soon as its number is typed or scanned
  const [seen, setSeen] = useState(null);
  const filled = useRef({});
  const now = useRef({ f, customer }); now.current = { f, customer };
  const regKey = useDebounced(f.vehicle_reg.replace(/[^A-Za-z0-9]/g, '').toUpperCase(), 400);
  useEffect(() => {
    let live = true;
    (regKey.length >= 6 ? api(`/autoparts/jobcards/vehicle${qs({ reg: regKey })}`) : Promise.resolve(null)).then((hit) => {
      if (!live) return;
      setSeen(hit);
      const r = applySeen(now.current.f, now.current.customer, filled.current, hit, kinds || VEHICLE_TYPES.map(([v]) => v));
      filled.current = r.filled; setF(r.form); setCustomer(r.customer);
    }).catch(() => {});   // no network: the person types as before
    return () => { live = false; };
  }, [regKey]);   // eslint-disable-line react-hooks/exhaustive-deps
  // companies of this kind of vehicle, and the models of the company that is typed or picked: suggestions only, anything can be typed
  const makes = (veh.data || []).filter((mk) => mk.vehicle_type === f.vehicle_type);
  const chosen = makes.find((mk) => mk.name.toLowerCase() === f.make.trim().toLowerCase());
  // a garage also picks from the vehicle master (every Indian bike and car, old and new); what the garage has typed before is listed too
  const mtype = f.vehicle_type === 'BIKE' ? 'BIKE' : 'CAR'; const typedMake = useDebounced(f.make.trim(), 300);
  const masterBrands = useLoad(garage ? `/autoparts/vehicle-master${qs({ type: mtype })}` : null);
  const masterModels = useLoad(garage && typedMake.length > 1 ? `/autoparts/vehicle-master${qs({ type: mtype, brand: typedMake })}` : null);
  const uniq = (names) => [...new Map(names.filter(Boolean).map((n) => [n.toLowerCase(), n])).values()];
  const makeNames = uniq([...makes.map((mk) => mk.name), ...(masterBrands.data?.brands || []).map((b) => b.brand)]);
  const modelNames = uniq([...(chosen?.models || []).map((m) => m.name), ...(masterModels.data?.models || []).map((m) => m.model)]);
  const save = () => run(async () => {
    setError('');
    try { onSaved(await api('/autoparts/jobcards', { method: 'POST', body: { customer_id: customer.customer_id, vehicle_reg: f.vehicle_reg, vehicle_type: f.vehicle_type, make: f.make.trim() || undefined, model: f.model.trim() || undefined, variant: f.variant.trim() || undefined, vehicle_year: f.vehicle_year === '' ? undefined : Number(f.vehicle_year), odometer_km: f.odometer_km === '' ? undefined : Number(f.odometer_km), complaint: f.complaint || undefined, mechanic_id: f.mechanic_id ? Number(f.mechanic_id) : undefined, promised_on: f.promised_on || undefined } })); } catch (e) { setError(e.message); }
  }, null);
  return (
    <Modal wide title={tr('New job card')} onClose={onClose} footer={<><Button variant="secondary" onClick={onClose}>{tr('Cancel')}</Button><Button onClick={save} loading={busy} disabled={!customer || f.vehicle_reg.trim().length < 3}>{tr('Open the card')}</Button></>}>
      <div className="space-y-4">
        <Alert>{error}</Alert>
        <Field id="jc-cust" label={tr('Customer')}><CustomerFind value={customer} onChange={setCustomer} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="jc-reg" label={tr('Registration number')}><Input id="jc-reg" value={f.vehicle_reg} onChange={(e) => setF((x) => ({ ...x, vehicle_reg: e.target.value.toUpperCase() }))} placeholder={tr('KA01AB1234')} maxLength={20} /><PlateScan onPlate={(p) => setF((x) => ({ ...x, vehicle_reg: p }))} />{seen ? <p role="status" className="mt-2 text-caption text-ink-500">{tr('Been here before. Last visit {{date}}, visits: {{n}}.', { date: seen.last_visit, n: seen.visits })}{seen.complaint ? ` ${seen.complaint}` : ''}</p> : null}</Field>
          <Field id="jc-type" label={tr('Vehicle')}><Select id="jc-type" value={f.vehicle_type} onChange={(e) => setF((x) => ({ ...x, vehicle_type: e.target.value, make: '', model: '' }))}>{VEHICLE_TYPES.filter(([v]) => !kinds || kinds.includes(v)).map(([v, l]) => <option key={v} value={v}>{tr(l)}</option>)}</Select></Field>
          <Field id="jc-make" label={tr('Company')} hint={tr('Tap the box to see the list, or start typing. A new one is remembered.')}><Suggest id="jc-make" label={tr('Company')} value={f.make} options={makeNames} onChange={(v) => setF((x) => ({ ...x, make: v, model: v.trim().toLowerCase() === x.make.trim().toLowerCase() ? x.model : '' }))} placeholder={tr('Hero, Honda, Maruti Suzuki')} maxLength={60} /></Field>
          <Field id="jc-model" label={tr('Model')} hint={tr('Tap to see this company\'s models, or type it.')}><Suggest id="jc-model" label={tr('Model')} value={f.model} options={modelNames} onChange={(v) => setF((x) => ({ ...x, model: v }))} placeholder={tr('Splendor Plus, Swift')} maxLength={80} /></Field>
          <Field id="jc-variant" label={tr('Model number or variant (optional)')}><Input id="jc-variant" value={f.variant} onChange={set('variant')} placeholder={tr('VXI, 110cc, Disc')} maxLength={60} /></Field>
          <NumberField id="jc-year" label={tr('Year (optional)')} step={1} value={f.vehicle_year} onChange={(v) => setF((x) => ({ ...x, vehicle_year: v }))} />
          <NumberField id="jc-km" label={tr('Odometer')} suffix="km" step={1} value={f.odometer_km} onChange={(v) => setF((x) => ({ ...x, odometer_km: v }))} />
          <Field id="jc-mech" label={tr('Mechanic')}><Select id="jc-mech" value={f.mechanic_id} onChange={set('mechanic_id')}><option value="">{tr('Not assigned')}</option>{(mech.data || []).map((m) => <option key={m.employee_id} value={m.employee_id}>{m.name}</option>)}</Select></Field>
          <Field id="jc-due" label={tr('Promised for')}><Input id="jc-due" type="date" value={f.promised_on} onChange={set('promised_on')} /></Field>
        </div>
        <Field id="jc-complaint" label={tr('What is wrong, or what to do')}><Input id="jc-complaint" value={f.complaint} onChange={set('complaint')} placeholder={tr('Brake noise, full service')} maxLength={2000} /></Field>
      </div>
    </Modal>
  );
};

/* ── one card ───────────────────────────────────────────────────────────── */
const AddPart = ({ job, onDone }) => {
  const tr = useT();
  const [term, setTerm] = useState(''); const q = useDebounced(term, 250);
  const found = useLoad(q.trim().length >= 2 ? `/autoparts/parts/lookup${qs({ q, limit: 6 })}` : null);
  const dialog = useDialog(); const [busy, run] = useAction();
  const add = (p, allow = false) => run(async () => {
    try { onDone(await api(`/autoparts/jobcards/${job.job_id}/lines`, { method: 'POST', body: { kind: 'PART', product_id: p.product_id, quantity: 1, allow_short: allow || undefined } })); setTerm(''); }
    catch (e) { if (/free to hold/.test(e.message) && await dialog.confirm({ title: tr('Not enough in stock'), body: tr('{{why}}. Add it to the card anyway, without holding it?', { why: e.message }), confirmLabel: tr('Add anyway') })) await add(p, true); else throw e; }
  }, null);
  return (
    <div className="space-y-2">
      <Input aria-label={tr('Add a part')} placeholder={tr('Add a part: name, code or part number')} value={term} onChange={(e) => setTerm(e.target.value)} />
      {Array.isArray(found.data) && found.data.map((p) => <button key={p.product_id} type="button" disabled={busy} onClick={() => add(p)} className="flex w-full items-center justify-between rounded-lg border border-line px-3 py-2 text-left text-small hover:bg-surface-2"><span>{p.name}<span className="block text-caption text-ink-500">{[p.sku, p.oem_part_no].filter(Boolean).join(' · ')}</span></span><span className="tabular text-ink-700">{rsPaise(p.selling_price_paise)} · {tr('{{n}} in stock', { n: n3(p.stock) })}</span></button>)}
    </div>
  );
};

const JobDetail = ({ id, onClose, onChanged }) => {
  const gstOn = useGstOn();
  const tr = useT();
  const navigate = useNavigate();
  const dialog = useDialog();
  const { can, hasFeature, business } = useAuth();
  const garage = business?.business_type === 'MECHANIC';   // Checking, the customer's yes, handing over and fuel notes are for a garage only
  const [note, setNote] = useState('');
  const job = useLoad(`/autoparts/jobcards/${id}`);
  const mech = useLoad('/autoparts/jobcards/mechanics');
  const [labour, setLabour] = useState({ description: '', price: '', save: false });
  const services = useLoad('/autoparts/jobcards/services');
  const [pay, setPay] = useState({ method: 'CASH', amount: '' });
  const [pointsInfo, setPointsInfo] = useState(null);   // the customer's loyalty points
  const [redeem, setRedeem] = useState('');
  const jobCustomer = job.data?.customer_id;
  useEffect(() => {
    setRedeem(''); setPointsInfo(null);
    if (!jobCustomer) return undefined;
    let live = true;
    api(`/loyalty/customers/${jobCustomer}`).then((d) => { if (live) setPointsInfo(d.points || null); }).catch(() => {});   // not in every plan: then there is simply no points box
    return () => { live = false; };
  }, [jobCustomer]);
  const [error, setError] = useState(''); const [busy, run] = useAction();
  const j = job.data;
  if (!j) return <Modal wide title={tr('Job card')} onClose={onClose}><ListState loading={job.loading} error={job.error} /></Modal>;
  const live = LIVE.includes(j.status);
  const refresh = (next) => { job.reload(); onChanged(); return next; };
  const act = (fn) => run(async () => { setError(''); try { await fn(); refresh(); } catch (e) { setError(e.message); } }, null);
  const put = (patch) => act(() => api(`/autoparts/jobcards/${id}`, { method: 'PUT', body: patch }));
  const setStatus = (status) => act(() => api(`/autoparts/jobcards/${id}/status`, { method: 'POST', body: { status } }));
  const bill = () => run(async () => {
    setError('');
    const amount = pay.amount === '' ? 'FULL' : Number(pay.amount);
    try {
      const out = await api(`/autoparts/jobcards/${id}/bill`, { method: 'POST', body: { payment: pay.method === 'CREDIT' ? undefined : { amount, method: pay.method }, ...(Number(redeem) > 0 && pointsInfo?.membership_id ? { redeem_points: Number(redeem), spend_membership_id: pointsInfo.membership_id } : {}) } });
      if (autoReceipt()) printReceipt(out.invoice.invoice_id, { cash: pay.method === 'CASH' });
      onChanged(); navigate(`/app/billing/invoices/${out.invoice.invoice_id}`);
    } catch (e) { setError(e.message); }
  }, null);
  const est = j.estimate;
  return (
    <Modal wide title={`${j.job_no} · ${j.vehicle_reg}`} onClose={onClose}>
      <div className="space-y-5">
        <Alert>{error}</Alert>
        <div className="flex flex-wrap items-center gap-2 text-small"><StatusBadge s={j.status} /><span className="font-medium">{j.customer_name}</span><span className="text-ink-500">{j.customer_phone}</span><span className="text-ink-700">{vehicleName(j) || tr('Vehicle not in the list')}{j.odometer_km != null ? ` · ${j.odometer_km} km` : ''}</span>{j.earlier_visits > 0 && <Badge tone="brand">{j.earlier_visits === 1 ? tr('{{n}} earlier visit', { n: 1 }) : tr('{{n}} earlier visits', { n: j.earlier_visits })}</Badge>}</div>
        {j.complaint && <p className="rounded-lg bg-surface-2 px-3 py-2 text-small text-ink-700">{j.complaint}</p>}
        <div className="flex flex-wrap items-center gap-2 text-small">
          <Button size="sm" variant="secondary" onClick={() => printJobCard(j, business)}>{tr('Print job card (A4)')}</Button>
          <span className="text-ink-500">{tr('Tell the customer on WhatsApp:')}</span>
          {[['received', tr('We have your vehicle'), live], ['estimate', tr('Send the estimate'), live && j.lines.length > 0], ['ready', tr('It is ready'), live], ['bill', tr('Send the bill'), j.status === 'BILLED']].filter(([, , show]) => show).map(([ev, label]) => (
            <Button key={ev} size="sm" variant="secondary" disabled={busy || !j.customer_phone} onClick={() => run(async () => {
              setError(''); setNote('');
              try {
                // a plan with messaging sends it from the shop's WhatsApp channel; otherwise (or with the channel off) WhatsApp opens with the words ready
                if (ev !== 'bill' && hasFeature('messaging')) {
                  try { await api(`/autoparts/jobcards/${id}/send-update`, { method: 'POST', body: { event: ev } }); setNote(tr('Sent to the customer on WhatsApp.')); return; } catch (e) { if (e.status !== 409 || e.code !== 'OFF') throw e; }
                }
                const w = await api(`/autoparts/jobcards/${id}/share${qs({ event: ev })}`); window.open(w.wa_url, '_blank', 'noopener');
              } catch (e) { setError(e.message); }
            }, null)}>{label}</Button>
          ))}
          {!j.customer_phone && <span className="text-caption text-warning">{tr('This customer has no mobile number.')}</span>}
          {note && <span role="status" className="text-caption font-medium text-success">{note}</span>}
        </div>
        {live && (
          <div className="flex flex-wrap gap-2">
            {garage && j.status !== 'CHECKING' && j.status !== 'IN_PROGRESS' && <Button size="sm" variant="secondary" onClick={() => setStatus('CHECKING')}>{tr('Start checking')}</Button>}
            {j.status !== 'IN_PROGRESS' && <Button size="sm" variant="secondary" onClick={() => setStatus('IN_PROGRESS')}>{tr('Start work')}</Button>}
            {j.status !== 'WAITING_PARTS' && <Button size="sm" variant="secondary" onClick={() => setStatus('WAITING_PARTS')}>{tr('Waiting for parts')}</Button>}
            {j.status !== 'READY' && <Button size="sm" variant="secondary" onClick={() => setStatus('READY')}>{tr('Mark ready')}</Button>}
            <Button size="sm" variant="ghost" onClick={async () => { if (await dialog.confirm({ title: tr('Cancel this job?'), body: tr('Every part held for it goes back on the shelf.'), confirmLabel: tr('Cancel the job'), danger: true })) setStatus('CANCELLED'); }}>{tr('Cancel job')}</Button>
          </div>
        )}
        {garage && j.status === 'BILLED' && (
          <div className="flex flex-wrap items-center gap-2 text-small">
            {j.delivered_at ? <Badge tone="success">{tr('Delivered')}</Badge> : <Button size="sm" variant="secondary" onClick={() => act(() => api(`/autoparts/jobcards/${id}/deliver`, { method: 'POST' }))}>{tr('Hand over the vehicle')}</Button>}
          </div>
        )}
        {garage && live && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="jd-fuel" label={tr('Fuel in the tank')}><Select id="jd-fuel" value={j.fuel_level ?? ''} onChange={(e) => put({ fuel_level: e.target.value || null })}><option value="">{tr('Not noted')}</option>{[['EMPTY', '0'], ['QUARTER', '¼'], ['HALF', '½'], ['THREE_Q', '¾'], ['FULL', tr('Full')]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
            <Field id="jd-bel" label={tr('Things left in the vehicle')}><Input id="jd-bel" defaultValue={j.belongings || ''} onBlur={(e) => e.target.value !== (j.belongings || '') && put({ belongings: e.target.value })} /></Field>
          </div>
        )}
        {live && (
          <div className="grid gap-3 sm:grid-cols-3">
            <Field id="jd-mech" label={tr('Mechanic')}><Select id="jd-mech" value={j.mechanic_id ?? ''} onChange={(e) => put({ mechanic_id: e.target.value ? Number(e.target.value) : null })}><option value="">{tr('Not assigned')}</option>{(mech.data || []).map((m) => <option key={m.employee_id} value={m.employee_id}>{m.name}</option>)}</Select></Field>
            <Field id="jd-prom" label={tr('Promised for')}><Input id="jd-prom" type="date" defaultValue={j.promised_on || ''} onBlur={(e) => e.target.value !== (j.promised_on || '') && put({ promised_on: e.target.value || null })} /></Field>
            <Field id="jd-next" label={tr('Next service on')}><Input id="jd-next" type="date" defaultValue={j.next_service_on || ''} onBlur={(e) => e.target.value !== (j.next_service_on || '') && put({ next_service_on: e.target.value || null })} /></Field>
          </div>
        )}

        {garage && live && j.lines.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-small">
            {j.estimate_approved_at
              ? <Badge tone="success">{tr('Estimate approved')} · {j.estimate_approved_by}</Badge>
              : <Button size="sm" variant="secondary" onClick={() => act(() => api(`/autoparts/jobcards/${id}/approve-estimate`, { method: 'POST', body: {} }))}>{tr('Customer approved the estimate')}</Button>}
          </div>
        )}
        <Panel title={tr('Parts and labour')}>
          {j.lines.length === 0 ? <p className="text-small text-ink-500">{tr('Nothing on the card yet.')}</p> : (
            <Table>
              <Thead><Th>{tr('Item')}</Th><Th>{tr('Fits')}</Th><Th className="text-right">{tr('Qty')}</Th><Th className="text-right">{tr('Price')}</Th><Th className="text-right">{tr('Amount')}</Th><Th /></Thead>
              <tbody>{j.lines.map((l) => (
                <Tr key={l.line_id}>
                  <Td>{l.description}<span className="block text-caption text-ink-500">{l.kind === 'LABOUR' ? tr('Labour') : [l.sku, l.held ? tr('held for this customer') : tr('not held')].filter(Boolean).join(' · ')}</span></Td>
                  <Td>{l.kind === 'PART' && l.fitment !== 'NO_VEHICLE' && <Badge tone={FIT[l.fitment]?.tone || 'neutral'}>{FIT[l.fitment]?.label ? tr(FIT[l.fitment].label) : tr('No fitment on record')}</Badge>}</Td>
                  <Td className="text-right tabular">{live ? <input aria-label={tr('Quantity of {{name}}', { name: l.description })} type="number" min="0" step="any" defaultValue={l.quantity} className="h-8 w-16 rounded border border-line bg-surface px-1 text-right" onBlur={(e) => Number(e.target.value) > 0 && Number(e.target.value) !== l.quantity && act(() => api(`/autoparts/jobcards/lines/${l.line_id}`, { method: 'PUT', body: { quantity: Number(e.target.value) } }))} /> : n3(l.quantity)}</Td>
                  <Td className="text-right tabular">{live && l.kind === 'LABOUR' ? <input aria-label={tr('Charge for {{name}}', { name: l.description })} type="number" inputMode="decimal" min="0" step="any" defaultValue={l.unit_price_paise / 100} className="h-8 w-24 rounded border border-line bg-surface px-1 text-right" onBlur={(e) => e.target.value !== '' && Number(e.target.value) * 100 !== l.unit_price_paise && act(() => api(`/autoparts/jobcards/lines/${l.line_id}`, { method: 'PUT', body: { unit_price: Number(e.target.value) } }))} /> : rsPaise(l.unit_price_paise)}</Td><Td className="text-right tabular">{rsPaise(l.amount_paise)}</Td>
                  <Td className="text-right">{live && <Button size="sm" variant="ghost" onClick={() => act(() => api(`/autoparts/jobcards/lines/${l.line_id}`, { method: 'DELETE' }))}>{tr('Remove')}</Button>}</Td>
                </Tr>))}
              </tbody>
            </Table>
          )}
          {live && <div className="mt-4 space-y-4">
            <AddPart job={j} onDone={() => refresh()} />
            <div className="space-y-2">
              <p className="text-small font-medium text-ink-900">{tr('Add labour')}</p>
              {(services.data || []).length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {services.data.map((sv) => <button key={sv.service_id} type="button" disabled={busy} onClick={() => act(() => api(`/autoparts/jobcards/${id}/lines`, { method: 'POST', body: { kind: 'LABOUR', description: sv.name, unit_price: sv.price_paise / 100, ...(sv.tax_rate != null ? { tax_rate: sv.tax_rate } : {}) } }))} className="rounded-full border border-line px-3 py-1.5 text-small text-ink-900 hover:border-brand-500 hover:bg-brand-50">{sv.name} · {rsPaise(sv.price_paise)}</button>)}
                </div>
              )}
              <form className="grid items-end gap-2 sm:grid-cols-[9rem_1fr_auto]" onSubmit={(e) => { e.preventDefault(); if (labour.price === '') return; const name = labour.description.trim() || 'Labour'; act(async () => { await api(`/autoparts/jobcards/${id}/lines`, { method: 'POST', body: { kind: 'LABOUR', description: name, unit_price: Number(labour.price) } }); if (labour.save && labour.description.trim()) { await api('/autoparts/jobcards/services', { method: 'POST', body: { name, price: Number(labour.price) } }); services.reload(); } setLabour({ description: '', price: '', save: false }); }); }}>
                <NumberField id="jd-labp" label={tr('Charge')} prefix="₹" value={labour.price} onChange={(v) => setLabour((x) => ({ ...x, price: v }))} />
                <Field id="jd-lab" label={tr('What for? (optional)')}><Input id="jd-lab" value={labour.description} onChange={(e) => setLabour((x) => ({ ...x, description: e.target.value }))} placeholder={tr('Fit brake pads, wheel alignment')} /></Field>
                <Button type="submit" variant="secondary" loading={busy} disabled={labour.price === ''}>{tr('Add')}</Button>
                {labour.description.trim() && <label className="flex items-center gap-2 text-caption text-ink-500 sm:col-span-3"><input type="checkbox" checked={labour.save} onChange={(e) => setLabour((x) => ({ ...x, save: e.target.checked }))} /> {tr('Remember this as a service, so next time it is one tap')}</label>}
              </form>
            </div>
          </div>}
          <dl className="mt-4 space-y-1 text-small">
            <div className="flex justify-between"><dt className="text-ink-500">{tr('Parts')}</dt><dd className="tabular">{rsPaise(est.parts_paise)}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-500">{tr('Labour')}</dt><dd className="tabular">{rsPaise(est.labour_paise)}</dd></div>
            {(gstOn || est.tax_paise > 0) && <div className="flex justify-between"><dt className="text-ink-500">{tr('GST')}</dt><dd className="tabular">{rsPaise(est.tax_paise)}</dd></div>}
            <div className="flex justify-between border-t border-line pt-1 font-semibold"><dt>{tr('Estimate')}</dt><dd className="tabular">{rsPaise(est.total_paise)}</dd></div>
          </dl>
        </Panel>

        {live && can('billing') && j.lines.length > 0 && pointsInfo && <div className="border-t border-line pt-4"><PointsPanel points={pointsInfo} total={(est?.total_paise || 0) / 100} value={redeem} onChange={setRedeem} /></div>}
        {live && can('billing') && j.lines.length > 0 && (
          <div className="flex flex-wrap items-end gap-3 border-t border-line pt-4">
            <Field id="jd-method" label={tr('Customer pays')}><Select id="jd-method" value={pay.method} onChange={(e) => setPay((x) => ({ ...x, method: e.target.value }))}>{METHODS.map(([v, l]) => <option key={v} value={v}>{tr(l)}</option>)}</Select></Field>
            {pay.method !== 'CREDIT' && <div className="w-40"><NumberField id="jd-amt" label={tr('Amount')} prefix="₹" hint={tr('Blank: the whole bill')} value={pay.amount} onChange={(v) => setPay((x) => ({ ...x, amount: v }))} /></div>}
            <Button className="ml-auto" onClick={bill} loading={busy}>{tr('Make the bill')}</Button>
          </div>
        )}
        {j.status === 'BILLED' && j.invoice_id && <Button onClick={() => navigate(`/app/billing/invoices/${j.invoice_id}`)}>{tr('Open the bill')}</Button>}
      </div>
    </Modal>
  );
};

/* ── the list ───────────────────────────────────────────────────────────── */
const Due = () => {
  const tr = useT();
  const due = useLoad('/autoparts/jobcards/due?days=30');
  return (
    <Panel title={tr('Services due')} lead={tr('Vehicles whose last job said when the next service is due. Call them.')}>
      <ListState loading={due.loading && !due.data} error={due.error} empty={due.data && due.data.length === 0} emptyLabel={tr('No service is due in the next 30 days.')} />
      {due.data?.length > 0 && <Table><Thead><Th>{tr('Vehicle')}</Th><Th>{tr('Customer')}</Th><Th>{tr('Due')}</Th></Thead><tbody>{due.data.map((d) => <Tr key={d.job_id}><Td>{d.vehicle_reg}<span className="block text-caption text-ink-500">{[d.make, d.model].filter(Boolean).join(' ')}</span></Td><Td>{d.customer_name}<span className="block text-caption text-ink-500">{d.customer_phone}</span></Td><Td>{d.next_service_on}{d.overdue && <Badge tone="danger"> {tr('overdue')}</Badge>}{d.next_service_km ? <span className="block text-caption text-ink-500">{tr('or {{n}} km', { n: d.next_service_km })}</span> : null}</Td></Tr>)}</tbody></Table>}
    </Panel>
  );
};

/* ── services the shop charges for ─────────────────────────────────────── */
const Services = () => {
  const gstOn = useGstOn();
  const tr = useT();
  const list = useLoad('/autoparts/jobcards/services');
  const [f, setF] = useState({ name: '', price: '', tax: '' });
  const [error, setError] = useState(''); const [busy, run] = useAction();
  const add = () => run(async () => {
    setError('');
    try { await api('/autoparts/jobcards/services', { method: 'POST', body: { name: f.name.trim(), price: Number(f.price), ...(f.tax !== '' ? { tax_rate: Number(f.tax) } : {}) } }); setF({ name: '', price: '', tax: '' }); list.reload(); } catch (e) { setError(e.message); }
  }, null);
  const rows = Array.isArray(list.data) ? list.data : [];
  return (
    <Panel title={tr('Labour and services')} lead={tr('What you charge for work. On a job card each one is a single tap. Adding a name that is already here changes its charge.')}>
      <div className="space-y-4">
        <Alert>{error}</Alert>
        <form className="grid items-end gap-2 sm:grid-cols-[1fr_9rem_8rem_auto]" onSubmit={(e) => { e.preventDefault(); if (f.name.trim() && f.price !== '') add(); }}>
          <Field id="sv-name" label={tr('Service')}><Input id="sv-name" value={f.name} onChange={(e) => setF((x) => ({ ...x, name: e.target.value }))} placeholder={tr('Oil change, wheel alignment, brake pad fitting')} /></Field>
          <NumberField id="sv-price" label={tr('Charge')} prefix="₹" value={f.price} onChange={(v) => setF((x) => ({ ...x, price: v }))} />
          {gstOn && <NumberField id="sv-tax" label={tr('GST % (optional)')} hint={tr('Blank: the shop\'s labour rate')} value={f.tax} onChange={(v) => setF((x) => ({ ...x, tax: v }))} />}
          <Button type="submit" loading={busy} disabled={!f.name.trim() || f.price === ''}>{tr('Add')}</Button>
        </form>
        <ListState loading={list.loading && !list.data} error={list.error} empty={list.data && rows.length === 0} emptyLabel={tr('No services yet. Add the work you do most, with its charge.')} />
        {rows.length > 0 && <Table><Thead><Th>{tr('Service')}</Th><Th className="text-right">{tr('Charge')}</Th>{gstOn && <Th className="text-right">{tr('GST')}</Th>}<Th /></Thead><tbody>{rows.map((r) => <Tr key={r.service_id}><Td>{r.name}</Td><Td className="tabular text-right">{rsPaise(r.price_paise)}</Td>{gstOn && <Td className="tabular text-right">{r.tax_rate == null ? tr('Shop rate') : `${r.tax_rate}%`}</Td>}<Td className="text-right"><Button size="sm" variant="ghost" onClick={() => run(async () => { await api(`/autoparts/jobcards/services/${r.service_id}`, { method: 'DELETE' }); list.reload(); }, null)}>{tr('Remove')}</Button></Td></Tr>)}</tbody></Table>}
      </div>
    </Panel>
  );
};

/* ── what the workshop earned ──────────────────────────────────────────── */
const Stat = ({ label, value }) => <div className="rounded-(--radius-card) border border-line bg-surface p-4"><p className="text-caption text-ink-500">{label}</p><p className="tabular mt-1 text-title font-semibold text-ink-900">{value}</p></div>;
const Earnings = () => {
  const gstOn = useGstOn();
  const tr = useT();
  const [from, setFrom] = useState(`${localISO().slice(0, 7)}-01`); const [to, setTo] = useState(localISO());
  const r = useLoad(`/autoparts/jobcards/report${qs({ from, to })}`);
  const d = r.data;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <Field id="er-from" label={tr('From')}><Input id="er-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field id="er-to" label={tr('To')}><Input id="er-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        <p className="pb-2 text-caption text-ink-500">{tr('These bills are also in Reports and the daily sales, like every other bill.')}</p>
      </div>
      <ListState loading={r.loading && !d} error={r.error} />
      {d && (
        <>
          <div className="grid gap-3 sm:grid-cols-4">
            <Stat label={tr('Jobs billed')} value={d.totals.jobs} /><Stat label={tr('Labour')} value={rsPaise(d.totals.labour_paise)} /><Stat label={tr('Parts')} value={rsPaise(d.totals.parts_paise)} /><Stat label={gstOn ? tr('Billed with GST') : tr('Billed')} value={rsPaise(d.totals.total_paise)} />
          </div>
          {d.days.length === 0 ? <p className="text-small text-ink-500">{tr('No job card was billed in these dates.')}</p> : (
            <Panel title={tr('Day by day')} className="!p-0"><Table><Thead><Th>{tr('Date')}</Th><Th className="text-right">{tr('Jobs')}</Th><Th className="text-right">{tr('Labour')}</Th><Th className="text-right">{tr('Parts')}</Th><Th className="text-right">{gstOn ? tr('Billed with GST') : tr('Billed')}</Th></Thead><tbody>{d.days.map((x) => <Tr key={x.day}><Td>{x.day}</Td><Td className="tabular text-right">{x.jobs}</Td><Td className="tabular text-right">{rsPaise(x.labour_paise)}</Td><Td className="tabular text-right">{rsPaise(x.parts_paise)}</Td><Td className="tabular text-right">{rsPaise(x.total_paise)}</Td></Tr>)}</tbody></Table></Panel>
          )}
          {d.mechanics.length > 0 && <Panel title={tr('By mechanic')} className="!p-0"><Table><Thead><Th>{tr('Mechanic')}</Th><Th className="text-right">{tr('Jobs')}</Th><Th className="text-right">{tr('Labour')}</Th></Thead><tbody>{d.mechanics.map((m) => <Tr key={m.name}><Td>{m.name === 'Not assigned' ? tr('Not assigned') : m.name}</Td><Td className="tabular text-right">{m.jobs}</Td><Td className="tabular text-right">{rsPaise(m.labour_paise)}</Td></Tr>)}</tbody></Table></Panel>}
        </>
      )}
    </div>
  );
};

export default function PartsJobCards() {
  const tr = useT();
  const { can, business } = useAuth();
  const garage = business?.business_type === 'MECHANIC';   // a garage keeps it simple: its home already shows the day, so no "Workshop today" panel here
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'jobs';
  const [status, setStatus] = useState('LIVE'); const [term, setTerm] = useState(''); const q = useDebounced(term, 250);
  const [adding, setAdding] = useState(params.get('new') === '1'); const [open, setOpen] = useState(null); const [stamp, setStamp] = useState(0);
  const list = useLoad(`/autoparts/jobcards${qs({ status, q, k: stamp })}`);
  useEffect(() => { setStamp((n) => n); }, []);
  const rows = Array.isArray(list.data) ? list.data : [];
  return (
    <div>
      <PageHeader title={tr('Job cards')} lead={tr('Vehicles in for service: the parts fitted, the labour, and one bill.')}
        action={can('billing') && <Button onClick={() => setAdding(true)}><Plus aria-hidden="true" className="h-4 w-4" /> {tr('New job card')}</Button>} />
      <Tabs value={tab} onChange={(k) => setParams(k === 'jobs' ? {} : { tab: k })} tabs={[{ key: 'jobs', label: T('Jobs') }, { key: 'due', label: T('Services due') }, { key: 'services', label: T('Labour and services') }, { key: 'earnings', label: T('What we earned') }]} />
      {tab === 'jobs' && !garage && <div className="mb-5"><WorkshopToday /></div>}
      {tab === 'due' ? <Due /> : tab === 'services' ? <Services /> : tab === 'earnings' ? <Earnings /> : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <div className="w-full max-w-xs"><Input aria-label={tr('Search job cards')} placeholder={tr('Job number, registration, customer')} value={term} onChange={(e) => setTerm(e.target.value)} /></div>
            <Chips label={tr('Show')} value={status} onChange={setStatus} options={[{ value: 'LIVE', label: tr('In the workshop') }, { value: 'READY', label: tr('Ready') }, { value: 'BILLED', label: tr('Billed') }, { value: 'ALL', label: tr('All') }]} />
          </div>
          <ListState loading={list.loading && !list.data} error={list.error} empty={list.data && rows.length === 0} emptyIcon={Wrench} emptyLabel={tr('No job cards here')} emptyBody={tr('Open a card when a vehicle comes in.')} />
          {rows.length > 0 && (
            <Table>
              <Thead><Th>{tr('Job')}</Th><Th>{tr('Vehicle')}</Th><Th>{tr('Customer')}</Th><Th>{tr('Mechanic')}</Th><Th>{tr('Status')}</Th><Th className="text-right">{tr('Estimate')}</Th></Thead>
              <tbody>{rows.map((j) => (
                <Tr key={j.job_id} onClick={() => setOpen(j.job_id)}>
                  <Td className="font-medium text-brand-700">{j.job_no}<span className="block text-caption text-ink-500">{String(j.opened_at).slice(0, 10)}</span></Td>
                  <Td>{j.vehicle_reg}<span className="block text-caption text-ink-500">{vehicleName(j)}</span></Td>
                  <Td>{j.customer_name}<span className="block text-caption text-ink-500">{j.customer_phone}</span></Td>
                  <Td>{j.mechanic_name || '—'}</Td><Td><StatusBadge s={j.status} /></Td><Td className="tabular text-right">{rsPaise(j.total_paise)}</Td>
                </Tr>))}
              </tbody>
            </Table>
          )}
        </>
      )}
      {adding && <NewJob onClose={() => setAdding(false)} onSaved={(j) => { setAdding(false); setStamp((n) => n + 1); setOpen(j.job_id); }} />}
      {open && <JobDetail id={open} onClose={() => setOpen(null)} onChanged={() => setStamp((n) => n + 1)} />}
    </div>
  );
}
