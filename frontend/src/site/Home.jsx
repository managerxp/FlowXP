/*
 * The landing page.
 *
 * Written for a business owner who has never heard of FlowXP and may not be
 * technical. The hero says what it is (billing software), who it is for (any
 * business that sells) and why it is different (it reads your numbers and
 * tells you what needs doing). Every section after it answers one question an
 * owner would ask. The pictures are real FlowXP screens captured from the demo
 * business (public/product/*.webp): `pos.webp` is the whole app window, the
 * `*-main.webp` files are the main area of a screen, shown uncropped.
 *
 * Motion (index.css): the hero rises in once on load, sections reveal once as
 * they scroll into view, cards lift slightly on hover. Nothing loops.
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Container, Section } from '../components/ui.jsx';
import Reveal from '../components/Reveal.jsx';
import { FAQ } from './content.js';
import { Boxes, Car, ChevronDown, Dumbbell, FileCheck2, Gamepad2, MessageCircle, Monitor, Pill, ShoppingBasket, Scissors, Shirt, Smartphone, Sparkles, Store, Truck, UtensilsCrossed, Users, Wrench } from 'lucide-react';
import BlurText from '../components/reactbits/BlurText.jsx';
import { Check, FinalCta, H2, KIND, Laptop, PhoneFrame, Shot, TextLink } from './parts.jsx';
import WhatsAppDemo from './WhatsAppDemo.jsx';
import { InstallButton } from '../components/InstallButton.jsx';
import { ANDROID_APP_URL, ANDROID_IS_PLAY } from '../lib/appLinks.js';

/* ── 1. Hero ──────────────────────────────────────────────────────────── */

/* Small cards that float around the laptop: what the product does, said as it would appear on screen. */
const FLOATS = [
  { icon: MessageCircle, text: 'Bill sent on WhatsApp', note: 'INV-1042 · ₹1,315', pos: 'left-[-1%] top-[16%] sm:left-[-5%]', d: '0s' },
  { icon: FileCheck2, text: 'GST ready for your accountant', note: 'GSTR-1 and 3B', pos: 'right-[-1%] top-[6%] sm:right-[-6%]', d: '1.4s' },
  { icon: Boxes, text: 'Stock updated', note: 'After every sale', pos: 'left-[1%] bottom-[7%] sm:left-[-4%]', d: '2.6s' }
];
const KINDS = [[Store, 'Shops'], [UtensilsCrossed, 'Restaurants'], [Scissors, 'Salons'], [Dumbbell, 'Gyms'], [Pill, 'Pharmacies'], [Wrench, 'Garages'], [Truck, 'Wholesale'], [Gamepad2, 'Gaming']];

