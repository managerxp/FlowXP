/*
 * What comes off a whole bill at the till, as on the website: a discount typed in rupees, a coupon code and a reward the customer was already
 * given at the member desk. The server takes them off in this order: discount, coupon, loyalty points, reward. The server has the last word
 * on every amount (and asks for a manager's PIN when a discount is over the business's limit).
 */

/** What is typed on the bill. Kept with the till's bill, so a held bill carries it. */
export type Cuts = { discount: string; coupon: string };
export const noCuts = (): Cuts => ({ discount: '', coupon: '' });

/** A reward given at the member desk and not yet used on a bill (GET /loyalty/customers/:id/claims). */
export type Claim = { redemption_id: number; name: string; value_paise: string | number };

export const discountPaiseOf = (text: string): number => (/^\d+(\.\d{1,2})?$/.test(text.trim()) ? Math.round(Number(text.trim()) * 100) : 0);

export const discountProblem = (text: string, billPaise: number): string => {
  if (!text.trim()) return '';
  if (!/^\d+(\.\d{1,2})?$/.test(text.trim())) return 'Enter the discount in rupees, for example 50';
  return discountPaiseOf(text) > billPaise ? 'The discount cannot be more than the bill' : '';
};

/** A reward takes its value off what is left, never more. */
export const claimOffPaise = (claim: Claim | null | undefined, leftPaise: number): number => (claim ? Math.max(0, Math.min(Number(claim.value_paise), leftPaise)) : 0);

/** What goes to the server with the bill. */
export type CutsBody = { discount?: number; coupon_code?: string; reward_claim_id?: number; approval?: { pin: string } };
export const cutsBody = ({ discountPaise = 0, coupon = '', claimId = null, pin = '' }: { discountPaise?: number; coupon?: string; claimId?: number | null; pin?: string }): CutsBody => ({
  ...(discountPaise > 0 ? { discount: discountPaise / 100 } : {}),
  ...(coupon ? { coupon_code: coupon } : {}),
  ...(claimId ? { reward_claim_id: claimId } : {}),
  ...(pin ? { approval: { pin } } : {})
});

/** These are checked by the server, so such a bill is not kept on the phone to send later. */
export const needsOnline = (body: CutsBody): boolean => Boolean(body.discount || body.coupon_code || body.reward_claim_id);

/**
 * The server remembers a refusal under the bill's retry key, so the next try (a PIN added, a coupon removed) needs a new key.
 * Nothing was billed when it refused. "Already being processed" and "key already used" are not refusals of the bill: keep the key.
 */
export const wasRefused = (status: number, message: string): boolean => status >= 400 && status < 500 && status !== 422 && !/being processed/i.test(message);

export const BILL_CUT_TEXTS = [
  'Coupon, reward or discount', 'Coupon code', 'Apply', 'Remove coupon', 'Discount on the whole bill (₹)', 'Enter the discount in rupees, for example 50',
  'The discount cannot be more than the bill', 'Rewards given to this customer', 'Discount', 'Coupon', 'Reward', "Manager's PIN",
  'A coupon, reward or discount needs the internet. Remove it to make the bill offline.', 'Checking the coupon…',
  'Type the PIN, then tap the button below again.'
];
