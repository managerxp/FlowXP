/*
 * /industries — the hub. The built industries, each with its own page
 * (see industries/data.js and industries/IndustryDetail.jsx), and the trades
 * the core product already serves well.
 */
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { Section } from '../components/ui.jsx';
import Reveal from '../components/Reveal.jsx';
import { CellGrid, FinalCta, PageHero, PageShot } from './parts.jsx';
import { CORE, READY } from './industries/data.js';

const WORDS = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen'];
const count = WORDS[READY.length] || String(READY.length);

/* One card per built trade: the real screen, the name, one line, all the same size so twelve read as a set. */
const IndustryCard = ({ slug, label, blurb, hero, i }) => (
  <Reveal as="li" index={i % 4}>
    <Link to={`/industries/${slug}`} className="group flex h-full flex-col bg-surface transition-colors duration-(--duration-fast) hover:bg-surface-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500">
      <div className="m-3 mb-0 overflow-hidden rounded-lg border border-line bg-brand-50">
        <img src={hero.src} alt="" width={1200} height={750} loading="lazy" decoding="async" className="block aspect-[16/10] w-full object-cover object-top transition-transform duration-500 group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100" />
      </div>
      <div className="flex flex-1 flex-col px-5 pb-5 pt-4">
        <p className="text-title font-semibold text-ink-900">{label}</p>
        <p className="mt-1 text-small text-ink-500">{blurb}</p>
        <span className="mt-auto inline-flex items-center gap-1.5 pt-3 text-small font-medium text-brand-600">
          See every feature
          <ArrowRight aria-hidden="true" strokeWidth={2} className="h-4 w-4 transition-transform duration-(--duration-normal) group-hover:translate-x-1 motion-reduce:transition-none" />
        </span>
      </div>
    </Link>
  </Reveal>
);

const IndustriesPage = () => (
  <>
    <PageHero
      title="One system, set up for how you sell."
      lead="Choose your trade when you sign up, and FlowXP switches on the tools it needs."
      points={['Choose your kind of business when you sign up', 'Run different kinds of businesses under one login', 'The same billing, stock and GST underneath']}
      visual={<PageShot src="/product/kitchen-main.webp" eager alt="FlowXP kitchen display with open orders by table, the dishes and minutes since sent." />}
    />

    <Section title={`${count} kinds of business, built in detail.`} lead="Each has its own screens, tuned for how that trade actually runs. Open one to see every feature, with the real screens.">
      <ul className="grid gap-px overflow-hidden rounded-(--radius-panel) border border-line bg-line sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {READY.map((k, i) => <IndustryCard key={k.slug} slug={k.slug} label={k.label} blurb={k.blurb} hero={k.hero} i={i} />)}
      </ul>
    </Section>

    <Section className="border-t border-line bg-surface" title="If you sell things or services, it fits." lead="These run on the same core billing, stock and GST, with nothing extra needed.">
      <CellGrid items={CORE} />
    </Section>

    <FinalCta title="Not sure it fits your business?" lead="Tell us how you sell today. We will tell you honestly what works in FlowXP now and what is coming." />
  </>
);

export default IndustriesPage;
