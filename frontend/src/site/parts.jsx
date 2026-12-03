/*
 * Pieces the marketing pages share: a real screen in a browser frame, an
 * arrow text link, tick and cross marks, labels, and the page building
 * blocks (hero, feature row, diagram boxes, closing band, cell grid).
 *
 * Screens come from public/product/: `pos.webp` is the whole app window
 * (1440×900), the `*-main.webp` files are the main area of a screen
 * (1200×750). Both are shown whole, never cropped.
 */
import { Link } from 'react-router-dom';
import { ArrowRight, Check as CheckIcon, X } from 'lucide-react';
import { Button, Container, Eyebrow } from '../components/ui.jsx';
import Reveal from '../components/Reveal.jsx';

export const MAIN = { width: 1200, height: 750 };
export const FULL = { width: 1440, height: 900 };

/* Every screen on the site sits in a laptop; a phone screen sits in a phone (see Laptop and PhoneFrame below). */
export const Shot = ({ src, alt, size = MAIN, eager = false, className = '', style }) => (
  <Laptop src={src} alt={alt} size={size} eager={eager} className={className} style={style} />
);

/* A product page shown as itself: a clean framed screenshot, no laptop. Used on the industry pages; the home page keeps the laptop. */
export const PageShot = ({ src, alt, size = MAIN, eager = false, className = '', style }) => (
  <figure style={style} className={`feature-shot mx-auto w-full overflow-hidden rounded-xl border border-line bg-white shadow-(--shadow-shot) ${className}`}>
    <img src={src} alt={alt} width={size.width} height={size.height} loading={eager ? 'eager' : 'lazy'} decoding="async" className="block h-auto w-full" />
  </figure>
);

export const PhoneShot = ({ src, alt, className = '' }) => (
  <PhoneFrame src={src} alt={alt} className={`max-w-[14rem] ${className}`} />
);

/* The product on a MacBook, drawn from its parts (site.css .mac-*): the aluminium lid edge, the black glass bezel with its
   camera, a 16:10 screen with a faint glass glare, the hinge, and the wider base with its thumb scoop and rounded front.
   Sizes are percentages, so it is the same laptop at any width. Pass children instead of src to put anything on the screen. */
export const Laptop = ({ src, alt, size = FULL, eager = false, className = '', style, children }) => (
  <figure style={style} className={`mx-auto w-full ${className}`}>
    <div className="mac-lid">
      <div className="mac-bezel">
        <span aria-hidden="true" className="mac-cam" />
        <div className="mac-screen">
          {children ?? <img src={src} alt={alt} width={size.width} height={size.height} loading={eager ? 'eager' : 'lazy'} decoding="async" className="block h-full w-full object-cover object-top" />}
          <span aria-hidden="true" className="mac-glare" />
        </div>
      </div>
    </div>
    <div aria-hidden="true" className="mac-hinge" />
    <div aria-hidden="true" className="mac-base"><span className="mac-scoop" /></div>
  </figure>
);

/* A phone drawn like the real thing: a metal rim with side buttons, a thin black bezel, an island for the camera. It shows
   the app's screen (src) or a WhatsApp chat (children). Corners are elliptical percentages, so it looks the same at any width;
   give it a width from outside. */
export const PhoneFrame = ({ src, alt, children, className = '' }) => (
  <figure className={`relative mx-auto aspect-[9/19.5] w-full ${className}`}>
    <span aria-hidden="true" className="phone-btn -left-[1.3%] top-[17%] h-[4.5%]" />
    <span aria-hidden="true" className="phone-btn -left-[1.3%] top-[25%] h-[8.5%]" />
    <span aria-hidden="true" className="phone-btn -left-[1.3%] top-[35.5%] h-[8.5%]" />
    <span aria-hidden="true" className="phone-btn -right-[1.3%] top-[28%] h-[12%]" />
    <div className="phone-rim h-full w-full rounded-[16%/7.4%] p-[1.4%]">
      <div className="h-full w-full rounded-[15%/7%] bg-(--color-bezel) p-[2.8%]">
        <div className="relative flex h-full w-full flex-col overflow-hidden rounded-[12.5%/5.8%] bg-white">
          {/* a clear strip at the top for the island, so it never sits over the app's own header */}
          {src && <div aria-hidden="true" className="h-[5.5%] shrink-0 bg-white" />}
          {src ? <img src={src} alt={alt} loading="lazy" decoding="async" className="block min-h-0 w-full flex-1 object-cover object-top" /> : children}
          <span aria-hidden="true" className="absolute left-1/2 top-[1.4%] z-10 h-[3.4%] w-[30%] -translate-x-1/2 rounded-full bg-(--color-bezel)" />
        </div>
      </div>
    </div>
  </figure>
);

