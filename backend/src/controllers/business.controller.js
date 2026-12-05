/*
 * The business itself: creating additional ones, and the onboarding wizard.
 *
 * Onboarding is a PATCH per step rather than one big form. The brief's target
 * is signup to first invoice in under five minutes, and the way to hit that is
 * to let someone answer three questions, start billing, and fill in the GST
 * details on Thursday. Every field below is therefore optional at the schema
 * level — the wizard asks for them, it does not withhold the product.
 */
import { phoneOffer } from '../modules/channelPrices.js';
import { validLogoBits } from '../modules/escpos.js';
import { logoBitsFrom } from '../modules/logoBits.js';
import { GARAGE_KINDS } from '../modules/mechanic/types.js';
import { cleanGstSettings, withGstDefaults } from '../modules/gstOptions.js';
import { cleanInvoicePrint, withDefaults } from '../modules/invoicePrint.js';
import { backupZip } from '../modules/backup.js';
import { RestoreError, restoreInto, unzip } from '../modules/restore.js';
import { businessToday } from '../utils/dates.js';
import pool from '../config/database.js';
import { EXT_BY_MIME, putFile, uniqueStamp, removeFile } from '../modules/storage.js';
import { looksLikeImage } from '../middleware/upload.js';
import { subscriptionSummary, newTrialWindow } from '../modules/subscription.js';
import { recordAudit, recordEvent } from '../modules/events.js';
import { toRupees } from '../utils/money.js';
import { hasPermission } from '../middleware/auth.js';
import config from '../config/env.js';
import { placesConfigured, searchPlaces } from '../modules/places.js';
import { createPaymentLink, CashfreeError } from '../modules/payments/cashfree.js';
import { cleanLocale } from '../utils/locales.js';
import { canStartFresh, startFresh } from '../modules/startFresh.js';
import {
  checkBusinessType, checkSignupType, checkEmail, checkGstin, checkName, checkPhone, checkUpiVpa, firstError
} from '../utils/validate.js';

const ONBOARDING_DONE = 10;

/* ==========================================================================
   POST /api/businesses — an additional business for an existing user
   ========================================================================== */
export const createBusiness = async (req, res) => {
  const { name, business_type } = req.body || {};
  const error = firstError([checkName(name, 'Business name'), checkSignupType(business_type)]);
  if (error) return res.status(400).json({ success: false, message: error });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    /* A second business gets its own trial window. That is a deliberate
       product choice, not an oversight: someone opening a second shop is
       evaluating FlowXP for it separately, and billing them from day one for
       a workspace with no data in it is how you lose the expansion. */
    const trial = newTrialWindow();
    const business = (await client.query(
      `INSERT INTO businesses
         (name, business_type, owner_user_id, subscription_status, plan_code,
          trial_started_at, trial_ends_at, workshop_mode, garage_kind)
       VALUES ($1,$2,$3,'TRIAL','TRIAL',$4,$5,$6,$7)
       RETURNING *`,
      [
        String(name).trim(),
        String(business_type).toUpperCase(),
        req.auth.userId,
        trial.trial_started_at,
        trial.trial_ends_at,
        req.body?.workshop_mode === true || String(business_type).toUpperCase() === 'MECHANIC',
        String(business_type).toUpperCase() === 'MECHANIC' ? (GARAGE_KINDS.includes(String(req.body?.garage_kind).toUpperCase()) ? String(req.body.garage_kind).toUpperCase() : 'BOTH') : null
      ]
    )).rows[0];

    await client.query(
      `INSERT INTO branches (business_id, name, is_primary) VALUES ($1,'Main',TRUE)`,
      [business.business_id]
    );
    await client.query(
      `INSERT INTO business_users (business_id, user_id, role, status)
       VALUES ($1,$2,'OWNER','ACTIVE')`,
      [business.business_id, req.auth.userId]
    );

    await client.query('COMMIT');

    recordEvent('business_created', {
      userId: req.auth.userId,
      businessId: business.business_id,
      properties: { business_type: business.business_type, additional: true }
    });
    recordAudit(req, {
      business_id: business.business_id,
      action: 'business.created',
      resource_type: 'business',
      resource_id: business.business_id
    });

    res.status(201).json({
      success: true,
      data: {
        business_id: business.business_id,
        name: business.name,
        business_type: business.business_type,
        currency: business.currency,
        onboarding_step: business.onboarding_step,
        role: 'OWNER',
        subscription: subscriptionSummary(business)
      }
    });
  } catch (dbError) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[business] create failed:', dbError.message);
    res.status(500).json({ success: false, message: 'Could not create the business' });
  } finally {
    client.release();
  }
};