const Hero = () => (
  <section className="relative overflow-hidden">
    <div aria-hidden="true" className="hero-stage absolute inset-x-2 bottom-[18%] top-2 rounded-[2rem] sm:inset-x-3 sm:top-3" />
    <Container className="relative pb-24 pt-14 text-center sm:pb-28 sm:pt-20">
      <p className="rise mx-auto inline-flex items-center gap-2 rounded-full border border-line bg-surface/80 px-3.5 py-1.5 text-small font-medium text-ink-700 backdrop-blur-sm" style={{ '--d': '0ms' }}>
        <span aria-hidden="true" className="h-2 w-2 rounded-full bg-brand-500" />Billing software and business system for India
      </p>
      <BlurText as="h1" text="One system for every bill, every shelf and every customer."
                className="mx-auto mt-6 flex max-w-4xl flex-wrap justify-center text-display font-semibold text-ink-900" />
      <p className="rise mx-auto mt-6 max-w-2xl text-lead text-ink-500" style={{ '--d': '450ms' }}>
        FlowXP connects your counter, your phone, your kitchen, your stock, your GST and your customers' WhatsApp, so the whole business runs from one place.
      </p>
      <div className="rise mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-4" style={{ '--d': '550ms' }}>
        <Button to="/signup" size="lg">Start 7-day free trial</Button>
        <TextLink href="#ecosystem">See how it fits together</TextLink>
      </div>
      <ul aria-label="Made for" className="rise mx-auto mt-8 flex max-w-3xl flex-wrap justify-center gap-2" style={{ '--d': '650ms' }}>
        {KINDS.map(([Icon, label]) => (
          <li key={label} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface/80 px-3 py-1.5 text-small text-ink-700"><Icon aria-hidden="true" strokeWidth={1.75} className="h-4 w-4 text-brand-500" />{label}</li>
        ))}
      </ul>

      <div className="relative mx-auto mt-14 max-w-5xl text-left sm:mt-16">
        <div className="rise" style={{ '--d': '750ms' }}>
          <Laptop src="/product/app-dashboard.webp" eager
                  alt="The FlowXP dashboard on a laptop: today's sales, bills, average bill, a 14-day sales bar chart and today against a usual day." />
        </div>
        <div className="rise absolute -bottom-8 -right-2 z-10 w-[28%] min-w-[7.5rem] max-w-[13rem] sm:-right-8" style={{ '--d': '950ms' }}>
          <div className="float" style={{ '--fd': '1s' }}>
            <PhoneFrame src="/product/app-phone-dashboard.webp" alt="The FlowXP dashboard on a phone: today's sales and how they compare with yesterday." />
          </div>
        </div>
        {FLOATS.map(({ icon: Icon, text, note, pos, d }) => (
          <div key={text} className={`rise absolute z-10 hidden max-w-[15rem] sm:block ${pos}`} style={{ '--d': '1100ms' }}>
            <div className="float flex items-center gap-3 rounded-xl border border-line bg-surface p-3 pr-4 shadow-lg" style={{ '--fd': d }}>
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-600"><Icon aria-hidden="true" strokeWidth={1.75} className="h-5 w-5" /></span>
              <span className="leading-tight"><span className="block text-small font-semibold text-ink-900">{text}</span><span className="block text-caption text-ink-500">{note}</span></span>
            </div>
          </div>
        ))}
      </div>
    </Container>
  </section>
);

/* ── 3. The ecosystem ──────────────────────────────────────────────────── */

const PARTS = [
  [Monitor, 'Counter billing', 'GST bills in seconds on the shop computer, with any printer.'],
  [Smartphone, 'Phone app', 'Bill, scan and take payment on a phone, even with no signal.'],
  [UtensilsCrossed, 'Tables and kitchen', 'Orders go from the table or a QR code to the kitchen screen.'],
  [Boxes, 'Stock and buying', 'Stock moves with every sale. Reorder in one tap.'],
  [FileCheck2, 'GST and reports', 'Returns ready for your accountant. Profit by day and by item.'],
  [Users, 'Customers and loyalty', 'Dues, history, points and offers for your regulars.'],
  [MessageCircle, 'WhatsApp', 'The bill, the UPI link and loyalty points reach the customer.'],
  [Sparkles, 'Flow AI', 'Ask in plain words. Get what to check and what to do next.']
];

const Ecosystem = () => (
  <Section id="ecosystem" center className="scroll-mt-16"
           title="Everything your business does, connected."
           lead="Make the bill once. Stock, GST, your customer's account, the kitchen and WhatsApp all move with it, on every device, for every branch.">
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {PARTS.slice(0, 4).map(([Icon, title, body], i) => <PartCard key={title} Icon={Icon} title={title} body={body} index={i} />)}
      <Reveal index={2} className="order-first rounded-(--radius-panel) bg-brand-500 p-6 text-white shadow-lg sm:col-span-2 lg:order-none lg:col-span-1 lg:row-span-1">
        <img src="/logo.png" alt="" width="96" className="mb-3 h-8 w-auto brightness-0 invert" />
        <p className="text-title font-semibold">One FlowXP account</p>
        <p className="mt-1.5 text-small text-white/85">The same products, prices, customers and stock for every counter, phone and branch you run.</p>
      </Reveal>
      {PARTS.slice(4).map(([Icon, title, body], i) => <PartCard key={title} Icon={Icon} title={title} body={body} index={i + 3} />)}
    </div>
  </Section>
);

