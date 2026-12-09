/* Adding and editing a medicine: what the form holds, what is checked, and what is sent to /pharmacy/products. The server has the last word. */

export type MedicineFull = {
  product_id: number; name: string; sku: string | null; barcode: string | null; unit: string | null; category_id: number | null; category: string | null;
  hsn_sac: string | null; tax_rate: number; selling_price: number; purchase_price: number | null; mrp: number | null; reorder_level: number; status: string;
  manufacturer: string | null; strength: string | null; dosage_form: string | null; salt_composition: string | null; schedule_class: string | null;
  batch_tracking: boolean; expiry_tracking: boolean; prescription_required: boolean; track_inventory: boolean; on_hand?: number;
  pack_size?: number; pack_name?: string; loose_name?: string; pack_mrp?: number | null; pack_selling_price?: number | null; pack_purchase_price?: number | null;
};

export type MedicineDraft = {
  name: string; strength: string; dosage_form: string; salt_composition: string; manufacturer: string; schedule_class: string;
  price: string; mrp: string; cost: string; gst: string; unit: string; barcode: string; hsn: string; category_id: string; reorder: string;
  prescription_required: boolean; batch_tracking: boolean; expiry_tracking: boolean;
  /* sold loose from a strip: stock is counted in pieces, the prices below are for a whole strip */
  loose: boolean; pack_size: string; pack_name: string; loose_name: string; pack_mrp: string; pack_selling: string; pack_cost: string;
};

export const GST = ['0', '5', '12', '18'];
export const FORMS = ['Tablet', 'Capsule', 'Syrup', 'Injection', 'Ointment', 'Drops', 'Powder', 'Other'];
export const SCHEDULES: { id: string; label: string }[] = [{ id: '', label: 'Not scheduled' }, { id: 'H', label: 'Schedule H' }, { id: 'H1', label: 'Schedule H1' }, { id: 'X', label: 'Schedule X' }];

/** A new medicine starts as most are: a tablet strip with expiry, 12% GST. */
export const blank = (): MedicineDraft => ({
  name: '', strength: '', dosage_form: 'Tablet', salt_composition: '', manufacturer: '', schedule_class: '', price: '', mrp: '', cost: '', gst: '12', unit: 'strip',
  barcode: '', hsn: '', category_id: '0', reorder: '', prescription_required: false, batch_tracking: true, expiry_tracking: true,
  loose: false, pack_size: '', pack_name: 'strip', loose_name: 'tablet', pack_mrp: '', pack_selling: '', pack_cost: ''
});

const str = (v: number | string | null | undefined): string => (v == null ? '' : String(v));

export const fromMedicine = (m: MedicineFull): MedicineDraft => ({
  name: m.name, strength: str(m.strength), dosage_form: str(m.dosage_form), salt_composition: str(m.salt_composition), manufacturer: str(m.manufacturer), schedule_class: str(m.schedule_class),
  price: str(m.selling_price), mrp: str(m.mrp), cost: m.purchase_price ? str(m.purchase_price) : '', gst: str(m.tax_rate), unit: str(m.unit), barcode: str(m.barcode), hsn: str(m.hsn_sac),
  category_id: m.category_id ? String(m.category_id) : '0', reorder: m.reorder_level ? str(m.reorder_level) : '',
  prescription_required: m.prescription_required, batch_tracking: m.batch_tracking, expiry_tracking: m.expiry_tracking,
  loose: (m.pack_size ?? 1) > 1, pack_size: (m.pack_size ?? 1) > 1 ? str(m.pack_size) : '', pack_name: m.pack_name || 'strip', loose_name: m.loose_name || 'tablet',
  pack_mrp: str(m.pack_mrp), pack_selling: str(m.pack_selling_price), pack_cost: m.pack_purchase_price ? str(m.pack_purchase_price) : ''
});

/** Expiry belongs to a batch: switching expiry on switches batches on; switching batches off switches expiry off. */
export const withTracking = (d: MedicineDraft, patch: Partial<Pick<MedicineDraft, 'batch_tracking' | 'expiry_tracking'>>): MedicineDraft => {
  const next = { ...d, ...patch };
  if (patch.expiry_tracking) next.batch_tracking = true;
  if (patch.batch_tracking === false) next.expiry_tracking = false;
  return next;
};

/** A medicine with stock cannot stop being tracked by batch or by use-by date: the batches already on the shelf would lose their dates. */
export const trackingLocked = (m: Pick<MedicineFull, 'batch_tracking' | 'expiry_tracking' | 'on_hand'> | null): boolean =>
  Boolean(m && (m.batch_tracking || m.expiry_tracking) && (m.on_hand ?? 0) > 0);