/* ==========================================================================
   GET /api/businesses/current
   ========================================================================== */
/* GET /businesses/places?q=  Shop-name search. `available` lets the screen hide the box when no key is set. */
export const searchPlacesHandler = async (req, res) => {
  if (!placesConfigured()) return res.json({ success: true, available: false, places: [] });
  const q = String(req.query.q || '').trim().slice(0, 120);
  if (q.length < 3) return res.json({ success: true, available: true, places: [] });
  try {
    res.json({ success: true, available: true, places: await searchPlaces(q, { lat: Number(req.query.lat), lon: Number(req.query.lon) }) });
  } catch (err) {
    console.error('places search failed:', err.message);
    res.status(502).json({ success: false, message: 'Shop search is not available right now. Type the address instead.' });
  }
};

export const getCurrent = async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT * FROM businesses WHERE business_id = $1`, [req.tenant.businessId]
    );
    if (!rows.length) return res.status(404).json({ success: false, message: 'Not found' });

    const b = rows[0];
    const branches = (await pool.query(
      `SELECT branch_id, name, address, phone, is_primary, latitude::float8 AS latitude, longitude::float8 AS longitude
       FROM branches WHERE business_id = $1 AND status = 'ACTIVE' ORDER BY branch_id`,
      [b.business_id]
    )).rows;

    res.json({
      success: true,
      data: {
        business_id: b.business_id,
        name: b.name,
        business_type: b.business_type,
        email: b.email,
        phone: b.phone,
        address: b.address,
        latitude: branches.find((x) => x.is_primary)?.latitude ?? null,
        longitude: branches.find((x) => x.is_primary)?.longitude ?? null,
        city: b.city,
        state: b.state,
        country: b.country,
        postal_code: b.postal_code,
        gstin: b.gstin,
        gst_enabled: b.gst_enabled,
        upi_vpa: b.upi_vpa,
        packaging_charge: Number(b.packaging_charge_paise || 0) / 100,
        packaging_auto: b.packaging_auto !== false,
        share_barcode_names: Boolean(b.share_barcode_names),
        currency: b.currency,
        timezone: b.timezone,
        financial_year_start_month: b.financial_year_start_month,
        invoice_prefix: b.invoice_prefix,
        invoice_next_number: b.invoice_next_number,
        credit_note_prefix: b.credit_note_prefix,
        debit_note_prefix: b.debit_note_prefix,
        po_prefix: b.po_prefix,
        round_off_enabled: b.round_off_enabled,
        onboarding_step: b.onboarding_step,
        gst_settings: withGstDefaults(b.gst_settings),
        receipt_settings: { ...RECEIPT_DEFAULTS, ...(b.receipt_settings || {}), invoice_print: withDefaults(b.receipt_settings?.invoice_print) },
        role: req.tenant.role,
        // this person's own permission overrides (not the full role table — the
        // frontend only needs to know its own access, to keep the sidebar and
        // per-role screens honest about what this person can actually do)
        permissions: req.tenant.permissions || {},
        branches,
        subscription: subscriptionSummary(b)
      }
    });
  } catch (error) {
    console.error('[business] read failed:', error.message);
    res.status(500).json({ success: false, message: 'Could not load the business' });
  }
};

/* ==========================================================================
   PATCH /api/businesses/current — settings and onboarding steps

   One endpoint for both. The wizard and the settings page are the same edits
   presented differently, and giving them separate routes would mean writing
   the same validation twice and letting the two drift.
   ========================================================================== */

/* An allowlist, not `Object.keys(req.body)`. Without it a caller could PATCH
   subscription_status or owner_user_id and grant themselves a paid plan. */
/* A document-number prefix: 1 to 12 letters, digits or dashes (it is printed before the running number, CN-0001). Stored in capitals. */
const checkPrefix = (what) => (v) => (/^[A-Za-z0-9-]{1,12}$/.test(String(v ?? '').trim()) ? null : `${what} must be 1 to 12 letters or digits`);

const EDITABLE = {
  name:                       (v) => checkName(v, 'Business name'),
  business_type:              checkBusinessType,
  email:                      (v) => (v ? checkEmail(v) : null),
  phone:                      checkPhone,
  address:                    () => null,
  city:                       () => null,
  state:                      () => null,
  country:                    () => null,
  postal_code:                () => null,
  gstin:                      checkGstin,
  gst_enabled:                () => null,
  currency:                   () => null,
  default_language:           (v) => (v === null || v === '' || cleanLocale(v) ? null : 'Choose one of the supported languages'),
  timezone:                   () => null,
  financial_year_start_month: (v) =>
    Number.isInteger(Number(v)) && Number(v) >= 1 && Number(v) <= 12
      ? null : 'Choose a financial year start month',
  round_off_enabled:          () => null,
  invoice_prefix:             (v) =>
    String(v ?? '').trim().length <= 12 ? null : 'Invoice prefix is too long',
  credit_note_prefix:         checkPrefix('Credit note prefix'),
  debit_note_prefix:          checkPrefix('Debit note prefix'),
  po_prefix:                  checkPrefix('Purchase order prefix'),
  upi_vpa:                    checkUpiVpa,
  packaging_auto:             (v) => (typeof v === 'boolean' ? null : 'Choose on or off for adding packaging by itself'),
  share_barcode_names:        (v) => (typeof v === 'boolean' ? null : 'Choose on or off for the shared barcode list'),
  google_review_link:         (v) => (!v || (String(v).trim().length <= 300 && /^https:\/\//.test(String(v).trim()))
    ? null : 'Paste the https:// link from "Share" on your Google Business listing')
};

/* Receipt printing preferences: every key checked, unknown keys dropped. */
export const RECEIPT_DEFAULTS = { paper_width: 80, footer: 'Thank you! Visit again.', show_gstin: true, show_upi_qr: true, show_loyalty: true, show_logo: true, show_tax_lines: true, logo_url: null, auto_cut: true, kitchen_screen: true, show_phone: true, show_total_qty: true, show_amount_words: false, show_terms: false, show_powered_by: true, print_token: false, header_text: '', copies: 1, extra_lines: 3, top_lines: 0 };
export const cleanReceiptSettings = (input) => {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: 'Receipt settings must be an object' };
  const out = {};
  if ('paper_width' in input) {
    if (![58, 80].includes(Number(input.paper_width))) return { error: 'Paper width must be 58 or 80 mm' };
    out.paper_width = Number(input.paper_width);
  }
  if ('footer' in input) {
    // up to four lines: each line is trimmed and empty ones are dropped, so what is saved is what prints
    const lines = String(input.footer ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const footer = lines.join('\n');
    if (footer.length > 200) return { error: 'The footer is too long (200 characters at most)' };
    if (lines.length > 4) return { error: 'The footer can have 4 lines at most' };
    out.footer = footer;
  }
  for (const key of ['show_gstin', 'show_upi_qr', 'show_loyalty', 'show_logo', 'show_tax_lines', 'auto_cut', 'kitchen_screen', 'show_phone', 'show_total_qty', 'show_amount_words', 'show_terms', 'show_powered_by', 'print_token']) if (key in input) out[key] = input[key] === true;
  const whole = (key, lo, hi, what) => {
    if (!(key in input)) return null;
    const n = Number(input[key]);
    if (!Number.isInteger(n) || n < lo || n > hi) return `${what} must be a whole number from ${lo} to ${hi}`;
    out[key] = n; return null;
  };
  /* What a tax invoice prints: PAN, bank details and terms. Optional; an empty value clears it. */
  const text = (key, max, what, pattern) => {
    if (!(key in input)) return null;
    const v = String(input[key] ?? '').trim();
    if (v.length > max) return `${what} is too long (${max} characters at most)`;
    if (v && pattern && !pattern.test(v.toUpperCase())) return `${what} is not valid`;
    out[key] = pattern ? v.toUpperCase() : v; return null;
  };
  const badText = text('pan', 10, 'PAN', /^[A-Z]{5}[0-9]{4}[A-Z]$/) || text('bank_name', 80, 'Bank name') || text('bank_account', 24, 'Account number', /^[0-9A-Z -]{4,24}$/)
    || text('bank_ifsc', 11, 'IFSC code', /^[A-Z]{4}0[A-Z0-9]{6}$/) || text('bank_branch', 80, 'Bank branch') || text('accountant_email', 160, 'The accountant email', /^[^\s@]+@[^\s@]+\.[^\s@]+$/) || text('terms', 1000, 'The terms and conditions') || text('header_text', 80, 'The line under the business name');
  if (badText) return { error: badText };
  const bad = whole('copies', 1, 5, 'Copies') || whole('extra_lines', 0, 10, 'Blank lines') || whole('top_lines', 0, 10, 'Blank lines before the receipt');
  if (bad) return { error: bad };
  if ('invoice_print' in input) {
    const printed = cleanInvoicePrint(input.invoice_print);
    if (printed.error) return { error: printed.error };
    out.invoice_print = printed.settings;
  }
  return { settings: out };
};

/* PUT /api/businesses/current/workshop-mode { enabled } — owner only; a spare parts shop switches the workshop tools (job cards, labour, staff and payroll) on or off. */
export const setWorkshopMode = async (req, res) => {
  if (req.tenant.businessType !== 'AUTO_PARTS') return res.status(404).json({ success: false, message: 'Not found' });
  if (typeof req.body?.enabled !== 'boolean') return res.status(400).json({ success: false, message: 'Say whether mechanic mode is on or off' });
  await pool.query(`UPDATE businesses SET workshop_mode = $2 WHERE business_id = $1`, [req.tenant.businessId, req.body.enabled]);
  recordAudit(req, { action: 'business.workshop_mode', resource_type: 'business', resource_id: req.tenant.businessId, metadata: { enabled: req.body.enabled } });
  res.json({ success: true, data: { workshop_mode: req.body.enabled } });
};

export const updateCurrent = async (req, res) => {
  const body = req.body || {};
  const updates = [];
  const values = [];

  if ('receipt_settings' in body) {
    const { settings, error } = cleanReceiptSettings(body.receipt_settings);
    if (error) return res.status(400).json({ success: false, message: error });
    // merged into what is stored, so saving one option never resets the others
    values.push(JSON.stringify(settings));
    updates.push(`receipt_settings = receipt_settings || $${values.length}::jsonb`);
  }

  if ('gst_settings' in body) {
    const { settings, error } = cleanGstSettings(body.gst_settings);
    if (error) return res.status(400).json({ success: false, message: error });
    values.push(JSON.stringify(settings));
    updates.push(`gst_settings = gst_settings || $${values.length}::jsonb`);   // merged, so saving one option never resets the others
  }

  if ('packaging_charge' in body) {   // typed in rupees, kept in paise
    const rupees = body.packaging_charge === '' || body.packaging_charge === null ? NaN : Number(body.packaging_charge);
    if (!Number.isFinite(rupees) || rupees < 0 || rupees > 10000) return res.status(400).json({ success: false, message: 'The packaging charge must be from 0 to 10000 rupees' });
    values.push(Math.round(rupees * 100));
    updates.push(`packaging_charge_paise = $${values.length}`);
  }

  for (const [field, validator] of Object.entries(EDITABLE)) {
    if (!(field in body)) continue;
    const error = validator(body[field]);
    if (error) return res.status(400).json({ success: false, message: error });
    values.push(field === 'gstin' && body[field] ? String(body[field]).trim().toUpperCase() : /_prefix$/.test(field) ? String(body[field]).trim().toUpperCase() : field === 'default_language' ? cleanLocale(body[field]) : body[field]);
    updates.push(`${field} = $${values.length}`);
  }

  /* Advancing the wizard is a separate concern from editing a field: the
     settings page sends fields with no step, the wizard sends both. Monotonic
     — going back to re-read step 3 must not reopen the wizard. */
  if (body.onboarding_step != null) {
    const step = Number(body.onboarding_step);
    if (!Number.isInteger(step) || step < 0 || step > ONBOARDING_DONE) {
      return res.status(400).json({ success: false, message: 'Invalid onboarding step' });
    }
    values.push(step);
    updates.push(`onboarding_step = GREATEST(onboarding_step, $${values.length})`);
  }

  // where the main outlet is (the pin on the map): both numbers, or both null to clear it
  let location = null;
  if ('latitude' in body || 'longitude' in body) {
    const clear = body.latitude === null && body.longitude === null;
    const lat = Number(body.latitude); const lng = Number(body.longitude);
    if (!clear && !(Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) {
      return res.status(400).json({ success: false, message: 'Enter a latitude between -90 and 90 and a longitude between -180 and 180' });
    }
    location = clear ? [null, null] : [lat, lng];
  }
  if (!updates.length && location) updates.push('name = name');

  if (!updates.length) {
    return res.status(400).json({ success: false, message: 'Nothing to update' });
  }

  try {
    values.push(req.tenant.businessId);
    const { rows } = await pool.query(
      `UPDATE businesses SET ${updates.join(', ')}, updated_at = CURRENT_TIMESTAMP
       WHERE business_id = $${values.length}
       RETURNING *`,
      values
    );

    if (location) await pool.query(`UPDATE branches SET latitude = $2, longitude = $3 WHERE business_id = $1 AND is_primary`, [req.tenant.businessId, ...location]);
    const b = rows[0];
    recordAudit(req, {
      action: 'business.updated',
      resource_type: 'business',
      resource_id: b.business_id,
      metadata: { fields: Object.keys(body) }
    });
    if (b.onboarding_step >= ONBOARDING_DONE) {
      recordEvent('onboarding_complete', {
        userId: req.auth.userId, businessId: b.business_id
      });
    }

    res.json({
      success: true,
      data: {
        business_id: b.business_id,
        name: b.name,
        business_type: b.business_type,
        gst_enabled: b.gst_enabled,
        currency: b.currency,
        onboarding_step: b.onboarding_step,
        subscription: subscriptionSummary(b)
      }
    });
  } catch (error) {
    console.error('[business] update failed:', error.message);
    res.status(500).json({ success: false, message: 'Could not save your changes' });
  }
};

/* ==========================================================================
   GET /api/businesses/current/subscription
   ========================================================================== */
export const getPhonePrices = async (req, res) => {
  try {
    if (!hasPermission(req.tenant, 'settings')) return res.json({ success: true, data: { show: false } });   // what the business pays is for whoever runs it
    const row = (await pool.query(`SELECT business_type, plan_code FROM businesses WHERE business_id = $1`, [req.tenant.businessId])).rows[0];
    res.json({ success: true, data: await phoneOffer({ businessId: req.tenant.businessId, businessType: row.business_type, planCode: row.plan_code }) });
  } catch (error) {
    console.error('[business] phone prices failed:', error.message);
    res.status(500).json({ success: false, message: 'Could not load the plans' });
  }
};

export const getSubscription = async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT b.*, p.name AS plan_name, p.description AS plan_description, p.features,
              -- the PINNED version's price/limits/features, not the plan's current (possibly
              -- since-changed) ones — see migration 0038's grandfathering comment
              COALESCE(pv.price_monthly_paise, p.price_monthly_paise) AS price_monthly_paise,
              COALESCE(pv.price_yearly_paise, p.price_yearly_paise) AS price_yearly_paise,
              COALESCE(pv.limits, p.limits) AS limits,
              COALESCE(pv.feature_flags, p.feature_flags) AS feature_flags,
              btf.feature_flags AS business_type_feature_flags,
              COALESCE(bfo.overrides, '{}'::jsonb) AS feature_overrides
       FROM businesses b
       LEFT JOIN plans p ON p.plan_code = b.plan_code
       LEFT JOIN plan_versions pv ON pv.plan_version_id = b.plan_version_id
       LEFT JOIN business_type_features btf ON btf.business_type = b.business_type AND btf.plan_code = b.plan_code
       LEFT JOIN LATERAL (
         SELECT jsonb_object_agg(feature_key, enabled) AS overrides FROM business_feature_overrides
         WHERE business_id = b.business_id AND (expires_at IS NULL OR expires_at > CURRENT_TIMESTAMP)
       ) bfo ON true
       WHERE b.business_id = $1`,
      [req.tenant.businessId]
    );
    if (!rows.length) return res.status(404).json({ success: false, message: 'Not found' });

    const b = rows[0];
    const owns = hasPermission(req.tenant, 'settings');   // what the business pays is for whoever runs it, not its waiters
    // A payment link the admin generated for this business, waiting to be paid —
    // custom-priced (Option B), so this is the only place a price appears at all.
    const pending = (await pool.query(
      `SELECT amount_paise, billing_cycle, payment_link_url FROM subscription_orders
       WHERE business_id = $1 AND status = 'PENDING' AND payment_link_url IS NOT NULL
       ORDER BY created_at DESC LIMIT 1`,
      [req.tenant.businessId]
    )).rows[0];

    // add-ons for this kind of business: name and what it does, never a price (the team agrees that on a call); `owned` when switched on for them
    const addons = (await pool.query(
      `SELECT a.addon_key, a.name, a.description,
              COALESCE((SELECT o.enabled FROM business_feature_overrides o WHERE o.business_id = $1 AND o.feature_key = a.addon_key AND (o.expires_at IS NULL OR o.expires_at > CURRENT_TIMESTAMP) LIMIT 1), false) AS owned
         FROM addons a WHERE a.is_active AND (a.business_types IS NULL OR $2 = ANY(a.business_types)) ORDER BY a.sort_order`,
      [req.tenant.businessId, b.business_type]
    )).rows;

    res.json({
      success: true,
      data: {
        ...subscriptionSummary(b),
        addons,
        plan: {
          code: b.plan_code,
          name: b.plan_name,
          description: b.plan_description,
          price_monthly_paise: owns ? b.price_monthly_paise : null,
          price_yearly_paise: owns ? b.price_yearly_paise : null,
          limits: b.limits,
          features: b.features
        },
        pending_payment: pending && owns ? {
          amount: toRupees(pending.amount_paise),
          billing_cycle: pending.billing_cycle,
          payment_link_url: pending.payment_link_url
        } : null
      }
    });
  } catch (error) {
    console.error('[business] subscription read failed:', error.message);
    res.status(500).json({ success: false, message: 'Could not load your subscription' });
  }
};

