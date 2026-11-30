import type { StockRow } from './types.ts';
import { t } from './i18n.ts';

/* Stock in plain words: is it out, low or fine; a count to add or correct; and what is sent to the server. */

export type Status = 'out' | 'low' | 'in';
export const statusOf = (r: Pick<StockRow, 'current_stock' | 'low_stock'>): Status => (r.current_stock <= 0 ? 'out' : r.low_stock ? 'low' : 'in');
export const STATUS_LABEL: Record<Status, string> = { out: 'Out of stock', low: 'Low stock', in: 'In stock' };

export type Filter = 'all' | Status;
export const counts = (rows: Pick<StockRow, 'current_stock' | 'low_stock'>[]): Record<Filter, number> => {
  const c = { all: rows.length, out: 0, low: 0, in: 0 };
  for (const r of rows) c[statusOf(r)]++;
  return c;
};
export const visible = <T extends Pick<StockRow, 'current_stock' | 'low_stock' | 'name'>>(rows: T[], filter: Filter, q: string): T[] => {
  const needle = q.trim().toLowerCase();
  return rows.filter((r) => (filter === 'all' || statusOf(r) === filter) && (!needle || r.name.toLowerCase().includes(needle)));
};

/** Worst first (out, then low, then fine), each group by name, so what needs buying is at the top. */
export const urgent = <T extends Pick<StockRow, 'current_stock' | 'low_stock' | 'name'>>(rows: T[]): T[] => {
  const rank: Record<Status, number> = { out: 0, low: 1, in: 2 };
  return [...rows].sort((a, b) => rank[statusOf(a)] - rank[statusOf(b)] || a.name.localeCompare(b.name));
};

/*
 * Changing one item's stock, without minus signs or sums: add what came in, take out what is gone (with why), set the number counted on the
 * shelf, or move some to another outlet or warehouse. The server only ever gets the difference (or the move).
 */
export type Mode = 'add' | 'remove' | 'set' | 'move';
export const MODE_LABEL: Record<Mode, string> = { add: 'Add', remove: 'Take out', set: 'Set count', move: 'Move' };
export const REASONS = ['Damaged', 'Expired', 'Lost or missing', 'Used in the kitchen', 'Gift or sample'];
/** One outlet or warehouse holding the item. `quantity` is null where this person may not see it. */
export type Place = { branch_id: number; name: string; is_primary: boolean; quantity: number | null; can_change: boolean };
/** Where the change happens to begin with: the outlet this phone is on, else the main one, else the first the person may change. */
export const startPlace = (places: Place[], branchId: number | null): Place | null => {
  const mine = places.filter((x) => x.can_change);
  return mine.find((x) => x.branch_id === branchId) ?? mine.find((x) => x.is_primary) ?? mine[0] ?? null;
};

const round = (v: number): number => Math.round(v * 1000) / 1000;
export const stockProblem = (mode: Mode, amount: string, reason: string, current: number, to: number | null = null): string => {
  const v = Number(amount);
  const empty = amount.trim() === '' || !Number.isFinite(v);
  if (mode === 'set') {
    if (empty || v < 0) return 'Enter how many are there now';
    return round(v) === round(current) ? 'That is the number already there' : '';
  }
  if (empty || v <= 0) return mode === 'add' ? 'Enter how many came in' : mode === 'remove' ? 'Enter how many to take out' : 'Enter how many to move';
  if (mode !== 'add' && v > current) return 'There are not that many there';
  if (mode === 'remove' && !reason.trim()) return 'Say why you are taking it out';
  if (mode === 'move' && to == null) return 'Choose where it goes';
  return '';
};
/** The difference sent to /inventory/adjust (add, remove, set). */
export const adjustBody = (productId: number, mode: Exclude<Mode, 'move'>, amount: string, reason: string, current: number) => ({
  product_id: productId,
  quantity: mode === 'add' ? Number(amount) : mode === 'remove' ? -Number(amount) : round(Number(amount) - current),
  reason: reason.trim() || (mode === 'add' ? 'Stock received' : 'Counted')
});
export const moveBody = (productId: number, from: number, to: number, amount: string) => ({ product_id: productId, from_branch_id: from, to_branch_id: to, quantity: Number(amount) });

/** What the shelf will show after the change, said in words. */
export const afterText = (mode: Mode, current: number, amount: string, unit: string | null): string => {
  const v = Number(amount);
  if (amount.trim() === '' || !Number.isFinite(v) || v < 0) return '';
  const next = round(mode === 'add' ? current + v : mode === 'set' ? v : current - v);
  return `${next < 0 ? t('Below zero') : t(mode === 'move' ? 'Left here' : 'Will be')}: ${next} ${unit ?? ''}`.trim();
};

/** Every fixed text of the stock panel, so the language tests can check each is translated. */
export const STOCK_PANEL_TEXTS: string[] = [
  ...Object.values(MODE_LABEL), 'Lost or missing', 'Enter how many are there now', 'That is the number already there', 'Enter how many came in', 'Enter how many to take out', 'Enter how many to move', 'There are not that many there', 'Say why you are taking it out', 'Choose where it goes', 'Below zero', 'Left here', 'Will be',
  'Where it is', 'Move to', 'How many came in?', 'How many to take out?', 'How many are there now?', 'How many to move?', 'Why? (or choose above)', 'Add to stock', 'Take out of stock', 'Save the count', 'Move the stock', 'More about this item',
  'Moved {n} to {place}.', '{name}: stock updated.', 'Setting a count and moving stock need the internet.'
];
