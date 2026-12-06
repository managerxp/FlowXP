/*
 * Business details — the page the dashboard's setup checklist has always
 * linked to (`/app/settings/business`, see dashboard.controller.js's
 * buildChecklist) without one existing yet. Owner-only, same as any other
 * write to businesses.current (see routes/index.js's requireOwner).
 *
 * The UPI ID here is what powers the "pay via UPI" QR on the customer
 * ordering confirmation screen (public/CustomerMenu.jsx) — not a payment
 * gateway connection, just the business's own receiving address, the same
 * as a UPI QR sticker taped to the counter.
 */
import { fileToBits } from '../lib/logoBits.js';
import { useEffect, useRef, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Link, useSearchParams } from 'react-router-dom';
import { PageHeader, Card, Field, Input, Select, Textarea, Button, Alert, useToast, PageLoader } from '../components/ui.jsx';
import { agentPrinters, agentStatus, getDevicePrefs, pairAgent, RAWBT_STORE, setDevicePref, testPrint } from '../lib/printing.js';
import { COUNTRIES, regionsFor, stateFromGstin, subdivisionLabel } from '../lib/states.js';
import PincodeHint from '../components/PincodeHint.jsx';
import InvoicePrintSettings from './InvoicePrintSettings.jsx';
import DisplaySettings from './DisplaySettings.jsx';
import GstOptionsSettings from './GstOptionsSettings.jsx';
import DocumentNumbersSettings from './DocumentNumbersSettings.jsx';
import { useDirty, useUnsavedWarning } from '../lib/unsaved.js';
import HardwareSettings from './HardwareSettings.jsx';
import ReceiptPreview from './ReceiptPreview.jsx';
import BackupSettings from './BackupSettings.jsx';
import ScreenLockSettings from './ScreenLock.jsx';
import TaxRatesSettings from './TaxRatesSettings.jsx';
import GstHow from './GstHow.jsx';
import StartFreshSettings from './StartFreshSettings.jsx';
import MechanicModeSettings from './MechanicModeSettings.jsx';
import { useTranslation } from 'react-i18next';
import { LANGUAGES, writeStored } from '../i18n/config.js';
import { useLanguage } from '../i18n/LanguageSync.jsx';
import { useT, T } from '../i18n/useT.js';

const FIELDS = [
  ['name', T('Business name')],
  ['email', T('Email')],
  ['phone', T('Phone')],
  ['gstin', T('GSTIN'), 'Optional — only needed if you charge GST'],
  ['upi_vpa', T('UPI ID for QR payments'), 'e.g. shopname@okhdfcbank — shown to customers ordering by QR'],
  ['google_review_link', T('Google review link'), 'Paste the https:// link from "Share" on your Google Business listing — shown to a customer who rates their visit 4-5 stars']
];

/* Address fields, broken out of the generic FIELDS loop above so state and country can be proper
   dropdowns (regionsFor()) instead of free text, with the same PIN-code assist as onboarding. */
const AddressFields = ({ form, set, setForm }) => {
  const tr = useT();
  const regions = regionsFor(form.country || 'India');
  const setCountry = (e) => setForm((f) => ({ ...f, country: e.target.value, state: '' }));
  return (
    <>
      <Field id="address" label={tr('Address')}><Input id="address" value={form.address || ''} onChange={set('address')} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="city" label={tr('City')}><Input id="city" value={form.city || ''} onChange={set('city')} /></Field>
        <Field id="country" label={tr('Country')}>
          <Select id="country" value={form.country || 'India'} onChange={setCountry}>
            {COUNTRIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
        </Field>
        <Field id="state" label={subdivisionLabel(form.country || 'India')}>
          {regions.length > 0 ? (
            <Select id="state" value={form.state || ''} onChange={set('state')}>
              <option value="">{tr('Choose {{subdivisionLabel}}', { subdivisionLabel: subdivisionLabel(form.country || 'India').toLowerCase() })}</option>
              {regions.map((r) => <option key={r.shortCode} value={r.name}>{r.name}</option>)}
            </Select>
          ) : (
            <Input id="state" value={form.state || ''} onChange={set('state')} />
          )}
        </Field>
        <Field id="postal_code" label={(form.country || 'India') === 'India' ? tr('PIN code') : tr('Postal code')}>
          <Input id="postal_code" value={form.postal_code || ''} onChange={set('postal_code')} inputMode="numeric" />
          <PincodeHint postalCode={form.postal_code} country={form.country || 'India'}
                       onApply={(r) => setForm((f) => ({ ...f, city: r.city, state: r.state }))} />
        </Field>
      </div>
    </>
  );
};

/* The picture printed at the top of browser receipts. */
const LogoSetting = ({ logoUrl, onChange }) => {
  const tr = useT();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const upload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true); setError('');
    try {
      const body = new FormData(); body.append('logo', file);
      try { body.append('bits', JSON.stringify(await fileToBits(file))); } catch { /* the picture still prints from the browser; the answer below says the thermal copy is missing */ }
      const r = await api('/businesses/current/logo', { method: 'POST', body });
      onChange(r.logo_url);
      if (r.thermal === false) toast.error(tr('Logo saved, but it could not be prepared for thermal receipts. Try uploading it again.')); else toast.success(tr('Logo saved'));
    } catch (caught) { setError(caught.message); }
    finally { setBusy(false); e.target.value = ''; }
  };
  const remove = async () => {
    setBusy(true); setError('');
    try { await api('/businesses/current/logo', { method: 'DELETE' }); onChange(null); }
    catch (caught) { setError(caught.message); }
    finally { setBusy(false); }
  };
  return (
    <div>
      <p className="mb-1 text-sm font-medium text-ink-700">{tr('Logo')}</p>
      <Alert>{error}</Alert>
      <div className="flex items-center gap-4">
        {logoUrl ? <img src={logoUrl} alt={tr('Your logo')} className="h-14 max-w-[8rem] rounded border border-line bg-white object-contain p-1" /> : <span className="text-xs text-ink-400">{tr('No logo yet')}</span>}
        <label className="cursor-pointer text-sm font-semibold text-brand-600">
          {busy ? tr('Working…') : logoUrl ? tr('Replace') : tr('Upload')}
          <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={upload} disabled={busy} />
        </label>
        {logoUrl && <button type="button" className="text-sm font-semibold text-danger" onClick={remove} disabled={busy}>{tr('Remove')}</button>}
      </div>
      <p className="mt-1 text-xs text-ink-500">PNG, JPEG or WebP up to 2 MB. A simple black-and-white logo prints best; it is printed at the top of receipts, from the browser and on thermal printers.</p>
    </div>
  );
};

