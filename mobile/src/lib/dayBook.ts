/* Day Book, End of Day, Profit & Loss, Cash and bank, Recycle bin: the shapes the server answers with and the small rules the screens share.
   Money in these answers is rupees. */

export type DayClose = { close_id: number; closed_at: string; expected: number; counted: number; difference: number; net_sales: number; bills: number; closed_by: string | null };
export type DayEndSettings = { reminder_on: boolean; reminder_time: string; day_ends_at: number; playful?: boolean };
export type SavedDay = { date: string; bills: number; counted: boolean; net_sales: number; cash_sales: number; cash_other_in: number; cash_out: number; pay_later: number; methods: { method: string; bills: number; amount: number }[] };
export type Day = {
  settings?: DayEndSettings; can_set?: boolean; overdue_since?: string | null; days?: SavedDay[];
  today: string; last_closed_at: string | null; net_sales: number; bills: number; items: number;
  opening: number; cash_sales: number; cash_other_in: number; cash_out: number; expected: number;
  methods: { method: string; bills: number; amount: number }[]; pay_later: { bills: number; amount: number }; dues_open: number; history: DayClose[];
};

/** Closing times to pick from, every half hour from 6 pm to 3 am. */
export const REMINDER_TIMES: string[] = Array.from({ length: 19 }, (_, i) => { const m = (18 * 60 + i * 30) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; });
export const DAY_END_HOURS = [0, 1, 2, 3, 4, 5, 6];
/** '22:30' -> '10:30 pm'. */
export const clockText = (hhmm: string): string => { const [h, m] = hhmm.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`; };

export const NOTES = [500, 200, 100, 50, 20, 10] as const;
/** The cash counted note by note, plus loose coins and torn or odd money typed as one figure. */
export const countNotes = (notes: Record<number, string>, coins: string): number => NOTES.reduce((sum, n) => sum + n * (Math.floor(Number(notes[n]) || 0)), 0) + (Number(coins) || 0);
/** Counted against expected, to the paisa: 'match', or how much is extra or short. */
export const difference = (counted: number, expected: number): { kind: 'match' | 'extra' | 'short'; amount: number } => {
  const d = Math.round((counted - expected) * 100) / 100;
  return d === 0 ? { kind: 'match', amount: 0 } : { kind: d > 0 ? 'extra' : 'short', amount: Math.abs(d) };
};
export const CASH_IN_REASONS = ['Change added', 'Owner put money in', 'Other'];
export const CASH_OUT_REASONS = ['Owner took it', 'Other'];

export const METHOD_LABEL: Record<string, string> = { CASH: 'Cash', UPI: 'UPI', CARD: 'Card', BANK_TRANSFER: 'Bank', CHEQUE: 'Cheque', WALLET: 'Wallet', GIFT_CARD: 'Gift card', CREDIT: 'Pay later', OTHER: 'Other' };

export type Profit = {
  bills: number; uncosted_items?: number; uncosted_sales?: number; net_sales: number; cost_of_goods: number; gross_profit: number;
  total_expenses: number; total_other_income: number; discounts_at_payment: number; net_profit: number; net_margin_pct: number | null;
};

const pad = (n: number) => String(n).padStart(2, '0');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export type Month = { id: string; name: string; year: number; from: string; to: string };
/** This month and the ones before it, newest first, each with its first and last day. */
export const lastMonths = (now = new Date(), count = 6): Month[] => Array.from({ length: count }, (_, i) => {
  const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
  const y = d.getFullYear(); const m = d.getMonth() + 1;
  return { id: `${y}-${pad(m)}`, name: MONTHS[m - 1], year: y, from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${pad(new Date(y, m, 0).getDate())}` };
});

export type Account = { account_id: number; name: string; kind: 'CASH' | 'BANK' | 'LOAN'; balance: number; is_active: boolean };
export type Statement = { opening_balance: number; closing_balance: number; lines: { date: string; what: string; detail: string; in: number; out: number; balance: number }[] };
export type MoneyAction = 'in' | 'out' | 'move';
/** All the money the business holds: cash and bank. A loan is money owed, not held. */
export const moneyHeld = (accounts: Account[]): number => Math.round(accounts.filter((a) => a.kind !== 'LOAN').reduce((s, a) => s + a.balance, 0) * 100) / 100;
export const transferProblem = (action: MoneyAction, amount: string, to: number | null): string => (!(Number(amount) > 0) ? 'Enter the amount' : action === 'move' && !to ? 'Choose where it goes' : '');
/** `account` is the one picked on the screen: money goes into it, or leaves it. */
export const transferBody = (action: MoneyAction, account: number, amount: string, note: string, to: number | null) => ({
  amount: Number(amount), ...(note.trim() ? { note: note.trim() } : {}),
  ...(action === 'in' ? { kind: 'CAPITAL_IN', to_account_id: account } : action === 'out' ? { kind: 'DRAWINGS', from_account_id: account } : { kind: 'TRANSFER', from_account_id: account, to_account_id: to })
});

