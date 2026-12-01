/* Making and changing a loyalty card on the phone: the same three steps and the same request as the website (frontend LoyaltyProgrammes).
   Pure: the form, its checks and what is sent. The server checks everything again. */

export type Kind = 'STAMPS' | 'POINTS' | 'VISITS';
export const KINDS: { id: Kind; label: string; hint: string }[] = [
  { id: 'STAMPS', label: 'Stamp card', hint: 'One stamp for each bill. Collect enough stamps, get a reward.' },
  { id: 'POINTS', label: 'Points', hint: 'Points for every amount spent. Spend points on rewards.' },
  { id: 'VISITS', label: 'Visits', hint: 'Counts visits. Every Nth visit earns a reward.' }
];
export const SALE_KINDS = [['SERVICE', 'Services'], ['PRODUCT', 'Products'], ['PACKAGE', 'Packages'], ['MEMBERSHIP', 'Memberships']] as const;

export type Saved = {
  programme_id: number; name: string; kind: string; is_active: boolean; members?: number; join_url?: string; card: Record<string, string> | null;
  earn_points: number; per_amount_paise: string | number; min_txn_paise: string | number; redeem_points: number; redeem_value_paise: string | number; expiry_days: number | null;
  settings?: { auto_enrol?: boolean; bill_qr?: boolean; verify_phone?: boolean; max_redeem_pct?: number | null; earn_by_kind?: Record<string, number> | null } | null;
};
export type Tier = { name: string; min_points: string; multiplier: number };
export type Form = {
  name: string; kind: Kind; stamps: string; minBill: string; earn: string; per: string; redeemPoints: string; redeemValue: string; rewardName: string; rewardValue: string;
  expiry: string; maxPct: string; kinds: Record<string, string>; autoEnrol: boolean; billQr: boolean; verifyPhone: boolean;
};

const text = (v: unknown): string => (v === null || v === undefined ? '' : String(v));
const fromPaise = (v: string | number): string => String(Number(v) / 100);
export const paise = (r: string): number => Math.round(Number(r || 0) * 100);

/** An empty form for a new card, or the stored values of an old one (exactly as stored, so saving without changes changes nothing). */
export const formOf = (p?: Saved | null): Form => ({
  name: p?.name ?? '', kind: (p?.kind as Kind) ?? 'STAMPS', stamps: text(p?.redeem_points ?? 5), minBill: p ? fromPaise(p.min_txn_paise) : '0',
  earn: text(p?.earn_points ?? 1), per: p && Number(p.per_amount_paise) ? fromPaise(p.per_amount_paise) : '100',
  redeemPoints: p ? text(p.redeem_points) : '100', redeemValue: p ? fromPaise(p.redeem_value_paise) : '50', rewardName: '', rewardValue: p ? fromPaise(p.redeem_value_paise) : '',
  expiry: text(p?.expiry_days), maxPct: p ? text(p.settings?.max_redeem_pct) : '50',
  kinds: Object.fromEntries(SALE_KINDS.map(([k]) => [k, text(p?.settings?.earn_by_kind?.[k] ?? 100)])),
  autoEnrol: p ? p.settings?.auto_enrol === true : true, billQr: p ? p.settings?.bill_qr === true : true, verifyPhone: p?.settings?.verify_phone === true
});

/** One stamp for each bill (or visit), rather than points for the amount spent. */
export const perBill = (kind: string): boolean => kind !== 'POINTS' && kind !== 'SPEND';

const whole = (v: string, min: number, max: number): boolean => /^\d+$/.test(v.trim()) && Number(v) >= min && Number(v) <= max;
const amount = (v: string): boolean => /^\d*(\.\d{1,2})?$/.test(v.trim());

/** Why a step cannot be left yet, or ''. Step 0 is the name and type, step 1 the rules. */
export const stepProblem = (f: Form, step: number, salon: boolean): string => {
  if (step === 0) return f.name.trim() ? '' : 'Give the card a name';
  if (step !== 1) return '';
  if (perBill(f.kind)) {
    if (!whole(f.stamps, 1, 12)) return 'Choose from 1 to 12 stamps for one reward';
    if (!amount(f.rewardValue)) return 'Enter amounts in rupees, for example 50';
  } else {
    if (!whole(f.earn, 1, 100000) || !(Number(f.per) > 0) || !whole(f.redeemPoints, 1, 10000000)) return 'Fill in the points earned, the amount and the points to redeem';
    if (!amount(f.per) || !amount(f.redeemValue)) return 'Enter amounts in rupees, for example 50';
    if (f.maxPct.trim() && !whole(f.maxPct, 1, 100)) return 'The share of a bill must be from 1 to 100';
    if (salon && SALE_KINDS.some(([k]) => !whole(f.kinds[k] ?? '', 0, 1000))) return 'Each kind of sale must be from 0 to 1000';
  }
  if (!amount(f.minBill)) return 'Enter amounts in rupees, for example 50';
  return f.expiry.trim() && !whole(f.expiry, 1, 3650) ? 'Points can expire after 1 to 3650 days' : '';
};

