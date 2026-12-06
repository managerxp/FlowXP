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
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { Link } from 'react-router-dom';
import { Button, Container, Section } from '../components/ui.jsx';
import Reveal from '../components/Reveal.jsx';
import { FAQ } from './content.js';
import { Boxes, Car, ChevronDown, Dumbbell, FileCheck2, Gamepad2, MessageCircle, Monitor, Pill, ShoppingBasket, Scissors, Shirt, Smartphone, Sparkles, Store, Truck, UtensilsCrossed, Users, Wrench } from 'lucide-react';
import BlurText from '../components/reactbits/BlurText.jsx';
import IndustryRibbon from './IndustryRibbon.jsx';
import { Check, FinalCta, H2, KIND, Laptop, PageShot, TextLink } from './parts.jsx';
import SpotlightCard from '../components/reactbits/SpotlightCard.jsx';
import WhatsAppDemo from './WhatsAppDemo.jsx';
import { InstallButton } from '../components/InstallButton.jsx';
import { ANDROID_APP_URL, ANDROID_IS_PLAY } from '../lib/appLinks.js';

/* ── 1. Hero ──────────────────────────────────────────────────────────── */

/* Split hero: the words on the left, the real dashboard in a laptop on the right. Around the laptop, one pop-up at a time
   shows a feature at work (what FlowXP does for the shop the moment it happens), each in its own spot, every few seconds.
   With reduced motion the first one stays put. The laptop and words drift as the page scrolls, and every section rises in with the scroll (GSAP ScrollTrigger, see useScrollMotion). */
const FACTS = ['Seven days free', 'No card needed', 'Works offline'];
/* The laptop changes trade every two pop-ups, so a visitor sees their own kind of shop, not only a restaurant. */
const SLIDES = [
  { trade: 'Restaurant', src: '/product/restaurant-tables.webp', alt: 'FlowXP restaurant tables: every table with its running bill and how long it has been seated.',
    pops: [[UtensilsCrossed, 'Order sent to the kitchen', 'Table 6, two dishes'], [Boxes, 'Stock running low', 'Paneer, 4 packs left. Reorder?']] },
  { trade: 'Retail', src: '/product/retail-billing.webp', alt: 'FlowXP retail billing: products on the left, the bill with GST and the Charge button on the right.',
    pops: [[MessageCircle, 'Bill sent on WhatsApp', 'INV-1042 to Anita, ₹1,315'], [FileCheck2, 'GST ready', "This month's return, ready to share"]] },
  { trade: 'Salon', src: '/product/salon-dashboard.webp', alt: "FlowXP salon dashboard: today's sales, appointments and the week's takings.",
    pops: [[Scissors, 'Appointment booked', 'Haircut and colour at 4:30 pm'], [Users, 'Membership renewed', 'Gold plan, 12 visits left']] },
  { trade: 'Pharmacy', src: '/product/pharmacy-dashboard.webp', alt: 'FlowXP pharmacy dashboard: sales, batches close to expiry and medicines running low.',
    pops: [[Pill, 'Batch expiring soon', 'Paracetamol 650, 30 days left'], [Sparkles, 'Flow AI', 'Sales are up on last month']] },
  { trade: 'Gym', src: '/product/gym-dashboard.webp', alt: 'FlowXP gym dashboard: members, check-ins today and plans ending soon.',
    pops: [[Dumbbell, 'Member checked in', 'Morning batch, 6:10 am'], [MessageCircle, 'Renewal reminder sent', 'Plans ending this week']] },
  { trade: 'Wholesale', src: '/product/wholesale-orders.webp', alt: 'FlowXP wholesale orders: each order with the buyer, its status and the amount.',
    pops: [[Truck, 'Order packed', 'Twelve cartons, ready to dispatch'], [Boxes, 'Payment due', 'Three buyers, due this week']] }
];
const SPOTS = ['left-0 top-[8%] sm:-left-8', 'right-0 bottom-[10%] sm:-right-6', 'right-0 top-[12%] sm:-right-8', 'left-0 bottom-[14%] sm:-left-10'];

