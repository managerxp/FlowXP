import { COUNTRIES, flagOf, joinPhone, splitPhone } from '../lib/countries.js';
import { Input, Select } from './ui.jsx';

/* A mobile number with its country: pick the country (India first, +91), then type the number. India is kept as typed, any other
   country as "+<code> <number>", so WhatsApp reaches the right country. A drop-in for <Input type="tel">: onChange gets an event-like
   { target: { value } }, so it works with the same `set('phone')` handlers. */
export default function PhoneInput({ id, value, onChange, required, autoComplete = 'tel', ...rest }) {
  const { country, national } = splitPhone(value);
  const emit = (v) => onChange?.({ target: { value: v } });
  return (
    <div className="flex gap-2">
      <Select id={`${id}-country`} aria-label="Country code" value={country.iso} onChange={(e) => emit(joinPhone(COUNTRIES.find((c) => c.iso === e.target.value) || country, national))} className="!w-32 shrink-0">
        {COUNTRIES.map((c) => <option key={c.iso} value={c.iso}>{`${flagOf(c.iso)} ${c.name} +${c.dial}`}</option>)}
      </Select>
      <Input id={id} type="tel" inputMode="tel" value={national} onChange={(e) => emit(joinPhone(country, e.target.value))} required={required} autoComplete={autoComplete} {...rest} />
    </div>
  );
}
