/*
 * The ready-made grocery list: tick what you sell (or just type a price, which ticks it), then add them all at once.
 * The list, its GST rates and the saving are the server's (/retail/starter-items), shared with the phone.
 */
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { canUseStarterList } from '../lib/starterList.js';
import { Alert, Button, Input, PageHeader, PageLoader, Select, useToast } from '../components/ui.jsx';
import { useT } from '../i18n/useT.js';

const NUMBER = /^\d*\.?\d*$/;

const StarterItemsPage = () => {
  const tr = useT();
  const toast = useToast();
  const navigate = useNavigate();
  const auth = useAuth();
  const [list, setList] = useState(null);
  const [category, setCategory] = useState('');
  const [text, setText] = useState('');
  const [picks, setPicks] = useState({});   // name -> { price, stock, tax_rate }: present = ticked
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = () => api('/retail/starter-items').then(setList).catch((e) => setError(e.message));
  useEffect(() => { void load(); }, []);

  const categories = useMemo(() => [...new Set((list?.items ?? []).map((i) => i.category))], [list]);
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  // a search looks through the whole list; otherwise one category at a time
  const current = category || categories[0];
  const shown = (list?.items ?? []).filter((i) => (words.length ? words.every((w) => i.name.toLowerCase().includes(w)) : i.category === current));
  const chosen = Object.keys(picks);
  const unpriced = chosen.filter((n) => !(Number(picks[n].price) > 0));

  const tick = (name, on) => setPicks((all) => { const next = { ...all }; if (on) next[name] = next[name] ?? { price: '', stock: '' }; else delete next[name]; return next; });
  const type = (name, field) => (e) => { const v = e.target.value; if (!NUMBER.test(v)) return; setError(''); setPicks((all) => ({ ...all, [name]: { price: '', stock: '', ...all[name], [field]: v } })); };

  const add = async () => {
    setError('');
    if (unpriced.length) return setError(`${tr('Enter your price for:')} ${unpriced.slice(0, 5).join(', ')}${unpriced.length > 5 ? '…' : ''}`);
    setBusy(true);
    try {
      const done = await api('/retail/starter-items', { method: 'POST', body: { items: chosen.map((name) => ({ name, ...picks[name] })) } });
      toast.success(`${tr('Items added:')} ${done.created}`);
      navigate('/app/products');
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  if (!canUseStarterList(auth)) return <Alert>{tr('The ready-made list is not available for your account.')}</Alert>;
  if (!list) return error ? <Alert>{error}</Alert> : <PageLoader />;

  return (
    <div className="pb-24">
      <PageHeader title={tr('Ready-made grocery list')} lead={tr('Tick what you sell and type your price. Only ticked items are added.')}
                  action={<Link to="/app/products" className="text-small font-medium text-brand-700 hover:underline">{tr('Back to products')}</Link>} />
      {list.gst_enabled && <p className="mb-4 text-small text-ink-500">{tr('Prices include GST. Check the GST rates with your accountant; you can change any rate here or later.')}</p>}
      <Input aria-label={tr('Search the list')} placeholder={tr('Search the list')} value={text} onChange={(e) => setText(e.target.value)} className="max-w-md" />
      {!words.length && (
        <div className="mt-3 flex flex-wrap gap-2">
          {categories.map((c) => {
            const n = chosen.filter((name) => list.items.some((i) => i.name === name && i.category === c)).length;
            return (
              <button key={c} type="button" aria-pressed={c === current} onClick={() => setCategory(c)}
                      className={`rounded-full border px-3.5 py-1.5 text-small font-medium ${c === current ? 'border-brand-600 bg-brand-600 text-white' : 'border-line-strong bg-surface text-ink-700 hover:border-brand-500'}`}>
                {c}{n ? ` (${n})` : ''}
              </button>
            );
          })}
        </div>
      )}
      <ul className="mt-4 divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
        {shown.map((i) => {
          const pick = picks[i.name];
          return (
            <li key={i.name} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5">
              <label className="flex min-w-52 flex-1 items-center gap-3">
                <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={Boolean(pick) || i.have} disabled={i.have} onChange={(e) => tick(i.name, e.target.checked)} />
                <span>
                  <span className={`block text-body ${i.have ? 'text-ink-500' : 'text-ink-900'}`}>{i.name}</span>
                  <span className="block text-caption text-ink-500">{i.have ? tr('Already in your items') : [i.unit === 'kg' ? tr('per kg') : null, list.gst_enabled && !pick ? `GST ${i.tax_rate}%` : null].filter(Boolean).join(' · ')}</span>
                </span>
              </label>
              {!i.have && (
                <>
                  <div className="w-28"><Input inputMode="decimal" aria-label={`${tr('Price')}: ${i.name}`} placeholder={i.unit === 'kg' ? '₹ / kg' : '₹'} value={pick?.price ?? ''} onChange={type(i.name, 'price')} /></div>
                  {pick && (
                    <>
                      <div className="w-24"><Input inputMode="decimal" aria-label={`${tr('Stock')}: ${i.name}`} placeholder={tr('Stock')} value={pick.stock} onChange={type(i.name, 'stock')} /></div>
                      {list.gst_enabled && (
                        <div className="w-28"><Select aria-label={`GST: ${i.name}`} value={pick.tax_rate ?? i.tax_rate} onChange={(e) => { const v = Number(e.target.value); setPicks((all) => ({ ...all, [i.name]: { ...all[i.name], tax_rate: v } })); }}>{list.rates.map((r) => <option key={r} value={r}>GST {r}%</option>)}</Select></div>
                      )}
                    </>
                  )}
                </>
              )}
            </li>
          );
        })}
        {!shown.length && <li className="px-4 py-6 text-center text-small text-ink-500">{tr('Nothing matches.')}</li>}
      </ul>
      {chosen.length > 0 && (
        <div className="sticky bottom-0 mt-4 rounded-xl border border-line bg-surface p-3 shadow-lg">
          <Alert>{error}</Alert>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-small text-ink-700">{tr('Ticked:')} {chosen.length}{unpriced.length ? ` · ${tr('without a price:')} ${unpriced.length}` : ''}</p>
            <Button onClick={add} disabled={busy}>{busy ? tr('Adding…') : `${tr('Add items')} (${chosen.length})`}</Button>
          </div>
        </div>
      )}
      {!chosen.length && <div className="mt-4"><Alert>{error}</Alert></div>}
    </div>
  );
};

export default StarterItemsPage;