const PartCard = ({ Icon, title, body, index }) => (
  <Reveal index={index} className="lift rounded-(--radius-panel) border border-line bg-surface p-6">
    <span className="grid h-11 w-11 place-items-center rounded-xl bg-brand-50 text-brand-600"><Icon aria-hidden="true" strokeWidth={1.75} className="h-6 w-6" /></span>
    <p className="mt-4 text-title font-semibold text-ink-900">{title}</p>
    <p className="mt-1.5 text-small text-ink-500">{body}</p>
  </Reveal>
);

/* ── 4. Built for your kind of business ───────────────────────────────── */

const BUSINESSES = [
  {
    key: 'retail', label: 'Shops and supermarkets', to: '/industries/retail',
    title: 'For shops and supermarkets',
    body: 'Scan barcodes, bill fast at the counter, and always know what is on the shelf, what is running low and what is about to expire.',
    points: ['Barcode billing with GST on every line', 'Dairy and bread sold soonest-expiry first', 'Receive deliveries and count shelves by scanning', 'Offers the till applies by itself', 'Returns and credit notes that fix stock and GST'],
    src: '/product/retail-billing.webp', alt: 'FlowXP supermarket billing with eight items on the bill, an offer taking money off the milk and the bread, and payment methods.'
  },
  {
    key: 'food', label: 'Restaurants and cafés', to: '/industries/restaurant',
    title: 'For restaurants, cafés and cloud kitchens',
    body: 'Take orders at the table, by QR or at the counter. The kitchen sees them at once and the bill is always right.',
    points: ['Tables, waiters and table QR ordering', 'Kitchen screen or kitchen printer, by station', 'Recipes, so each dish uses up its ingredients', 'Split bills, service types and multiple outlets', 'Profit by dish, not just sales'],
    src: '/product/kitchen-main.webp', alt: 'FlowXP kitchen display with six open orders by table, the dishes, and minutes since each was sent.'
  },
  {
    key: 'services', label: 'Salons and services', to: '/industries/salon',
    title: 'For salons, clinics and service businesses',
    body: 'Bill services and products on one GST invoice, remember your regulars, and bring them back with offers.',
    points: ['Services and products on the same bill', 'Customer history and visit counts', 'Loyalty points and coupons', 'Staff logins with the right permissions', 'Appointments, staff commission and memberships'],
    src: '/product/salon-pos.webp', alt: 'FlowXP salon billing with services and the team member doing each, a client on the bill and payment methods.'
  },
  {
    key: 'gym', label: 'Gyms and studios', to: '/industries/gym',
    title: 'For gyms, fitness studios and yoga centres',
    body: 'Sell memberships on a GST invoice, check members in by QR, and see who is coming and who has gone quiet.',
    points: ['Card or phone QR at the front desk, with the reason when someone is turned away', 'Freeze, renew and change plans, with payment rules you choose', 'Classes with a waitlist, trainers and workout plans', 'Reward points and referrals', 'A page for the member on their own phone, no app to install'],
    src: '/product/gym-reception.webp', alt: 'FlowXP gym front desk with who is in the gym now, visits today and a member found by name with a Check in button.'
  },
  {
    key: 'gaming', label: 'Gaming lounges', to: '/industries/gaming',
    title: 'For PS5 lounges, game rooms and pool halls',
    body: 'A timer on every station that prices the time exactly, with the food and drink on the same bill.',
    points: ['A live board with a timer on every PS5, room and table', 'Rates by players, per minute or per frame, with peak and happy hours', 'Food and drink ordered for a station on its own tab', 'Prepaid wallets, hour packs and bookings', 'Time and snacks on one GST invoice'],
    src: '/product/gaming-board.webp', alt: 'FlowXP gaming board with a timer on each PS5, room and pool table and the food and drink on its tab.'
  },
  {
    key: 'auto-parts', label: 'Automobile / Hardware', to: '/industries/auto-parts',
    title: 'For spare parts shops and their warehouses',
    body: 'Find a part by any number, know which bin it is in, and sell to garages on trade prices and credit.',
    points: ['OEM and any part number, with or without dashes', 'Vehicle fitment you record, never assumed', 'Racks and bins with QR labels, always agreeing with stock', 'Receiving with accepted, damaged and rejected counted apart', 'Trade prices, credit limits and parts held for a customer'],
    src: '/product/parts-vehicles.webp', alt: 'FlowXP vehicle search for a Swift with each part labelled as verified or not verified.'
  },
  {
    key: 'mechanic', label: 'Mechanic / Garage', to: '/industries/mechanic',
    title: 'For bike, scooter and car garages',
    body: 'Open a job card when the vehicle arrives, tell the customer on WhatsApp, and bill it when the work is done.',
    points: ['Pick the company and model from a list of Indian bikes and cars, or type it', 'One card from Waiting to Ready, with the customer\'s yes to the estimate on record', 'Labour from your own list in one tap, spare parts by name or code', 'Money in and money out in plain words, with cash in hand'],
    src: '/product/mechanic-jobcard.webp', alt: 'FlowXP job card with the status steps, estimate approved, labour lines and the estimate total.'
  },
  {
    key: 'clothing', label: 'Clothing / Fashion', to: '/industries/clothing',
    title: 'For garment shops, boutiques and footwear stores',
    body: 'Add a style once, pick its colours and sizes, and every combination gets its own SKU, barcode and stock.',
    points: ['Colours and sizes picked from a list, not typed', 'A stock grid for each style: low in amber, sold out in red', 'Scan the tag and exactly that size and colour is billed', 'Import your catalogue, one row per size and colour, checked before it is saved', 'GST at each style’s rate, returns back to the same size'],
    src: '/product/clothing-grid.webp', alt: 'FlowXP style with stock by size and colour: each colour in a row, each size in a column, low stock in amber and sold out in red.'
  },
  {
    key: 'pharmacy', label: 'Pharmacies', to: '/industries/pharmacy',
    title: 'For pharmacies and medical stores',
    body: 'Receive stock with its batch and expiry date, and the till sells the soonest-expiring batch first.',
    points: ['Every batch tracked, expired batches never sold', 'Prescription-required medicines marked', 'Goods receipts from the supplier', 'Quarantine, recall or block a batch', 'GST at each product’s rate'],
    src: '/product/pharmacy-pos.webp', alt: 'FlowXP pharmacy billing with three medicines on the bill, each with the earliest-expiry batch picked automatically.'
  },
  {
    key: 'wholesale', label: 'Wholesale and distribution', to: '/industries/wholesale',
    title: 'For wholesalers and distributors',
    body: 'Buy from suppliers, sell on credit, and keep track of who owes you and whom you owe.',
    points: ['Purchase orders, partial deliveries and back-orders', 'Supplier price lists and debit notes', 'Customer credit, dues and outstanding reports', 'Stock transfers between branches or godowns', 'E-way bill and e-invoice files', 'For distributors: field sales on a phone, beats, schemes and vans'],
    src: '/product/profit-main.webp', alt: 'FlowXP profitability report with revenue, costs, margin and daily revenue.'
  }
];