/* Silent printing: this computer's print agent, printers and cash drawer. Remembered in this browser only. */
const SilentPrinting = () => {
  const tr = useT();
  const { hasFeature } = useAuth();
  const kitchen = hasFeature('kitchen');   // only food businesses have a kitchen printer
  const [p, setP] = useState(getDevicePrefs);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (key, value) => { setDevicePref(key, value); setP((x) => ({ ...x, [key]: value })); };
  const text = (key, label, hint, placeholder) => (
    <Field id={`sp-${key}`} label={tr(label)} hint={tr(hint)}><Input id={`sp-${key}`} value={p[key]} placeholder={tr(placeholder)} onChange={(e) => set(key, e.target.value.trim())} autoComplete="off" /></Field>
  );
  const connect = async (quiet = false) => {
    setBusy(true); setResult(null);
    try { const token = await pairAgent(p.agentUrl); set('agentToken', token); setReady(true); setFound(await agentPrinters({ ...p, agentToken: token })); setResult({ ok: true, message: tr('Connected to the print agent.') }); }
    catch (caught) { if (!quiet) setResult({ ok: false, message: caught.message }); }
    finally { setBusy(false); }
  };
  useEffect(() => { if (window.location.hash === '#printer-setup') document.getElementById('printer-setup')?.scrollIntoView(); }, []);
  const [found, setFound] = useState(null);
  const [ready, setReady] = useState(false);   // is the print helper on this computer answering?
  // choosing this computer: pair by itself, check the helper answers and list the printers, so the owner only has to pick one
  useEffect(() => {
    if (p.printMode !== 'agent') return;
    (async () => {
      let prefs = p;
      try {
        if (!p.agentToken) { const token = await pairAgent(p.agentUrl); set('agentToken', token); prefs = { ...p, agentToken: token }; }
        else await agentStatus(p);
        setReady(true);
      } catch { setReady(false); return; }
      try { setFound(await agentPrinters(prefs)); } catch { /* the helper is there; the list can be asked for again */ }
    })();
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [p.printMode]);
  const find = async () => {
    setBusy(true); setResult(null);
    try { setFound(await agentPrinters(p)); }
    catch (caught) { setFound(null); setResult({ ok: false, message: caught.message }); }
    finally { setBusy(false); }
  };
  const run = async (drawer) => {
    setBusy(true); setResult(null);
    try { await testPrint(p, { drawer }); setResult({ ok: true, message: drawer ? 'Sent. The page should print and the drawer open.' : 'Sent. A test page should be printing.' }); }
    catch (caught) { setResult({ ok: false, message: caught.message }); }
    finally { setBusy(false); }
  };
  return (
    <div id="printer-setup" className="mt-6 border-t border-line pt-4">
      <p className="text-sm font-semibold text-ink-900">{tr('Silent printing and cash drawer (this computer)')}</p>
      <p className="mb-3 text-xs text-ink-500">{tr('Choose how receipts print on this computer. The bill prints the moment you charge, with no print window.')}</p>
      <Field id="sp-mode" label={tr('Printing')}>
        <Select id="sp-mode" value={p.printMode} onChange={(e) => set('printMode', e.target.value)}>
          <option value="browser">{tr('With the browser print window')}</option>
          <option value="agent">{tr('On this computer, with no print window')}</option>
          <option value="rawbt">{tr('On an Android tablet or phone (RawBT app)')}</option>
        </Select>
      </Field>
      {p.printMode === 'rawbt' && (
        <div className="mt-3 space-y-3">
          <ol className="list-decimal space-y-1 pl-5 text-sm text-ink-700">
            <li>{tr('Install the free RawBT app from the Play Store, and pair the printer in the tablet\'s Bluetooth settings.')} <a className="font-semibold text-brand-600" href={RAWBT_STORE} target="_blank" rel="noreferrer">{tr('Get RawBT')}</a></li>
            <li>{tr('Open RawBT, choose the printer once, and turn on its option to print without asking.')}</li>
            <li>{tr('Press "Print a test page" below. If Android asks which app to open, choose RawBT and "Always": after that, receipts print with no pop-up.')}</li>
          </ol>
          <details className="rounded-lg border border-line px-3 py-2"><summary className="cursor-pointer text-sm font-semibold text-ink-700">{tr('Advanced')}</summary><div className="mt-3">
            <label className="flex items-center gap-2 text-sm text-ink-700"><input type="checkbox" checked={p.dialogFallback !== false} onChange={(e) => set('dialogFallback', e.target.checked)} className="h-4 w-4 accent-[var(--color-brand-500)]" /> {tr('If the printer cannot be reached, open the browser print window instead')}</label>
          </div></details>
          <label className="flex items-center gap-2 text-sm text-ink-700"><input type="checkbox" checked={p.openDrawer} onChange={(e) => set('openDrawer', e.target.checked)} className="h-4 w-4 accent-[var(--color-brand-500)]" /> {tr('Open the cash drawer when a cash payment is taken')}</label>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => run(false)}>{tr('Print a test page')}</Button>
            <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => run(true)}>{tr('Test the cash drawer')}</Button>
          </div>
          {result && <p className={`text-sm ${result.ok ? 'text-success' : 'text-danger'}`} role="status">{result.message}</p>}
        </div>
      )}
      {p.printMode === 'agent' && (
        <div className="mt-3 space-y-4">
          {ready ? (
            <p className="flex items-center gap-2 text-sm font-semibold text-success"><CheckCircle2 aria-hidden="true" className="h-4 w-4" />{tr('The print helper is running on this computer.')}</p>
          ) : (
            <div className="space-y-2">
              <p className="text-sm text-ink-700">{tr('The print helper is not running on this computer yet.')}</p>
              <p className="text-sm text-ink-500"><a className="inline-flex min-h-9 items-center rounded-lg border border-line bg-surface px-3 font-semibold text-brand-600 hover:bg-surface-2" href={`/api/print/agent.zip?origin=${encodeURIComponent(window.location.origin)}`} download>{tr('Download the print agent')}</a> {tr('Windows: unzip it and double-click install-windows.cmd, once on this computer. It then starts by itself.')}</p>
              <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => connect()}>{tr('Connect to the print agent')}</Button>
            </div>
          )}
          {ready && (
            <div className="space-y-3">
              {found && found.length === 0 && <p className="text-sm text-ink-500">{tr('No printers are installed on this computer yet. Pair or plug in the printer first.')}</p>}
              {found && found.length > 0 && (
                <Field id="sp-printer" label={tr('Your printer')}>
                  <Select id="sp-printer" value={found.some((x) => x.target === p.receiptTarget) ? p.receiptTarget : ''} onChange={(e) => e.target.value && set('receiptTarget', e.target.value)}>
                    <option value="">{tr('Choose your printer…')}</option>
                    {found.map((x) => <option key={x.target} value={x.target}>{x.name}</option>)}
                  </Select>
                </Field>
              )}
              {kitchen && found && found.length > 0 && (
                <Field id="sp-kitchen" label={tr('Kitchen printer (optional)')}>
                  <Select id="sp-kitchen" value={found.some((x) => x.target === p.kotTarget) ? p.kotTarget : ''} onChange={(e) => set('kotTarget', e.target.value)}>
                    <option value="">{tr('Same as the counter printer')}</option>
                    {found.map((x) => <option key={x.target} value={x.target}>{x.name}</option>)}
                  </Select>
                </Field>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" size="sm" disabled={busy || !p.receiptTarget} onClick={() => run(false)}>{tr('Print a test page')}</Button>
                <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={find}>{tr('Search again')}</Button>
              </div>
              <label className="flex items-center gap-2 text-sm text-ink-700"><input type="checkbox" checked={p.openDrawer} onChange={(e) => set('openDrawer', e.target.checked)} className="h-4 w-4 accent-[var(--color-brand-500)]" /> {tr('Open the cash drawer when a cash payment is taken')}</label>
            </div>
          )}
          {result && <p className={`text-sm ${result.ok ? 'text-success' : 'text-danger'}`} role="status">{result.message}</p>}
          <details className="rounded-lg border border-line px-3 py-2">
            <summary className="cursor-pointer text-sm font-semibold text-ink-700">{tr('Advanced')}</summary>
            <div className="mt-3 space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                {text('agentUrl', 'Print agent address', 'Where the agent listens on this computer.', 'http://127.0.0.1:9101')}
                {text('agentToken', 'Agent token', 'The secret the agent was started with.', '')}
                {text('receiptTarget', 'Counter printer', 'tcp://192.168.1.50:9100, winprint://PrinterName (USB on this computer), lp://PrinterName', 'tcp://192.168.1.50:9100')}
                {kitchen && text('kotTarget', 'Kitchen printer (optional)', 'Leave empty to use the counter printer.', '')}
              </div>
              <label className="flex items-center gap-2 text-sm text-ink-700"><input type="checkbox" checked={p.dialogFallback !== false} onChange={(e) => set('dialogFallback', e.target.checked)} className="h-4 w-4 accent-[var(--color-brand-500)]" /> {tr('If the printer cannot be reached, open the browser print window instead')}</label>
              <Button type="button" variant="secondary" size="sm" disabled={busy || !p.agentToken} onClick={() => run(true)}>{tr('Test the cash drawer')}</Button>
            </div>
          </details>
        </div>
      )}
    </div>
  );
};

