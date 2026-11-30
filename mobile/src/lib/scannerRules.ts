/* What a USB or Bluetooth barcode scanner types, judged. Such a scanner acts as a keyboard: it types the code very fast and (usually) ends with Enter. Pure, so it can be tested. */

/** A code as a scanner sends it for a packaged item: 8 to 14 digits (EAN-8, UPC, EAN-13, ITF-14). A typed name or a short number is not one. */
export const looksScanned = (text: string): boolean => /^\d{8,14}$/.test(text.trim());

export type ScanTry = { code: string; enter: boolean; ms: number };
export type Verdict = { ok: boolean; message: string };

/** What the test screen says about one try: whether the scanner is set up the way FlowXP needs it. `ms` is from the first character to the last. */
export const verdictOf = ({ code, enter, ms }: ScanTry): Verdict => {
  if (!code.trim()) return { ok: false, message: 'Nothing arrived. Check the scanner is switched on and connected.' };
  if (!enter) return { ok: false, message: 'The code arrived but without Enter. Set the scanner to add Enter after each scan (its manual has a barcode for this).' };
  if (code.length > 3 && ms > 60 * code.length) return { ok: true, message: 'This looks typed by hand. Scan a barcode to test the scanner.' };
  return { ok: true, message: 'Your scanner is ready. Scan items on the Sell screen, in the search box.' };
};

/** Every fixed text of the scanner page, so the language tests can check each is translated. */
export const SCANNER_TEXTS: string[] = [
  'Names for new barcodes', 'Shared barcode list', 'Join to get names other shops use for a new barcode. Yours help them too.', 'Only the barcode, product name, category and unit are shared. Never prices, stock or your shop’s name.',
  'Barcode scanner', 'When a code is read', 'Beep', 'A short sound for each code read', 'Vibrate', 'A short buzz for each code read. Many tablets cannot vibrate.', 'Play the sound',
  'USB or Bluetooth scanner', 'These scanners type like a keyboard, so there is nothing to pair inside FlowXP.', 'Bluetooth: pair it in the phone\'s Bluetooth settings (use its keyboard mode). USB: plug it in with an OTG cable.',
  'Test the scanner', 'Only for a USB or Bluetooth scanner: tap the box, then scan with it.', 'This installed app cannot play sound yet', 'Install the newest FlowXP app to hear the beep. Reloading is not enough.', 'Test with the camera', 'The camera read this code.', 'Scan here', 'Clear',
  'Nothing arrived. Check the scanner is switched on and connected.', 'The code arrived but without Enter. Set the scanner to add Enter after each scan (its manual has a barcode for this).',
  'This looks typed by hand. Scan a barcode to test the scanner.', 'Your scanner is ready. Scan items on the Sell screen, in the search box.'
];