export const TextLink = ({ to, href, children }) => {
  const Tag = href ? 'a' : Link;
  return (
    <Tag {...(href ? { href } : { to })} className="group inline-flex items-center text-body font-medium text-brand-600 hover:text-brand-700">
      {children}
      <ArrowRight aria-hidden="true" strokeWidth={2} className="ml-1.5 h-4 w-4 transition-transform duration-(--duration-normal) group-hover:translate-x-1" />
    </Tag>
  );
};

/* Marks come from the icon library (one stroke weight everywhere), never drawn by hand. */
export const Check = () => <CheckIcon aria-hidden="true" strokeWidth={2.25} className="mt-0.5 h-4 w-4 shrink-0 text-brand-500" />;
export const Cross = () => <X aria-hidden="true" strokeWidth={2.25} className="mt-0.5 h-4 w-4 shrink-0 text-ink-400" />;

export const H2 = ({ children }) => <h2 className="mt-3 text-h2 font-semibold text-ink-900">{children}</h2>;

/* The labels FlowXP puts on everything it works out, so an owner can tell a
   recorded fact from an estimate or a guess. Shared by Home and the AI page. */
export const KIND = {
  happened: ['What happened', 'bg-surface-3 text-ink-700'],
  fact: ['Fact', 'bg-surface-3 text-ink-700'],
  estimate: ['Estimate', 'bg-amber-500/10 text-warning'],
  check: ['Needs a look', 'bg-warning/10 text-warning'],
  prediction: ['Prediction', 'bg-warning/10 text-warning'],
  suggest: ['Suggested', 'bg-brand-50 text-brand-600']
};

export const Tag = ({ kind, className = '' }) => (
  <span className={`inline-flex rounded-full px-2.5 py-0.5 text-caption font-medium ${KIND[kind][1]} ${className}`}>{KIND[kind][0]}</span>
);

/* ── Page building blocks ─────────────────────────────────────────────── */

/*
 * The top of every marketing page: a headline of at most two lines, one short sentence, the actions, and a real screen.
 * Reassurances ("no card", "works on a phone") are not part of the hero: they sit in a quiet strip directly beneath it.
 * `split` picks the text column width: '5-7' (a wide screen) or '6-6' (a longer headline). Rises in once on load.
 */
export const PageHero = ({ eyebrow, title, lead, children, points, visual, cta = true, split = '5-7' }) => (
  <>
    <section className={`page-hero overflow-hidden ${points ? '' : 'border-b border-line'}`}>
      <Container className={`grid items-center gap-12 pb-14 pt-12 sm:pt-16 lg:gap-12 lg:pt-20 ${visual ? 'lg:grid-cols-12 lg:pb-20' : 'lg:pb-16'}`}>
        <div className={visual ? (split === '6-6' ? 'lg:col-span-6' : 'lg:col-span-5') : 'max-w-3xl'}>
          {eyebrow && <Eyebrow className="rise">{eyebrow}</Eyebrow>}
          <h1 className={`rise text-hero font-semibold text-ink-900 ${eyebrow ? 'mt-4' : ''}`} style={{ '--i': 1 }}>{title}</h1>
          {lead && <p className="rise mt-5 max-w-lg text-lead text-ink-500" style={{ '--i': 2 }}>{lead}</p>}
          {(cta || children) && (
            <div className="rise mt-8 flex flex-wrap items-center gap-x-6 gap-y-4" style={{ '--i': 3 }}>
              {children ?? <Button to="/signup" size="lg">Start 7-day free trial</Button>}
            </div>
          )}
        </div>
        {visual && (
          <div className={`rise relative ${split === '6-6' ? 'lg:col-span-6' : 'lg:col-span-7'}`} style={{ '--d': '180ms' }}>
            <div className="stage-panel p-3 sm:p-6">{visual}</div>
          </div>
        )}
      </Container>
    </section>
    {points && (
      <div className="border-y border-line bg-surface">
        <Container>
          <ul className="flex flex-wrap gap-x-8 gap-y-2 py-4 text-small text-ink-500">
            {points.map((t) => <li key={t} className="flex items-center gap-2"><Check />{t}</li>)}
          </ul>
        </Container>
      </div>
    )}
  </>
);

/* Text on one side, a real screen (or `aside`) on the other; `flip` swaps
   them so a run of rows zig-zags. */
