/*
 * The calls that reach a printer: Bluetooth (classic serial, which is what almost every receipt printer sold in India uses) and a plain network
 * connection to the printer's port (usually 9100). These need native code, so they work in the FlowXP development app and the store app, not in the
 * Expo Go test copy; each is loaded only when used, so nothing else in FlowXP depends on them. The rules around them (which printer, what is
 * checked) are in printerSetup.ts and are tested; these two connections can only be proven against a real printer.
 */
import { PermissionsAndroid, Platform } from 'react-native';
import { kvGet, kvSet } from './local.ts';
import { DRAWER_PULSE, escposBytes, toBase64, type EscposOptions } from './escpos.ts';
import { addJob, cleanJobs, newJobId, removeJob, type FailedJob } from './printQueue.ts';
import { chunks, cleanPrinters, colsFor, inLane, laneOf, linkProblem, printerFor, pushedOut, withSharedKot, type SavedPrinter } from './printerSetup.ts';

// 'printers_kot_by_switch' marks a list saved since the Kitchen ticket switch decides alone; an older list is carried over so its tickets keep printing
export const readPrinters = async (): Promise<SavedPrinter[]> => {
  try { const list = cleanPrinters(JSON.parse((await kvGet('printers_list')) || '[]')); return (await kvGet('printers_kot_by_switch')) ? list : withSharedKot(list); } catch { return []; }
};
export const savePrinters = async (list: SavedPrinter[]): Promise<void> => { await kvSet('printers_list', JSON.stringify(list)).then(() => kvSet('printers_kot_by_switch', '1')).catch(() => {}); };

/* ── prints that failed, kept to print again ── */
export const readFailed = async (): Promise<FailedJob[]> => { try { return cleanJobs(JSON.parse((await kvGet('print_failed')) || '[]'), Date.now()); } catch { return []; } };
const saveFailed = async (list: FailedJob[]) => { await kvSet('print_failed', JSON.stringify(list)).catch(() => {}); };
export const keepFailed = async (job: Omit<FailedJob, 'id' | 'at'>): Promise<void> => { const now = Date.now(); await saveFailed(addJob(await readFailed(), { ...job, id: newJobId(now), at: now }, now)); };
/** The same thing printed fine some other way (a manual tap, a retry): forget its waiting copy so it is not printed twice. */
export const forgetFailed = async (match: (j: FailedJob) => boolean): Promise<void> => { const list = await readFailed(); const next = list.filter((j) => !match(j)); if (next.length !== list.length) await saveFailed(next); };
export const dropFailed = async (id: string): Promise<FailedJob[]> => { const next = removeJob(await readFailed(), id); await saveFailed(next); return next; };

export type Found = { name: string; address: string };

/** Ask for the Bluetooth permissions Android 12 and later need (older Android needs none at run time for paired printers). */
const allowBluetooth = async (): Promise<void> => {
  if (Platform.OS !== 'android') throw new Error('Bluetooth printing is for Android phones.');
  if (Number(Platform.Version) < 31) return;
  const got = await PermissionsAndroid.requestMultiple([PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT, PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN]);
  if (Object.values(got).some((v) => v !== PermissionsAndroid.RESULTS.GRANTED)) throw new Error('Bluetooth permission was not given.');
};

/** Whether this copy of the app carries the printer code (the development or store app does; Expo Go does not). */
export const printingAvailable = async (): Promise<boolean> => {
  try { const m = (await import('react-native-bluetooth-classic')).default; return typeof m?.getBondedDevices === 'function'; } catch { return false; }
};

/* The library turns `charset` into an Android Charset: a name Android does not know ("binary") makes the connection fail just after the printer accepts it.
   It only decodes what a printer sends back; what we print goes as base64 bytes, unchanged. */
const BT_OPTIONS = { charset: 'ISO-8859-1' } as never;

const bt = async () => {
  await allowBluetooth();
  const RN = (await import('react-native-bluetooth-classic')).default;
  if (!(await RN.isBluetoothEnabled())) { if (!(await RN.requestBluetoothEnabled())) throw new Error('Bluetooth is not enabled.'); }
  return RN;
};

