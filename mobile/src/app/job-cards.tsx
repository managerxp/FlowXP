import { useEffect, useState, useRef } from 'react';
import { View } from 'react-native';
import { SearchBox } from '../lib/SearchBox.tsx';
import { router, useLocalSearchParams } from 'expo-router';
import { currentBusiness, useSession, api } from '../lib/session.ts';
import { allowed } from '../lib/access.ts';
import { t } from '../lib/i18n.ts';
import { Card, Field, Input, Msg, Panel, SetupShell, useAct, useList } from '../lib/formKit.tsx';
import { applySeen, type Seen, canJobCards, customerProblem, dueLine, emptyJob, jobSub, newJobBody, newJobProblem, promiseDays, suggestMakes, suggestModels, vehicleOf, type JobRow, type NewJobForm, type VehicleTree } from '../lib/jobCards.ts';
import { garageTypes, isGarage, mergeNames, suggestNames, type MasterBrands, type MasterModels } from '../lib/garage.ts';
import PlateScan from '../lib/PlateScan.tsx';
import { Button, Chips, Failed, Line, Loading, SectionTitle, Soft, s, Group, TextInput } from '../lib/ui.tsx';

type Cust = { customer_id: number; name: string; phone: string | null };
const TYPES = [{ id: 'CAR', label: 'Car' }, { id: 'BIKE', label: 'Bike' }, { id: 'SCOOTER', label: 'Scooter' }, { id: 'TRUCK', label: 'Truck' }, { id: 'BUS', label: 'Bus' }, { id: 'COMMERCIAL', label: 'Commercial' }, { id: 'OTHER', label: 'Other' }];

/** Find the customer by name or phone, or add a new one on the spot. */
const CustomerFind = ({ form, set }: { form: NewJobForm; set: (patch: Partial<NewJobForm>) => void }) => {
  const [text, setText] = useState(''); const [rows, setRows] = useState<Cust[]>([]);
  const [adding, setAdding] = useState(false); const [name, setName] = useState(''); const [phone, setPhone] = useState('');
  const a = useAct();
  useEffect(() => {
    if (text.trim().length < 2) { setRows([]); return undefined; }
    let live = true;
    const timer = setTimeout(() => { void api.get<Cust[]>(`/customers?search=${encodeURIComponent(text.trim())}&limit=6`).then((r) => { if (live && Array.isArray(r)) setRows(r); }).catch(() => {}); }, 300);
    return () => { live = false; clearTimeout(timer); };
  }, [text]);
  if (form.customer_id) return <Field label="Customer"><Line left={form.customer_name} onPress={() => set({ customer_id: null, customer_name: '' })} sub={t('Change')} /></Field>;
  return (
    <>
      <Field label="Customer"><TextInput style={s.input} value={text} onChangeText={setText} placeholder={t('Customer name or phone')} autoCapitalize="none" autoCorrect={false} accessibilityLabel={t('Customer name or phone')} /></Field>
      <Group>{rows.map((c) => <Line key={c.customer_id} left={c.name} sub={c.phone ?? ''} onPress={() => set({ customer_id: c.customer_id, customer_name: c.name })} />)}</Group>
      {adding ? (
        <Card>
          <Input label="Name" value={name} onChange={setName} max={120} />
          <Input label="Phone" value={phone} onChange={setPhone} max={15} />
          <Msg a={a} />
          <Button title="Add the customer" busy={a.busy} onPress={() => { void a.run(customerProblem(name, phone), async () => { const c = await api.post<Cust>('/customers', { name: name.trim(), ...(phone.trim() ? { phone: phone.trim() } : {}) }); set({ customer_id: c.customer_id, customer_name: c.name }); setAdding(false); }, 'Saved'); }} />
        </Card>
      ) : <Button title="New customer" kind="quiet" onPress={() => { setName(text); setAdding(true); }} />}
    </>
  );
};