/* A restaurant, cafe or cloud kitchen prints a till receipt, never an A4 tax invoice, so the invoice settings are for every other kind of business. */
const InvoiceSettingsUnlessFood = ({ initial }) => { const { business, hasFeature } = useAuth(); return hasFeature('kitchen') || !business?.gst_enabled ? null : <InvoicePrintSettings initial={initial} />; };   // the A4 tax invoice: GST businesses only

/* What every receipt and kitchen slip looks like (business-wide), and what THIS device does automatically. */
const ReceiptSettings = ({ initial, biz }) => {
  const tr = useT();
  const toast = useToast();
  const { business, hasFeature } = useAuth();
  const gstOn = Boolean(business?.gst_enabled);
  const kitchen = hasFeature('kitchen');
  const [s, setS] = useState(initial);
  const [device, setDevice] = useState(getDevicePrefs);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const save = async (e) => {
    e?.preventDefault();
    setBusy(true); setError('');
    try { await api('/businesses/current', { method: 'PATCH', body: { receipt_settings: s } }); toast.success(tr('Receipt settings saved')); }
    catch (caught) { setError(caught.message); }
    finally { setBusy(false); }
  };
  const flag = (key, label) => (
    <label className="flex items-center gap-2 text-sm text-ink-700"><input type="checkbox" checked={s[key]} onChange={(e) => setS((x) => ({ ...x, [key]: e.target.checked }))} className="h-4 w-4 accent-[var(--color-brand-500)]" /> {tr(label)}</label>
  );
  const deviceFlag = (key, label) => (
    <label className="flex items-center gap-2 text-sm text-ink-700"><input type="checkbox" checked={device[key]} onChange={(e) => { setDevicePref(key, e.target.checked); setDevice((d) => ({ ...d, [key]: e.target.checked })); }} className="h-4 w-4 accent-[var(--color-brand-500)]" /> {tr(label)}</label>
  );

  return (
    <>
    <Card>
      <h2 className="text-base font-bold text-ink-900">{tr('Printer: paper, logo and spacing')}</h2>
      <p className="mt-1 text-sm text-ink-500">{tr('Everything about how a receipt comes out of the printer is here: the paper, the logo, copies, blank space before and after, cutting and the test page.')}</p>
      <SilentPrinting />
      <div className="mt-6 space-y-4 border-t border-line pt-4">
        <Alert>{error}</Alert>
        <Field id="paper" label={tr('Paper width')}><Select id="paper" value={s.paper_width} onChange={(e) => setS((x) => ({ ...x, paper_width: Number(e.target.value) }))}><option value={80}>{tr('80 mm (standard)')}</option><option value={58}>{tr('58 mm (narrow)')}</option></Select></Field>
        <LogoSetting logoUrl={s.logo_url} onChange={(url) => setS((x) => ({ ...x, logo_url: url }))} />
        <div className="grid gap-4 sm:grid-cols-3">
          <Field id="copies" label={tr('Copies of each receipt')}><Select id="copies" value={s.copies ?? 1} onChange={(e) => setS((x) => ({ ...x, copies: Number(e.target.value) }))}>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}</Select></Field>
          <Field id="top_lines" label={tr('Blank lines before the receipt')}><Select id="top_lines" value={s.top_lines ?? 0} onChange={(e) => setS((x) => ({ ...x, top_lines: Number(e.target.value) }))}>{[0, 1, 2, 3, 4, 5, 6, 8, 10].map((n) => <option key={n} value={n}>{n}</option>)}</Select></Field>
          <Field id="extra_lines" label={tr('Blank lines after the receipt')}><Select id="extra_lines" value={s.extra_lines ?? 3} onChange={(e) => setS((x) => ({ ...x, extra_lines: Number(e.target.value) }))}>{[0, 1, 2, 3, 4, 5, 6, 8, 10].map((n) => <option key={n} value={n}>{n}</option>)}</Select></Field>
        </div>
        {flag('auto_cut', T('Cut the paper after each receipt'))}
        <Button type="button" disabled={busy} onClick={save}>{busy ? tr('Saving…') : tr('Save printer settings')}</Button>
      </div>
    </Card>
    <InvoiceSettingsUnlessFood initial={initial} />
    <Card>
      <h2 className="text-base font-bold text-ink-900">{kitchen ? tr('Receipts and kitchen slips') : tr('Receipts')}</h2>
      <p className="mt-1 text-sm text-ink-500">{tr('Prints from the browser to any printer, including 58 mm and 80 mm receipt printers. Pick the printer in the print dialog.')}</p>
      <p className="mt-6 text-sm font-semibold text-ink-900">{tr('What prints on the bill')}</p>
      <div className="mt-3 grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <form onSubmit={save} className="space-y-4">
        <Alert>{error}</Alert>
        <Field id="footer" label={tr('Footer message')} hint={tr('Printed at the bottom of every receipt.')}><Textarea id="footer" rows={3} value={s.footer} onChange={(e) => setS((x) => ({ ...x, footer: e.target.value }))} maxLength={200} /></Field>
        <Field id="header_text" label={tr('Line under the business name')} hint={tr('For example "Pure Veg" or a slogan. Leave empty for none.')}><Input id="header_text" value={s.header_text ?? ''} onChange={(e) => setS((x) => ({ ...x, header_text: e.target.value }))} maxLength={80} /></Field>
        {[
          [tr('Top of the bill'), [flag('show_logo', 'Print the logo at the top of receipts'), flag('show_phone', T('Show the phone number on receipts')), gstOn && flag('show_gstin', 'Show the GSTIN on receipts')]],
          [tr('Items and totals'), [flag('show_total_qty', T('Show the total quantity on receipts')), gstOn && flag('show_tax_lines', T('Show the tax lines (CGST and SGST, UTGST or IGST) on receipts')), flag('show_amount_words', T('Print the amount in words under the total'))]],
          [tr('Payment and customer'), [flag('show_upi_qr', 'Show a UPI QR for any unpaid balance'), flag('show_loyalty', T('Print loyalty on receipts (stamp QR and card line)'))]],
          [tr('Bottom of the bill'), [!kitchen && flag('show_terms', T('Print the terms and conditions at the bottom')), flag('show_powered_by', 'Print “Powered by FlowXP” at the bottom')]],
          [tr('Kitchen'), [kitchen && hasFeature('counter_token') && flag('print_token', 'Print a daily token slip after the bill for orders without a table'), kitchen && flag('kitchen_screen', T('The kitchen uses the kitchen screen (switch off if it only uses printed tickets)'))]]
        ].map(([title, items]) => { const shown = items.filter(Boolean); return shown.length ? (
          <div key={title} className="space-y-2 rounded-lg border border-line p-3"><p className="text-xs font-bold text-ink-400">{title}</p>{shown.map((el, i) => <div key={i}>{el}</div>)}</div>
        ) : null; })}
        {!kitchen && <details className="border-t border-line pt-4">
          <summary className="cursor-pointer text-sm font-semibold text-ink-900">{gstOn ? tr('Printed on tax invoices') : tr('Bank details and terms')}</summary>
          <div className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            {gstOn && <Field id="pan" label={tr('PAN')}><Input id="pan" maxLength={10} value={s.pan ?? ''} onChange={(e) => setS((x) => ({ ...x, pan: e.target.value.toUpperCase() }))} /></Field>}
            <Field id="bank_name" label={tr('Bank name')}><Input id="bank_name" maxLength={80} value={s.bank_name ?? ''} onChange={(e) => setS((x) => ({ ...x, bank_name: e.target.value }))} /></Field>
            <Field id="bank_account" label={tr('Account number')}><Input id="bank_account" maxLength={24} value={s.bank_account ?? ''} onChange={(e) => setS((x) => ({ ...x, bank_account: e.target.value }))} /></Field>
            <Field id="bank_ifsc" label={tr('IFSC')}><Input id="bank_ifsc" maxLength={11} value={s.bank_ifsc ?? ''} onChange={(e) => setS((x) => ({ ...x, bank_ifsc: e.target.value.toUpperCase() }))} /></Field>
            <Field id="bank_branch" label={tr('Bank branch')}><Input id="bank_branch" maxLength={80} value={s.bank_branch ?? ''} onChange={(e) => setS((x) => ({ ...x, bank_branch: e.target.value }))} /></Field>
          </div>
          <Field id="terms" label={tr('Terms and conditions')}><Textarea id="terms" rows={4} maxLength={1000} value={s.terms ?? ''} onChange={(e) => setS((x) => ({ ...x, terms: e.target.value }))} /></Field>
          </div>
        </details>}
        <Button type="submit" disabled={busy}>{busy ? tr('Saving…') : tr('Save receipt settings')}</Button>
      </form>
      <aside className="lg:sticky lg:top-4 lg:self-start"><ReceiptPreview gstOn={gstOn} s={s} biz={biz} /></aside>
      </div>
      <div className="mt-6 border-t border-line pt-4">
        <p className="text-sm font-semibold text-ink-900">{tr('This device')}</p>
        <p className="mb-2 text-xs text-ink-500">{kitchen ? tr('Remembered in this browser only, so the counter and the kitchen can behave differently.') : tr('Remembered in this browser only.')}</p>
        <div className="space-y-2">{deviceFlag('autoPrintReceipt', 'Print the receipt automatically after billing')}{kitchen && deviceFlag('autoPrintKot', 'Print the KOT automatically when an order is sent to the kitchen')}{kitchen && deviceFlag('kitchenSound', 'Play a sound for new and late kitchen tickets')}</div>
      </div>
    </Card>
    </>
  );
};