export const programmeBody = (f: Form, salon: boolean) => ({
  name: f.name.trim(), kind: f.kind, auto_enrol: f.autoEnrol, bill_qr: f.billQr, verify_phone: f.billQr && f.verifyPhone, min_txn_paise: paise(f.minBill), expiry_days: Number(f.expiry) > 0 ? Number(f.expiry) : null,
  ...(perBill(f.kind)
    ? { earn_points: 1, redeem_points: Number(f.stamps), min_redeem_points: Number(f.stamps), redeem_value_paise: paise(f.rewardValue) }
    : {
      earn_points: Number(f.earn), per_amount_paise: paise(f.per), redeem_points: Number(f.redeemPoints), redeem_value_paise: paise(f.redeemValue), min_redeem_points: Number(f.redeemPoints),
      max_redeem_pct: Number(f.maxPct) > 0 ? Number(f.maxPct) : null, ...(salon ? { earn_by_kind: Object.fromEntries(SALE_KINDS.map(([k]) => [k, Number(f.kinds[k])])) } : {})
    })
});

export const SPEEDS = [1, 1.25, 1.5, 2, 3];
export const STARTER_TIERS: Tier[] = [{ name: 'Silver', min_points: '0', multiplier: 1 }, { name: 'Gold', min_points: '500', multiplier: 1.5 }, { name: 'Platinum', min_points: '2000', multiplier: 2 }];
export const tiersBody = (tiers: Tier[]) => ({ tiers: tiers.map((x) => ({ name: x.name.trim(), min_points: Number(x.min_points), multiplier: x.multiplier })) });
export const nextTier = (tiers: Tier[]): Tier => ({ name: '', min_points: String(tiers.length ? Number(tiers[tiers.length - 1].min_points || 0) + 500 : 0), multiplier: 1 });

export const rewardProblem = (name: string, cost: string, worth: string): string =>
  !name.trim() ? 'Give the reward a name' : !whole(cost, 1, 10000000) ? 'Enter what the reward costs, as a whole number' : !amount(worth) ? 'Enter amounts in rupees, for example 50' : '';
export const unitOf = (kind: string): string => (kind === 'VISITS' ? 'visits' : kind === 'STAMPS' ? 'stamps' : 'points');

export const SETUP_TEXTS = [
  ...KINDS.flatMap((k) => [k.label, k.hint]), ...SALE_KINDS.map(([, label]) => label),
  'Loyalty cards', 'Make cards, rewards and the join QR', 'You do not have access to loyalty cards.', 'No cards yet. Make your first one in three steps.', 'Make a card', 'Edit card', 'Make the card',
  'Step {n} of 3', 'Name of the card', 'Coffee card', 'Next', 'Previous step', 'Give the card a name', 'Choose from 1 to 12 stamps for one reward', 'Enter amounts in rupees, for example 50',
  'Fill in the points earned, the amount and the points to redeem', 'The share of a bill must be from 1 to 100', 'Each kind of sale must be from 0 to 1000', 'Points can expire after 1 to 3650 days',
  'Visits for one reward', 'Stamps for one reward', 'A customer collects this many, then claims the reward.', 'Smallest bill that counts (₹)', 'Leave 0 for every bill.',
  'What is the reward?', 'For example, a free coffee. You can add more later.', 'Free coffee', 'Worth (₹)', 'Points earned', 'For every (₹)', 'Points to redeem',
  'Most of a bill points can pay for (%)', 'Leave empty for no limit.', 'Earning on each kind of sale (% of the rate above)', '100 earns the normal rate, 0 earns nothing. Gift cards never earn.',
  'Points expire after (days)', 'Leave empty to never expire. Points a customer earned and has not used for this long are taken off, oldest first.',
  'Join every customer billed with a mobile number automatically', 'Print a QR on the bill so customers scan it for their stamp', 'Customers scan it after paying, type their mobile number once, and join and get the stamp. It works for 24 hours, once per bill.',
  'Check the mobile number with a WhatsApp code', 'A customer types a code sent to their WhatsApp the first time only. It proves the number is theirs, so offers can be sent to it.',
  'Tiers (optional)', 'Members move up as they earn more, and a higher tier earns points faster. Spending points never moves anyone down.', 'Tier name', 'From points', 'Earns', 'Remove tier', 'Add a tier', 'Use Silver, Gold and Platinum',
  'Rewards', 'No rewards yet. Add the first one below.', 'Reward name', 'Costs (stamps)', 'Costs (visits)', 'Costs (points)', 'Add reward', 'Reward added', 'Give the reward a name', 'Enter what the reward costs, as a whole number',
  '{n} stamps', '{n} visits', '{n} points', 'Switch off', 'Switch on', 'On', 'Off', '{n} members', 'Edit', 'Colours and icon', 'Share QR', 'Hide QR',
  'Switch this card off?', 'Customers stop earning on it until it is switched on again. Their balances are kept.',
  'Customers scan this QR to join. Print it for the counter or a table.', 'Send the join link', 'The card was made, but the rest was not saved. Fix it and tap the button again.',
  'Outlet locations', "Stand at the outlet and tap the button. Members who saved the card in Google Wallet can then be reminded when they are nearby.", "Use this phone's location", 'Location saved', 'Not set', 'Location set', 'Clear location',
  'Allow location access for FlowXP in the phone settings and try again.', 'Could not read the location. Try again outside or near a window.'
];
