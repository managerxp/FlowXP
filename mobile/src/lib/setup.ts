/*
 * Business setup, the same four steps as the website's wizard (frontend/src/app/Onboarding.jsx): where you trade, your logo,
 * tax and money, invoice numbers. Each step saves only its own fields with PATCH /businesses/current plus the step number,
 * so closing the app loses nothing and it resumes where it stopped. No phone or network here.
 */
export type SetupForm = { address: string; city: string; state: string; postal_code: string; country: string; phone: string; email: string; gst_enabled: boolean; gstin: string; currency: string; financial_year_start_month: number; invoice_prefix: string };
export type Coords = { lat: number; lon: number } | null;
export type SetupRecord = Partial<{ [K in keyof SetupForm]: SetupForm[K] | null }> & { onboarding_step?: number | null; latitude?: number | null; longitude?: number | null; receipt_settings?: { logo_url?: string | null } };

export const SETUP_STEPS: { title: string; lead: string; fields: (keyof SetupForm)[]; step: number }[] = [
  { title: 'Where you trade', lead: 'Appears on your invoices and your QR menu. Skip for now if you like.', fields: ['address', 'city', 'state', 'postal_code', 'country', 'phone', 'email'], step: 5 },
  { title: 'How you look', lead: 'Your logo, wherever your business shows itself.', fields: [], step: 6 },
  { title: 'Tax and money', lead: 'Turn GST on only if you are registered.', fields: ['gst_enabled', 'gstin', 'currency', 'financial_year_start_month'], step: 8 },
  { title: 'Invoices', lead: 'How your invoice numbers should look.', fields: ['invoice_prefix'], step: 10 }
];

export const formOf = (r: SetupRecord): SetupForm => ({
  address: r.address ?? '', city: r.city ?? '', state: r.state ?? '', postal_code: r.postal_code ?? '', country: r.country || 'India', phone: r.phone ?? '', email: r.email ?? '',
  gst_enabled: Boolean(r.gst_enabled), gstin: r.gstin ?? '', currency: r.currency ?? 'INR', financial_year_start_month: r.financial_year_start_month ?? 4, invoice_prefix: r.invoice_prefix ?? 'INV'
});

/** The screen to open: the first step not yet done. */
export const resumeAt = (done: number | null | undefined): number => { const i = SETUP_STEPS.findIndex((x) => x.step > (done ?? 0)); return i === -1 ? SETUP_STEPS.length - 1 : i; };

export const setupBody = (index: number, form: SetupForm, coords: Coords): Record<string, unknown> => {
  const { fields, step } = SETUP_STEPS[index];
  const body: Record<string, unknown> = { onboarding_step: step };
  for (const f of fields) body[f] = form[f];
  if (fields.includes('address') && coords) { body.latitude = coords.lat; body.longitude = coords.lon; }
  return body;
};

/** Only an owner of a business whose setup is unfinished, and who has not skipped it on this phone, is taken to it. */
export const needsSetup = (b: { role: string; onboarding_step?: number } | null | undefined, skipped: boolean): boolean =>
  Boolean(b && b.role === 'OWNER' && (b.onboarding_step ?? 10) < 10 && !skipped);
export const skipKey = (businessId: number) => `setup_skipped:${businessId}`;