/* Cash round-off: each bill rounded to the nearest rupee, with the difference shown on the bill. */
const RoundOffSetting = ({ initial }) => {
  const tr = useT();
  const toast = useToast();
  const [on, setOn] = useState(Boolean(initial));
  const change = async (checked) => {
    setOn(checked);
    try { await api('/businesses/current', { method: 'PATCH', body: { round_off_enabled: checked } }); toast.success(checked ? tr('Bills will be rounded to the rupee') : tr('Round-off switched off')); }
    catch (caught) { setOn(!checked); toast.error?.(caught.message); }
  };
  return (
    <Card>
      <h2 className="text-base font-bold text-ink-900">{tr('Billing')}</h2>
      <label className="mt-3 flex items-start gap-2 text-sm text-ink-700">
        <input type="checkbox" checked={on} onChange={(e) => change(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[var(--color-brand-500)]" />
        <span>{tr('Round each bill to the nearest rupee')}<span className="block text-xs text-ink-500">{tr('The difference (for example +₹0.40) is shown as “Round off” on the bill, is never taxed, and is kept on the invoice. Applies to new bills.')}</span></span>
      </label>
    </Card>
  );
};

/* One set packaging charge (parcel, carry bag, box). Picked once; the till then offers it on each bill. */
const PACKAGING_PICKS = [0, 5, 10, 15, 20];
const PackagingSetting = ({ initial, initialAuto }) => {
  const tr = useT();
  const toast = useToast();
  const { business, refresh } = useAuth();
  const [amount, setAmount] = useState(Number(initial) || 0);
  const [other, setOther] = useState(PACKAGING_PICKS.includes(Number(initial) || 0) ? '' : String(initial));
  const [auto, setAuto] = useState(initialAuto !== false);
  const save = async (body, done) => {
    try { await api('/businesses/current', { method: 'PATCH', body }); await refresh(); toast.success(done); return true; }
    catch (caught) { toast.error?.(caught.message); return false; }
  };
  const pick = async (value) => {
    if (await save({ packaging_charge: value }, value > 0 ? tr('Packaging charge saved') : tr('Packaging charge switched off'))) setAmount(value);
  };
  return (
    <Card>
      <h2 className="text-base font-bold text-ink-900">{tr('Packaging charge')}</h2>
      <p className="mt-1 text-xs text-ink-500">{business?.gst_enabled ? tr('Set it once. It is printed on the bill as “Packaging charge”, and its GST is the same as the biggest item on that bill.') : tr('Set it once. It is printed on the bill as “Packaging charge”.')}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label={tr('Packaging charge')}>
        {PACKAGING_PICKS.map((v) => <Button key={v} type="button" size="sm" variant={amount === v ? 'primary' : 'secondary'} aria-pressed={amount === v} onClick={() => { setOther(''); pick(v); }}>{v ? `₹${v}` : tr('No charge')}</Button>)}
        <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (other !== '') pick(Number(other)); }}>
          <Input type="number" min="0" max="10000" step="0.5" inputMode="decimal" className="!w-28 !py-1.5" placeholder={tr('Other ₹')} aria-label={tr('Another packaging amount in rupees')} value={other} onChange={(e) => setOther(e.target.value)} />
          <Button type="submit" size="sm" variant="secondary" disabled={other === ''}>{tr('Save')}</Button>
        </form>
      </div>
      {amount > 0 && (
        <label className="mt-3 flex items-start gap-2 text-sm text-ink-700">
          <input type="checkbox" checked={auto} onChange={async (e) => { const on = e.target.checked; setAuto(on); if (!(await save({ packaging_auto: on }, on ? tr('Added to bills by itself') : tr('The cashier adds it when needed')))) setAuto(!on); }} className="mt-0.5 h-4 w-4 accent-[var(--color-brand-500)]" />
          <span>{tr('Add ₹{{amount}} to bills by itself', { amount })}<span className="block text-xs text-ink-500">{tr('Starts ticked on counter, takeaway and delivery bills, and unticked for a dine-in table. The cashier can change it on any bill.')}</span></span>
        </label>
      )}
    </Card>
  );
};