export const medicineProblem = (d: MedicineDraft): string => {
  if (d.name.trim().length < 2) return 'Give the medicine a name';
  if (d.loose) {
    const n = Number(d.pack_size);
    if (!Number.isInteger(n) || n < 2 || n > 1000) return 'Enter how many pieces are in one strip (2 or more)';
    if (d.pack_selling.trim() === '' || !(Number(d.pack_selling) >= 0)) return 'Enter the selling price of a whole strip';
    if (d.pack_mrp.trim() !== '' && !(Number(d.pack_mrp) >= Number(d.pack_selling))) return 'The strip price cannot be more than the strip MRP';
    if (d.pack_cost.trim() !== '' && !(Number(d.pack_cost) >= 0)) return 'Enter the strip cost as a number';
    if (!d.pack_name.trim() || !d.loose_name.trim()) return 'Say what the pack and one piece are called';
    if (d.reorder.trim() !== '' && !(Number(d.reorder) >= 0)) return 'Enter the reorder level as a number';
    return '';
  }
  if (d.price.trim() === '' || !(Number(d.price) >= 0)) return 'Enter the selling price';
  if (d.mrp.trim() !== '' && !(Number(d.mrp) >= 0)) return 'Enter the MRP as a number';
  if (d.mrp.trim() !== '' && Number(d.price) > Number(d.mrp)) return 'The selling price cannot be more than the MRP';
  if (d.cost.trim() !== '' && !(Number(d.cost) >= 0)) return 'Enter the cost as a number';
  if (d.reorder.trim() !== '' && !(Number(d.reorder) >= 0)) return 'Enter the reorder level as a number';
  if (!d.unit.trim()) return 'Say how it is sold (strip, bottle, piece)';
  return '';
};

/** Everything is sent, so clearing a field clears it on the server. */
export const medicineBody = (d: MedicineDraft) => {
  const body = {
  name: d.name.trim(), strength: d.strength.trim() || null, dosage_form: d.dosage_form.trim() || null, salt_composition: d.salt_composition.trim() || null,
  manufacturer: d.manufacturer.trim() || null, schedule_class: d.schedule_class || null,
  selling_price: Number(d.price), mrp: d.mrp.trim() === '' ? null : Number(d.mrp), purchase_price: d.cost.trim() === '' ? 0 : Number(d.cost), tax_rate: Number(d.gst),
  unit: d.unit.trim(), barcode: d.barcode.trim() || null, hsn_sac: d.hsn.trim() || null, category_id: d.category_id === '0' ? null : Number(d.category_id),
  reorder_level: d.reorder.trim() === '' ? 0 : Number(d.reorder),
  prescription_required: d.prescription_required || ['H', 'H1', 'X'].includes(d.schedule_class), batch_tracking: d.batch_tracking, expiry_tracking: d.expiry_tracking,
  product_type: 'MEDICINE', track_inventory: true
  } as Record<string, unknown>;
  if (d.loose) {
    // the server works the per-piece prices out of the strip prices (never above the strip's share of the MRP), so only the strip prices go
    delete body.selling_price; delete body.mrp; delete body.purchase_price;
    Object.assign(body, { pack_size: Number(d.pack_size), pack_name: d.pack_name.trim(), loose_name: d.loose_name.trim(), pack_selling_price: Number(d.pack_selling), pack_mrp: d.pack_mrp.trim() === '' ? Number(d.pack_selling) : Number(d.pack_mrp), pack_purchase_price: d.pack_cost.trim() === '' ? 0 : Number(d.pack_cost) });
    delete body.unit;
  } else body.pack_size = 1;
  return body;
};

/** A generic-name suggestion (RxNorm) as the form's own values: the form word is matched to the buttons, anything else is kept as it came. */
export const fromGeneric = (d: MedicineDraft, g: { generic?: string; strength?: string; form?: string }): MedicineDraft => {
  const form = g.form ? (FORMS.find((f) => f !== 'Other' && g.form!.toLowerCase().includes(f.toLowerCase())) ?? g.form) : d.dosage_form;
  return { ...d, salt_composition: g.generic || d.salt_composition, strength: g.strength || d.strength, dosage_form: form };
};

/** Only what changed, so a small edit does not overwrite what someone else changed on the website. */
export const changedBody = (before: MedicineDraft, after: MedicineDraft): Record<string, unknown> => {
  const was = medicineBody(before); const now = medicineBody(after);
  return Object.fromEntries(Object.entries(now).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify((was as Record<string, unknown>)[k])));
};