export type Binned = { id: number; kind: 'EXPENSE' | 'OTHER_INCOME' | 'PRODUCT'; label: string; amount: number | null; deleted_at: string; deleted_by: string | null; days_left: number | null };
export const BIN_KIND: Record<Binned['kind'], string> = { EXPENSE: 'Expense', OTHER_INCOME: 'Other income', PRODUCT: 'Item' };
export const restorePath = (r: Pick<Binned, 'id' | 'kind'>): string => (r.kind === 'PRODUCT' ? `/recycle-bin/products/${r.id}/restore` : `/recycle-bin/${r.id}/restore`);

export const DAY_TEXTS = [
  'Not closed since {day}', 'Count the cash and close the day, so each day has its own count.', 'Daily reports', 'Not counted', 'Reminder and day end', 'Remind to close the day',
  'Sends a notification to those who bill, if the day is still open at this time.', 'A day ends at', 'Midnight', 'Open past midnight? Pick a later hour, so late bills stay with the day they belong to.',
  'Day Book', 'End of Day, profit, cash and bank in one place', 'Since last closing', 'Since this morning', '{n} bills', '{n} items', 'Cash in drawer', 'Dues open', 'Money', 'Selling',
  'End of Day', 'Count cash, match sales and close the day', 'Profit and loss', 'What is left after cost and expenses', 'Cash and bank', 'Where your money is', 'Recycle bin', 'Put back what was deleted',
  'Expenses', 'Rent, salary, electricity: what you spent', 'Other income', 'Interest, rent received, scrap: money in that is not from a bill', 'Suppliers and stock coming in', 'Who you buy from, and receive a delivery',
  'Customers', 'Their bills, and what they still owe', 'Parked carts', 'Bills waiting to be finished', 'Bills', 'Today’s bills and older ones', 'Estimates', 'Quotes you can turn into bills',
  'Net sales', 'Money received', 'Nothing received yet.', 'Pay later', 'Cash drawer', 'Counted at last closing', 'Cash from bills', 'Other cash in', 'Cash taken out', 'Expected in drawer',
  'Cash in', 'Cash out', 'What was it?', 'Amount', 'Note (if you like)', 'Save', 'Cancel', 'Change added', 'Owner put money in', 'Owner took it', 'Other', 'Enter the amount',
  'Money you spent goes under Expenses, so profit counts it. Money taken to the bank: use Move money in Cash and bank.',
  'Count the drawer', 'Count notes', 'Enter total', 'Coins and other money', 'Cash counted', 'Count the cash first', 'Matches', 'Extra {amount}', 'Short {amount}', 'Difference',
  'Close the day', 'Close the day?', 'This saves a closing report. Sales after this start a new count, and you can close again later.', 'Close', 'Day closed', 'Earlier closings', 'by {name}',
  'Choose one outlet first. Each outlet has its own cash drawer.', 'Net profit', 'Sales', 'Margin', 'Sales (without tax)', 'Cost of items sold', 'Gross profit', 'Other money in', 'Discounts given at payment',
  'Sold items without a cost price: {n}', 'They sold for {amount}, but their cost is not counted, so profit looks higher than it is. Add cost prices in Products.',
  'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December',
  'All your money', 'Money in', 'Money out', 'Move money', 'From {name} to', 'Into {name}', 'Out of {name}', 'Choose where it goes', 'Add bank account', 'Bank name', 'Money in it today', 'Give the account a name',
  'Opening balance', 'This month', 'Nothing yet.', 'Loan: still owed', 'Bank', 'Cash', 'Bill paid', 'Received from customer', 'Paid to supplier', 'Expense', 'Refund', 'Moved', 'Loan received', 'Loan instalment', 'Owner took money out',
  'Deleted expenses and income stay here for {n} days. Archived items stay until you bring them back.', 'Nothing has been deleted.', '{n} days left', 'Put back', 'Delete for good',
  'Delete for good?', 'It cannot be brought back after this.', 'Delete', 'Put back. It is where it was.', 'Item', 'Cheque', 'Wallet', 'Gift card', 'Card', 'UPI',
  'You do not have access to this.'
];
