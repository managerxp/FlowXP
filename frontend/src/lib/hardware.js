/*
 * Hardware on THIS computer: the weighing scale (read over the browser's serial port) and the card machine.
 * Kept on the device, not the business, because a scale or a swipe machine is plugged into one counter.
 *
 * Card machine: any machine works. The cashier swipes and keys the amount on the machine itself; FlowXP records the card payment on the bill
 * with the machine's approval code so the settlement can be matched later. Pushing an amount to a machine needs its maker's cloud API, which
 * is a separate connection per maker.
 *
 * Scale: nearly every counter scale (CAS, Essae, Mettler, Digi, Avery and clones) sends its weight as a line of text over USB or a serial
 * cable, such as "ST,GS,   0.250kg". readWeight() pulls the first number and its unit out of such a line.
 */
const KEY = 'flowxp.hardware';
const DEFAULTS = { card: { machine: '', needCode: false }, scale: { baud: 9600 } };

export const getHardware = () => {
  try { const s = JSON.parse(localStorage.getItem(KEY) || '{}'); return { card: { ...DEFAULTS.card, ...s.card }, scale: { ...DEFAULTS.scale, ...s.scale } }; } catch { return { ...DEFAULTS }; }
};
export const setHardware = (part, value) => {
  try { localStorage.setItem(KEY, JSON.stringify({ ...getHardware(), [part]: { ...getHardware()[part], ...value } })); } catch { /* private mode: not remembered */ }
};

export const serialAvailable = () => typeof navigator !== 'undefined' && 'serial' in navigator;

/** "ST,GS,   0.250kg" gives { kg: 0.25 }; a line with no number gives null. */
export const readWeight = (line) => {
  const m = /(-?\d+(?:\.\d+)?)\s*(kg|g|lb)?/i.exec(String(line));
  if (!m) return null;
  const n = Number(m[1]); const unit = (m[2] || 'kg').toLowerCase();
  return { kg: unit === 'g' ? n / 1000 : unit === 'lb' ? n * 0.45359237 : n, unit };
};

/** Ask for a serial port (or reuse the one allowed before) and call onWeight with every reading until close() is called. */
export const openScale = async ({ baud }, onWeight, onClosed) => {
  const port = (await navigator.serial.getPorts())[0] || await navigator.serial.requestPort();
  await port.open({ baudRate: Number(baud) || 9600 });
  const reader = port.readable.pipeThrough(new TextDecoderStream()).getReader();
  let open = true; let buffer = '';
  (async () => {
    try {
      while (open) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        const lines = buffer.split(/[\r\n]+/); buffer = lines.pop();
        const last = lines.map(readWeight).filter(Boolean).pop();
        if (last) onWeight(last);
      }
    } catch { /* the cable was pulled */ }
    onClosed?.();
  })();
  return { close: async () => { open = false; try { await reader.cancel(); } catch { /* already closed */ } try { await port.close(); } catch { /* already closed */ } } };
};
