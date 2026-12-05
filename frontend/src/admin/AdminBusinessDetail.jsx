/*
 * One tenant, in full — everything an admin needs to answer a support
 * question without touching psql: who owns it, who else has access, what
 * it's built, what it's paid.
 */
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { adminApi } from '../lib/adminApi.js';
import { fmt, lifeOf } from './subscriptionLife.js';
import { formatCurrency } from '../lib/api.js';
import { Card, PageHeader, StatusBadge, Badge, Button, Alert, Field, Input, Select, Table, Thead, Th, Td, Tr, useToast, useDialog, PageLoader } from '../components/ui.jsx';
import OrderActions from './OrderActions.jsx';
import { useAdminAuth } from './AdminAuthContext.jsx';

const LINK_STATUS_TONE = { PENDING: 'neutral', PAID: 'success', EXPIRED: 'danger', CANCELLED: 'danger' };

// Mirrors backend/src/utils/validate.js's BUSINESS_TYPES — same duplication auth/AuthPages.jsx
// already accepts there, since the two lists must be changed together either way.
const BUSINESS_TYPES = [
  ['RESTAURANT', 'Restaurant'], ['CAFE', 'Café'], ['CLOUD_KITCHEN', 'Cloud kitchen'], ['RETAIL', 'Retail'],
  ['SUPERMARKET', 'Supermarket'], ['PHARMACY', 'Pharmacy'], ['SALON', 'Salon'], ['GYM', 'Gym'],
  ['SERVICES', 'Services'], ['ELECTRONICS', 'Electronics'], ['CLOTHING', 'Clothing and footwear'],
  ['GAMING_CAFE', 'Gaming café'], ['AUTO_PARTS', 'Automobile / Hardware'], ['MECHANIC', 'Mechanic garage'], ['RACING', 'Racing'], ['WHOLESALE', 'Wholesale and distribution'],
  ['DISTRIBUTOR', 'Distributor (older type, same as wholesale and distribution)'], ['OTHER', 'Other']
];
const SUBSCRIPTION_STATUSES = ['TRIAL', 'ACTIVE', 'EXPIRED', 'CANCELLED', 'SUSPENDED'];

/*
 * A manual override, separate from the Cashfree payment flow (which only
 * ever moves a business to ACTIVE on a real payment): comping an account,
 * honouring a deal agreed before Cashfree was wired up, or fixing a business
 * that signed up as the wrong type. plan_code here IS the real, enforced
 * plan — see modules/planFeatures.js — unlike the payment-link form's own
 * plan_code field below, which is only ever a display label.
 */