/* POST /api/businesses/current/subscription/checkout { plan_code, billing_cycle }
   Upgrade yourself: a plan that has a listed price gets a Cashfree link at that price. A plan with no listed price
   ("pricing on request") still goes through the team (admin payment link), so nothing here invents a price. */
export const checkout = async (req, res) => {
  if (!hasPermission(req.tenant, 'settings')) return res.status(403).json({ success: false, message: 'Only the owner or a manager can change the plan' });
  const { plan_code: planCode, billing_cycle: cycle } = req.body || {};
  if (cycle !== 'YEARLY') return res.status(400).json({ success: false, message: 'Plans are sold yearly' });
  try {
    const plan = (await pool.query(`SELECT plan_code, name, price_monthly_paise, price_yearly_paise FROM plans WHERE plan_code = $1 AND is_active AND is_public`, [planCode])).rows[0];
    if (!plan) return res.status(404).json({ success: false, message: 'That plan is not available' });
    const paise = Number(cycle === 'YEARLY' ? plan.price_yearly_paise : plan.price_monthly_paise);
    if (!(paise > 0)) return res.status(409).json({ success: false, message: 'This plan is priced with our team. Write to flowxp.manager@gmail.com and we will send a payment link.' });
    const { rows: [b] } = await pool.query(
      `SELECT b.name, u.name AS owner_name, u.email AS owner_email, u.phone AS owner_phone FROM businesses b JOIN users u ON u.user_id = b.owner_user_id WHERE b.business_id = $1`, [req.tenant.businessId]);
    // one open link per business: an older unpaid one is replaced, so there is never a choice of two prices to pay
    await pool.query(`UPDATE subscription_orders SET status = 'CANCELLED' WHERE business_id = $1 AND status = 'PENDING'`, [req.tenant.businessId]);
    const order = (await pool.query(
      `INSERT INTO subscription_orders (business_id, amount_paise, billing_cycle, plan_code, created_by) VALUES ($1,$2,$3,$4,$5) RETURNING order_id`,
      [req.tenant.businessId, paise, cycle, plan.plan_code, req.auth.userId])).rows[0];
    const linkId = `flowxp-${order.order_id}`;
    let link;
    try {
      link = await createPaymentLink({ linkId, amount: toRupees(paise), purpose: `FlowXP ${plan.name} plan — ${b.name}`, customerName: b.owner_name, customerEmail: b.owner_email, customerPhone: b.owner_phone, returnUrl: `${config.appOrigin}/app/settings/subscription`, notifyUrl: `${config.appOrigin}/api/webhooks/cashfree` });
    } catch (error) {
      await pool.query(`UPDATE subscription_orders SET status = 'CANCELLED' WHERE order_id = $1`, [order.order_id]);
      return res.status(502).json({ success: false, message: error instanceof CashfreeError ? error.message : 'Could not reach the payment page' });
    }
    await pool.query(`UPDATE subscription_orders SET link_id = $1, payment_link_url = $2 WHERE order_id = $3`, [linkId, link.linkUrl, order.order_id]);
    recordAudit(req, { business_id: req.tenant.businessId, action: 'subscription.checkout_started', resource_type: 'subscription_order', resource_id: order.order_id, metadata: { plan: plan.plan_code, billing_cycle: cycle } });
    res.json({ success: true, data: { payment_link_url: link.linkUrl } });
  } catch (error) {
    console.error('[business] checkout failed:', error.message);
    res.status(500).json({ success: false, message: 'Could not start the payment' });
  }
};

