/*
 * Countries for the phone number field: the flag, the name and the dial code. India comes first and is the default; the rest follow by name.
 * A number is kept as the person types it for India (ten digits, as before), and as "+<dial> <number>" for any other country, so a
 * WhatsApp message knows where to go. No React and no phone modules here, so it can be tested.
 */
export type Country = { iso: string; name: string; dial: string };

const LIST: Country[] = [
  { iso: 'AU', name: 'Australia', dial: '61' }, { iso: 'BH', name: 'Bahrain', dial: '973' }, { iso: 'BD', name: 'Bangladesh', dial: '880' },
  { iso: 'CA', name: 'Canada', dial: '1' }, { iso: 'CN', name: 'China', dial: '86' }, { iso: 'EG', name: 'Egypt', dial: '20' },
  { iso: 'FR', name: 'France', dial: '33' }, { iso: 'DE', name: 'Germany', dial: '49' }, { iso: 'HK', name: 'Hong Kong', dial: '852' },
  { iso: 'ID', name: 'Indonesia', dial: '62' }, { iso: 'IE', name: 'Ireland', dial: '353' }, { iso: 'IT', name: 'Italy', dial: '39' },
  { iso: 'JP', name: 'Japan', dial: '81' }, { iso: 'KE', name: 'Kenya', dial: '254' }, { iso: 'KW', name: 'Kuwait', dial: '965' },
  { iso: 'MY', name: 'Malaysia', dial: '60' }, { iso: 'MV', name: 'Maldives', dial: '960' }, { iso: 'MU', name: 'Mauritius', dial: '230' },
  { iso: 'NP', name: 'Nepal', dial: '977' }, { iso: 'NL', name: 'Netherlands', dial: '31' }, { iso: 'NZ', name: 'New Zealand', dial: '64' },
  { iso: 'NG', name: 'Nigeria', dial: '234' }, { iso: 'OM', name: 'Oman', dial: '968' }, { iso: 'PK', name: 'Pakistan', dial: '92' },
  { iso: 'PH', name: 'Philippines', dial: '63' }, { iso: 'QA', name: 'Qatar', dial: '974' }, { iso: 'SA', name: 'Saudi Arabia', dial: '966' },
  { iso: 'SG', name: 'Singapore', dial: '65' }, { iso: 'ZA', name: 'South Africa', dial: '27' }, { iso: 'KR', name: 'South Korea', dial: '82' },
  { iso: 'ES', name: 'Spain', dial: '34' }, { iso: 'LK', name: 'Sri Lanka', dial: '94' }, { iso: 'CH', name: 'Switzerland', dial: '41' },
  { iso: 'TH', name: 'Thailand', dial: '66' }, { iso: 'TR', name: 'Turkey', dial: '90' }, { iso: 'AE', name: 'United Arab Emirates', dial: '971' },
  { iso: 'GB', name: 'United Kingdom', dial: '44' }, { iso: 'US', name: 'United States', dial: '1' }
];

export const INDIA: Country = { iso: 'IN', name: 'India', dial: '91' };
export const COUNTRIES: Country[] = [INDIA, ...LIST];

/** A country's flag, from its two letters (the phone draws it). */
export const flagOf = (iso: string): string => [...iso.toUpperCase()].map((c) => String.fromCodePoint(0x1f1e6 + c.charCodeAt(0) - 65)).join('');

/** Who a typed number belongs to: "+971 501234567" is the UAE with 501234567; anything without a plus is India, as it always was. */
export const splitPhone = (value: string | null | undefined): { country: Country; national: string } => {
  const raw = String(value ?? '').trim();
  if (!raw.startsWith('+')) return { country: INDIA, national: raw };
  const digits = raw.replace(/\D/g, '');
  // the longest dial code that fits, so +1 and +1xxx are not confused; ties (the US and Canada share +1) take the first listed
  const hit = COUNTRIES.filter((c) => digits.startsWith(c.dial)).sort((a, b) => b.dial.length - a.dial.length)[0];
  if (!hit) return { country: INDIA, national: raw };
  return { country: hit, national: digits.slice(hit.dial.length) };
};

/** What is kept: India as typed (unchanged for every existing number), others with their country code in front. */
export const joinPhone = (country: Country, national: string): string => {
  const clean = national.replace(/[^\d\s-]/g, '');
  if (country.iso === 'IN') return clean;
  return clean.replace(/\D/g, '') ? `+${country.dial} ${clean.trim()}` : '';
};

/** The countries matching what was typed in the picker (name, two letters or dial code). */
export const findCountries = (q: string): Country[] => {
  const x = q.trim().toLowerCase().replace(/^\+/, '');
  if (!x) return COUNTRIES;
  return COUNTRIES.filter((c) => c.name.toLowerCase().includes(x) || c.iso.toLowerCase() === x || c.dial.startsWith(x));
};
