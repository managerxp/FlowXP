import { kvSet } from './local.ts';

/** The four choices every printer of the business shares (cut, copies, blank lines before and after): kept on the business so every till and phone follows them, with a copy here so printing never waits for the network. */
export type PrintLayout = { cut: boolean; copies: number; extraLines: number; topLines: number };
export const LAYOUT = 'print_layout';
const whole = (v: unknown, lo: number, hi: number, d: number) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n))) : d; };
/** The shared choices from a business's receipt settings. */
export const layoutOf = (rs: Record<string, unknown> | null | undefined): PrintLayout => ({ cut: rs?.auto_cut !== false, copies: whole(rs?.copies, 1, 5, 1), extraLines: whole(rs?.extra_lines, 0, 10, 3), topLines: whole(rs?.top_lines, 0, 10, 0) });
export const saveLayout = async (l: PrintLayout) => { await kvSet(LAYOUT, JSON.stringify(l)).catch(() => {}); };
/** Ask the server for the shared choices and keep a copy. Returns the business's receipt settings, or null when it could not be asked. */
export const loadLayout = async (api: { get: <T>(path: string) => Promise<T> }): Promise<Record<string, unknown> | null> => {
  try { const rec = await api.get<{ receipt_settings?: Record<string, unknown> }>('/businesses/current'); await saveLayout(layoutOf(rec.receipt_settings)); return rec.receipt_settings ?? {}; } catch { return null; }
};
