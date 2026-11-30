/* What was typed in a search box that found nothing, turned into the start of a new item (the phone has the same rule).
   Six or more digits are a barcode (offered only when nothing was found by it); anything else is a name,
   offered until an item with exactly that name is in the results. null: nothing to offer. */
export const newFromSearch = (text, results) => {
  const typed = String(text || '').trim().replace(/\s+/g, ' ');
  if (typed.length < 2) return null;
  if (/^\d{6,}$/.test(typed)) return results.length ? null : { name: '', barcode: typed };
  return results.some((r) => String(r.name).trim().toLowerCase() === typed.toLowerCase()) ? null : { name: typed, barcode: '' };
};