/** The printers already paired in the phone's Bluetooth settings. */
export const pairedPrinters = async (): Promise<Found[]> => {
  try { return (await (await bt()).getBondedDevices()).map((d) => ({ name: d.name || d.address, address: d.address })); } catch (e) { throw new Error(linkProblem('bluetooth', e)); }
};
/** Look for devices nearby (about 12 seconds). A printer must be switched on; to use it, pair it in the phone's Bluetooth settings. */
export const scanPrinters = async (): Promise<Found[]> => {
  try {
    const RN = await bt();
    try { return (await RN.startDiscovery()).map((d) => ({ name: d.name || d.address, address: d.address })); } finally { await RN.cancelDiscovery().catch(() => {}); }
  } catch (e) { throw new Error(linkProblem('bluetooth', e)); }
};

/* Connecting takes a second or more, so the connection is kept after a print and the next one starts at once. It is let go after a quiet minute,
   because a receipt printer takes one connection at a time and another phone (or app) may want it. */
const KEEP_MS = 60_000;
const idle = new Map<string, ReturnType<typeof setTimeout>>();
const stayAwhile = (address: string, device: { disconnect: () => Promise<unknown> }) => {
  clearTimeout(idle.get(address));
  idle.set(address, setTimeout(() => { void inLane('bluetooth', async () => { await device.disconnect().catch(() => {}); }); }, KEEP_MS));
};
const link = async (RN: Awaited<ReturnType<typeof bt>>, address: string) => {
  clearTimeout(idle.get(address));
  return (await RN.isDeviceConnected(address).catch(() => false)) ? RN.getConnectedDevice(address) : RN.connectToDevice(address, BT_OPTIONS);
};

const sendBluetooth = async (address: string, bytes: Uint8Array): Promise<void> => {
  const RN = await bt();
  const parts = chunks(bytes);
  for (let attempt = 0; ; attempt++) {
    const device = await link(RN, address);
    let sent = 0;
    try { for (const part of parts) { await device.write(toBase64(part), 'base64'); sent++; } stayAwhile(address, device); return; }
    catch (e) {
      await device.disconnect().catch(() => {});
      if (sent > 0 || attempt > 0) throw e;   // a kept connection that had gone stale gets one fresh try, but never after part of the slip is on paper
    }
  }
};

/** Connect to the receipt printer ahead of the print, so tapping Print is instant. Silent: it never asks for anything, and a real print reports any trouble. */
export const warmPrinter = async (): Promise<void> => {
  const printer = printerFor(await readPrinters(), 'receipt');
  if (!printer || printer.kind !== 'bluetooth' || (await kvGet('print_mode').catch(() => null)) === 'rawbt' || !(await printingAvailable())) return;
  await inLane(laneOf(printer), async () => {
    const RN = (await import('react-native-bluetooth-classic')).default;
    if (!(await RN.isBluetoothEnabled())) return;
    stayAwhile(printer.address, await link(RN, printer.address));
  }).catch(() => {});
};

const sendNetwork = async (host: string, port: number, bytes: Uint8Array): Promise<void> => {
  const TcpSocket = (await import('react-native-tcp-socket')).default;
  await new Promise<void>((resolve, reject) => {
    let done = false;
    const finish = (error?: Error) => { if (done) return; done = true; try { socket.destroy(); } catch { /* already closed */ } if (error) reject(error); else resolve(); };
    const socket = TcpSocket.createConnection({ host, port, timeout: 5000 } as never, () => {
      socket.write(bytes as never, undefined, (e?: Error | null) => { if (e) finish(e); else setTimeout(() => finish(), 300); });
    });
    socket.on('error', (e: Error) => finish(e));
    socket.on('timeout', () => finish(new Error('timeout')));
  });
};

