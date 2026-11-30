/*
 * The printers connected to this phone: a Bluetooth thermal printer (paired in the phone's Bluetooth settings, then chosen here) or a Wi-Fi/network
 * one (its address on the shop network). Each has a paper size and the jobs it does: the customer's receipt, the kitchen ticket. Kept on this phone,
 * because a Bluetooth printer is paired to one phone. Pure: the saved list, the job routing, the checks and the byte chunks; the Bluetooth and
 * network calls themselves are in printerLink.ts, which needs the development build of the app.
 */
import type { Paper } from './print.ts';

export type PrinterKind = 'bluetooth' | 'network';
export type Job = 'receipt' | 'kot';
export const JOBS: { id: Job; label: string; hint: string }[] = [
  { id: 'receipt', label: 'Customer receipt', hint: 'The bill the customer takes.' },
  { id: 'kot', label: 'Kitchen ticket', hint: 'What the kitchen makes, printed when an order is sent to it.' }
];
export type SavedPrinter = { id: string; name: string; kind: PrinterKind; address: string; port: number; paper: Paper; jobs: Job[] };

export const DEFAULT_PORT = 9100;
export const MAX_PRINTERS = 6;

/* ── checks ──────────────────────────────────────────────────────────────── */
const MAC = /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/i;
const HOST = /^(\d{1,3}\.){3}\d{1,3}$|^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/i;
export const isMac = (v: string): boolean => MAC.test(v.trim());
/** An IPv4 address like 192.168.1.50 (every part 0 to 255), or a name on the network like kitchen-printer.local. */
export const hostProblem = (v: string): string => {
  const h = v.trim();
  if (!h) return 'Enter the printer\'s address on your network, like 192.168.1.50';
  if (!HOST.test(h)) return 'That address does not look right. It is numbers with dots, like 192.168.1.50';
  if (/^[\d.]+$/.test(h) && !(h.split('.').length === 4 && h.split('.').every((p) => Number(p) <= 255))) return 'That address does not look right. It is numbers with dots, like 192.168.1.50';
  return '';
};
export const portProblem = (v: string): string => { const n = Number(v); return Number.isInteger(n) && n >= 1 && n <= 65535 ? '' : 'The port is a number from 1 to 65535 (most printers use 9100)'; };
export const nameOf = (name: string, fallback: string): string => name.replace(/\s+/g, ' ').trim().slice(0, 40) || fallback;

/* ── the saved list ──────────────────────────────────────────────────────── */
const isPaper = (v: unknown): v is Paper => v === '58' || v === '80';
const isJob = (v: unknown): v is Job => v === 'receipt' || v === 'kot';

/** What was saved, made safe to use: unknown or broken entries are dropped, a job belongs to one printer only (the first), and the list is capped. */
export const cleanPrinters = (raw: unknown): SavedPrinter[] => {
  if (!Array.isArray(raw)) return [];
  const taken = new Set<Job>();
  const out: SavedPrinter[] = [];
  for (const r of raw as Record<string, unknown>[]) {
    if (!r || typeof r !== 'object' || typeof r.id !== 'string' || (r.kind !== 'bluetooth' && r.kind !== 'network') || typeof r.address !== 'string' || !r.address) continue;
    if (r.kind === 'bluetooth' ? !isMac(r.address) : hostProblem(r.address)) continue;
    const jobs = (Array.isArray(r.jobs) ? r.jobs : []).filter(isJob).filter((j, i, a) => a.indexOf(j) === i && !taken.has(j));
    jobs.forEach((j) => taken.add(j));
    const port = Number(r.port);
    out.push({ id: r.id, name: nameOf(String(r.name ?? ''), r.address), kind: r.kind, address: r.address.trim(), port: Number.isInteger(port) && port >= 1 && port <= 65535 ? port : DEFAULT_PORT, paper: isPaper(r.paper) ? r.paper : '58', jobs });
    if (out.length >= MAX_PRINTERS) break;
  }
  return out;
};

