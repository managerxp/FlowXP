/* Selling or renewing a gym membership from the phone. The server does the billing, dates and rules; this builds the body and words the answer. */
import type { Plan } from './gymSetup.ts';

export type MembershipView = { membership_id: number; plan_id?: number; plan_name: string; start_date: string; end_date: string; state: string; payment: string; days_left: number | null };
export type MemberFull = { member_id: number; member_code: string; name: string; phone: string | null; status: string; memberships: MembershipView[] };
export type PayChoice = 'FULL' | 'LATER';
export const METHODS: [string, string][] = [['CASH', 'Cash'], ['UPI', 'UPI'], ['CARD', 'Card']];

/** The one to renew: the running or latest membership that is not cancelled. */
export const current = (m: Pick<MemberFull, 'memberships'>): MembershipView | null => m.memberships.find((x) => x.state !== 'CANCELLED' && x.state !== 'TRANSFERRED') ?? null;
export const sellBody = (plan: Plan, pay: PayChoice, method: string) => ({ plan_id: plan.plan_id, ...(pay === 'FULL' ? { payment: { method, amount: 'FULL' } } : {}) });
export const sellPath = (memberId: number, renewing: MembershipView | null): string => (renewing ? `/gym/memberships/${renewing.membership_id}/renew` : `/gym/members/${memberId}/memberships`);