const HeroPops = ({ i }) => {
  const still = useReducedMotion();
  const [Icon, title, note] = SLIDES[Math.floor(i / 2) % SLIDES.length].pops[i % 2];
  const at = SPOTS[i % SPOTS.length];
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      <AnimatePresence mode="wait">
        <motion.div key={i} className={`absolute ${at}`}
                    initial={{ opacity: 0, y: 10, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6, scale: 0.98 }}
                    transition={{ duration: still ? 0 : 0.35, ease: [0.23, 1, 0.32, 1] }}>
          <div className="hero-pop flex w-48 items-center gap-2.5 rounded-xl bg-surface p-2.5 pr-3 sm:w-64 sm:gap-3 sm:rounded-2xl sm:p-3 sm:pr-4">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-500 text-white sm:h-10 sm:w-10 sm:rounded-xl"><Icon strokeWidth={1.75} className="h-4 w-4 sm:h-5 sm:w-5" /></span>
            <span className="min-w-0 leading-tight"><span className="block text-small font-semibold text-ink-900">{title}</span><span className="mt-0.5 block text-caption text-ink-500">{note}</span></span>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
};

const Hero = () => {
  const ref = useRef(null);
  const still = useReducedMotion();
  const [i, setI] = useState(0);
  const [byScroll, setByScroll] = useState(false);   // on a wide screen the hero stays in view and the scroll changes the trade; elsewhere a timer does
  const trigger = useRef(null);
  useEffect(() => {
    if (still || byScroll) return undefined;
    const t = setInterval(() => setI((n) => (n + 1) % (SLIDES.length * 2)), 2800);
    return () => clearInterval(t);
  }, [still, byScroll]);
  useEffect(() => {
    const mm = gsap.matchMedia();
    mm.add('(min-width: 1024px) and (prefers-reduced-motion: no-preference)', () => {
      const steps = SLIDES.length * 2;
      trigger.current = ScrollTrigger.create({
        trigger: ref.current, start: 'top 64px', end: () => `+=${SLIDES.length * 55}%`, pin: true, anticipatePin: 1, invalidateOnRefresh: true,
        onUpdate: (st) => setI(Math.min(steps - 1, Math.floor(st.progress * steps)))
      });
      setByScroll(true);
      return () => { trigger.current = null; setByScroll(false); };
    });
    return () => mm.revert();
  }, []);
  /* A trade button jumps to that trade's stretch of the scroll, or just switches it when the page is not scroll-driven. */
  const pick = (n) => {
    const st = trigger.current;
    if (st) window.scrollTo({ top: st.start + (st.end - st.start) * ((n * 2 + 0.5) / (SLIDES.length * 2)), behavior: 'smooth' });
    else setI(n * 2);
  };
  const slide = Math.floor(i / 2) % SLIDES.length;
  return (
    <section ref={ref} className="hero relative flex items-center overflow-hidden lg:min-h-[calc(100svh-8.5rem)]">
      <div aria-hidden="true" className="hero-rules" />
      <Container className="relative grid w-full items-center gap-14 pb-16 pt-12 sm:pt-16 lg:grid-cols-12 lg:gap-10 lg:pb-20 lg:pt-20">
        <div className="hero-copy lg:col-span-5">
          <BlurText as="h1" text="Billing software that tells you what to do next."
                    className="flex max-w-xl flex-wrap text-display font-semibold text-ink-900" />
          <p className="rise mt-5 max-w-md text-lead text-ink-500" style={{ '--d': '450ms' }}>
            Bills, stock and GST in one place, then a daily note on what is selling and what needs you.
          </p>
          <div className="rise mt-8 flex flex-wrap items-center gap-x-6 gap-y-4" style={{ '--d': '550ms' }}>
            <Button to="/signup" size="lg">Start 7-day free trial</Button>
            <TextLink href="#ecosystem">See how it works</TextLink>
          </div>
          <ul className="rise mt-8 flex flex-wrap gap-x-4 gap-y-2 text-small text-ink-500" style={{ '--d': '650ms' }}>
            {FACTS.map((f) => <li key={f} className="flex items-center gap-1.5"><Check />{f}</li>)}
          </ul>
        </div>

        <div className="px-2 sm:px-6 lg:col-span-7 lg:px-0">
          <div className="hero-float"><div className="hero-tilt relative">
            <Laptop>
              {SLIDES.map((s, n) => (
                <img key={s.src} src={s.src} alt={n === slide ? s.alt : ''} aria-hidden={n !== slide} width="1800" height="1125"
                     loading={n === 0 ? 'eager' : 'lazy'} decoding="async"
                     className={`absolute inset-0 h-full w-full object-cover object-top transition-opacity duration-700 motion-reduce:transition-none ${n === slide ? 'opacity-100' : 'opacity-0'}`} />
              ))}
            </Laptop>
            <HeroPops i={i} />
          </div></div>
          <div className="mt-8 flex flex-wrap justify-center gap-1.5" role="group" aria-label="Show FlowXP for">
            {SLIDES.map((s, n) => (
              <button key={s.trade} type="button" aria-pressed={n === slide} onClick={() => pick(n)}
                      className={`min-h-11 rounded-full px-4 text-small font-medium transition-colors duration-(--duration-normal) active:scale-[0.97] motion-reduce:active:scale-100 ${n === slide ? 'bg-brand-50 text-brand-700 ring-1 ring-brand-200' : 'text-ink-500 hover:bg-surface-2 hover:text-ink-900'}`}>
                {s.trade}
              </button>
            ))}
          </div>
        </div>
      </Container>
    </section>
  );
};

