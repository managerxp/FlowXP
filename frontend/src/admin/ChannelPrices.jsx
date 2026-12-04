import { Field, Input } from '../components/ui.jsx';

/*
 * The two prices besides the website's, and the Google Play product each is sold under. Shared by the plan card and the add-on card.
 * `values` is { bundle, mobile, playBundle, playMobile } (rupees and ids as typed); `web` is the website yearly price, for the
 * "more than the website" line under each price. 0 = not set, shown as "on request".
 */
const diff = (price, web) => {
  const p = Number(price); const w = Number(web);
  if (!p) return 'Not set: shown as "on request"';
  if (!w) return '';
  const d = p - w;
  return d === 0 ? 'Same as the website' : `${d > 0 ? '₹' + d.toLocaleString('en-IN') + ' more' : '₹' + Math.abs(d).toLocaleString('en-IN') + ' less'} than the website`;
};

export default function ChannelPrices({ id, values, web, onChange }) {
  const set = (key) => (e) => onChange({ ...values, [key]: e.target.value });
  return (
    <div className="mt-4 rounded-lg border border-line p-3">
      <p className="text-sm font-medium text-ink-900">Other channels, yearly</p>
      <div className="mt-2 grid grid-cols-2 gap-3">
        <Field id={`${id}-bundle`} label="Website + phone app (₹)" hint={diff(values.bundle, web)}>
          <Input id={`${id}-bundle`} type="number" min="0" step="1" value={values.bundle} onChange={set('bundle')} />
        </Field>
        <Field id={`${id}-mobile`} label="Phone app only (₹)" hint={diff(values.mobile, web)}>
          <Input id={`${id}-mobile`} type="number" min="0" step="1" value={values.mobile} onChange={set('mobile')} />
        </Field>
        <Field id={`${id}-pb`} label="Google Play product (bundle)" hint="Blank until it exists in Play Console">
          <Input id={`${id}-pb`} value={values.playBundle} onChange={set('playBundle')} placeholder="flowxp_starter_bundle" />
        </Field>
        <Field id={`${id}-pm`} label="Google Play product (phone only)" hint="Blank until it exists in Play Console">
          <Input id={`${id}-pm`} value={values.playMobile} onChange={set('playMobile')} placeholder="flowxp_starter_phone" />
        </Field>
      </div>
    </div>
  );
}

export const channelValues = (row) => ({ bundle: row.price_bundle_yearly ?? 0, mobile: row.price_mobile_yearly ?? 0, playBundle: row.play_product_bundle ?? '', playMobile: row.play_product_mobile ?? '' });
export const channelBody = (v) => ({ price_bundle_yearly: Number(v.bundle) || 0, price_mobile_yearly: Number(v.mobile) || 0, play_product_bundle: v.playBundle.trim(), play_product_mobile: v.playMobile.trim() });
