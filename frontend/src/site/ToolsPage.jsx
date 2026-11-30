/*
 * Free tools for any shop, at /tools: a GST calculator, the HSN guide, a GSTIN checker and a margin calculator. They need no account and
 * send nothing anywhere: everything is worked out in the browser (lib/gstTools.js).
 */
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowRight, Calculator, Hash, Percent, ShieldCheck } from 'lucide-react';
import { Input, Section } from '../components/ui.jsx';
import { FinalCta, H2, PageHero } from './parts.jsx';
import NotFoundPage from './NotFoundPage.jsx';
import { checkGstinNumber, gstSplit, marginOf, priceForMargin, searchHsn } from '../lib/gstTools.js';
import { HSN_GROUPS } from './hsnCodes.js';

const rupees = (n) => `₹${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const digits = (v) => v.replace(/[^\d.]/g, '');

const Field = ({ label, ...rest }) => (
  <label className="block space-y-1.5">
    <span className="block text-sm font-medium text-ink-700">{label}</span>
    <Input className="min-h-12 text-base" {...rest} />
  </label>
);

const Choice = ({ legend, options, value, onChange }) => (
  <fieldset>
    <legend className="mb-1.5 text-sm font-medium text-ink-700">{legend}</legend>
    <div className="flex flex-wrap gap-2">
      {options.map(([id, label]) => (
        <button key={String(id)} type="button" aria-pressed={value === id} onClick={() => onChange(id)}
          className={`min-h-11 rounded-full border px-4 text-sm font-medium transition-colors ${value === id ? 'border-brand-500 bg-brand-500 text-white' : 'border-line-strong bg-surface text-ink-700 hover:border-ink-400'}`}>{label}</button>
      ))}
    </div>
  </fieldset>
);

const Rows = ({ rows }) => (
  <dl className="divide-y divide-line">
    {rows.map(([name, value, strong]) => (
      <div key={name} className="flex items-baseline justify-between gap-4 py-3">
        <dt className={strong ? 'text-body font-semibold text-ink-900' : 'text-body text-ink-500'}>{name}</dt>
        <dd className={`tabular-nums ${strong ? 'text-h3 font-semibold text-ink-900' : 'text-body font-medium text-ink-900'}`}>{value}</dd>
      </div>
    ))}
  </dl>
);

const Panel = ({ form, result, empty }) => (
  <div className="grid gap-6 lg:grid-cols-2">
    <div className="space-y-5 rounded-(--radius-card) border border-line bg-surface p-5 sm:p-7">{form}</div>
    <div aria-live="polite" className="rounded-(--radius-card) border border-brand-100 bg-brand-50 p-5 sm:p-7">{result || <p className="text-body text-ink-500">{empty}</p>}</div>
  </div>
);

const GstCalculator = () => {
  const [amount, setAmount] = useState('');
  const [rate, setRate] = useState('18');
  const [mode, setMode] = useState('add');
  const [where, setWhere] = useState('same');
  const r = gstSplit({ amount, rate, inclusive: mode === 'remove', interState: where === 'other' });
  return (
    <Panel
      empty="Type an amount to see the GST."
      form={<>
        <Field label="Amount (₹)" inputMode="decimal" value={amount} onChange={(e) => setAmount(digits(e.target.value))} placeholder="1000" />
        <Choice legend="The amount is" options={[['add', 'Before GST'], ['remove', 'Including GST']]} value={mode} onChange={setMode} />
        <Choice legend="GST rate" options={['0', '3', '5', '18', '40'].map((x) => [x, `${x}%`])} value={rate} onChange={setRate} />
        <Field label="Or type another rate (%)" inputMode="decimal" value={rate} onChange={(e) => setRate(digits(e.target.value))} />
        <Choice legend="The buyer is" options={[['same', 'In my state'], ['other', 'In another state']]} value={where} onChange={setWhere} />
      </>}
      result={r && rate !== '' && <Rows rows={[
        ['Price before GST', rupees(r.taxable)],
        ...(where === 'other' ? [[`IGST (${Number(rate)}%)`, rupees(r.igst)]] : [[`CGST (${Number(rate) / 2}%)`, rupees(r.cgst)], [`SGST or UTGST (${Number(rate) / 2}%)`, rupees(r.sgst)]]),
        ['Total GST', rupees(r.tax)],
        ['Total', rupees(r.total), true]
      ]} />}
    />
  );
};

const HsnGuide = () => {
  const [query, setQuery] = useState('');
  const groups = searchHsn(HSN_GROUPS, query);
  return (
    <div className="space-y-6">
      <div className="max-w-xl"><Field label="Search an item or a code" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Soap, mobile, 1006…" /></div>
      <p aria-live="polite" className="sr-only">{groups.reduce((n, g) => n + g.items.length, 0)} items shown</p>
      {groups.length === 0 && <p className="text-body text-ink-500">Not in this short guide. Search the full list on the GST portal (gst.gov.in, Search HSN Code), or ask your accountant.</p>}
      <div className="grid gap-5 md:grid-cols-2">
        {groups.map((g) => (
          <section key={g.title} className="rounded-(--radius-card) border border-line bg-surface p-5">
            <h2 className="text-title font-semibold text-ink-900">{g.title}</h2>
            <ul className="mt-3 divide-y divide-line">
              {g.items.map(([name, code]) => (
                <li key={name} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="text-body text-ink-700">{name}</span>
                  <code className="shrink-0 rounded-lg bg-brand-50 px-2.5 py-1 text-sm font-semibold tabular-nums tracking-wider text-brand-700">{code}</code>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
};

const GstinChecker = () => {
  const [value, setValue] = useState('');
  const r = value.trim() ? checkGstinNumber(value) : null;
  return (
    <Panel
      empty="Type or paste a GSTIN to check it."
      form={<Field label="GSTIN" value={value} maxLength={20} autoCapitalize="characters" autoCorrect="off" spellCheck={false} onChange={(e) => setValue(e.target.value.toUpperCase())} placeholder="15 characters" />}
      result={r && (r.ok
        ? <><p className="text-title font-semibold text-success">The number is well formed.</p><Rows rows={[['State', r.state], ['PAN inside it', r.pan]]} /><p className="mt-3 text-small text-ink-500">This checks the pattern and the last character. To know whether the number is registered and active, search it on the GST portal.</p></>
        : <><p className="text-title font-semibold text-danger">This is not a valid GSTIN.</p><p className="mt-2 text-body text-ink-700">{r.reason}</p></>)}
    />
  );
};

const MarginCalculator = () => {
  const [cost, setCost] = useState('');
  const [price, setPrice] = useState('');
  const [want, setWant] = useState('');
  const r = marginOf(cost, price);
  const suggested = priceForMargin(cost, want);
  return (
    <Panel
      empty="Type what an item costs you, and the price you sell it at or the margin you want."
      form={<>
        <Field label="What it costs you (₹)" inputMode="decimal" value={cost} onChange={(e) => setCost(digits(e.target.value))} />
        <Field label="Your selling price (₹)" inputMode="decimal" value={price} onChange={(e) => setPrice(digits(e.target.value))} />
        <Field label="Or the margin you want (%)" inputMode="decimal" value={want} onChange={(e) => setWant(digits(e.target.value))} />
        <p className="text-small text-ink-500">Use prices without GST on both sides, or with GST on both.</p>
      </>}
      result={(r || suggested !== null) && <Rows rows={[
        ...(r ? [['Profit on each', rupees(r.profit), true], ['Margin (share of the price)', `${r.margin}%`], ...(r.markup === null ? [] : [['Markup (share of the cost)', `${r.markup}%`]])] : []),
        ...(suggested === null ? [] : [[`Price for a ${Number(want)}% margin`, rupees(suggested), true]])
      ]} />}
    />
  );
};

export const TOOLS = [
  { slug: 'gst-calculator', icon: Calculator, name: 'GST calculator', card: 'Add GST to a price, or take it out, with CGST, SGST and IGST.', title: 'GST calculator', lead: 'Add GST to a price, or find the GST already inside it.', Tool: GstCalculator,
    notes: [['Adding GST', 'GST is the price × the rate ÷ 100. On ₹1,000 at 18% that is ₹180, so the total is ₹1,180.'], ['Taking GST out', 'The price before GST is the total × 100 ÷ (100 + the rate). ₹1,180 at 18% holds ₹1,000 and ₹180 of GST.'], ['Which rate?', 'Since 22 September 2025 most goods and services are at 5% or 18%, a few are at 40%, and some are at 0% or a special rate. Rates change by notification, so check your item’s rate with your accountant.']] },
  { slug: 'hsn-codes', icon: Hash, name: 'HSN code guide', card: 'The 4-digit HSN heading for everyday shop items, and SAC codes for services.', title: 'HSN codes for everyday shop items', lead: 'Search by item or by number.', Tool: HsnGuide,
    notes: [['What an HSN code is', 'HSN is the numbering system used to say what kind of goods are on a bill. Services use SAC codes, which start with 99.'], ['Where to find the code for your item', 'Start with the tax invoice from your supplier: it often prints the HSN code beside each item. If it does not, find the heading here, then confirm it with “Search HSN Code” on gst.gov.in.'],['How many digits go on a bill', 'With a yearly turnover up to ₹5 crore, show at least 4 digits on bills to GST-registered buyers; above ₹5 crore, show 6 digits on all bills. Exports and some goods need more.'], ['Before you rely on a code', 'This guide lists the usual 4-digit heading only. The exact code depends on what the article is made of and how it is sold, so confirm it on the GST portal or with your accountant. In FlowXP you can save the code on each product and print it on your GST bills.']] },
  { slug: 'gstin-checker', icon: ShieldCheck, name: 'GSTIN checker', card: 'Catch a wrongly typed GST number before it goes on a bill.', title: 'GSTIN checker', lead: 'Check a GST number’s pattern and last character, and see its state.', Tool: GstinChecker,
    notes: [['What the 15 characters mean', 'The first 2 are the state code, the next 10 are the PAN, then one for the registration number under that PAN, one more (usually Z), and a check character.'], ['Why check it', 'A wrong GSTIN on a bill means your buyer cannot claim the input tax credit until it is corrected.']] },
  { slug: 'margin-calculator', icon: Percent, name: 'Margin calculator', card: 'Your profit, margin and markup on an item, or the price to charge.', title: 'Margin and markup calculator', lead: 'See what you earn on an item, or the price that earns what you want.', Tool: MarginCalculator,
    notes: [['Margin and markup differ', 'Buy at ₹80 and sell at ₹100: the profit is ₹20. That is a 20% margin (of the price) and a 25% markup (of the cost).']] }
];

const Cards = ({ except }) => (
  <ul className="grid gap-4 sm:grid-cols-2">
    {TOOLS.filter((t) => t.slug !== except).map((t) => (
      <li key={t.slug}>
        <Link to={`/tools/${t.slug}`} className="lift group flex h-full gap-4 rounded-(--radius-card) border border-line bg-surface p-5">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600"><t.icon aria-hidden="true" className="h-6 w-6" /></span>
          <span>
            <span className="flex items-center gap-1.5 text-title font-semibold text-ink-900">{t.name}<ArrowRight aria-hidden="true" className="h-4 w-4 transition-transform group-hover:translate-x-1" /></span>
            <span className="mt-1 block text-body text-ink-500">{t.card}</span>
          </span>
        </Link>
      </li>
    ))}
  </ul>
);

const ToolsPage = () => {
  const { tool } = useParams();
  const current = TOOLS.find((t) => t.slug === tool);
  if (tool && !current) return <NotFoundPage />;
  return (
    <>
      <PageHero title={current ? current.title : 'Free tools for your shop.'} lead={current ? current.lead : 'No sign-up. What you type stays in your browser.'} cta={false} />
      <Section>
        {current ? <current.Tool key={current.slug} /> : <Cards />}
      </Section>
      {current && (
        <>
          <Section className="border-t border-line bg-surface">
            <div className="grid max-w-3xl gap-8">
              {current.notes.map(([heading, body]) => <div key={heading}><H2>{heading}</H2><p className="mt-3 text-body text-ink-500">{body}</p></div>)}
            </div>
          </Section>
          <Section title="More free tools"><Cards except={current.slug} /></Section>
        </>
      )}
      <FinalCta title="Let your bills do this by themselves." lead="FlowXP works out GST on every bill and keeps your stock as you sell. Seven days free, no card." />
    </>
  );
};

export default ToolsPage;
