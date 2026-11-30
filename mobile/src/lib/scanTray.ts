/*
 * New items found while scanning wait in a list, so the camera never has to stop: scan them all, give each a name and price, then add
 * them together. Nothing is saved until "Add". Pure, so it can be tested.
 */
import { emptyQuick, quickProblem, type QuickForm } from './stockCount.ts';
import type { NameHit } from './barcodeName.ts';

export type TrayItem = { code: string; form: QuickForm; key: string; extra?: object; found?: NameHit; looking?: boolean; error?: string };

export const trayItem = (code: string, key: string, gstOn: boolean, looking: boolean): TrayItem => ({ code, key, looking, form: { ...emptyQuick(), ...(gstOn ? {} : { tax_rate: '0' }) } });
/** The newest first. A code already waiting is not listed twice. */
export const addToTray = (list: TrayItem[], item: TrayItem): TrayItem[] => (list.some((x) => x.code === item.code) ? list : [item, ...list]);
export const patchItem = (list: TrayItem[], code: string, patch: Partial<TrayItem>): TrayItem[] => list.map((x) => (x.code === code ? { ...x, ...patch } : x));
export const dropItem = (list: TrayItem[], code: string): TrayItem[] => list.filter((x) => x.code !== code);
/** A looked-up name fills an empty name box only. */
export const named = (list: TrayItem[], code: string, hit: NameHit): TrayItem[] => list.map((x) => (x.code === code ? { ...x, looking: false, found: hit, form: hit.name && !x.form.name.trim() ? { ...x.form, name: hit.name } : x.form } : x));
export const isReady = (x: TrayItem): boolean => quickProblem(x.form) === '';
/** The next item still missing something, in the order of the list, after the one just saved. */
export const nextToFill = (list: TrayItem[], after: string): TrayItem | null => {
  const at = list.findIndex((x) => x.code === after);
  return [...list.slice(at + 1), ...list.slice(0, at + 1)].find((x) => x.code !== after && !isReady(x)) ?? null;
};

/** Every fixed text of the new items list, so the language tests can check each is translated. */
export const TRAY_TEXTS: string[] = [
  'New items', 'Tap to add name and price', 'Add price', 'Ready', 'Remove', 'Save', 'Save and next', 'Add {n} to the bill', 'Scan more, or tap an item to fill it in.', 'Already in the new items list.', '{n} new items added to the bill.', '{n} new items are saved. Some will show on this phone after the next update.',
  'Leave without these new items?', 'They are not saved yet.', 'Stay', 'Leave', 'Looking up the name…'
];