/* POST /api/businesses/current/logo — the picture printed at the top of browser receipts */
export const uploadLogo = async (req, res) => {
  if (!req.file) return res.status(400).json({ success: false, message: 'Choose an image to upload' });
  if (!looksLikeImage(req.file.buffer, req.file.mimetype)) return res.status(400).json({ success: false, message: 'That file is not a valid JPEG, PNG or WebP image' });
  const old = (await pool.query('SELECT receipt_settings FROM businesses WHERE business_id = $1', [req.tenant.businessId])).rows[0]?.receipt_settings?.logo_url;
  let url;
  try {
    url = await putFile({ key: `logos/${req.tenant.businessId}/logo-${uniqueStamp()}${EXT_BY_MIME[req.file.mimetype]}`, buffer: req.file.buffer, contentType: req.file.mimetype });
  } catch (error) {
    console.error('[business] logo upload failed:', error.message);
    return res.status(502).json({ success: false, message: 'Could not save the logo. Try again in a moment.' });
  }
  // The black and white dots for thermal printers are made here from the picture (the website's own are the fallback) and saved in the same write. A picture without valid dots
  // replaces the old ones with nothing, because the old dots would print the previous logo; the answer says so (`thermal: false`) so the screen can tell the person.
  let bits = await logoBitsFrom(req.file.buffer).catch((error) => { console.error('[business] logo dots failed:', error.message); return null; });
  if (!bits) try { const sent = typeof req.body?.bits === 'string' ? JSON.parse(req.body.bits) : null; if (validLogoBits(sent)) bits = { w: sent.w, h: sent.h, data: sent.data }; } catch { /* no dots */ }
  await pool.query("UPDATE businesses SET receipt_settings = (receipt_settings - 'logo_bits') || $1::jsonb, updated_at = CURRENT_TIMESTAMP WHERE business_id = $2", [JSON.stringify({ logo_url: url, ...(bits ? { logo_bits: bits } : {}) }), req.tenant.businessId]);
  if (old) removeFile(old, req.tenant.businessId);
  recordAudit(req, { action: 'business.logo_uploaded', resource_type: 'business', resource_id: req.tenant.businessId });
  res.json({ success: true, data: { logo_url: url, thermal: Boolean(bits) } });
};

