/* What was typed in a search box that found nothing, turned into the start of a new item.
   Six or more digits are a barcode (offered only when nothing was found by it); anything else is a name,
   offered until an item with exactly that name is in the results. null: nothing to offer. */
export const newFromSearch = (text: string, results: { name: string }[]): { name: string; barcode: string } | null => {
  const typed = text.trim().replace(/\s+/g, ' ');
  if (typed.length < 2) return null;
  if (/^\d{6,}$/.test(typed)) return results.length ? null : { name: '', barcode: typed };
  return results.some((r) => r.name.trim().toLowerCase() === typed.toLowerCase()) ? null : { name: typed, barcode: '' };
};

export const NEW_FROM_SEARCH_TEXTS: string[] = ['Add “{name}” as a new item'];

/** The barcode to print on a product in a list: the one the search matched (`found`), else its first. */
export const barcodeShown = (barcodes: string[] | undefined, typed: string): { code: string; found: boolean } | null => {
  const q = typed.trim().toLowerCase();
  const hit = q.length >= 4 ? barcodes?.find((b) => b.toLowerCase().includes(q)) : undefined;
  return hit ? { code: hit, found: true } : barcodes?.length ? { code: barcodes[0], found: false } : null;
};