const ICON = { retail: ShoppingBasket, food: UtensilsCrossed, services: Scissors, gym: Dumbbell, gaming: Gamepad2, 'auto-parts': Wrench, mechanic: Car, clothing: Shirt, pharmacy: Pill, wholesale: Truck };

const ForYourBusiness = () => {
  const [active, setActive] = useState(BUSINESSES[0].key);
  const b = BUSINESSES.find((x) => x.key === active);
  return (
    <Section
      id="industries"
      className="border-y border-line bg-surface"
      title="Built for the business you run."
      lead="The billing, stock, GST and WhatsApp are the same for everyone. On top of that, FlowXP shows each kind of business the tools it needs."
    >
      <Reveal>
        <div role="tablist" aria-label="Kind of business" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {BUSINESSES.map((x) => {
            const Icon = ICON[x.key];
            const on = x.key === active;
            return (
              <button key={x.key} role="tab" type="button" id={`tab-${x.key}`} aria-selected={on} aria-controls="business-panel" onClick={() => setActive(x.key)}
                      className={`flex min-h-14 items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-small font-medium transition-[background-color,border-color,box-shadow,transform] duration-(--duration-fast) active:scale-[0.98] ${on ? 'border-brand-500 bg-brand-50 text-brand-700 shadow-sm' : 'border-line bg-page text-ink-700 hover:border-line-strong hover:bg-surface-2'}`}>
                <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg transition-colors duration-(--duration-fast) ${on ? 'bg-brand-500 text-white' : 'bg-surface text-brand-600 ring-1 ring-line'}`}><Icon aria-hidden="true" strokeWidth={1.75} className="h-5 w-5" /></span>
                <span className="leading-tight">{x.label}</span>
              </button>
            );
          })}
        </div>
        <div key={b.key} id="business-panel" role="tabpanel" aria-labelledby={`tab-${b.key}`} className="fade-in grid items-center gap-10 pt-12 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <h3 className="text-h3 font-semibold text-ink-900">{b.title}</h3>
            <p className="mt-3 text-lead text-ink-500">{b.body}</p>
            <ul className="mt-6 space-y-3">
              {b.points.map((p) => <li key={p} className="flex gap-3 text-body text-ink-700"><Check />{p}</li>)}
            </ul>
            <div className="mt-6"><TextLink to={b.to}>See every feature, with screens</TextLink></div>
          </div>
          <div className="lg:col-span-7">
            <Shot src={b.src} alt={b.alt} />
          </div>
        </div>
      </Reveal>
    </Section>
  );
};

/* ── 5. The AI part: insights and decisions ───────────────────────────── */

const DECISIONS = [
  {
    kind: 'happened', q: 'How did we do?',
    body: 'Sales, profit and payments compared with last week and last month, per branch, in words anyone can read.',
    eg: '“Sales are up 16.6% on the previous 30 days.”'
  },
  {
    kind: 'check', q: 'What should I look at?',
    body: 'Unusual discounts, cancelled bills and refunds are flagged with the bills behind them, so you can check before money walks out.',
    eg: '“30 cancelled bills still show money collected.”'
  },
  {
    kind: 'suggest', q: 'What should I do next?',
    body: 'What to reorder and how much, which items earn you the most, and which ones cost more than they bring in.',
    eg: '“10 items are at their reorder point. Order before the weekend.”'
  }
];

const Insights = () => (
  <Section id="ai">
    <div className="grid gap-12 lg:grid-cols-12">
      <Reveal className="lg:col-span-5">
        <H2>It does not just record your business. It helps you run it.</H2>
        <p className="mt-4 text-lead text-ink-500">
          Most billing software stops at the bill. FlowXP keeps reading your sales, stock and expenses,
          and tells you what changed, what looks wrong and what to do about it. You can also ask it a
          question in plain English, like “what should I order tomorrow?”
        </p>
        <p className="mt-4 text-small text-ink-500">
          Every answer comes from your own records and says whether it is a fact, an estimate or a suggestion.
        </p>
        <div className="mt-8"><TextLink to="/ai">How the AI Manager works</TextLink></div>
      </Reveal>
      <div className="lg:col-span-7">
        <ul className="grid gap-4">
          {DECISIONS.map((d, i) => (
            <Reveal as="li" key={d.q} index={i} className="lift rounded-(--radius-card) border border-line bg-surface p-5 sm:p-6">
              <div className="flex flex-wrap items-center gap-3">
                <span className={`inline-flex rounded-full px-2.5 py-0.5 text-caption font-medium ${KIND[d.kind][1]}`}>{KIND[d.kind][0]}</span>
                <h3 className="text-title font-semibold text-ink-900">{d.q}</h3>
              </div>
              <p className="mt-2 text-body text-ink-500">{d.body}</p>
              <p className="mt-3 text-body font-medium text-ink-900">{d.eg}</p>
            </Reveal>
          ))}
        </ul>
      </div>
    </div>
  </Section>
);

/* ── 9b. The Android app ──────────────────────────────────────────────── */

/* Only what the app does today. It is in testing, not on the Play Store, so the section says so
   and offers no download button. */
const APP_POINTS = [
  ['Bills are never lost.', 'With no signal, bills wait on the phone and go out once when the internet is back. A bill is never made twice.'],
  ['Tables and the kitchen.', 'Open a table, send the order, and the cook sees it on a large kitchen screen and taps each dish when it is done.'],
  ['Customers and stock on the phone.', 'Find a customer, change a price or count stock with no signal. The change is sent later, in order.'],
  ['Seven languages.', 'English, Hindi, Tamil, Telugu, Kannada, Malayalam and Bengali, with short plain words and big buttons.']
];

const FreeTools = () => (
  <Section id="tools" className="border-t border-line bg-surface" title="Free tools, no sign-up." lead="Work out GST, find an HSN code or check a GST number. What you type stays in your browser.">
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {[['gst-calculator', 'GST calculator', 'Add GST or take it out, with CGST and SGST.'], ['hsn-codes', 'HSN code guide', 'The usual heading for everyday shop items.'], ['gstin-checker', 'GSTIN checker', 'Catch a mistyped GST number.'], ['margin-calculator', 'Margin calculator', 'Profit on an item, or the price to charge.']].map(([slug, name, body], i) => (
        <Reveal as="li" key={slug} index={i}>
          <Link to={`/tools/${slug}`} className="lift block h-full rounded-(--radius-card) border border-line bg-page p-5">
            <span className="block text-title font-semibold text-ink-900">{name}</span>
            <span className="mt-1.5 block text-small text-ink-500">{body}</span>
          </Link>
        </Reveal>
      ))}
    </ul>
  </Section>
);

const PhoneApp = () => (
  <Section id="app" className="border-t border-line">
    <div className="grid gap-x-12 gap-y-10 lg:grid-cols-12">
      <Reveal className="lg:col-span-5">
        <p className="inline-flex rounded-full bg-surface-3 px-2.5 py-0.5 text-caption font-medium text-ink-500">Android app: in testing</p>
        <H2>The counter in your pocket, even with no signal.</H2>
        <p className="mt-4 text-lead text-ink-500">
          The FlowXP app is built for the phone or tablet at the counter. FlowXP works in any mobile browser today;
          the Android app is being tested with real shops and is not on the Play Store yet. On a computer, you can install FlowXP from Chrome or Edge so it opens in its own window.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
          {ANDROID_APP_URL && <Button href={ANDROID_APP_URL} {...(ANDROID_IS_PLAY ? {} : { download: true })} variant="primary" size="lg">{ANDROID_IS_PLAY ? 'Get it on Google Play' : 'Download for Android (APK)'}</Button>}
          <InstallButton label="Install on this computer" variant={ANDROID_APP_URL ? 'secondary' : 'primary'} />
          {!ANDROID_APP_URL && <TextLink to="/contact">Ask to join the Android test</TextLink>}
        </div>
        {ANDROID_APP_URL && !ANDROID_IS_PLAY && <p className="mt-3 max-w-prose text-caption text-ink-500">This is the test build. Open the downloaded file and allow installs from your browser when Android asks. Updates come as a new download.</p>}
      </Reveal>
      <ul className="grid gap-6 sm:grid-cols-2 lg:col-span-7 lg:pt-2">
        {APP_POINTS.map(([title, body], i) => (
          <Reveal as="li" key={title} index={i} className="border-t border-line pt-4">
            <h3 className="text-body font-semibold text-ink-900">{title}</h3>
            <p className="mt-1.5 text-small text-ink-500">{body}</p>
          </Reveal>
        ))}
      </ul>
    </div>
  </Section>
);

/* ── 10. Built so nothing gets lost ───────────────────────────────────── */

const TRUST = [
  ['Bills are never quietly deleted.', 'A cancelled bill or a return leaves a numbered credit note and a reason.'],
  ['Every change has a name on it.', 'Prices, discounts, stock changes and refunds are recorded with who did it and when.'],
  ['Each branch sees its own data.', 'Staff see only what their role allows. Owners can turn on two-step login.'],
  ['Your data stays yours.', 'Kept separate from every other business, and still readable if you stop paying.']
];

const Trust = () => (
  <Section className="border-y border-line bg-surface"  title="Built so nothing gets lost.">
    <div className="grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
      {TRUST.map(([title, body], i) => (
        <Reveal key={title} index={i} className="border-t-2 border-ink-900 pt-5">
          <h3 className="text-body font-semibold text-ink-900">{title}</h3>
          <p className="mt-2 text-body text-ink-500">{body}</p>
        </Reveal>
      ))}
    </div>
  </Section>
);

/* ── Client reviews: written, photographed and published by the Super Admin (Client reviews) ───── */
const initials = (name) => String(name || '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
const Reviews = () => {
  const [items, setItems] = useState([]);
  useEffect(() => { fetch('/api/testimonials').then((r) => r.json()).then((j) => setItems(Array.isArray(j.data) ? j.data : [])).catch(() => {}); }, []);
  if (!items.length) return null;   // nothing published yet: the section does not appear
  return (
    <Section className="border-t border-line bg-surface" title="Owners who run on FlowXP." lead="What they say after the first few months.">
      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        {items.map((t, i) => (
          <Reveal key={t.testimonial_id} index={i % 3} className="flex h-full flex-col rounded-(--radius-panel) border border-line bg-page p-6">
            <div className="text-warning" aria-label={`${t.rating} out of 5 stars`}>{'★'.repeat(t.rating)}<span className="text-line-strong">{'★'.repeat(5 - t.rating)}</span></div>
            <blockquote className="mt-4 flex-1 text-body text-ink-700">“{t.quote}”</blockquote>
            <div className="mt-6 flex items-center gap-3 border-t border-line pt-4">
              {t.photo_url
                ? <img src={t.photo_url} alt="" loading="lazy" className="h-11 w-11 shrink-0 rounded-full object-cover" />
                : <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-50 text-small font-semibold text-brand-700">{initials(t.name)}</span>}
              <div className="min-w-0 flex-1">
                <p className="truncate text-body font-semibold text-ink-900">{t.name}</p>
                <p className="truncate text-small text-ink-500">{[t.role, t.company].filter(Boolean).join(', ')}</p>
              </div>
              {t.logo_url && <img src={t.logo_url} alt={t.company ? `${t.company} logo` : ''} loading="lazy" className="max-h-8 max-w-[5.5rem] shrink-0 object-contain" />}
            </div>
          </Reveal>
        ))}
      </div>
    </Section>
  );
};

const Faq = () => (
  <Section id="faq" className="border-t border-line">
    <div className="grid gap-10 lg:grid-cols-12">
      <Reveal className="lg:col-span-4">
        <H2>Questions owners ask first</H2>
        <p className="mt-4 text-body text-ink-500">
          Something else? <Link to="/contact" className="font-medium text-brand-600 hover:text-brand-700">Talk to us</Link>.
        </p>
      </Reveal>
      <Reveal index={1} className="space-y-3 lg:col-span-8">
        {FAQ.map((item) => (
          <details key={item.q} className="group rounded-(--radius-card) border border-line bg-surface px-5 shadow-sm transition-shadow duration-(--duration-fast) open:shadow-md">
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 text-body font-medium text-ink-900 [&::-webkit-details-marker]:hidden">
              {item.q}
              <ChevronDown aria-hidden="true" strokeWidth={2} className="h-4 w-4 shrink-0 text-ink-500 transition-transform duration-(--duration-normal) group-open:rotate-180" />
            </summary>
            <p className="pb-5 pr-6 text-body text-ink-500">{item.a}</p>
          </details>
        ))}
      </Reveal>
    </div>
  </Section>
);

const Home = () => (
  <>
    <Hero />
    <Ecosystem />
    <ForYourBusiness />
    <WhatsAppDemo />
    <Insights />
    <PhoneApp />
    <FreeTools />
    <Trust />
    <Reviews />
    <Faq />
    <FinalCta title="Make your first bill on FlowXP today." lead="Add your products, print a test bill and see your first report. Seven days free, no card, no sales call." />
  </>
);

export default Home;
