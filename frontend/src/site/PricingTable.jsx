/*
 * Plans, read from the API rather than written here.
 *
 * The brief is explicit that final prices are not confirmed, so the seeded
 * rows carry zero. A zero renders as "Pricing on request", not as "₹0" — a
 * public page that advertises a free Enterprise plan is a worse problem than
 * a public page that has not announced a price yet.
 */
import { useEffect, useState } from 'react';
import { api, formatMoney } from '../lib/api.js';
import { Button, Card } from '../components/ui.jsx';

const Price = ({ plan, cycle, bundle }) => {
  // the website-plus-phone price exists for the yearly plan only; a plan with none set falls back to the website price
  const paise = cycle === 'YEARLY' ? (bundle && Number(plan.price_bundle_yearly_paise)) || plan.price_yearly_paise : plan.price_monthly_paise;

  if (!Number(paise)) {
    return <p className="text-lg font-semibold text-ink-700">Pricing on request</p>;
  }

  return (
    <p className="flex items-baseline gap-1.5">
      <span className="text-4xl font-semibold tracking-tight text-ink-900">
        {formatMoney(paise)}
      </span>
      <span className="text-sm text-ink-400">/{cycle === 'YEARLY' ? 'year' : 'month'}</span>
    </p>
  );
};

const PricingTable = () => {
  const [plans, setPlans] = useState([]);
  const [cycle, setCycle] = useState('YEARLY');
  const [withPhone, setWithPhone] = useState(false);   // the website alone, or the website plus the phone app (dearer)
  const [state, setState] = useState('loading');

  useEffect(() => {
    api('/plans')
      .then((data) => { setPlans(data); setState('ready'); })
      .catch(() => setState('error'));
  }, []);

  if (state === 'loading') {
    return <p className="text-center text-sm text-ink-400">Loading plans…</p>;
  }

  if (state === 'error') {
    return (
      <div className="text-center">
        <p className="text-sm text-ink-500">
          We could not load pricing just now. The 7-day trial is free either way.
        </p>
        <Button to="/signup" className="mt-5">Start free trial</Button>
      </div>
    );
  }

  /* How many months a year of paying yearly saves, from the plans themselves (not a promise written here). */
  const priced = plans.find((p) => Number(p.price_monthly_paise) && Number(p.price_yearly_paise));
  const saved = priced ? Math.round(12 - Number(priced.price_yearly_paise) / Number(priced.price_monthly_paise)) : 0;

  const hasBundle = plans.some((p) => Number(p.price_bundle_yearly_paise) > Number(p.price_yearly_paise));
  const bundle = withPhone && hasBundle && cycle === 'YEARLY';

  return (
    <>
      {priced && (
        <div className="mb-10 flex flex-wrap items-center justify-center gap-3">
          <div role="radiogroup" aria-label="Billing period" className="inline-flex rounded-full border border-line bg-surface p-1">
            {[['MONTHLY', 'Monthly'], ['YEARLY', saved > 0 ? `Yearly, ${saved} month${saved > 1 ? 's' : ''} free` : 'Yearly']].map(([value, label]) => (
              <button key={value} type="button" role="radio" aria-checked={cycle === value} onClick={() => setCycle(value)}
                      className={`min-h-10 rounded-full px-4 text-small font-medium transition-colors duration-(--duration-fast) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 ${cycle === value ? 'bg-ink-900 text-white' : 'text-ink-700 hover:text-ink-900'}`}>
                {label}
              </button>
            ))}
          </div>
          {hasBundle && cycle === 'YEARLY' && (
            <div role="radiogroup" aria-label="What is included" className="inline-flex rounded-full border border-line bg-surface p-1">
              {[[false, 'Website'], [true, 'Website and phone app']].map(([value, label]) => (
                <button key={label} type="button" role="radio" aria-checked={withPhone === value} onClick={() => setWithPhone(value)}
                        className={`min-h-10 rounded-full px-4 text-small font-medium transition-colors duration-(--duration-fast) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 ${withPhone === value ? 'bg-ink-900 text-white' : 'text-ink-700 hover:text-ink-900'}`}>
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        {plans.map((plan, index) => {
          /* The second plan is the recommended one. Highlighted by position
             rather than by a database flag until there is a reason to make it
             configurable. */
          const featured = index === 1;
          return (
            <Card
              key={plan.plan_code}
              data-price-card
              className={`lift relative ${featured ? 'plan-featured border-brand-500 ring-1 ring-brand-500' : ''}`}
            >
              {featured && (
                <span className="absolute -top-2.5 left-6 rounded-full bg-brand-500 px-2.5 py-0.5 text-caption font-semibold text-white">
                  Most popular
                </span>
              )}

              <h3 className="text-base font-semibold text-ink-900">
                {plan.name}
              </h3>
              <p className="mt-2 min-h-10 text-sm text-ink-500">{plan.description}</p>

              <div className="mt-5"><Price plan={plan} cycle={cycle} bundle={bundle} /></div>

              <ul className="mt-6 space-y-2.5">
                {(plan.features || []).map((feature) => (
                  <li key={feature} className="flex gap-2.5 text-sm text-ink-700">
                    <span aria-hidden="true" className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" />
                    {feature}
                  </li>
                ))}
              </ul>

              <Button
                to="/signup"
                variant={featured ? 'primary' : 'secondary'}
                className="mt-7 w-full"
              >
                Start the 7-day trial
              </Button>
            </Card>
          );
        })}
      </div>

      <p className="mt-8 text-center text-xs text-ink-400">
        Every plan starts with the same 7-day free trial.
      </p>
    </>
  );
};

export default PricingTable;