/* ── 3. The ecosystem ──────────────────────────────────────────────────── */

const PARTS = [
  [Monitor, 'Counter billing', 'GST bills in seconds on the shop computer, with any printer.'],
  [Smartphone, 'Phone app', 'Bill, scan and take payment on a phone, even with no signal.'],
  [UtensilsCrossed, 'Tables and kitchen', 'Orders go from the table or a QR code to the kitchen screen.'],
  [Boxes, 'Stock and buying', 'Stock moves with every sale. Reorder in one tap.'],
  [FileCheck2, 'GST and reports', 'Returns ready for your accountant. Profit by day and by item.'],
  [Users, 'Customers and loyalty', 'Dues, history, points and offers for your regulars.'],
  [MessageCircle, 'WhatsApp', 'The bill, the UPI link and loyalty points reach the customer.'],
  [Sparkles, 'Flow AI', 'Ask in plain words. Get what to check and what to do next.'],
  [Store, 'Staff and branches', 'Logins with the right permissions, and every outlet in one view.']
];

const Ecosystem = () => (
  <Section id="ecosystem" className="scroll-mt-16"
           title="Everything your business does, connected."
           lead="Make the bill once. Stock, GST, your customer's account, the kitchen and WhatsApp all move with it, on every device, for every branch.">
    <Reveal>
      <ul className="grid gap-px overflow-hidden rounded-(--radius-panel) border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
        {PARTS.map(([Icon, title, body]) => (
          <SpotlightCard as="li" key={title} spotlightColor="color-mix(in srgb, var(--color-brand-500) 9%, transparent)" className="bg-surface p-6 sm:p-8">
            <Icon aria-hidden="true" strokeWidth={1.75} className="h-5 w-5 text-brand-600" />
            <h3 className="mt-5 text-body font-semibold text-ink-900">{title}</h3>
            <p className="mt-1.5 text-small text-ink-500">{body}</p>
          </SpotlightCard>
        ))}
      </ul>
    </Reveal>
  </Section>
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
    key: 'clothing', label: 'Clothing and footwear', to: '/industries/clothing',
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
        <div role="tablist" aria-label="Kind of business" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
          {BUSINESSES.map((x) => {
            const Icon = ICON[x.key];
            const on = x.key === active;
            return (
              <button key={x.key} role="tab" type="button" id={`tab-${x.key}`} aria-selected={on} aria-controls="business-panel" onClick={() => setActive(x.key)}
                      className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full border px-3.5 text-small font-medium transition-[background-color,border-color,color] duration-(--duration-fast) active:scale-[0.98] ${on ? 'border-ink-900 bg-ink-900 text-white' : 'border-line bg-page text-ink-700 hover:border-line-strong'}`}>
                <Icon aria-hidden="true" strokeWidth={1.75} className="h-4 w-4" />{x.label}
              </button>
            );
          })}
        </div>
        <div key={b.key} id="business-panel" role="tabpanel" aria-labelledby={`tab-${b.key}`} className="fade-in grid items-center gap-10 pt-10 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <h3 className="text-h3 font-semibold text-ink-900">{b.title}</h3>
            <p className="mt-3 text-lead text-ink-500">{b.body}</p>
            <ul className="mt-6 space-y-3">
              {b.points.map((p) => <li key={p} className="flex gap-3 text-body text-ink-700"><Check />{p}</li>)}
            </ul>
            <div className="mt-6"><TextLink to={b.to}>See every feature, with screens</TextLink></div>
          </div>
          <div className="lg:col-span-7">
            <PageShot src={b.src} alt={b.alt} />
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
              <p className="mt-3 border-l-2 border-brand-500 pl-3 text-body font-medium text-ink-900">{d.eg}</p>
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
        {ANDROID_APP_URL && !ANDROID_IS_PLAY && <p className="mt-3 max-w-prose text-caption text-ink-500">Not on the Play Store yet. Open the downloaded file and allow installs from your browser when Android asks. <TextLink to="/install-android">See the install steps</TextLink>.</p>}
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

    {/* Free tools: the other thing that works with no account, so it shares the section */}
    <div id="tools" className="mt-16 scroll-mt-20 border-t border-line pt-12 sm:mt-20">
      <Reveal className="mb-8 max-w-2xl">
        <h3 className="text-h3 font-semibold text-ink-900">Free tools, no sign-up.</h3>
        <p className="mt-3 text-body text-ink-500">Work out GST, find an HSN code or check a GST number. What you type stays in your browser.</p>
      </Reveal>
      <ul className="grid gap-px overflow-hidden rounded-(--radius-panel) border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
        {TOOLS.map(([slug, name, body], i) => (
          <Reveal as="li" key={slug} index={i} className="bg-surface">
            <Link to={`/tools/${slug}`} className="block h-full p-6 transition-colors duration-(--duration-fast) hover:bg-surface-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500">
              <span className="block text-title font-semibold text-ink-900">{name}</span>
              <span className="mt-1.5 block text-small text-ink-500">{body}</span>
            </Link>
          </Reveal>
        ))}
      </ul>
    </div>
  </Section>
);

const TOOLS = [['gst-calculator', 'GST calculator', 'Add GST or take it out, with CGST and SGST.'], ['hsn-codes', 'HSN code guide', 'The usual heading for everyday shop items.'], ['gstin-checker', 'GSTIN checker', 'Catch a mistyped GST number.'], ['margin-calculator', 'Margin calculator', 'Profit on an item, or the price to charge.']];

/* ── 10. Built so nothing gets lost: shown beside the FAQ, the answers to the questions behind the questions ── */

const TRUST = [
  ['Bills are never quietly deleted.', 'A cancelled bill or a return leaves a numbered credit note and a reason.'],
  ['Every change has a name on it.', 'Prices, discounts, stock changes and refunds are recorded with who did it and when.'],
  ['Each branch sees its own data.', 'Staff see only what their role allows. Owners can turn on two-step login.'],
  ['Your data stays yours.', 'Kept separate from every other business, and still readable if you stop paying.']
];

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
        <h3 className="mt-10 text-title font-semibold text-ink-900">Built so nothing gets lost.</h3>
        <ul className="mt-4 space-y-4">
          {TRUST.map(([title, body]) => (
            <li key={title} className="flex gap-3">
              <Check />
              <span><span className="block text-small font-semibold text-ink-900">{title}</span><span className="mt-0.5 block text-small text-ink-500">{body}</span></span>
            </li>
          ))}
        </ul>
      </Reveal>
      <Reveal index={1} className="divide-y divide-line border-y border-line lg:col-span-8">
        {FAQ.map((item) => (
          <details key={item.q} className="group">
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 text-body font-medium text-ink-900 [&::-webkit-details-marker]:hidden">
              {item.q}
              <ChevronDown aria-hidden="true" strokeWidth={2} className="h-4 w-4 shrink-0 text-ink-500 transition-transform duration-(--duration-normal) group-open:rotate-180" />
            </summary>
            <p className="max-w-prose pb-5 pr-6 text-body text-ink-500">{item.a}</p>
          </details>
        ))}
      </Reveal>
    </div>
  </Section>
);

gsap.registerPlugin(ScrollTrigger);

/* Scroll-linked motion for the home page. The hero words ease up and fade while the laptop drifts and shrinks a little; every
   .reveal block below rises and fades in as it crosses the screen, tied to the scrollbar. Skipped with reduced motion. */
const useScrollMotion = () => {
  useEffect(() => {
    const mm = gsap.matchMedia();
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      const root = document.querySelector('.site-root');
      root?.classList.add('gsap-on');
      gsap.utils.toArray('.site-root .reveal').forEach((el) => {
        gsap.fromTo(el, { y: 24, opacity: 0 }, { y: 0, opacity: 1, ease: 'none', scrollTrigger: { trigger: el, start: 'top 94%', end: 'top 78%', scrub: 0.3 } });
      });
      return () => root?.classList.remove('gsap-on');
    });
    /* Pictures and fonts change the page height after the triggers are measured; measure again once they have loaded so sections do not appear early or late. */
    const remeasure = () => ScrollTrigger.refresh();
    window.addEventListener('load', remeasure);
    document.fonts?.ready.then(remeasure);
    return () => { window.removeEventListener('load', remeasure); mm.revert(); };
  }, []);
};

const Home = () => {
  useScrollMotion();
  return (
  <>
    <Hero />
    <IndustryRibbon />
    <Ecosystem />
    <ForYourBusiness />
    <WhatsAppDemo />
    <Insights />
    <PhoneApp />
    <Reviews />
    <Faq />
    <FinalCta title="Make your first bill on FlowXP today." lead="Add your products, print a test bill and see your first report. Seven days free, no card, no sales call." />
  </>
  );
};

export default Home;