/** Add a printer, or replace the one with the same id. The first printer added does the receipts and the kitchen tickets (one printer is all many small shops have). A printer already saved at that address is updated, not doubled. */
export const upsertPrinter = (list: SavedPrinter[], p: SavedPrinter): SavedPrinter[] => {
  const same = list.find((x) => x.id === p.id || (x.kind === p.kind && x.address.toLowerCase() === p.address.toLowerCase() && x.port === p.port));
  const first: SavedPrinter = list.length ? p : { ...p, jobs: ['receipt', 'kot'] };
  const next = same ? list.map((x) => (x === same ? { ...first, id: same.id, jobs: first.jobs.length ? first.jobs : same.jobs } : x)) : [...list, first];
  const withJob = next.length && !next.some((x) => x.jobs.includes('receipt')) ? next.map((x, i) => (i === 0 ? { ...x, jobs: [...x.jobs, 'receipt' as Job] } : x)) : next;
  return cleanPrinters(withJob);
};
export const removePrinter = (list: SavedPrinter[], id: string): SavedPrinter[] => list.filter((x) => x.id !== id);
/** Give a job to a printer (taking it from whichever had it), or stop that printer doing it. */
export const setJob = (list: SavedPrinter[], id: string, job: Job, on: boolean): SavedPrinter[] =>
  list.map((x) => (x.id === id ? { ...x, jobs: on ? [...x.jobs.filter((j) => j !== job), job] : x.jobs.filter((j) => j !== job) } : { ...x, jobs: on ? x.jobs.filter((j) => j !== job) : x.jobs }));
/** In a restaurant or café a printer is the counter's (customer bills), the kitchen's (kitchen tickets), both, or not used yet (''). */
export type Role = 'counter' | 'kitchen' | 'both' | '';
export const ROLES: { id: Exclude<Role, ''>; label: string; hint: string }[] = [
  { id: 'counter', label: 'Counter', hint: 'Customer bills print here.' },
  { id: 'kitchen', label: 'Kitchen', hint: 'Kitchen tickets print here.' },
  { id: 'both', label: 'Both', hint: 'Customer bills and kitchen tickets both print here.' }
];
export const roleOf = (p: SavedPrinter): Role => (p.jobs.includes('receipt') ? (p.jobs.includes('kot') ? 'both' : 'counter') : p.jobs.includes('kot') ? 'kitchen' : '');
/** Choosing a role takes those jobs from whichever printer had them: there is one counter printer and one kitchen printer. */
export const setRole = (list: SavedPrinter[], id: string, role: Exclude<Role, ''>): SavedPrinter[] => setJob(setJob(list, id, 'receipt', role !== 'kitchen'), id, 'kot', role !== 'counter');
export const setPaper = (list: SavedPrinter[], id: string, paper: Paper): SavedPrinter[] => list.map((x) => (x.id === id ? { ...x, paper } : x));
/** The printer that does a job: only one whose switch is on. With no kitchen printer chosen, this phone prints no kitchen tickets (they never come out at the counter on their own). */
export const printerFor = (list: SavedPrinter[], job: Job): SavedPrinter | null => list.find((x) => x.jobs.includes(job)) ?? null;
/** For a list saved before the switch ruled: a kitchen ticket with no kitchen printer used to come out of the receipt printer, so that printer's switch is turned on and nobody's tickets stop. */
export const withSharedKot = (list: SavedPrinter[]): SavedPrinter[] => (list.some((x) => x.jobs.includes('kot')) ? list : list.map((x) => (x.jobs.includes('receipt') ? { ...x, jobs: [...x.jobs, 'kot' as Job] } : x)));
export const newId = (): string => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
/** How a printer is connected, in the words on the box. A USB printer is not in this list: it prints through the RawBT app. */
export const connectionName = (kind: PrinterKind): string => (kind === 'bluetooth' ? 'Bluetooth' : 'Wi-Fi');
/** What is said under a printer's name: how it connects and its paper. */
export const printerLine = (p: SavedPrinter): string => `${connectionName(p.kind)} · ${p.paper} mm`;

/** Bluetooth printers take small writes: the job is sent in pieces so a long receipt does not overflow the printer's buffer. */
export const chunks = (bytes: Uint8Array, size = 512): Uint8Array[] => { const out: Uint8Array[] = []; for (let i = 0; i < bytes.length; i += size) out.push(bytes.subarray(i, i + size)); return out; };

/** One thing at a time per lane: a job waits for the one before it in the same lane (a failed one does not block the next). A receipt and a kitchen ticket sent a moment apart
 *  to two Bluetooth printers, or two tickets to the same printer, must not open their connections at once. Lanes are 'bluetooth' (all of them) and one per network address. */
const lanes = new Map<string, Promise<unknown>>();
export const inLane = <T>(lane: string, job: () => Promise<T>): Promise<T> => {
  const run = (lanes.get(lane) ?? Promise.resolve()).then(job, job);
  const tail = run.then(() => undefined, () => undefined);
  lanes.set(lane, tail);
  void tail.then(() => { if (lanes.get(lane) === tail) lanes.delete(lane); });
  return run;
};
export const laneOf = (p: { kind: PrinterKind; address: string; port: number }): string => (p.kind === 'bluetooth' ? 'bluetooth' : `net:${p.address.toLowerCase()}:${p.port}`);