/* Job cards: vehicles in for service. Open a card, add the parts and labour, move it along, and make the one bill. */
export default function JobCardsScreen() {
  const me = currentBusiness(useSession());
  const ok = canJobCards((p) => allowed(me, p));
  const [tab, setTab] = useState<'jobs' | 'due'>('jobs');
  const [show, setShow] = useState('LIVE');
  const [text, setText] = useState(''); const [q, setQ] = useState('');
  useEffect(() => { const timer = setTimeout(() => setQ(text.trim()), 300); return () => clearTimeout(timer); }, [text]);
  const list = useList<JobRow[]>(tab === 'jobs' ? `/autoparts/jobcards?status=${show}${q ? `&q=${encodeURIComponent(q)}` : ''}` : null);
  const due = useList<{ job_id: number; vehicle_reg: string; make: string | null; model: string | null; next_service_on: string; overdue: boolean; customer_name: string | null }[]>(tab === 'due' ? '/autoparts/jobcards/due?days=30' : null);
  const makes = useList<VehicleTree>('/autoparts/vehicles');
  const mech = useList<{ employee_id: number; name: string }[]>('/autoparts/jobcards/mechanics');
  const garage = isGarage(me?.business_type);
  const kinds = garage ? garageTypes(me?.garage_kind) : TYPES;   // a garage repairs what it said at sign-up: bikes, cars or both
  const [form, setForm] = useState<NewJobForm | null>(null);
  const { new: openNew } = useLocalSearchParams<{ new?: string }>();
  useEffect(() => { if (openNew === '1' && ok) setForm({ ...emptyJob(), vehicle_type: kinds[0].id }); }, [openNew]);   // eslint-disable-line react-hooks/exhaustive-deps
  // a garage also picks from the vehicle master (every Indian bike and car, old and new): the brands of this kind, and the models of the typed brand
  const mtype = form?.vehicle_type === 'BIKE' ? 'BIKE' : 'CAR';
  const [typedMake, setTypedMake] = useState('');
  useEffect(() => { const timer = setTimeout(() => setTypedMake(form?.make.trim() ?? ''), 300); return () => clearTimeout(timer); }, [form?.make]);
  const masterBrands = useList<MasterBrands>(garage && form ? `/autoparts/vehicle-master?type=${mtype}` : null);
  const masterModels = useList<MasterModels>(garage && form && typedMake.length > 1 ? `/autoparts/vehicle-master?type=${mtype}&brand=${encodeURIComponent(typedMake)}` : null);
  const a = useAct();
  // a vehicle that has been here before fills in its customer and model as soon as its number is typed or scanned
  const [seen, setSeen] = useState<Seen | null>(null);
  const filled = useRef<Partial<NewJobForm>>({});
  const regKey = (form?.vehicle_reg ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  useEffect(() => {
    if (!form) { filled.current = {}; setSeen(null); return; }
    let live = true;
    const timer = setTimeout(() => {
      void (regKey.length >= 6 ? api.get<Seen | null>(`/autoparts/jobcards/vehicle?reg=${encodeURIComponent(regKey)}`) : Promise.resolve(null)).then((hit) => {
        if (!live) return;
        setSeen(hit);
        setForm((f) => { if (!f) return f; const r = applySeen(f, filled.current, hit, kinds.map((k) => k.id)); filled.current = r.filled; return { ...f, ...r.patch }; });
      }).catch(() => {});   // no network: the person types as before
    }, 400);
    return () => { live = false; clearTimeout(timer); };
  }, [regKey, Boolean(form)]);   // eslint-disable-line react-hooks/exhaustive-deps
  const set = (patch: Partial<NewJobForm>) => form && setForm({ ...form, ...patch });
  const tree = makes.data ?? [];
  return (
    <SetupShell title="Job cards" sub="Vehicles in for service: the parts fitted, the labour and one bill" ok={ok} denied="You do not have access to job cards.">
      {form ? null : <Chips items={[{ id: 'jobs', label: 'Job cards' }, { id: 'due', label: 'Services due' }]} value={tab} onChange={setTab} />}
      {tab === 'jobs' ? (
        <>
          {form ? null : <>
            <View style={{ paddingHorizontal: 16, paddingBottom: 4 }}><SearchBox value={text} onChange={setText} placeholder="Job number, registration or customer" label="Job number, registration or customer" /></View>
            <Chips items={[{ id: 'LIVE', label: 'In the workshop' }, { id: 'READY', label: 'Ready' }, { id: 'BILLED', label: 'Billed' }, { id: 'ALL', label: 'All' }]} value={show} onChange={setShow} />
          </>}
          {list.error && !list.data ? <Failed message={list.error} onRetry={list.reload} /> : !list.data ? <Loading /> : (
            <Panel>
              {form ? null : <Button title="New job card" onPress={() => { a.setError(''); setForm({ ...emptyJob(), vehicle_type: kinds[0].id }); }} />}
              {!form && list.data.length === 0 ? <><Soft>{t('No job cards here.')}</Soft><Soft>{t('Open a card when a vehicle comes in.')}</Soft></> : null}
              {form ? null : <Group>{list.data.map((j) => <Line key={j.job_id} left={`${j.job_no} · ${vehicleOf(j)}`} sub={jobSub(j)} onPress={() => router.push({ pathname: '/job-card/[id]', params: { id: String(j.job_id) } })} />)}</Group>}
              {form ? (
                <Card>
                  <CustomerFind form={form} set={set} />
                  <Input label="Registration number" upper value={form.vehicle_reg} onChange={(v) => set({ vehicle_reg: v })} max={20} placeholder="KA01AB1234" />
                  <PlateScan onPlate={(p, read) => set({ vehicle_reg: p, ...(read.make && !form.make ? { make: read.make } : {}) })} />
                  {seen ? <Soft>{`${t('Been here before. Last visit')}: ${seen.last_visit}. ${t('Visits')}: ${seen.visits}${seen.complaint ? `. ${seen.complaint}` : ''}`}</Soft> : null}
                  <Field label="Vehicle"><Chips items={kinds} value={form.vehicle_type} onChange={(v) => set({ vehicle_type: v, make: '', model: '' })} /></Field>
                  <Input label="Company" hint="Pick from the list or type it. A new one is remembered." value={form.make} onChange={(v) => set({ make: v, model: '' })} max={60} placeholder="Hero, Honda, Maruti Suzuki" />
                  <Group>{(garage ? suggestNames(mergeNames(tree.filter((m) => m.vehicle_type === form.vehicle_type).map((m) => m.name), (masterBrands.data?.brands ?? []).map((b) => b.brand)), form.make, 10) : suggestMakes(tree, form.vehicle_type, form.make)).map((n) => <Line key={n} left={n} onPress={() => set({ make: n, model: '' })} />)}</Group>
                  <Input label="Model" value={form.model} onChange={(v) => set({ model: v })} max={80} placeholder="Splendor Plus, Swift" />
                  <Group>{(garage ? suggestNames(mergeNames(suggestModels(tree, form.vehicle_type, form.make, '', 500), (masterModels.data?.models ?? []).map((m) => m.model)), form.model, 10) : suggestModels(tree, form.vehicle_type, form.make, form.model)).map((n) => <Line key={n} left={n} onPress={() => set({ model: n })} />)}</Group>
                  <Input label="Model number or variant (optional)" value={form.variant} onChange={(v) => set({ variant: v })} max={60} placeholder="VXI, 110cc, Disc" />
                  <Input label="Year (optional)" numeric value={form.vehicle_year} onChange={(v) => set({ vehicle_year: v })} max={4} />
                  <Input label="Odometer (km)" numeric value={form.odometer_km} onChange={(v) => set({ odometer_km: v })} max={7} />
                  <Input label="What is wrong, or what to do" multiline value={form.complaint} onChange={(v) => set({ complaint: v })} max={2000} placeholder="Brake noise, full service" />
                  {(mech.data ?? []).length ? <Field label="Mechanic"><Chips items={[{ id: '', label: t('Not assigned') }, ...(mech.data ?? []).map((m) => ({ id: String(m.employee_id), label: m.name }))]} value={form.mechanic_id} onChange={(v) => set({ mechanic_id: v })} /></Field> : null}
                  <Field label="Promised for"><Chips items={promiseDays()} value={form.promised_on} onChange={(v) => set({ promised_on: form.promised_on === v ? '' : v })} /></Field>
                  <Input label="Or another date" hint="Like 2026-11-01" value={form.promised_on} onChange={(v) => set({ promised_on: v })} max={10} />
                  <Msg a={a} />
                  <Button title="Open the card" busy={a.busy} onPress={() => { void a.run(newJobProblem(form), async () => { const j = await api.post<{ job_id: number }>('/autoparts/jobcards', newJobBody(form)); setForm(null); list.reload(); router.push({ pathname: '/job-card/[id]', params: { id: String(j.job_id) } }); }); }} />
                  <Button title="Cancel" kind="quiet" onPress={() => setForm(null)} />
                </Card>
              ) : null}
            </Panel>
          )}
        </>
      ) : (
        due.error && !due.data ? <Failed message={due.error} onRetry={due.reload} /> : !due.data ? <Loading /> : (
          <Panel>
            <SectionTitle>Services due</SectionTitle>
            <Soft>{t('Vehicles whose last job said when the next service is due. Call them.')}</Soft>
            {due.data.length === 0 ? <Soft>{t('No service is due in the next 30 days.')}</Soft> : null}
            <Group>{due.data.map((d) => <Line key={d.job_id} left={d.vehicle_reg} sub={dueLine(d)} />)}</Group>
          </Panel>
        )
      )}
    </SetupShell>
  );
}