/* DELETE /api/businesses/current/logo */
export const removeLogo = async (req, res) => {
  const old = (await pool.query('SELECT receipt_settings FROM businesses WHERE business_id = $1', [req.tenant.businessId])).rows[0]?.receipt_settings?.logo_url;
  await pool.query("UPDATE businesses SET receipt_settings = receipt_settings - 'logo_url' - 'logo_bits', updated_at = CURRENT_TIMESTAMP WHERE business_id = $1", [req.tenant.businessId]);
  if (old) removeFile(old, req.tenant.businessId);
  res.json({ success: true, data: { logo_url: null } });
};

/* POST /api/businesses/current/restore  (the backup ZIP as the request body; ?confirm=1 to do it, otherwise a preview that changes nothing)
   Adds what the backup has and this business does not, and leaves everything that is here alone (see modules/restore.js). The preview and the real run are the same code; the
   preview rolls back. Owner only. */
export const restoreBackup = async (req, res) => {
  const body = req.body;
  if (!Buffer.isBuffer(body) || !body.length) return res.status(400).json({ success: false, message: 'Choose the backup ZIP file to restore from' });
  const confirm = req.query.confirm === '1' || req.query.confirm === 'true';
  const client = await pool.connect();
  try {
    const files = unzip(body);
    await client.query('BEGIN');
    const report = await restoreInto(client, req.tenant.businessId, files);
    if (confirm) {
      await client.query('COMMIT');
      recordAudit(req, { action: 'business.backup_restored', resource_type: 'business', resource_id: req.tenant.businessId, metadata: { bytes: body.length, source: report.source, totals: report.totals } });
    } else await client.query('ROLLBACK');
    res.json({ success: true, data: { applied: confirm, ...report } });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    if (error instanceof RestoreError) return res.status(error.status).json({ success: false, message: error.message });
    throw error;
  } finally { client.release(); }
};