/* A hand-held Bluetooth printer has no cutter, and its tear edge sits further from the print head than a slip's own blank lines reach: the last lines of one
   slip stayed inside and came out on top of the next (a bill's "Thank you" on a kitchen ticket, seen on a 58 mm printer). So every slip sent over Bluetooth
   is pushed out by this many more lines. Raise it if a printer still holds text back. */
const TEAR_LINES = 6;
export const pushedOut = (kind: PrinterKind, bytes: Uint8Array): Uint8Array => (kind === 'bluetooth' ? Uint8Array.from([...bytes, 0x1b, 0x64, TEAR_LINES]) : bytes);

/** The paper width the server's kitchen ticket is asked for. */
export const colsFor = (paper: Paper): number => (paper === '80' ? 48 : 32);

/** The words behind a failed connection, for a person: what to check. */
export const linkProblem = (kind: PrinterKind, error: unknown): string => {
  const m = error instanceof Error ? error.message : String(error ?? '');
  if (m) console.warn(`[printer] ${kind}: ${m}`);   // the real reason, in the phone server's log; the screen shows a sentence a person can act on
  if (/permission/i.test(m)) return 'Allow FlowXP to use Bluetooth (nearby devices) in the phone settings, then try again.';
  if (kind === 'bluetooth') return /not.*enabled|disabled|turn.*on/i.test(m) ? 'Switch Bluetooth on, then try again.' : 'Could not reach the printer. Check that it is switched on, in range, and paired in the phone\'s Bluetooth settings.';
  return 'Could not reach the printer. Check that it is switched on, on the same Wi-Fi as this phone, and that the address is right.';
};

/** Every fixed text on the Printers screens, so the language tests can check each is translated. */
export const PRINTER_TEXTS: string[] = [
  'Bluetooth and Wi-Fi printers: receipt and kitchen ticket',
  'Printers', 'Connect a Bluetooth or Wi-Fi thermal printer, and choose what each one prints.', 'Printing straight to a printer needs the FlowXP development app. In the Expo Go test copy, use the phone print screen or RawBT in Settings.', 'No printers yet.',
  'Add a Bluetooth printer', 'Add a Wi-Fi printer', 'Paired Bluetooth printers', 'Pair the printer first in the phone\'s Bluetooth settings (the code is usually 0000 or 1234), then come back and pick it here.', 'Look for printers nearby', 'Looking…', 'No Bluetooth printers found. Switch the printer on and pair it in the phone\'s Bluetooth settings.',
  'Printer name', 'Address on the network', 'Port', 'Add this printer', '58 mm paper', '80 mm paper', 'Paper', 'What it prints', 'Customer receipt', 'The bill the customer takes.', 'Kitchen ticket', 'What the kitchen makes, printed when an order is sent to it.',
  'Print a test', 'Test sent. If nothing printed, check the printer is on, in range, and has paper.', 'Remove', 'Remove “{name}”?', 'Cancel', 'Back', 'Saved', 'Could not print.',
  'Enter the printer\'s address on your network, like 192.168.1.50', 'That address does not look right. It is numbers with dots, like 192.168.1.50', 'The port is a number from 1 to 65535 (most printers use 9100)',
  'Allow FlowXP to use Bluetooth (nearby devices) in the phone settings, then try again.', 'Switch Bluetooth on, then try again.', 'Could not reach the printer. Check that it is switched on, in range, and paired in the phone\'s Bluetooth settings.',
  'Could not reach the printer. Check that it is switched on, on the same Wi-Fi as this phone, and that the address is right.', 'You can keep up to {n} printers.',
  'Receipts go straight to a connected printer. If it cannot be reached, the bill goes to the phone print screen so printing is never stuck.', 'Straight to my printers', 'Phone print screen', 'Through RawBT',
  'Waiting to print', 'These did not print. Print them again when the printer is ready.', 'Print again', 'Check the connection', 'The printer answered. It is ready.', 'Receipt', 'Bill before payment', 'Printed.',
  'Kitchen tickets are not printed from this phone. To print them, choose Kitchen or Both for a printer.',
  'Counter', 'Kitchen', 'Both', 'Customer bills print here.', 'Kitchen tickets print here.', 'Customer bills and kitchen tickets both print here.', 'Use this printer for', 'Not used yet. Choose what this printer is for.', 'Counter printer', 'Kitchen printer', 'Not set', 'One printer can do both. For a separate kitchen printer, add it below and choose Kitchen.',
  'Kitchen ticket sent to the printer.', 'Could not print the kitchen ticket. The order was still sent to the kitchen.'
];