/* WhatsApp credit: the client pays FlowXP, the Super Admin loads it here; each message then takes its price from it. */
const PACKS = [{ credits: 1000, paid: 400 }, { credits: 5000, paid: 1800 }, { credits: 10000, paid: 3400 }];   // a pack loads its credits at the normal-message price; the bigger ones are cheaper to the client
const WalletPanel = ({ businessId }) => {
  const toast = useToast();
  const [w, setW] = useState(null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [priceU, setPriceU] = useState('');
  const [priceM, setPriceM] = useState('');
  const load = () => adminApi(`/businesses/${businessId}/wallet`).then((r) => { setW(r); const c = r.custom_prices_paise || {}; setPriceU(c.utility == null ? '' : String(c.utility / 100)); setPriceM(c.marketing == null ? '' : String(c.marketing / 100)); }).catch((e) => setError(e.message));
  useEffect(() => { load(); }, [businessId]);   // eslint-disable-line react-hooks/exhaustive-deps
  const rs = (p) => `₹${(p / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const msgs = (paise) => w ? { normal: Math.floor(paise / Math.max(1, w.prices_paise.UTILITY)), marketing: Math.floor(paise / Math.max(1, w.prices_paise.MARKETING)) } : { normal: 0, marketing: 0 };
  const n = (v) => v.toLocaleString('en-IN');
  const add = async () => {
    setError(''); setBusy(true);
    try {
      const r = await adminApi(`/businesses/${businessId}/wallet`, { method: 'POST', body: { amount: Number(amount), note } });
      const m = msgs(r.balance_paise);
      setAmount(''); setNote(''); toast.success(`Credit updated: ${n(m.normal)} normal or ${n(m.marketing)} marketing messages now`); await load();
    }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const savePrices = async () => {
    setError(''); setBusy(true);
    try { await adminApi(`/businesses/${businessId}/wallet-prices`, { method: 'PATCH', body: { utility: priceU, marketing: priceM } }); toast.success('Message prices saved'); await load(); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  if (!w) return <Card className="p-5"><Alert>{error}</Alert></Card>;
  const custom = w.custom_prices_paise || {};
  return (
    <Card className="p-5">
      <h2 className="font-semibold text-ink-900">WhatsApp credit</h2>
      {!w.required && <p className="mt-1 text-xs text-ink-500">Credit is switched off in Settings, Messaging, so sending is not limited yet. You can still load credit in advance.</p>}
      <p className="mt-2 text-2xl font-semibold text-ink-900">{n(msgs(w.balance_paise).normal)} credits <span className="text-sm font-normal text-ink-500">({rs(w.balance_paise)})</span></p>
      <p className="text-xs text-ink-500">1 credit is one normal message; an offer uses {Math.round((w.prices_paise.MARKETING / Math.max(1, w.prices_paise.UTILITY)) * 10) / 10}. That is about {n(msgs(w.balance_paise).normal)} normal messages (bills, updates) or {n(msgs(w.balance_paise).marketing)} marketing messages (offers, loyalty reminders). Sign-in codes are free.</p>
      <Alert>{error}</Alert>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-ink-500">Credit pack paid:</span>
        {PACKS.map((p) => <Button key={p.credits} variant="secondary" onClick={() => { setAmount(String((p.credits * w.prices_paise.UTILITY) / 100)); setNote(`${n(p.credits)}-credit pack, paid ₹${n(p.paid)} + GST`); }}>{n(p.credits)} credits · ₹{n(p.paid)}</Button>)}
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-[8rem_1fr_auto]">
        <Field id="w-amt" label="Amount paid (₹)" hint="Negative takes some back"><Input id="w-amt" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="500" /></Field>
        <Field id="w-note" label="Note"><Input id="w-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="UPI ref, invoice no." maxLength={200} /></Field>
        <div className="self-end"><Button onClick={add} disabled={busy || !Number(amount)}>Load credit</Button></div>
      </div>
      {Number(amount) > 0 && (
        <div className="mt-3 rounded-lg bg-brand-50 p-3 text-sm text-ink-700" role="status">
          <p className="font-semibold text-ink-900">{rs(Math.round(Number(amount) * 100))} loaded would give them</p>
          <ul className="mt-1 space-y-0.5">
            <li><b>{n(msgs(Math.round(Number(amount) * 100)).normal)}</b> normal messages <span className="text-ink-500">(bills, booking and payment updates) at {rs(w.prices_paise.UTILITY)} each</span></li>
            <li><b>{n(msgs(Math.round(Number(amount) * 100)).marketing)}</b> marketing messages <span className="text-ink-500">(offers, loyalty reminders) at {rs(w.prices_paise.MARKETING)} each</span></li>
          </ul>
          <p className="mt-1 text-xs text-ink-500">Together with the {rs(w.balance_paise)} already there: {n(msgs(w.balance_paise + Math.round(Number(amount) * 100)).normal)} normal or {n(msgs(w.balance_paise + Math.round(Number(amount) * 100)).marketing)} marketing. Sign-in codes are free.</p>
        </div>
      )}
      <div className="mt-4 border-t border-line pt-3">
        <p className="text-sm font-semibold text-ink-900">Price per message for this business{custom.utility != null || custom.marketing != null ? <span className="ml-2 rounded-full bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700">Own price</span> : <span className="ml-2 text-xs font-normal text-ink-500">Using the platform price</span>}</p>
        <div className="mt-2 grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
          <Field id="w-pu" label="Normal message (₹)" hint={custom.utility == null ? undefined : 'Clear the box to use the platform price'}><Input id="w-pu" inputMode="decimal" value={priceU} onChange={(e) => setPriceU(e.target.value)} placeholder={String(w.prices_paise.UTILITY / 100)} /></Field>
          <Field id="w-pm" label="Marketing message (₹)"><Input id="w-pm" inputMode="decimal" value={priceM} onChange={(e) => setPriceM(e.target.value)} placeholder={String(w.prices_paise.MARKETING / 100)} /></Field>
          <div className="self-end"><Button variant="secondary" onClick={savePrices} disabled={busy}>Save prices</Button></div>
        </div>
        <p className="mt-1 text-xs text-ink-500">Leave a box empty to charge the price set in Settings, Messaging. This only changes what this business pays from now on.</p>
      </div>
      {w.entries.length > 0 && (
        <ul className="mt-3 space-y-1">{w.entries.slice(0, 15).map((e) => <li key={e.entry_id} className="flex justify-between text-xs text-ink-600"><span>{new Date(e.created_at).toLocaleString('en-IN')} · {e.kind === 'MESSAGE' ? e.note || 'Message' : e.note || (e.kind === 'TOPUP' ? 'Credit added' : 'Adjustment')}</span><span>{e.amount_paise > 0 ? '+' : ''}{rs(e.amount_paise)} → {rs(e.balance_after_paise)}</span></li>)}</ul>
      )}
    </Card>
  );
};

/* The owner's own notes on a client: tags like "vip" or "renewal due", and the next date to get in touch. */
const ClientNotes = ({ business, businessId }) => {
  const toast = useToast();
  const [tags, setTags] = useState((business.tags || []).join(', '));
  const [on, setOn] = useState(business.follow_up_on || '');
  const [note, setNote] = useState(business.follow_up_note || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async () => {
    setBusy(true); setError('');
    try { await adminApi(`/businesses/${businessId}/crm`, { method: 'PATCH', body: { tags: tags.split(',').map((t) => t.trim()).filter(Boolean), follow_up_on: on || null, follow_up_note: note } }); toast.success('Saved'); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  return (
    <Card className="p-5">
      <h2 className="font-semibold text-ink-900">Tags and follow-up</h2>
      <Alert>{error}</Alert>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <Field id="c-tags" label="Tags" hint="Separate with commas, e.g. vip, renewal due"><Input id="c-tags" value={tags} onChange={(e) => setTags(e.target.value)} /></Field>
        <Field id="c-on" label="Follow up on"><Input id="c-on" type="date" value={on} onChange={(e) => setOn(e.target.value)} /></Field>
        <Field id="c-note" label="What to follow up"><Input id="c-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="Call about renewal" /></Field>
      </div>
      <div className="mt-3"><Button onClick={save} disabled={busy}>Save</Button></div>
    </Card>
  );
};

/* This client's invoices and quotations from FlowXP, each opening the document. */
const ClientDocuments = ({ businessId }) => {
  const [rows, setRows] = useState(null);
  useEffect(() => { adminApi(`/documents?business_id=${businessId}`).then(setRows).catch(() => setRows([])); }, [businessId]);
  const rs = (p) => `₹${(Number(p || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold text-ink-900">Invoices and quotations</h2>
        <Link to={`/superadmin/invoices?client=${businessId}`} className="text-sm font-semibold text-brand-600 hover:underline">New invoice</Link>
      </div>
      {rows && rows.length === 0 && <p className="mt-2 text-sm text-ink-500">Nothing issued to this client yet.</p>}
      <ul className="mt-2 divide-y divide-line text-sm">
        {(rows || []).map((d) => (
          <li key={d.doc_id} className="flex items-center justify-between gap-3 py-2">
            <Link to={`/superadmin/${d.kind === 'QUOTE' ? 'quotations' : 'invoices'}?open=${d.doc_id}`} className="font-medium text-brand-600 hover:underline">{d.doc_number}</Link>
            <span className="text-ink-500">{rs(d.total_paise)}</span>
            <Badge tone={d.status === 'PAID' || d.status === 'ACCEPTED' || d.status === 'CONVERTED' ? 'success' : d.status === 'CANCELLED' || d.status === 'DECLINED' ? 'danger' : 'neutral'}>{d.status[0] + d.status.slice(1).toLowerCase()}</Badge>
          </li>
        ))}
      </ul>
    </Card>
  );
};

const PlanAndType = ({ business, businessId, onSaved }) => {
  const toast = useToast();
  const [plans, setPlans] = useState(null);
  const [planCode, setPlanCode] = useState(business.plan_code);
  const [subscriptionStatus, setSubscriptionStatus] = useState(business.subscription_status_raw);
  const [businessType, setBusinessType] = useState(business.business_type);
  const [distributor, setDistributor] = useState(Boolean(business.distributor_enabled));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [months, setMonths] = useState('1');   // how long a started plan runs; 'custom' = pick the dates
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  useEffect(() => { adminApi('/plans').then(setPlans).catch((err) => setError(err.message)); }, []);

  const isWholesale = ['WHOLESALE', 'DISTRIBUTOR'].includes(businessType);
  const dirty = planCode !== business.plan_code || businessType !== business.business_type
    || subscriptionStatus !== business.subscription_status_raw
    || (subscriptionStatus === 'ACTIVE' && !business.subscription?.next_billing_date)
    || (isWholesale && distributor !== Boolean(business.distributor_enabled));

  const starting = subscriptionStatus === 'ACTIVE' && (business.subscription_status_raw !== 'ACTIVE' || !business.subscription?.next_billing_date);
  const save = async () => {
    setSaving(true);
    setError('');
    try {
      if (starting && months === 'custom' && !endDate) throw new Error('Choose the end date.');
      await adminApi(`/businesses/${businessId}/plan`, {
        method: 'PATCH',
        body: { plan_code: planCode, subscription_status: subscriptionStatus, business_type: businessType, ...(starting ? (months === 'custom' ? { start_date: startDate || undefined, end_date: endDate } : { months: Number(months), start_date: startDate || undefined }) : {}), ...(isWholesale ? { distributor_enabled: distributor } : {}) }
      });
      toast.success('Saved');
      await onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="lg:col-span-3">
      <h2 className="mb-4 text-sm font-bold uppercase tracking-wide text-ink-400">Plan &amp; business type</h2>
      {error && <Alert>{error}</Alert>}
      <div className="grid gap-3 sm:grid-cols-4">
        <Field id="bt-plan" label="Plan">
          <Select id="bt-plan" value={planCode} onChange={(e) => setPlanCode(e.target.value)} disabled={!plans}>
            {(plans || [{ plan_code: planCode, name: planCode }]).map((p) => (
              <option key={p.plan_code} value={p.plan_code}>{p.name}</option>
            ))}
          </Select>
        </Field>
        <Field id="bt-status" label="Subscription status">
          <Select id="bt-status" value={subscriptionStatus} onChange={(e) => setSubscriptionStatus(e.target.value)}>
            {SUBSCRIPTION_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
        </Field>
        <Field id="bt-type" label="Business type">
          <Select id="bt-type" value={businessType} onChange={(e) => setBusinessType(e.target.value)}>
            {BUSINESS_TYPES.filter(([value]) => value !== 'DISTRIBUTOR' || business.business_type === 'DISTRIBUTOR').map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </Select>
        </Field>
        <div className="flex items-end">
          <Button className="w-full" disabled={!dirty || saving} onClick={save}>{saving ? 'Saving…' : 'Save'}</Button>
        </div>
      </div>
      {starting && (
        <div className="mt-4 grid gap-3 rounded-lg border border-line p-3 sm:grid-cols-4">
          <Field id="bt-months" label="How long">
            <Select id="bt-months" value={months} onChange={(e) => setMonths(e.target.value)}>
              <option value="1">1 month</option><option value="3">3 months</option><option value="6">6 months</option><option value="12">1 year</option><option value="24">2 years</option><option value="custom">Pick the dates</option>
            </Select>
          </Field>
          <Field id="bt-start" label="Start date" hint="Empty = today">
            <Input id="bt-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </Field>
          {months === 'custom' && (
            <Field id="bt-end" label="End date">
              <Input id="bt-end" type="date" value={endDate} min={startDate || undefined} onChange={(e) => setEndDate(e.target.value)} />
            </Field>
          )}
        </div>
      )}
      {isWholesale && (
        <label htmlFor="bt-dist" className="mt-4 flex cursor-pointer items-start gap-3 rounded-lg border border-line p-3">
          <input id="bt-dist" type="checkbox" className="mt-1 h-4 w-4" checked={distributor} onChange={(e) => setDistributor(e.target.checked)} />
          <span>
            <span className="block text-sm font-semibold text-ink-900">Distributor tools</span>
            <span className="block text-sm text-ink-500">Off: wholesale only. On: adds principals, territories and beats, field sales, schemes, targets, commission and vans. The owner sees this but cannot change it.</span>
          </span>
        </label>
      )}
      <p className="mt-3 text-xs text-ink-400">
        Which features this plan and business type actually include is set on the <Link to="/superadmin/features" className="text-brand-600 hover:underline">Features</Link> page.
      </p>
    </Card>
  );
};

/*
 * There is no fixed public price (Option B, 2026-09-28): the admin types a
 * price for this one business and Cashfree hands back a hosted checkout page
 * — FlowXP never touches a card number. plan_code here is a label only ("what
 * does this look like on their subscription page"), not an enforced feature
 * gate; see modules/subscription.js.
 */
const PaymentLinks = ({ businessId, ownerEmail, ownerPhone }) => {
  const toast = useToast();
  const [links, setLinks] = useState(null);
  const [amount, setAmount] = useState('');
  const [cycle, setCycle] = useState('MONTHLY');
  const [planCode, setPlanCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = () => adminApi(`/businesses/${businessId}/payment-links`).then(setLinks).catch((err) => setError(err.message));
  useEffect(() => { load(); }, [businessId]); // eslint-disable-line react-hooks/exhaustive-deps

  const generate = async () => {
    const emailLink = Boolean(ownerEmail) && window.confirm(`Also email the payment link to ${ownerEmail}?

OK sends the email. Cancel creates the link without emailing it.`);
    setError('');
    setBusy(true);
    try {
      const link = await adminApi(`/businesses/${businessId}/payment-link`, {
        method: 'POST',
        body: { amount: Number(amount), billing_cycle: cycle, plan_code: planCode || undefined, email_link: emailLink }
      });
      await navigator.clipboard?.writeText(link.payment_link_url).catch(() => {});
      toast.success('Link created and copied — send it to the owner');
      setAmount('');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="lg:col-span-3">
      <h2 className="mb-4 text-sm font-bold uppercase tracking-wide text-ink-400">Payment link</h2>
      <Alert>{error}</Alert>

      <div className="grid gap-3 sm:grid-cols-4">
        <Field id="pl-amount" label="Price (₹)">
          <Input id="pl-amount" type="number" min="1" step="1" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="1499" />
        </Field>
        <Field id="pl-cycle" label="Billing cycle">
          <Select id="pl-cycle" value={cycle} onChange={(e) => setCycle(e.target.value)}>
            <option value="MONTHLY">Monthly</option>
            <option value="YEARLY">Yearly</option>
          </Select>
        </Field>
        <Field id="pl-plan" label="Shown as (optional)">
          <Select id="pl-plan" value={planCode} onChange={(e) => setPlanCode(e.target.value)}>
            <option value="">No change</option>
            <option value="STARTER">Starter</option>
            <option value="GROWTH">Growth</option>
            <option value="ENTERPRISE">Enterprise</option>
          </Select>
        </Field>
        <div className="flex items-end">
          <Button className="w-full" disabled={busy || !amount} onClick={generate}>
            {busy ? 'Creating…' : 'Generate link'}
          </Button>
        </div>
      </div>

      {links?.length > 0 && (
        <div className="mt-5">
          <Table>
            <Thead>
              <Th>Created</Th>
              <Th>Price</Th>
              <Th>Cycle</Th>
              <Th>Status</Th>
              <Th>Link</Th>
              <Th>Payment received</Th>
            </Thead>
            <tbody>
              {links.map((l) => (
                <Tr key={l.order_id}>
                  <Td>{new Date(l.created_at).toLocaleDateString()}</Td>
                  <Td>{formatCurrency(l.amount)}</Td>
                  <Td>{l.billing_cycle.toLowerCase()}</Td>
                  <Td><Badge tone={LINK_STATUS_TONE[l.status] ?? 'neutral'}>{l.status}</Badge></Td>
                  <Td>
                    {l.payment_link_url ? (
                      <button type="button" className="text-brand-600 hover:underline"
                              onClick={() => { navigator.clipboard?.writeText(l.payment_link_url); toast.success('Copied'); }}>
                        Copy
                      </button>
                    ) : '—'}
                  </Td>
                  <Td><OrderActions businessId={businessId} kind="plan" order={l} ownerEmail={ownerEmail} ownerPhone={ownerPhone} onDone={load} /></Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}
    </Card>
  );
};

/*
 * A paid add-on (Reservations, Table QR, Loyalty, Zomato/Swiggy, Flow AI) —
 * its own price, its own Cashfree link, from the same flow as the main
 * subscription link above. Paying one sets the same feature override the
 * Feature overrides panel below can set by hand; this is that override with
 * a receipt behind it. Catalog prices are set on the Add-ons page.
 */
const BusinessAddons = ({ businessId, businessType, ownerEmail, ownerPhone }) => {
  const toast = useToast();
  const [catalog, setCatalog] = useState(null);
  const [links, setLinks] = useState(null);
  const [addonKey, setAddonKey] = useState('');
  const [cycle, setCycle] = useState('MONTHLY');
  const [amount, setAmount] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const counted = addonKey === 'extra_outlet';

  // Only add-ons scoped to this business's own type (or scoped to none, i.e. every type) —
  // the same "Restaurant vs Salon" catalog split as the Add-ons page itself.
  const relevant = (catalog || []).filter((a) => !a.business_types || a.business_types.includes(businessType));

  const load = () => adminApi(`/businesses/${businessId}/addon-links`).then(setLinks).catch((err) => setError(err.message));
  useEffect(() => {
    adminApi('/addons').then((rows) => {
      setCatalog(rows);
      const first = rows.find((a) => !a.business_types || a.business_types.includes(businessType));
      setAddonKey(first?.addon_key || '');
    }).catch((err) => setError(err.message));
    load();
  }, [businessId]); // eslint-disable-line react-hooks/exhaustive-deps

  const selected = catalog?.find((a) => a.addon_key === addonKey);
  const catalogPrice = selected ? (cycle === 'YEARLY' ? selected.price_yearly : selected.price_monthly) * (counted ? Number(quantity || 1) : 1) : null;

  const generate = async () => {
    const emailLink = Boolean(ownerEmail) && window.confirm(`Also email the payment link to ${ownerEmail}?

OK sends the email. Cancel creates the link without emailing it.`);
    setError('');
    setBusy(true);
    try {
      const link = await adminApi(`/businesses/${businessId}/addon-link`, {
        method: 'POST',
        body: { addon_key: addonKey, billing_cycle: cycle, amount: amount ? Number(amount) : undefined, email_link: emailLink, ...(counted ? { quantity: Number(quantity || 1) } : {}) }
      });
      await navigator.clipboard?.writeText(link.payment_link_url).catch(() => {});
      toast.success('Link created and copied — send it to the owner');
      setAmount('');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const labelFor = (key) => catalog?.find((a) => a.addon_key === key)?.name || key;

  return (
    <Card className="lg:col-span-3">
      <h2 className="mb-4 text-sm font-bold uppercase tracking-wide text-ink-400">Add-ons</h2>
      {error && <Alert>{error}</Alert>}

      <div className={`grid gap-3 ${counted ? 'sm:grid-cols-5' : 'sm:grid-cols-4'}`}>
        <Field id="ad-key" label="Add-on">
          <Select id="ad-key" value={addonKey} onChange={(e) => setAddonKey(e.target.value)} disabled={!catalog}>
            {relevant.map((a) => <option key={a.addon_key} value={a.addon_key}>{a.name}</option>)}
          </Select>
        </Field>
        {counted && (
          <Field id="ad-qty" label="How many outlets">
            <Input id="ad-qty" type="number" min="1" max="50" step="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
          </Field>
        )}
        <Field id="ad-cycle" label="Billing cycle">
          <Select id="ad-cycle" value={cycle} onChange={(e) => setCycle(e.target.value)}>
            <option value="MONTHLY">Monthly</option>
            <option value="YEARLY">Yearly</option>
          </Select>
        </Field>
        <Field id="ad-amount" label={`Price (₹)${catalogPrice != null ? ` — catalog: ${catalogPrice}` : ''}`}>
          <Input id="ad-amount" type="number" min="0" step="1" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={catalogPrice != null ? String(catalogPrice) : '0'} />
        </Field>
        <div className="flex items-end">
          <Button className="w-full" disabled={busy || !addonKey} onClick={generate}>{busy ? 'Creating…' : 'Generate link'}</Button>
        </div>
      </div>
      <p className="mt-2 text-xs text-ink-400">Leave price blank to use the catalog price above.</p>

      {links?.length > 0 && (
        <div className="mt-5">
          <Table>
            <Thead>
              <Th>Add-on</Th>
              <Th>Created</Th>
              <Th>Price</Th>
              <Th>Cycle</Th>
              <Th>Status</Th>
              <Th>Link</Th>
              <Th>Payment received</Th>
            </Thead>
            <tbody>
              {links.map((l) => (
                <Tr key={l.order_id}>
                  <Td>{labelFor(l.addon_key)}{l.quantity > 1 ? ` × ${l.quantity}` : ''}</Td>
                  <Td>{new Date(l.created_at).toLocaleDateString()}</Td>
                  <Td>{formatCurrency(l.amount)}</Td>
                  <Td>{l.billing_cycle.toLowerCase()}</Td>
                  <Td><Badge tone={LINK_STATUS_TONE[l.status] ?? 'neutral'}>{l.status}</Badge></Td>
                  <Td>
                    {l.payment_link_url ? (
                      <button type="button" className="text-brand-600 hover:underline"
                              onClick={() => { navigator.clipboard?.writeText(l.payment_link_url); toast.success('Copied'); }}>
                        Copy
                      </button>
                    ) : '—'}
                  </Td>
                  <Td><OrderActions businessId={businessId} kind="addon" order={l} ownerEmail={ownerEmail} ownerPhone={ownerPhone} onDone={load} /></Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}
    </Card>
  );
};

/*
 * Outlets are a number, not a switch: the plan's number unless the Super Admin sets one for this business,
 * plus outlets bought as the Extra outlet add-on.
 */
const OutletAllowance = ({ businessId }) => {
  const toast = useToast();
  const [o, setO] = useState(null);
  const [limit, setLimit] = useState('');
  const [extra, setExtra] = useState('');
  const [busy, setBusy] = useState(false);
  const show = (d) => { setO(d); setLimit(d.override ?? ''); setExtra(String(d.extra)); };
  useEffect(() => { adminApi(`/businesses/${businessId}/outlets`).then(show).catch((err) => toast.error(err.message)); }, [businessId]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => {
    setBusy(true);
    try {
      show(await adminApi(`/businesses/${businessId}/outlets`, { method: 'PUT', body: { outlet_limit: limit === '' ? null : Number(limit), extra_outlets: Number(extra || 0) } }));
      toast.success('Outlets saved');
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };
  if (!o) return null;
  const planText = o.plan == null ? 'unlimited' : o.plan;
  return (
    <div className="mb-5 rounded-lg border border-line p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-medium text-ink-800">Outlets</p>
        <p className="text-sm text-ink-500">{o.used} open of {o.limit == null ? 'unlimited' : o.limit} allowed</p>
      </div>
      <div className="mt-2 grid gap-3 sm:grid-cols-3">
        <Field id="ol-limit" label={`Outlets for this business (plan: ${planText})`}>
          <Input id="ol-limit" type="number" min="1" step="1" value={limit} onChange={(e) => setLimit(e.target.value)} placeholder={`Plan: ${planText}`} />
        </Field>
        <Field id="ol-extra" label="Bought as add-on">
          <Input id="ol-extra" type="number" min="0" step="1" value={extra} onChange={(e) => setExtra(e.target.value)} />
        </Field>
        <div className="flex items-end"><Button className="w-full" variant="secondary" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save outlets'}</Button></div>
      </div>
      <p className="mt-2 text-xs text-ink-400">Leave the first box blank to follow the plan. Bought outlets are added on top, and go up by themselves when an Extra outlet link is paid.</p>
    </div>
  );
};

/*
 * Every feature this business could have, as switches. A feature the plan includes is on; one it does not include is off,
 * with the add-on that sells it shown next to it. Switching one on or off here is a per-business override (the list below
 * has the reason and expiry); switching it back to what the plan says removes the override.
 */
const FeatureList = ({ businessId }) => {
  const toast = useToast();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [busyKey, setBusyKey] = useState('');
  const load = () => adminApi(`/businesses/${businessId}/features`).then(setRows).catch((err) => setError(err.message));
  useEffect(() => { load(); }, [businessId]); // eslint-disable-line react-hooks/exhaustive-deps

  const flip = async (f, want) => {
    setBusyKey(f.key);
    try {
      if (want === f.included) {
        if (f.override !== null) await adminApi(`/businesses/${businessId}/overrides/${f.key}`, { method: 'DELETE' });
      } else {
        await adminApi(`/businesses/${businessId}/overrides`, { method: 'POST', body: { feature_key: f.key, enabled: want, reason: want ? 'Switched on by the Super Admin' : 'Switched off by the Super Admin' } });
      }
      await load();
    } catch (err) { toast.error(err.message); } finally { setBusyKey(''); }
  };

  const groups = [];
  for (const f of rows || []) {
    let g = groups.find((x) => x.label === f.group_label);
    if (!g) { g = { label: f.group_label, items: [] }; groups.push(g); }
    g.items.push(f);
  }

  return (
    <Card className="lg:col-span-3">
      <h2 className="mb-1 text-sm font-bold uppercase tracking-wide text-ink-400">Features</h2>
      <p className="mb-4 text-sm text-ink-500">What this business has, as switches. A feature outside its plan can be sold as an add-on: the price is shown beside it, and the Add-ons box below makes the payment link.</p>
      {error && <Alert>{error}</Alert>}
      <OutletAllowance businessId={businessId} />
      {!rows && !error && <p className="text-sm text-ink-400">Loading…</p>}
      <div className="space-y-5">
        {groups.map((g) => (
          <div key={g.label}>
            <h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-ink-500">{g.label}</h3>
            <ul className="divide-y divide-line rounded-lg border border-line">
              {g.items.map((f) => (
                <li key={f.key} className="flex items-center gap-3 px-3 py-2">
                  <input type="checkbox" role="switch" aria-label={f.label} className="h-4 w-4 accent-brand-600" checked={f.enabled} disabled={busyKey === f.key} onChange={(e) => flip(f, e.target.checked)} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-ink-800">{f.label}</p>
                    <p className="truncate text-xs text-ink-400" title={f.description}>{f.description}</p>
                  </div>
                  {f.override === true && !f.included && <Badge tone="brand">Switched on by admin</Badge>}
                  {f.override === false && f.included && <Badge tone="danger">Switched off by admin</Badge>}
                  {f.override === null && f.included && <Badge tone="success">In plan</Badge>}
                  {f.override === null && !f.included && (f.addon ? <Badge tone="warning">Add-on {formatCurrency(f.addon.price_yearly)} a year</Badge> : <Badge>Not in plan</Badge>)}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Card>
  );
};

/*
 * "Business X stays on Basic but also gets Advanced Reports until 31 Dec" —
 * a per-business exception, independent of plan or business type. Wins over
 * both, in either direction (see modules/planFeatures.js's
 * effectiveFeatureFlags()): force a feature on even if the plan says no, or
 * force it off even if the plan says yes (e.g. for a single abusive account
 * without suspending the whole business).
 */
const FeatureOverrides = ({ businessId }) => {
  const toast = useToast();
  const [catalog, setCatalog] = useState(null);
  const [overrides, setOverrides] = useState(null);
  const [featureKey, setFeatureKey] = useState('');
  const [enabled, setEnabled] = useState('true');
  const [reason, setReason] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = () => adminApi(`/businesses/${businessId}/overrides`).then(setOverrides).catch((err) => setError(err.message));
  useEffect(() => {
    adminApi('/plan-features').then((rows) => { setCatalog(rows); setFeatureKey(rows[0]?.key || ''); }).catch((err) => setError(err.message));
    load();
  }, [businessId]); // eslint-disable-line react-hooks/exhaustive-deps

  const add = async () => {
    setBusy(true);
    setError('');
    try {
      await adminApi(`/businesses/${businessId}/overrides`, {
        method: 'POST',
        body: { feature_key: featureKey, enabled: enabled === 'true', reason: reason || undefined, expires_at: expiresAt || undefined }
      });
      toast.success('Override saved');
      setReason(''); setExpiresAt('');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (key) => {
    try {
      await adminApi(`/businesses/${businessId}/overrides/${key}`, { method: 'DELETE' });
      toast.success('Override removed');
      await load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const labelFor = (key) => catalog?.find((f) => f.key === key)?.label || key;

  return (
    <Card className="lg:col-span-3">
      <h2 className="mb-4 text-sm font-bold uppercase tracking-wide text-ink-400">Feature overrides</h2>
      {error && <Alert>{error}</Alert>}

      <div className="grid gap-3 sm:grid-cols-5">
        <Field id="ov-feature" label="Feature">
          <Select id="ov-feature" value={featureKey} onChange={(e) => setFeatureKey(e.target.value)} disabled={!catalog}>
            {(catalog || []).map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
          </Select>
        </Field>
        <Field id="ov-enabled" label="Force">
          <Select id="ov-enabled" value={enabled} onChange={(e) => setEnabled(e.target.value)}>
            <option value="true">On</option>
            <option value="false">Off</option>
          </Select>
        </Field>
        <Field id="ov-reason" label="Reason (optional)">
          <Input id="ov-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Goodwill gesture" />
        </Field>
        <Field id="ov-expiry" label="Expires (optional)">
          <Input id="ov-expiry" type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
        </Field>
        <div className="flex items-end">
          <Button className="w-full" disabled={busy || !featureKey} onClick={add}>{busy ? 'Saving…' : 'Add override'}</Button>
        </div>
      </div>

      {overrides?.length > 0 && (
        <div className="mt-5">
          <Table>
            <Thead>
              <Th>Feature</Th>
              <Th>Forced</Th>
              <Th>Reason</Th>
              <Th>Expires</Th>
              <Th>By</Th>
              <Th></Th>
            </Thead>
            <tbody>
              {overrides.map((o) => (
                <Tr key={o.feature_key}>
                  <Td>{labelFor(o.feature_key)}</Td>
                  <Td><Badge tone={o.enabled ? 'success' : 'danger'}>{o.enabled ? 'On' : 'Off'}</Badge></Td>
                  <Td>{o.reason || '—'}</Td>
                  <Td>{o.expires_at ? new Date(o.expires_at).toLocaleDateString() : 'Never'}</Td>
                  <Td>{o.created_by_name || '—'}</Td>
                  <Td><button type="button" className="text-danger hover:underline" onClick={() => remove(o.feature_key)}>Remove</button></Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}
    </Card>
  );
};

/*
 * Reuses audit_log rather than a parallel events table — every subscription-
 * relevant admin action (plan changes, plan version cuts, feature overrides,
 * payment links, status changes, the Cashfree webhook's activation) already
 * writes there; this just reads it back for one business, chronologically.
 */
const HISTORY_LABEL = {
  'admin.business_plan_changed': 'Plan changed',
  'admin.business_status_changed': 'Status changed',
  'admin.plan_version_created': 'Plan price/features changed',
  'admin.feature_override_set': 'Feature override set',
  'admin.feature_override_removed': 'Feature override removed',
  'admin.payment_link_created': 'Payment link created',
  'subscription.payment_received': 'Payment received',
  'admin.trial_extended': 'Trial extended',
  'admin.note_added': 'Support note added'
};

/* Give a business more trial days, and keep private support notes about them (the business never sees these). */
const TrialAndNotes = ({ businessId, onChanged }) => {
  const toast = useToast();
  const [days, setDays] = useState('7');
  const [notes, setNotes] = useState(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const loadNotes = () => adminApi(`/businesses/${businessId}/notes`).then(setNotes).catch((e) => toast.error(e.message));
  useEffect(() => { loadNotes(); }, [businessId]); // eslint-disable-line react-hooks/exhaustive-deps
  const extend = async () => {
    setBusy(true);
    try { await adminApi(`/businesses/${businessId}/extend-trial`, { method: 'POST', body: { days: Number(days) } }); toast.success(`Trial extended by ${days} days`); onChanged(); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const add = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try { await adminApi(`/businesses/${businessId}/notes`, { method: 'POST', body: { note: text.trim() } }); setText(''); await loadNotes(); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const remove = async (id) => {
    try { await adminApi(`/businesses/${businessId}/notes/${id}`, { method: 'DELETE' }); await loadNotes(); } catch (e) { toast.error(e.message); }
  };
  return (
    <>
      <Card>
        <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-ink-400">Extend trial</h2>
        <p className="mb-3 text-xs text-ink-500">Adds days to the trial end (or starts a fresh trial from today if it already ended) and puts the business back on trial.</p>
        <div className="flex items-end gap-2">
          <div className="w-24"><Input type="number" min="1" max="90" value={days} onChange={(e) => setDays(e.target.value)} aria-label="Days to add" /></div>
          <Button disabled={busy} onClick={extend}>Add days</Button>
        </div>
      </Card>
      <Card className="lg:col-span-2">
        <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-ink-400">Support notes (private)</h2>
        <div className="flex gap-2">
          <Input placeholder="e.g. Called, wants the Pro plan after the trial" maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add(); }} aria-label="New note" />
          <Button variant="secondary" disabled={busy || !text.trim()} onClick={add}>Add note</Button>
        </div>
        <ul className="mt-3 space-y-2 text-sm">
          {notes?.length === 0 && <li className="text-ink-500">No notes yet.</li>}
          {notes?.map((n) => (
            <li key={n.note_id} className="flex items-start justify-between gap-3 rounded-lg bg-surface-2 px-3 py-2">
              <span className="min-w-0 [overflow-wrap:anywhere]">{n.note}<span className="block text-xs text-ink-500">{n.author || 'Admin'} · {new Date(n.created_at).toLocaleString()}</span></span>
              <button type="button" className="text-xs text-danger hover:underline" onClick={() => remove(n.note_id)}>Delete</button>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
};

const History = ({ businessId }) => {
  const [events, setEvents] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    adminApi(`/businesses/${businessId}/history`).then(setEvents).catch((err) => setError(err.message));
  }, [businessId]);

  return (
    <Card className="lg:col-span-3">
      <h2 className="mb-4 text-sm font-bold uppercase tracking-wide text-ink-400">History</h2>
      {error && <Alert>{error}</Alert>}
      {events?.length ? (
        <ul className="space-y-3">
          {events.map((e) => (
            <li key={e.audit_id} className="flex items-start justify-between gap-4 border-b border-line pb-3 last:border-0 last:pb-0">
              <div>
                <p className="text-sm font-medium text-ink-900">{HISTORY_LABEL[e.action] || e.action}</p>
                {e.metadata && Object.keys(e.metadata).length > 0 && (
                  <p className="mt-0.5 text-xs text-ink-400">{Object.entries(e.metadata).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join(', ')}</p>
                )}
              </div>
              <div className="shrink-0 text-right text-xs text-ink-400">
                <p>{new Date(e.created_at).toLocaleString()}</p>
                {e.actor_name && <p>{e.actor_name}</p>}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        events && <p className="text-sm text-ink-400">No subscription activity yet.</p>
      )}
    </Card>
  );
};

const DetailField = ({ label, value }) => (
  <div>
    <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-400">{label}</p>
    {/* value == null, not falsy — 0 invoices is a real answer, not a missing one. */}
    <p className="mt-1 text-sm text-ink-900">{value == null || value === '' ? '—' : value}</p>
  </div>
);

/* Erases the business and everything in it from the database. The exact name has to be typed. */
const DeleteForever = ({ business, businessId }) => {
  const [name, setName] = useState('');
  const [alsoPeople, setAlsoPeople] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const toast = useToast();
  const remove = async () => {
    setBusy(true); setError('');
    try {
      const r = await adminApi(`/businesses/${businessId}`, { method: 'DELETE', body: { confirm_name: name, delete_users: alsoPeople } });
      toast.success(`${r.name} was deleted${r.users_deleted ? `, with ${r.users_deleted} ${r.users_deleted === 1 ? 'person' : 'people'}` : ''}`);
      navigate('/superadmin/businesses');
    } catch (err) { setError(err.message); setBusy(false); }
  };
  return (
    <Card className="border-red-200 p-5 lg:col-span-2">
      <h2 className="mb-1 text-sm font-bold uppercase tracking-wide text-red-700">Delete this business for good</h2>
      <p className="mb-3 text-sm text-ink-500">Erases the business and all its bills, orders, stock, staff and settings from the database. This cannot be undone. Use it to remove a test or abandoned account, or to let someone start again with a fresh free trial.</p>
      <Alert>{error}</Alert>
      <label className="mb-3 flex items-center gap-2 text-sm text-ink-700"><input type="checkbox" checked={alsoPeople} onChange={(e) => setAlsoPeople(e.target.checked)} /> Also delete the people who belong only to this business, so they can sign up again with the same email</label>
      <Field id="confirm-name" label={`Type “${business.name}” to confirm`}><Input id="confirm-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" /></Field>
      <Button variant="danger" className="mt-3" disabled={busy || name.trim().toLowerCase() !== business.name.trim().toLowerCase()} onClick={remove}>Delete forever</Button>
    </Card>
  );
};

const AdminBusinessDetail = () => {
  const { id } = useParams();
  const [business, setBusiness] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const dialog = useDialog();
  const { admin } = useAdminAuth();
  const can = (p) => Boolean(admin?.permissions?.includes(p));

  const load = () => adminApi(`/businesses/${id}`).then(setBusiness).catch((err) => setError(err.message));
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Suspend and Close lock the owner and every member out at once, so they are asked about first.
  const WARN = {
    SUSPENDED: { title: 'Suspend this business?', body: 'Nobody in it can bill or change anything until you reactivate it. Their data stays.', confirmLabel: 'Suspend' },
    CLOSED: { title: 'Close this business?', body: 'It disappears from every member’s account, so they cannot sign in to it. Use this for a business that has left, not to pause one.', confirmLabel: 'Close it' }
  };
  const setStatus = async (status) => {
    if (WARN[status] && !(await dialog.confirm({ ...WARN[status], danger: true }))) return;
    setBusy(true);
    try {
      await adminApi(`/businesses/${id}/status`, { method: 'PATCH', body: { status } });
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (error) return <Alert>{error}</Alert>;
  if (!business) return <PageLoader compact />;

  return (
    <div>
      <Link to="/superadmin/businesses" className="text-sm text-brand-600 hover:underline">← All businesses</Link>

      <PageHeader
        title={business.name}
        lead={business.business_type}
        action={can("manage") && (
          <div className="flex gap-2">
            {business.status !== 'SUSPENDED' ? (
              <Button variant="secondary" disabled={busy} onClick={() => setStatus('SUSPENDED')}>Suspend</Button>
            ) : (
              <Button disabled={busy} onClick={() => setStatus('ACTIVE')}>Reactivate</Button>
            )}
            {business.status !== 'CLOSED' && (
              <Button variant="ghost" disabled={busy} onClick={() => setStatus('CLOSED')}>Close</Button>
            )}
          </div>
        )}
      />

      <div className="mb-6 flex flex-wrap gap-2">
        <Badge tone={business.status === 'ACTIVE' ? 'success' : business.status === 'SUSPENDED' ? 'danger' : 'neutral'}>
          {business.status}
        </Badge>
        <StatusBadge status={business.subscription.status} />
        <Badge tone="brand">{business.subscription.plan_code}</Badge>
        <Link to={`/superadmin/messages?business=${business.business_id}`} className="text-sm text-brand-600 hover:underline">WhatsApp messages and cost</Link>
      </div>

      {(() => {
        const sub = business.subscription; const life = lifeOf(sub);
        return (
          <Card className="mb-4">
            <h2 className="mb-4 text-sm font-bold uppercase tracking-wide text-ink-400">Subscription</h2>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <DetailField label="Plan" value={`${String(sub.plan_code || '').charAt(0)}${String(sub.plan_code || '').slice(1).toLowerCase()}${life.length ? ` · ${life.length}` : ''}`} />
              <DetailField label="Started" value={fmt(sub.started_at)} />
              <DetailField label="Ends" value={fmt(sub.ends_at)} />
              <div><p className="text-xs uppercase tracking-wide text-ink-400">Now</p><p className="mt-1"><Badge tone={life.badge}>{life.label}</Badge> <span className={`ml-1 text-sm ${life.tone}`}>{life.left}</span></p></div>
            </div>
            <p className="mt-3 text-xs text-ink-500">To start or renew a plan, make an invoice for it: when it is paid (online, UPI, bank or cash) the plan switches on and the end date is set.</p>
          </Card>
        );
      })()}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <h2 className="mb-4 text-sm font-bold uppercase tracking-wide text-ink-400">Business details</h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <DetailField label="Email" value={business.email} />
            <DetailField label="Phone" value={business.phone} />
            <DetailField label="Currency" value={business.currency} />
            <DetailField label="City" value={business.city} />
            <DetailField label="State" value={business.state} />
            <DetailField label="Country" value={business.country} />
            <DetailField label="GSTIN" value={business.gstin} />
            <DetailField label="GST enabled" value={business.gst_enabled ? 'Yes' : 'No'} />
            <DetailField label="Created" value={new Date(business.created_at).toLocaleDateString()} />
          </div>
        </Card>

        <Card>
          <h2 className="mb-4 text-sm font-bold uppercase tracking-wide text-ink-400">Owner</h2>
          <DetailField label="Name" value={business.owner.name} />
          <div className="mt-3"><DetailField label="Email" value={business.owner.email} /></div>
          <div className="mt-3"><DetailField label="Phone" value={business.owner.phone} /></div>
        </Card>

        <Card>
          <h2 className="mb-4 text-sm font-bold uppercase tracking-wide text-ink-400">Activity</h2>
          <DetailField label="Invoices issued" value={business.counts.invoices} />
          <div className="mt-3"><DetailField label="Revenue collected" value={formatCurrency(business.revenue_collected)} /></div>
          
        </Card>

        <Card className="lg:col-span-2">
          <h2 className="mb-4 text-sm font-bold uppercase tracking-wide text-ink-400">Branches</h2>
          <ul className="space-y-1.5 text-sm text-ink-700">
            {business.branches.map((b) => (
              <li key={b.branch_id}>{b.name}{b.is_primary && <span className="ml-2 text-xs text-ink-400">(primary)</span>}</li>
            ))}
          </ul>
        </Card>

        {can("manage") && <PlanAndType business={business} businessId={id} onSaved={load} />}
        <ClientNotes business={business} businessId={id} />
        {can("payments") && <WalletPanel businessId={id} />}
        {can("billing") && <ClientDocuments businessId={id} />}
        <FeatureList businessId={id} />
        {can("manage") && <FeatureOverrides businessId={id} />}
        {can("payments") && <PaymentLinks businessId={id} ownerEmail={business.owner.email} ownerPhone={business.phone || business.owner.phone} />}
        {can("payments") && <BusinessAddons businessId={id} businessType={business.business_type} ownerEmail={business.owner.email} ownerPhone={business.phone || business.owner.phone} />}
        <TrialAndNotes businessId={id} onChanged={load} />
        <History businessId={id} />
        {can("owner") && <DeleteForever business={business} businessId={id} />}
      </div>

      <div className="mt-6">
        <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-ink-400">Team members</h2>
        <Table>
          <Thead>
            <Th>Name</Th>
            <Th>Email</Th>
            <Th>Role</Th>
            <Th>Status</Th>
          </Thead>
          <tbody>
            {business.members.map((m) => (
              <Tr key={m.user_id}>
                <Td>{m.name}</Td>
                <Td>{m.email}</Td>
                <Td>{m.role}</Td>
                <Td>{m.status}</Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      </div>
    </div>
  );
};

export default AdminBusinessDetail;