const connectNetwork = (host: string, port: number): Promise<void> => import('react-native-tcp-socket').then(({ default: TcpSocket }) => new Promise<void>((resolve, reject) => {
  let done = false;
  const finish = (error?: Error) => { if (done) return; done = true; try { socket.destroy(); } catch { /* already closed */ } if (error) reject(error); else resolve(); };
  const socket = TcpSocket.createConnection({ host, port, timeout: 5000 } as never, () => finish());
  socket.on('error', (e: Error) => finish(e));
  socket.on('timeout', () => finish(new Error('timeout')));
}));

/** Whether a saved printer can be reached right now, without printing anything. Throws a sentence a person can act on. */
export const checkPrinter = (printer: SavedPrinter): Promise<void> => inLane(laneOf(printer), async () => {
  try {
    if (printer.kind === 'bluetooth') { const RN = await bt(); stayAwhile(printer.address, await link(RN, printer.address)); }
    else await connectNetwork(printer.address, printer.port);
  } catch (e) { throw new Error(linkProblem(printer.kind, e)); }
});

/** Send bytes to a saved printer. Throws a sentence a person can act on. Jobs to the same printer (and all Bluetooth ones) go one after another. */
export const sendToPrinter = (printer: SavedPrinter, bytes: Uint8Array): Promise<void> => inLane(laneOf(printer), async () => {
  try { if (printer.kind === 'bluetooth') await sendBluetooth(printer.address, pushedOut(printer.kind, bytes)); else await sendNetwork(printer.address, printer.port, bytes); }
  catch (e) { throw new Error(linkProblem(printer.kind, e)); }
});

/** The customer's receipt, straight to the printer set for receipts. */
export const openDrawer = async (): Promise<void> => {
  const printer = printerFor(await readPrinters(), 'receipt');
  if (!printer) throw new Error('No printer is set for receipts.');
  await sendToPrinter(printer, Uint8Array.from(DRAWER_PULSE));
};

export const printReceiptDirect = async (text: string, options: EscposOptions = {}): Promise<void> => {
  const printer = printerFor(await readPrinters(), 'receipt');
  if (!printer) throw new Error('No printer is set for receipts.');
  let logo = options.logo;
  if (logo === undefined) { try { const { api } = await import('./session.ts'); logo = await (await import('./printLogo.ts')).printLogo(api); } catch { logo = null; } }
  await sendToPrinter(printer, escposBytes(text, printer.paper, { ...options, logo }));
  await forgetFailed((j) => j.kind === 'receipt' && j.text === text).catch(() => {});
};

/** The kitchen's slips for one sent order (the server makes them, one per station), to the kitchen printer. Returns false when no printer is set for the kitchen. */
export const printKitchenDirect = async (api: { get: <T>(path: string) => Promise<T> }, kotId: number, keep = true): Promise<boolean> => {
  const printer = printerFor(await readPrinters(), 'kot');
  if (!printer) return false;
  try {
    const { slips } = await api.get<{ slips: { data: string }[] }>(`/kitchen/kots/${kotId}/escpos?cols=${colsFor(printer.paper)}`);
    for (const slip of slips) await sendToPrinter(printer, Uint8Array.from(atob(slip.data), (c) => c.charCodeAt(0)));
    await forgetFailed((j) => j.kind === 'kot' && j.ref === kotId).catch(() => {});
    return slips.length > 0;
  } catch (e) { if (keep) await keepFailed({ kind: 'kot', ref: kotId }); throw e; }
};

/** The running bill of an open order (before payment), straight to the receipt printer. The server makes it and marks the order "bill printed". Returns false when no printer is set for receipts. */
export const printBillDirect = async (api: { get: <T>(path: string) => Promise<T> }, orderId: number, keep = true): Promise<boolean> => {
  const printer = printerFor(await readPrinters(), 'receipt');
  if (!printer) return false;
  try {
    const { data } = await api.get<{ data: string }>(`/orders/${orderId}/escpos?cols=${colsFor(printer.paper)}`);
    await sendToPrinter(printer, Uint8Array.from(atob(data), (c) => c.charCodeAt(0)));
    await forgetFailed((j) => j.kind === 'bill' && j.ref === orderId).catch(() => {});
    return true;
  } catch (e) { if (keep) await keepFailed({ kind: 'bill', ref: orderId }); throw e; }
};