/* The shared barcode list (backend modules/sharedBarcodes.js): off until the owner joins. */
const SharedBarcodeSetting = ({ initial }) => {
  const tr = useT();
  const toast = useToast();
  const { refresh, hasFeature } = useAuth();
  const [on, setOn] = useState(Boolean(initial));
  if (!hasFeature('shared_barcode_names')) return null;
  const change = async (next) => {
    setOn(next);
    try { await api('/businesses/current', { method: 'PATCH', body: { share_barcode_names: next } }); await refresh(); toast.success(next ? tr('You joined the shared barcode list') : tr('You left the shared barcode list')); }
    catch (caught) { setOn(!next); toast.error?.(caught.message); }
  };
  return (
    <Card>
      <h2 className="text-base font-bold text-ink-900">{tr('Shared barcode list')}</h2>
      <label className="mt-3 flex items-start gap-2 text-sm text-ink-700">
        <input type="checkbox" checked={on} onChange={(e) => change(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[var(--color-brand-500)]" />
        <span>{tr('Join to get names other shops use for a new barcode')}<span className="block text-xs text-ink-500">{tr('When you scan a new barcode on the phone, FlowXP can fill the name other shops use. Your names help them too. Only the barcode, product name, category and unit are shared, never prices, stock or your shop’s name. If you leave, your names stop being used.')}</span></span>
      </label>
    </Card>
  );
};

/* Display language only: a person's own choice (all their devices) and the default their staff start with. Never touches money, tax, dates on bills or any other setting. */
const LanguageSetting = ({ businessDefault }) => {
  const { t } = useTranslation('settings');
  const { user, refresh } = useAuth();
  const toast = useToast();
  const { lang, choose } = useLanguage();
  const [staff, setStaff] = useState(businessDefault || '');
  const own = user?.language || '';
  const machine = LANGUAGES.find((l) => l.code === lang)?.status === 'machine';

  const setOwn = async (value) => {
    try {
      if (value) await choose(value);
      else { await api('/auth/language', { method: 'PATCH', body: { language: null } }); writeStored(null); await refresh(); }
      if (value) await refresh();
      toast.success(t('language.saved'));
    } catch (caught) { toast.error?.(caught.message); }
  };
  const setStaffDefault = async (value) => {
    setStaff(value);
    try { await api('/businesses/current', { method: 'PATCH', body: { default_language: value || null } }); await refresh(); toast.success(t('language.saved')); }
    catch (caught) { setStaff(businessDefault || ''); toast.error?.(caught.message); }
  };
  const options = LANGUAGES.map((l) => <option key={l.code} value={l.code} lang={l.code}>{l.name}{l.code !== 'en' ? ` · ${l.english}` : ''}</option>);
  return (
    <Card>
      <h2 className="text-base font-bold text-ink-900">{t('language.title')}</h2>
      <div className="mt-3 space-y-4">
        <Field id="my-language" label={t('language.mine')} hint={t('language.mineHint')}>
          <Select id="my-language" value={own} onChange={(e) => setOwn(e.target.value)}>
            <option value="">{t('language.useDefault')}</option>
            {options}
          </Select>
        </Field>
        <Field id="staff-language" label={t('language.business')} hint={t('language.businessHint')}>
          <Select id="staff-language" value={staff} onChange={(e) => setStaffDefault(e.target.value)}>
            <option value="">{t('language.noDefault')}</option>
            {options}
          </Select>
        </Field>
        {machine && <p className="text-xs text-ink-500">{t('language.machineNote')}</p>}
      </div>
    </Card>
  );
};

/* The settings are split into short pages, one subject each, picked from the list on the left (on a phone, the row of chips on top). The page
   is remembered in the address (?page=gst), so a link or a refresh lands on the same one. */
const GROUPS = [
  { id: 'business', label: T('Your business'), hint: T('Name, address, GSTIN, UPI') },
  { id: 'billing', label: T('Billing'), hint: T('Round off, packaging, bill numbers') },
  { id: 'gst', label: T('GST'), hint: T('CGST, SGST, UTGST, IGST, rates') },
  { id: 'hardware', label: T('Hardware'), hint: T('Printers, scanner, scale, card machine') },
  { id: 'printing', label: T('Receipts and invoices'), hint: T('What a printed bill shows') },
  { id: 'look', label: T('Language and screen'), hint: T('Language, theme, display') },
  { id: 'safety', label: T('Safety and data'), hint: T('Screen lock, backup, start fresh') }
];

const SettingsNav = ({ page, onPick }) => {
  const tr = useT();
  return (
    <nav aria-label={tr('Settings')} className="lg:sticky lg:top-20 lg:self-start">
      <ul className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-2 lg:mx-0 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:px-0 lg:pb-0">
        {GROUPS.map((g) => (
          <li key={g.id} className="shrink-0">
            <button type="button" aria-current={page === g.id ? 'page' : undefined} onClick={() => onPick(g.id)}
                    className={`w-full rounded-lg px-3 py-2 text-left transition-colors duration-(--duration-fast) focus-visible:outline-2 focus-visible:outline-offset-2 ${page === g.id ? 'bg-brand-50 text-brand-700' : 'text-ink-700 hover:bg-surface-2'}`}>
              <span className="block text-small font-medium">{tr(g.label)}</span>
              <span className="hidden text-caption text-ink-500 lg:block">{tr(g.hint)}</span>
            </button>
          </li>
        ))}
        <li className="hidden shrink-0 lg:mt-3 lg:block lg:border-t lg:border-line lg:pt-3">
          <Link to="/app/security" className="block rounded-lg px-3 py-2 text-small font-medium text-ink-700 hover:bg-surface-2">{tr('Security')}</Link>
          <Link to="/app/settings/subscription" className="block rounded-lg px-3 py-2 text-small font-medium text-ink-700 hover:bg-surface-2">{tr('Subscription')}</Link>
        </li>
      </ul>
    </nav>
  );
};

const BusinessSettings = () => {
  const tr = useT();
  const { business, refresh } = useAuth();
  const shownFields = FIELDS.filter(([key]) => key !== 'gstin' || business?.gst_enabled);   // the saved number is kept while hidden
  const toast = useToast();
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [params, setParams] = useSearchParams();
  const page = GROUPS.some((g) => g.id === params.get('page')) ? params.get('page') : 'business';
  const pick = (id) => { setParams({ page: id }, { replace: true }); window.scrollTo({ top: 0 }); };
  const unsaved = useDirty(form, form !== null);
  useUnsavedWarning(unsaved.dirty);

  useEffect(() => { api('/businesses/current').then(setForm).catch((e) => setError(e.message)); }, []);

  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value, ...(field === 'gstin' && (f.country || 'India') === 'India' && stateFromGstin(e.target.value) ? { state: stateFromGstin(e.target.value) } : {}) }));   // a GSTIN fixes the state

  const save = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await api('/businesses/current', {
        method: 'PATCH',
        body: Object.fromEntries([...FIELDS.map(([key]) => [key, form[key] || '']), ...['address', 'city', 'state', 'postal_code', 'country'].map((key) => [key, form[key] || ''])])
      });
      toast.success(tr('Saved'));
      unsaved.clean();
      refresh(); // business name may have changed — the nav/topbar read it from AuthContext
    } catch (caught) { setError(caught.message); }
    finally { setBusy(false); }
  };

  if (!form) return <PageLoader compact />;

  const title = tr(GROUPS.find((g) => g.id === page).label);
  return (
    <div>
      <PageHeader title={tr('Settings')} lead={tr('Pick a subject. Each page has only what belongs to it.')} />
      <div className="mt-6 grid gap-6 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10">
        <SettingsNav page={page} onPick={pick} />
        <div className="min-w-0 max-w-4xl space-y-6" aria-label={title}>
          {page === 'business' && (
            <>
      <Card>
                <form onSubmit={save} className="space-y-8">
                  <Alert>{error}</Alert>
                  <fieldset>
                    <legend className="mb-3 text-base font-semibold text-ink-900">{tr('Who you are')}</legend>
                    <div className="grid gap-4 sm:grid-cols-2">
                      {shownFields.filter((f) => FIELDS.indexOf(f) < 3).map(([key, label, hint], i) => (
                        <Field key={key} id={key} label={tr(label)} hint={tr(hint)} className={i === 0 ? 'sm:col-span-2' : ''}>
                          <Input id={key} value={form[key] || ''} onChange={set(key)} />
                        </Field>
                      ))}
                    </div>
                  </fieldset>
                  <fieldset>
                    <legend className="mb-3 text-base font-semibold text-ink-900">{tr('Where you are')}</legend>
                    <div className="space-y-4"><AddressFields form={form} set={set} setForm={setForm} /></div>
                  </fieldset>
                  <fieldset>
                    <legend className="mb-3 text-base font-semibold text-ink-900">{tr('GST, payments and reviews')}</legend>
                    <div className="grid gap-4 sm:grid-cols-2">
                      {shownFields.filter((f) => FIELDS.indexOf(f) >= 3).map(([key, label, hint]) => (
                        <Field key={key} id={key} label={tr(label)} hint={tr(hint)} className={key === 'google_review_link' ? 'sm:col-span-2' : ''}>
                          <Input id={key} value={form[key] || ''} onChange={set(key)} />
                        </Field>
                      ))}
                    </div>
                  </fieldset>
                  <div className="flex items-center gap-3 border-t border-line pt-5">
                    <Button type="submit" disabled={busy}>{busy ? tr('Saving…') : tr('Save changes')}</Button>
                  </div>
                </form>
              </Card>
              <MechanicModeSettings />
            </>
          )}
          {page === 'billing' && (<><RoundOffSetting initial={form.round_off_enabled} /><PackagingSetting initial={form.packaging_charge} initialAuto={form.packaging_auto} /><SharedBarcodeSetting initial={form.share_barcode_names} /><DocumentNumbersSettings /></>)}
          {page === 'gst' && (<><GstHow state={form.state || stateFromGstin(form.gstin) || ''} /><GstOptionsSettings /><TaxRatesSettings /></>)}
          {page === 'hardware' && <HardwareSettings />}
          {page === 'printing' && <ReceiptSettings initial={form.receipt_settings} biz={form} />}
          {page === 'look' && (<><LanguageSetting businessDefault={form.default_language} /><DisplaySettings /></>)}
          {page === 'safety' && (<><ScreenLockSettings /><BackupSettings /><StartFreshSettings /></>)}
        </div>
      </div>
    </div>
  );
};

export default BusinessSettings;
