/*
 * /industries/:slug: one trade in full, in a rhythm that does not repeat. Every module is a short heading, one sentence,
 * the few points that matter and the real screen, at a size that sits beside the text rather than over it. A module with
 * more than one screen shows one and lets the visitor switch with thumbnails; any screen can be enlarged to read it.
 * Layouts alternate (text left, then text right), so every row is filled.
 * Content lives in content/<slug>.js. An unknown slug goes back to the hub; the old café address goes to the merged page.
 */
import { lazy, Suspense, useEffect, useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import { Button, Container, Section } from '../../components/ui.jsx';
import Reveal from '../../components/Reveal.jsx';
import { Check, FinalCta, PageHero, PageShot, PhoneShot, TextLink } from '../parts.jsx';
import { ALIASES, READY, UNDERNEATH } from './data.js';
import NotFoundPage from '../NotFoundPage.jsx';

/* Short names for the "on this page" bar. */
const NAV = {
  billing: 'Billing', floor: 'Tables & QR', orders: 'Orders', kitchen: 'Kitchen', menu: 'Menu', stock: 'Stock', buying: 'Buying', reservations: 'Reservations',
  regulars: 'Regulars', profit: 'Profit', forecast: 'Forecast', reports: 'Reports & GST', outlets: 'Outlets & team', ai: 'Flow AI', delivery: 'Delivery', brands: 'Brands',
  settlements: 'Payouts', recipes: 'Recipes', kitchens: 'Kitchens', fulfilment: 'Warehouse', customers: 'Customers', products: 'Products', inventory: 'Inventory',
  purchasing: 'Purchasing', money: 'Money', returns: 'Returns', rules: 'Rules & roles', field: 'Field sales', principals: 'Principals', territories: 'Territories', team: 'Team',
  schemes: 'Schemes', vans: 'Vans', base: 'Wholesale base', appointments: 'Appointments', clients: 'Clients', services: 'Services', memberships: 'Memberships',
  online: 'Online booking', timer: 'Timer board', fnb: 'Food and drink', wallet: 'Wallet and packs', bookings: 'Bookings', events: 'Tournaments', insights: 'Reports', distreports: 'Distribution reports', frontdesk: 'Front desk', members: 'Members', portal: 'Member page', attendance: 'Attendance', classes: 'Classes', rewards: 'Rewards', gates: 'Gates', receiving: 'Receiving', expiry: 'Expiry', dashboard: 'Dashboard'
};
const VISIBLE_POINTS = 4;
/* The first modules of each trade are its core (content files list them most-used first): shown in full. The rest sit in a
   compact grid, one card each, with the screen a tap away, so a page reads in minutes rather than a long scroll. */
const FEATURED = 6;
const INCLUDED_VISIBLE = 5;

const ShotLightbox = lazy(() => import('./ShotLightbox.jsx'));

/* The screens of one module. Desktop screens: one main view with thumbnails to switch; phone screens stand beside it. */
const Visual = ({ shots }) => {
  const desk = shots.filter((s) => !s.phone);
  const phones = shots.filter((s) => s.phone);
  const [i, setI] = useState(0);
  const [zoom, setZoom] = useState(null);
  const main = desk[i];
  return (
    <div className="rounded-(--radius-panel) bg-brand-50 p-3 sm:p-5">
      <div className={main ? '' : 'flex items-start gap-4'}>
        {main && (
          <div className="w-full min-w-0">
            <div className="group relative">
              <PageShot src={main.src} alt={main.alt} />
              <button type="button" onClick={() => setZoom(main)} aria-label="Enlarge this screenshot" className="absolute inset-0 cursor-zoom-in rounded-(--radius-card) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500" />
              {phones.length > 0 && (
                <div className="absolute -bottom-3 right-2 z-10 flex w-[26%] min-w-[5.5rem] max-w-[12rem] gap-2 sm:-bottom-5 sm:right-4">
                  {phones.map((s) => (
                    <button key={s.src} type="button" onClick={() => setZoom(s)} aria-label="Enlarge this phone screenshot" className="block min-w-0 flex-1 cursor-zoom-in drop-shadow-xl">
                      <PhoneShot src={s.src} alt={s.alt} className="max-w-full" />
                    </button>
                  ))}
                </div>
              )}
            </div>
            {desk.length > 1 && (
              <ul className="mt-6 flex gap-2" aria-label="Other screens">
                {desk.map((s, n) => (
                  <li key={s.src} className="w-16 sm:w-20">
                    <button type="button" onClick={() => setI(n)} aria-label={`Show screen ${n + 1} of ${desk.length}`} aria-current={n === i ? 'true' : undefined}
                            className={`block w-full overflow-hidden rounded-md border bg-surface transition-[opacity,box-shadow] duration-(--duration-fast) ${n === i ? 'border-brand-500 ring-2 ring-brand-500/25' : 'border-line opacity-70 hover:opacity-100'}`}>
                      <img src={s.src} alt="" width={1200} height={750} loading="lazy" decoding="async" className="block h-auto w-full" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {!main && phones.length > 0 && (
          <div className={`flex gap-3 ${main ? 'w-full shrink-0 justify-center sm:w-36 sm:flex-col' : 'mx-auto min-w-0 justify-center'}`}>
            {phones.map((s) => (
              <button key={s.src} type="button" onClick={() => setZoom(s)} aria-label="Enlarge this phone screenshot" className={`block cursor-zoom-in ${main ? 'w-28 sm:w-full' : 'w-40 shrink-0 sm:w-48'}`}>
                <PhoneShot src={s.src} alt={s.alt} className={main ? '' : 'max-w-full py-2'} />
              </button>
            ))}
          </div>
        )}
      </div>
      {zoom && <Suspense fallback={null}><ShotLightbox shots={shots} index={Math.max(0, shots.indexOf(zoom))} onClose={() => setZoom(null)} /></Suspense>}
    </div>
  );
};

const Points = ({ points }) => {
  const shown = points.slice(0, VISIBLE_POINTS);
  const rest = points.slice(VISIBLE_POINTS);
  return (
    <>
      <ul className="space-y-2.5">
        {shown.map((pt) => <li key={pt} className="flex gap-3 text-body text-ink-700"><Check />{pt}</li>)}
      </ul>
      {rest.length > 0 && (
        <details className="group mt-3">
          <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-1.5 text-small font-medium text-brand-600 hover:text-brand-700 [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">Show {rest.length} more</span>
            <span className="hidden group-open:inline">Show fewer</span>
            <ChevronDown aria-hidden="true" strokeWidth={2} className="h-4 w-4 transition-transform duration-(--duration-normal) group-open:rotate-180" />
          </summary>
          <ul className="mt-1 space-y-2.5">
            {rest.map((pt) => <li key={pt} className="flex gap-3 text-body text-ink-700"><Check />{pt}</li>)}
          </ul>
        </details>
      )}
    </>
  );
};

/* Two shapes, alternating: text left with the screen right, then the reverse. (A third, text above a screen set to one
   side, left half the row empty and was dropped.) */
const Module = ({ m, index }) => {
  const shape = index % 2; // 0 split, 1 split flipped
  const text = (
    <>
      <h3 className="text-h3 font-semibold text-ink-900">{m.title}</h3>
      <p className="mt-3 max-w-prose text-lead text-ink-500">{m.body}</p>
    </>
  );
  /* No screen for this one yet: the points fill the right side instead of leaving it empty. */
  if (!m.shots.length) {
    return (
      <Reveal id={m.id} className="grid scroll-mt-20 items-start gap-8 rounded-(--radius-panel) border border-line bg-surface p-6 sm:p-8 lg:scroll-mt-48 lg:grid-cols-12 lg:gap-12">
        <div className="lg:col-span-5">{text}</div>
        <ul className="grid gap-x-8 gap-y-3 sm:grid-cols-2 lg:col-span-7">
          {m.points.map((pt) => <li key={pt} className="flex gap-3 text-body text-ink-700"><Check />{pt}</li>)}
        </ul>
      </Reveal>
    );
  }
  return (
    <div id={m.id} className="grid scroll-mt-20 lg:scroll-mt-48 items-center gap-8 lg:grid-cols-12 lg:gap-12">
      <Reveal className={`lg:col-span-5 ${shape === 1 ? 'lg:order-2' : ''}`}>
        {text}
        <div className="mt-5"><Points points={m.points} /></div>
      </Reveal>
      <Reveal index={1} className={`lg:col-span-7 ${shape === 1 ? 'lg:order-1' : ''}`}>
        {m.shots.length > 0 && <Visual shots={m.shots} />}
      </Reveal>
    </div>
  );
};

/* Stays under the site header while the page scrolls; marks the section being read. */
const JumpBar = ({ modules, more }) => {
  const [active, setActive] = useState(modules[0].id);
  useEffect(() => {
    if (!('IntersectionObserver' in window)) return undefined;
    const seen = new Map();
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) seen.set(e.target.id, e.isIntersecting);
      const first = modules.find((m) => seen.get(m.id));
      if (first) setActive(first.id);
    }, { rootMargin: '-130px 0px -55% 0px' });
    modules.forEach((m) => { const el = document.getElementById(m.id); if (el) io.observe(el); });
    return () => io.disconnect();
  }, [modules]);
  const chip = 'inline-flex min-h-9 items-center whitespace-nowrap rounded-lg px-3 text-small font-medium transition-colors duration-(--duration-fast)';
  return (
    <nav aria-label="On this page" className="border-b border-line bg-page/95 backdrop-blur-sm lg:sticky lg:top-16 lg:z-40">
      <Container>
        <ul className="-mx-1 flex gap-1 overflow-x-auto py-2.5 lg:flex-wrap">
          {modules.map((m) => (
            <li key={m.id} className="shrink-0">
              <a href={`#${m.id}`} aria-current={active === m.id ? 'true' : undefined} className={`${chip} ${active === m.id ? 'bg-brand-50 text-brand-700' : 'text-ink-500 hover:bg-surface-2 hover:text-ink-900'}`}>
                {NAV[m.id] || m.title}
              </a>
            </li>
          ))}
          {more && <li className="shrink-0"><a href="#more" className={`${chip} text-ink-500 hover:bg-surface-2 hover:text-ink-900`}>More tools</a></li>}
          <li className="shrink-0"><a href="#included" className={`${chip} text-ink-500 hover:bg-surface-2 hover:text-ink-900`}>Everything included</a></li>
          <li className="shrink-0"><a href="#faq" className={`${chip} text-ink-500 hover:bg-surface-2 hover:text-ink-900`}>Questions</a></li>
        </ul>
      </Container>
    </nav>
  );
};

/* The rest of the trade's tools: a card each, the points behind "what it does", the screens in the lightbox. */
const MoreCard = ({ m }) => {
  const [zoom, setZoom] = useState(false);
  return (
    <li id={m.id} className="flex scroll-mt-32 flex-col bg-surface p-6">
      <h3 className="text-title font-semibold text-ink-900">{m.title}</h3>
      <p className="mt-2 text-small text-ink-500">{m.body}</p>
      {m.points.length > 0 && (
        <details className="group mt-3">
          <summary className="flex min-h-10 w-fit cursor-pointer list-none items-center gap-1.5 text-small font-medium text-ink-700 hover:text-ink-900 [&::-webkit-details-marker]:hidden">
            What it does
            <ChevronDown aria-hidden="true" strokeWidth={2} className="h-4 w-4 transition-transform duration-(--duration-normal) group-open:rotate-180" />
          </summary>
          <ul className="mt-1 space-y-2">
            {m.points.map((pt) => <li key={pt} className="flex gap-2.5 text-small text-ink-700"><Check />{pt}</li>)}
          </ul>
        </details>
      )}
      {m.shots.length > 0 && (
        <button type="button" onClick={() => setZoom(true)} className="group/shot mt-auto pt-5 text-left">
          <span className="block aspect-[16/10] overflow-hidden rounded-lg border border-line bg-white">
            <img src={(m.shots.find((s) => !s.phone) || m.shots[0]).src} alt="" width={1200} height={750} loading="lazy" decoding="async" className="block h-full w-full object-cover object-top transition-transform duration-500 group-hover/shot:scale-[1.02] motion-reduce:transition-none motion-reduce:group-hover/shot:scale-100" />
          </span>
          <span className="mt-2 block text-small font-medium text-brand-600 group-hover/shot:text-brand-700">{m.shots.length > 1 ? `See the ${m.shots.length} screens` : 'See the screen'}</span>
        </button>
      )}
      {zoom && <Suspense fallback={null}><ShotLightbox shots={m.shots} index={0} onClose={() => setZoom(false)} /></Suspense>}
    </li>
  );
};

const More = ({ modules, trade }) => (
  <Section id="more" className="border-t border-line bg-surface-2" title={`More for ${trade}`} lead="Everything else that comes with it, one card each. Tap a screen to look closer.">
    <ul className="grid gap-px overflow-hidden rounded-(--radius-panel) border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
      {modules.map((m) => <MoreCard key={m.id} m={m} />)}
    </ul>
  </Section>
);

const IncludedGroup = ({ g }) => {
  const shown = g.items.slice(0, INCLUDED_VISIBLE);
  const rest = g.items.slice(INCLUDED_VISIBLE);
  return (
    <div>
      <h3 className="text-body font-semibold text-ink-900">{g.group}</h3>
      <ul className="mt-3 space-y-2">
        {shown.map((it) => <li key={it} className="flex gap-2.5 text-small text-ink-700"><Check />{it}</li>)}
      </ul>
      {rest.length > 0 && (
        <details className="group mt-2">
          <summary className="flex min-h-10 w-fit cursor-pointer list-none items-center gap-1.5 text-small font-medium text-brand-600 hover:text-brand-700 [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">{rest.length} more</span><span className="hidden group-open:inline">Fewer</span>
            <ChevronDown aria-hidden="true" strokeWidth={2} className="h-4 w-4 transition-transform duration-(--duration-normal) group-open:rotate-180" />
          </summary>
          <ul className="mt-1 space-y-2">
            {rest.map((it) => <li key={it} className="flex gap-2.5 text-small text-ink-700"><Check />{it}</li>)}
          </ul>
        </details>
      )}
    </div>
  );
};

const Included = ({ groups }) => (
  <Section id="included" className="border-t border-line bg-surface" title="Everything included" lead="The full list, so nothing is a surprise after you sign up.">
    <Reveal className="grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
      {groups.map((g) => <IncludedGroup key={g.group} g={g} />)}
    </Reveal>
    <div className="mt-14 border-t border-line pt-10">
      <h3 className="text-title font-semibold text-ink-900">Underneath, the same for every business</h3>
      <dl className="mt-6 grid gap-x-10 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
        {UNDERNEATH.map(([term, text]) => (
          <div key={term}>
            <dt className="text-small font-semibold text-ink-900">{term}</dt>
            <dd className="mt-1 text-small text-ink-500">{text}</dd>
          </div>
        ))}
      </dl>
    </div>
  </Section>
);

/* The questions, with what is not built yet said plainly beside them. */
const Faq = ({ items, notYet, trade }) => (
  <Section id="faq">
    <div className="grid gap-12 lg:grid-cols-12">
      <div className="lg:col-span-7">
        <h2 className="text-h2 font-semibold text-ink-900">Questions owners ask</h2>
        <div className="mt-8 divide-y divide-line border-y border-line">
          {items.map(([q, a]) => (
            <details key={q} className="group py-1">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 text-body font-semibold text-ink-900 [&::-webkit-details-marker]:hidden">
                {q}
                <ChevronDown aria-hidden="true" strokeWidth={2} className="h-4 w-4 shrink-0 text-ink-500 transition-transform duration-(--duration-normal) group-open:rotate-180" />
              </summary>
              <p className="pb-5 pr-8 text-body text-ink-500">{a}</p>
            </details>
          ))}
        </div>
      </div>
      {notYet.length > 0 && (
        <aside className="self-start rounded-(--radius-panel) border border-line bg-surface p-6 lg:col-span-4 lg:col-start-9">
          <h2 className="text-title font-semibold text-ink-900">What is not built yet</h2>
          <p className="mt-1.5 text-small text-ink-500">{`Said plainly, so you are not guessing about ${trade}.`}</p>
          <ul className="mt-5 space-y-3">
            {notYet.map((t) => (
              <li key={t} className="flex gap-3 text-small text-ink-700">
                <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-ink-400" />{t}
              </li>
            ))}
          </ul>
        </aside>
      )}
    </div>
  </Section>
);

const IndustryDetail = () => {
  const { slug } = useParams();
  if (ALIASES[slug]) return <Navigate to={`/industries/${ALIASES[slug]}`} replace />;
  const industry = READY.find((i) => i.slug === slug);
  if (!industry) return <NotFoundPage />;
  const featured = industry.modules.slice(0, FEATURED);
  const more = industry.modules.slice(FEATURED);

  return (
    <>
      <PageHero
        title={industry.title}
        lead={industry.lede}
        points={industry.heroPoints}
        split="6-6"
        visual={<PageShot src={industry.hero.src} eager alt={industry.hero.alt} />}
      >
        <>
          <Button to="/signup" size="lg">Start 7-day free trial</Button>
          <TextLink href="#included">See everything included</TextLink>
        </>
      </PageHero>

      <JumpBar modules={featured} more={more.length > 0} />

      <Section className="pt-10 sm:pt-14">
        <div className="space-y-16 lg:space-y-24">
          {featured.map((m, i) => <Module key={m.id} m={m} index={i} />)}
        </div>
      </Section>

      {more.length > 0 && <More modules={more} trade={industry.label.toLowerCase()} />}
      <Included groups={industry.included} />
      <Faq items={industry.faq} notYet={industry.notYet} trade={industry.label.toLowerCase()} />

      <FinalCta title={`Set up FlowXP for ${industry.label.toLowerCase()}.`} lead="Seven days free, no card. Choose this kind of business when you sign up and these tools switch on." />
    </>
  );
};

export default IndustryDetail;