/* GET /api/businesses/current/backup: every record of this business as a ZIP of CSV files (the owner's own copy; see modules/backup.js) */
export const downloadBackup = async (req, res) => {
  const bytes = await backupZip(req.tenant.businessId);
  recordAudit(req, { action: 'business.backup_downloaded', resource_type: 'business', resource_id: req.tenant.businessId, metadata: { bytes: bytes.length } });
  res.set('Content-Type', 'application/zip');
  res.set('Content-Disposition', `attachment; filename="flowxp-backup-${await businessToday(req.tenant.businessId)}.zip"`);
  res.send(bytes);
};

/* GET /businesses/current/start-fresh: may this owner still wipe the trial data? */
export const startFreshStatus = async (req, res) => res.json({ success: true, data: { allowed: await canStartFresh(pool, req.tenant.businessId) } });

/* POST /businesses/current/start-fresh { confirm: 'START FRESH' }: owner only, trial only, one transaction */
export const startFreshRun = async (req, res) => {
  if (String(req.body?.confirm || '').trim().toUpperCase() !== 'START FRESH') return res.status(400).json({ success: false, message: 'Type START FRESH to confirm.' });
  if (!(await canStartFresh(pool, req.tenant.businessId))) return res.status(409).json({ success: false, message: 'Start fresh is only available during the free trial, before the first paid plan.' });
  const client = await pool.connect();
  let cleared;
  try { await client.query('BEGIN'); cleared = await startFresh(client, req.tenant.businessId); await client.query('COMMIT'); }
  catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; } finally { client.release(); }
  recordAudit(req, { action: 'business.start_fresh', resource_type: 'business', resource_id: req.tenant.businessId, metadata: { cleared } });
  res.json({ success: true, message: 'Your trial data is cleared. Numbering starts again from 1.', data: { cleared } });
};
