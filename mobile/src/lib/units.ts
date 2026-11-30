/* The units a product is sold in, as buttons. The three a small shop uses come first; "More units" shows the website's whole list. */
const NAMES: Record<string, string> = { pc: 'Piece', kg: 'Kg', litre: 'Litre', g: 'Gram', ml: 'ml', pack: 'Packet', box: 'Box', dozen: 'Dozen', plate: 'Plate', hour: 'Hour', service: 'Service' };

export const unitChips = (unit: string, all: boolean) => {
  const ids = all ? Object.keys(NAMES) : [...new Set(['pc', 'kg', 'litre', unit])];
  return [...ids.map((id) => ({ id, label: NAMES[id] ?? id })), ...(all ? [] : [{ id: 'more', label: 'More units' }])];
};