export const FeatureRow = ({ id, tag, eyebrow, title, body, points, src, alt, aside, flip = false, children }) => (
  <div id={id} className="grid scroll-mt-32 items-center gap-8 lg:grid-cols-12 lg:gap-12">
    <Reveal className={`lg:col-span-5 ${flip ? 'lg:order-2' : ''}`}>
      {tag && <Tag kind={tag} />}
      {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
      <h3 className="mt-3 text-h3 font-semibold text-ink-900">{title}</h3>
      {body && <p className="mt-3 text-lead text-ink-500">{body}</p>}
      {points && (
        <ul className="mt-5 space-y-2.5">
          {points.map((p) => <li key={p} className="flex gap-3 text-body text-ink-700"><Check />{p}</li>)}
        </ul>
      )}
      {children}
    </Reveal>
    <Reveal index={1} className={`lg:col-span-7 ${flip ? 'lg:order-1' : ''}`}>
      {aside ?? <PageShot src={src} alt={alt} />}
    </Reveal>
  </div>
);

/* Boxes and lines for the small "this goes into that" diagrams. */
export const Node = ({ title, body, strong = false }) => (
  <div className={`rounded-(--radius-card) border px-5 py-4 ${strong ? 'border-brand-500 bg-brand-500 shadow-md' : 'border-line bg-surface'}`}>
    <p className={`text-body font-semibold ${strong ? 'text-white' : 'text-ink-900'}`}>{title}</p>
    {body && <p className={`mt-1 text-small ${strong ? 'text-white/85' : 'text-ink-500'}`}>{body}</p>}
  </div>
);

export const Connector = () => (
  <div aria-hidden="true" className="flex items-center justify-center py-2 lg:px-2 lg:py-0">
    <span className="draw block h-8 w-px bg-brand-500/40 lg:h-px lg:w-10" />
  </div>
);

/* The closing call every public page ends on: a brand card that sits over the top of the footer
   (index.css gives the footer room for it when main ends with .final-cta). */
export const FinalCta = ({ title, lead, secondary = { to: '/contact', label: 'Talk to us' }, primary = { to: '/signup' } }) => (
  <section className="final-cta relative z-10 pt-8 sm:pt-12">
    <Container>
      <Reveal className="cta-band relative -mb-24 overflow-hidden rounded-[2rem] px-6 py-14 text-center shadow-lg sm:-mb-28 sm:px-12 sm:py-16">
        <div aria-hidden="true" className="final-cta-glow pointer-events-none absolute inset-0" />
        <h2 className="relative mx-auto max-w-2xl text-h2 font-semibold text-white">{title}</h2>
        {lead && <p className="relative mx-auto mt-4 max-w-xl text-lead text-white/80">{lead}</p>}
        <div className="relative mt-8 flex flex-wrap justify-center gap-3">
          <Button {...primary} size="lg" variant="secondary" className="border-transparent">Start free trial</Button>
          {secondary && <Button to={secondary.to} size="lg" variant="ghost" className="text-white ring-1 ring-white/40 hover:bg-white/10 hover:text-white">{secondary.label}</Button>}
        </div>
      </Reveal>
    </Container>
  </section>
);

/*
 * A grid of small titled cells (hardware lists, "also included", plan
 * extras). `big: true` on one or two items calls them out as their own row
 * above the uniform grid of the rest — a hierarchy signal for the genuinely
 * bigger news on a list, not decoration applied evenly. Most call sites pass
 * none, and get the plain even grid they always had.
 *
 * Featured items are a separate row rather than wider cells mixed into the
 * same grid: two different cell spans in one CSS grid leaves an uneven,
 * gap-ridden last row the moment the item count doesn't divide evenly by the
 * column count (it did, for most of these lists) — a separate row sidesteps
 * that arithmetic for every list length, not just the ones that happen to work out.
 */
export const CellGrid = ({ items, cols = 'sm:grid-cols-2 lg:grid-cols-4' }) => {
  const featured = items.filter((i) => i.big);
  const rest = items.filter((i) => !i.big);
  return (
    <div className={featured.length ? 'space-y-3' : ''}>
      {featured.length > 0 && (
        <div className={`grid gap-3 ${featured.length > 1 ? 'sm:grid-cols-2' : ''}`}>
          {featured.map(({ title, body, soon }, i) => (
            <Reveal as="div" key={title} index={i} className="lift rounded-(--radius-card) border border-brand-100 bg-brand-50 p-6">
              <p className="flex flex-wrap items-center gap-2 text-title font-semibold text-ink-900">
                {title}
                {soon && <span className="rounded-full bg-surface-3 px-2 py-0.5 text-[11px] font-medium text-ink-500">Coming soon</span>}
              </p>
              {body && <p className="mt-1.5 text-body text-ink-500">{body}</p>}
            </Reveal>
          ))}
        </div>
      )}
      <ul className={`grid gap-3 ${cols}`}>
        {rest.map(({ title, body, soon }, i) => (
          <Reveal as="li" key={title} index={i % 4} className="lift rounded-(--radius-card) border border-line bg-surface p-5">
            <p className="flex flex-wrap items-center gap-2 text-body font-semibold text-ink-900">
              {title}
              {soon && <span className="rounded-full bg-surface-3 px-2 py-0.5 text-[11px] font-medium text-ink-500">Coming soon</span>}
            </p>
            {body && <p className="mt-1 text-small text-ink-500">{body}</p>}
          </Reveal>
        ))}
      </ul>
    </div>
  );
};
