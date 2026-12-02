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

export const Shot = ({ src, alt, size = MAIN, eager = false, className = '', style }) => (
  <figure style={style} className={`overflow-hidden rounded-(--radius-card) border border-line bg-surface shadow-lg ${className}`}>
    <div aria-hidden="true" className="flex h-7 items-center gap-1.5 border-b border-line bg-surface-2 px-3">
      <span className="h-2 w-2 rounded-full bg-[#ff5f57]" />
      <span className="h-2 w-2 rounded-full bg-[#febc2e]" />
      <span className="h-2 w-2 rounded-full bg-[#28c840]" />
    </div>
    <img src={src} alt={alt} width={size.width} height={size.height}
         loading={eager ? 'eager' : 'lazy'} decoding="async" className="block h-auto w-full" />
  </figure>
);

/* A phone screen (1170×2532, the page as it fills a phone), in a rounded device edge. Used where the screen only
   exists on a phone: the field salesperson’s beat, the guest’s QR menu, a salon’s online booking page. */
export const PhoneShot = ({ src, alt, className = '' }) => (
  <figure className={`mx-auto w-full max-w-[14rem] overflow-hidden rounded-[1.75rem] border-[5px] border-ink-900 bg-surface shadow-lg ${className}`}>
    <img src={src} alt={alt} width={1170} height={2532} loading="lazy" decoding="async" className="block h-auto w-full" />
  </figure>
);

/* The product on a laptop: a thin dark bezel with a camera, the real screen, and the aluminium base with its thumb notch. */
export const Laptop = ({ src, alt, size = FULL, eager = false, className = '' }) => (
  <figure className={`mx-auto w-full ${className}`}>
    <div className="rounded-t-[1.1rem] bg-[#0b0d12] p-[2.2%] pb-[1.6%] shadow-[0_0_0_1px_rgb(255,255,255,0.08)_inset,0_30px_60px_-30px_rgb(1,21,49,0.45)]">
      <div aria-hidden="true" className="mx-auto mb-[1.2%] h-1.5 w-1.5 rounded-full bg-[#1b2233] ring-1 ring-white/10" />
      <img src={src} alt={alt} width={size.width} height={size.height} loading={eager ? 'eager' : 'lazy'} decoding="async" className="block h-auto w-full rounded-[3px] bg-white" />
    </div>
    <div aria-hidden="true" className="relative mx-auto h-3.5 w-[112%] -translate-x-[5.35%] rounded-b-[1.2rem] bg-linear-to-b from-[#d9dde4] via-[#c4c9d2] to-[#a9aeb8] shadow-[0_18px_30px_-12px_rgb(1,21,49,0.35)]">
      <span className="absolute left-1/2 top-0 h-1.5 w-[16%] -translate-x-1/2 rounded-b-lg bg-[#9aa0ab]" />
    </div>
  </figure>
);

/* A phone with a punch-hole camera, for the app's screen or a WhatsApp chat (children). Give it a fixed width from outside. */
export const PhoneFrame = ({ src, alt, children, className = '' }) => (
  <figure className={`relative mx-auto aspect-[9/19] w-full rounded-[1.6rem] bg-[#0b0d12] p-[3.2%] sm:rounded-[2.6rem] shadow-[0_0_0_1.5px_#2a2f3a_inset,0_34px_60px_-28px_rgb(1,21,49,0.55)] ${className}`}>
    <div className="relative h-full w-full overflow-hidden rounded-[1.25rem] bg-white sm:rounded-[2.1rem]">
      {src ? <img src={src} alt={alt} loading="lazy" decoding="async" className="block h-full w-full object-cover object-top" /> : children}
      <span aria-hidden="true" className="absolute left-1/2 top-[1.6%] z-10 h-[2.6%] w-[5.5%] -translate-x-1/2 rounded-full bg-[#0b0d12]" />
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
    <section className={`overflow-hidden ${points ? '' : 'border-b border-line'}`}>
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
            <div className="rounded-(--radius-panel) bg-brand-50 p-3 sm:p-6">{visual}</div>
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
  <div id={id} className="grid scroll-mt-24 items-center gap-10 lg:grid-cols-12 lg:gap-14">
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
      {aside ?? <Shot src={src} alt={alt} />}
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
      <Reveal className="relative -mb-24 overflow-hidden rounded-[2rem] bg-brand-500 px-6 py-14 text-center shadow-lg sm:-mb-28 sm:px-12 sm:py-16">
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
