/*
 * The catalogue billing works from.
 *
 * current_stock lives on this table as a maintained cache — every write to it
 * happens alongside a row in inventory_transactions (see inventory.controller
 * and invoices.controller), so the two can never drift as long as nothing
 * writes to current_stock directly. This file never does.
 */
import pool from '../config/database.js';
import { hasPermission } from '../middleware/auth.js';
import { recordAudit } from '../modules/events.js';
import { toPaise, toRupees } from '../utils/money.js';
import { cleanNames, fillNames } from '../modules/ai/productNames.js';
import { checkName, firstError } from '../utils/validate.js';
import { moveStock, stockAt } from '../modules/stock.js';
import { outletSettingsFor } from '../modules/menu.js';
import { EXT_BY_MIME, putFile, uniqueStamp, removeFile } from '../modules/storage.js';
import { looksLikeImage } from '../middleware/upload.js';
import { branchFilter } from '../utils/scope.js';
import { loadRecipes, recipeCostPaise, recipeMargin } from '../modules/recipes.js';
import { generateSku } from '../modules/sku.js';
import { addAlias, barcodeOwner, cleanBarcode, cleanCode, findByCode, IdentityError, searchClause } from '../modules/productIdentity.js';
import { autoSkuOn, getRetailSettings, isRetail } from '../modules/retailSettings.js';
import { pickRate } from '../modules/taxRates.js';
import { offerMap, popularIds } from '../modules/shelves.js';
import { sharedName } from '../modules/sharedBarcodes.js';

const fail = (res, status, message, extra = {}) => res.status(status).json({ success: false, message, ...extra });

/* A category or supplier id in the body is only a claim: it must belong to this business, or a product could point at
   (and, through the list's joins, show the name of) another business's category. */
const ownsRefs = async (db, businessId, body) => {
  if (body.category_id && !(await db.query(`SELECT 1 FROM categories WHERE category_id = $1 AND business_id = $2`, [body.category_id, businessId])).rows.length) return 'Category not found';
  if (body.supplier_id && !(await db.query(`SELECT 1 FROM suppliers WHERE supplier_id = $1 AND business_id = $2`, [body.supplier_id, businessId])).rows.length) return 'Supplier not found';
  return null;
};

/** '' → null, otherwise trimmed; a barcode or ERP code is checked as the identifier it is. Throws IdentityError. */
const identifier = (field, value) => {
  if (value == null || String(value).trim() === '') return null;
  if (field === 'barcode') return cleanBarcode(value);
  if (field === 'erp_code') return cleanCode(value, 'ERP code');
  const text = String(value).trim();
  if (text.length > 64) throw new IdentityError(400, 'BAD_CODE', 'A SKU is up to 64 characters');
  return text;
};

/* The selling price may not exceed the printed MRP: it is the legal ceiling for packaged goods in India. */
const mrpProblem = (sellingPaise, mrpPaise) => (mrpPaise != null && sellingPaise > mrpPaise ? 'The selling price cannot be above the MRP' : null);

/** A unique-violation, said in words: which identifier clashed and with whom. */
const clashMessage = async (error, businessId, values = {}) => {
  const constraint = String(error.constraint || '');
  if (constraint.includes('barcode')) {
    const owner = values.barcode ? await barcodeOwner(pool, businessId, values.barcode) : null;
    return { status: 409, code: 'BARCODE_IN_USE', message: owner ? `This barcode is already assigned to ${owner.name}.` : 'This barcode is already assigned to another product.', data: owner ? { product_id: owner.product_id, name: owner.name } : undefined };
  }
  if (constraint.includes('sku')) return { status: 409, code: 'SKU_IN_USE', message: 'Another product already has that SKU.' };
  if (constraint.includes('erp')) return { status: 409, code: 'ERP_IN_USE', message: 'Another product already has that ERP code.' };
  return { status: 409, code: 'DUPLICATE', message: 'A product with that SKU or barcode already exists' };
};

/* Products are one shared menu. When the request is for one outlet, show that
   outlet's stock, price and availability instead of the business-wide ones. */
const forOutlet = async (rows, tenant) => {
  const branchId = tenant.scopeBranchId;
  if (branchId == null || !rows.length) return rows;
  const ids = rows.map((r) => r.product_id);
  const [stock, settings] = await Promise.all([stockAt(pool, branchId, ids), outletSettingsFor(pool, branchId, ids)]);
  return rows.map((r) => {
    const s = settings.get(r.product_id);
    return { ...r, shared_selling_price_paise: r.selling_price_paise, current_stock: stock.get(r.product_id), selling_price_paise: s?.price_paise ?? r.selling_price_paise, is_available: s ? s.is_available : true, price_overridden: s?.price_paise != null };
  });
};

/* What one of each sold item costs you, and what is left of its price: from its
   recipe (at the viewer's outlet) when it has one, else what you pay for it.
   Pre-tax, like the recipe editor; ingredients and packaging get none. */
const withCosts = async (rows, tenant) => {
  const dishes = rows.filter((r) => r.kind === 'DISH').map((r) => r.product_id);
  if (!dishes.length) return rows;
  const recipes = await loadRecipes(pool, tenant.businessId, dishes, tenant.scopeBranchId ?? null);
  return rows.map((r) => {
    if (r.kind !== 'DISH') return r;
    const recipe = recipes.get(r.product_id);
    const costPaise = recipe?.length ? recipeCostPaise(recipe) : Number(r.purchase_price_paise) || null;
    if (!costPaise) return { ...r, cost_source: null };
    const m = recipeMargin(costPaise, r.selling_price_paise);
    return { ...r, cost_source: recipe?.length ? 'recipe' : 'purchase', unit_cost_paise: costPaise, margin_pct: m.gross_margin_pct };
  });
};

/* What the shop paid, and the margin it implies, is for people who buy, stock, price or report: a waiter or cashier's list carries the selling price only. */
export const seesCost = (tenant) => ['products', 'inventory', 'purchases', 'reports'].some((p) => hasPermission(tenant, p));
const COST_FIELDS = ['purchase_price', 'unit_cost', 'margin_pct', 'cost_source'];
export const withoutCost = (product) => { const out = { ...product }; for (const f of COST_FIELDS) delete out[f]; return out; };
const reading = (tenant) => (seesCost(tenant) ? asProduct : (row) => withoutCost(asProduct(row)));

const asProduct = (row) => ({
  product_id: row.product_id,
  category_id: row.category_id,
  category_name: row.category_name,
  brand_id: row.brand_id,
  brand_name: row.brand_name,
  supplier_id: row.supplier_id,
  name: row.name,
  name_i18n: row.name_i18n || {},
  kind: row.kind,
  food_type: row.food_type || null,
  is_combo: Boolean(row.is_combo),
  lead_time_days: row.lead_time_days,
  modifier_group_ids: row.modifier_group_ids || [],
  sku: row.sku,
  barcode: row.barcode,
  erp_code: row.erp_code || null,
  is_quick: Boolean(row.is_quick),
  track_expiry: Boolean(row.track_expiry),
  price_includes_tax: Boolean(row.price_includes_tax),
  tax_rate_id: row.tax_rate_id ?? null,
  mrp: row.mrp_paise == null ? null : toRupees(row.mrp_paise),
  unit: row.unit,
  description: row.description,
  image_url: row.image_url,
  selling_price: toRupees(row.selling_price_paise),
  // The price every outlet without its own override charges: what an edit form must show and save.
  shared_price: toRupees(row.shared_selling_price_paise ?? row.selling_price_paise),
  purchase_price: toRupees(row.purchase_price_paise),
  tax_rate: Number(row.tax_rate),
  cess_rate: Number(row.cess_rate || 0),
  hsn_sac: row.hsn_sac,
  track_inventory: row.track_inventory,
  current_stock: Number(row.current_stock),
  min_stock: Number(row.min_stock),
  low_stock: row.track_inventory && Number(row.current_stock) <= Number(row.min_stock),
  status: row.status,
  is_available: row.is_available !== false,
  price_overridden: Boolean(row.price_overridden),
  ...(row.cost_source !== undefined ? { cost_source: row.cost_source, unit_cost: row.cost_source ? toRupees(row.unit_cost_paise) : null, margin_pct: row.cost_source ? row.margin_pct : null } : {})
});

/* shops whose goods carry a printed MRP that already includes GST: a new product there starts with "Price includes GST" on */
export const MRP_TYPES = ['RETAIL', 'SUPERMARKET', 'CLOTHING', 'PHARMACY', 'ELECTRONICS'];
const KINDS = ['DISH', 'INGREDIENT', 'PACKAGING'];
const FOOD_TYPES = ['VEG', 'NON_VEG', 'EGG'];
/* '' or null clears the mark; anything else must be one of the three. Returns [value, error]. */
const foodType = (v) => (v == null || v === '' ? [null, null] : FOOD_TYPES.includes(String(v).toUpperCase()) ? [String(v).toUpperCase(), null] : [null, 'Choose veg, non-veg or egg']);

const SELECT = `
  SELECT p.*, c.name AS category_name, br.name AS brand_name,
         COALESCE((SELECT array_agg(pg.group_id ORDER BY pg.group_id) FROM product_modifier_groups pg WHERE pg.product_id = p.product_id), '{}') AS modifier_group_ids
  FROM products p
  LEFT JOIN categories c ON c.category_id = p.category_id
  LEFT JOIN brands br ON br.brand_id = p.brand_id
  WHERE p.business_id = $1
`;

/* ==========================================================================
   GET /api/products
   ========================================================================== */
export const list = async (req, res) => {
  const { search, category_id, brand_id, low_stock, kind, status = 'ACTIVE' } = req.query;
  const clauses = [];
  const values = [req.tenant.businessId];

  if (status !== 'all') { values.push(status); clauses.push(`p.status = $${values.length}`); }
  if (kind) { values.push(String(kind).toUpperCase()); clauses.push(`p.kind = $${values.length}`); }
  // a salon's services have their own screens (/api/salon/services); they are not stock to buy, count or sell as products
  else clauses.push(`p.kind <> 'SERVICE'`);
  // one id, or several joined by commas: two categories with one name share a tab on the billing screen
  if (category_id) { values.push(String(category_id).split(',').map(Number)); clauses.push(`p.category_id = ANY($${values.length}::int[])`); }
  if (brand_id) { values.push(Number(brand_id)); clauses.push(`p.brand_id = $${values.length}`); }
  const searched = searchClause(search, values);
  if (searched) clauses.push(searched);
  if (req.query.quick === 'true') clauses.push('p.is_quick');
  // the Popular and Offers shelves: the products that really sell here, and the ones an offer is running on today
  const offers = await offerMap(req.tenant);
  if (req.query.shelf === 'popular') { values.push(await popularIds(req.tenant)); clauses.push(`p.product_id = ANY($${values.length}::int[])`); }
  else if (req.query.shelf === 'offers') { values.push([...offers.keys()]); clauses.push(`p.product_id = ANY($${values.length}::int[])`); }
  if (low_stock === 'true') {
    if (req.tenant.scopeBranchId != null) {
      values.push(req.tenant.scopeBranchId);
      clauses.push(`p.track_inventory AND COALESCE((SELECT quantity FROM branch_stock bs WHERE bs.product_id = p.product_id AND bs.branch_id = $${values.length}), 0) <= p.min_stock`);
    } else clauses.push(`p.track_inventory AND p.current_stock <= p.min_stock`);
  }

  // paging is opt-in (the till still loads its whole catalogue); a big catalogue's screens ask for a page
  const limit = Math.min(Math.max(Math.trunc(Number(req.query.limit)) || 0, 0), 500);
  const offset = Math.max(Math.trunc(Number(req.query.offset)) || 0, 0);
  const { rows } = await pool.query(
    `${SELECT} ${clauses.map((c) => `AND ${c}`).join(' ')} ORDER BY p.name, p.product_id${limit ? ` LIMIT ${limit} OFFSET ${offset}` : ''}`,
    values
  );
  res.json({ success: true, data: (await withCosts(await forOutlet(rows, req.tenant), req.tenant)).map(reading(req.tenant)).map((p) => (offers.has(p.product_id) ? { ...p, offer_label: offers.get(p.product_id) } : p)) });
};

/* GET /api/products/shelves — the ids on the Popular shelf (best sellers first) and the products with an offer on today, each with its badge.
   The phone keeps its own copy of the catalogue, so it asks for these two small lists and looks the products up on the device. */
export const shelves = async (req, res) => {
  const offers = await offerMap(req.tenant);
  res.json({ success: true, data: { popular: await popularIds(req.tenant), offers: [...offers].map(([product_id, label]) => ({ product_id, label })) } });
};

/* One product by id or, given a barcode, by scan — the billing screen's two
   ways of finding a product are the same lookup with a different key. */
export const get = async (req, res) => {
  const { rows } = await pool.query(`${SELECT} AND p.product_id = $2`, [req.tenant.businessId, req.params.id]);
  if (!rows.length) return res.status(404).json({ success: false, message: 'Not found' });
  res.json({ success: true, data: reading(req.tenant)((await withCosts(await forOutlet(rows, req.tenant), req.tenant))[0]) });
};

export const findByBarcode = async (req, res) => {
  const { rows } = await pool.query(
    `${SELECT} AND p.status = 'ACTIVE' AND p.product_id IN (SELECT product_id FROM product_barcodes WHERE business_id = $1 AND barcode = $2)`,
    [req.tenant.businessId, String(req.params.barcode).trim()]
  );
  if (!rows.length) return res.status(404).json({ success: false, message: 'No product with that barcode' });
  res.json({ success: true, data: reading(req.tenant)((await forOutlet(rows, req.tenant))[0]) });
};

/* GET /api/products/lookup/:code — a scan or typed code that may be a barcode, SKU, ERP code or supplier code. One
   match is the product; several (a code two suppliers share) is a list for the person to choose from. */
export const lookup = async (req, res) => {
  const found = (await findByCode(pool, req.tenant.businessId, req.params.code)).filter((m) => m.status === 'ACTIVE');
  if (!found.length) return fail(res, 404, 'No product with that code');
  const { rows } = await pool.query(`${SELECT} AND p.product_id = ANY($2::int[])`, [req.tenant.businessId, found.map((m) => m.product_id)]);
  const how = new Map(found.map((m) => [m.product_id, m.matched_on]));
  const data = (await forOutlet(rows, req.tenant)).map((r) => ({ ...reading(req.tenant)(r), matched_on: how.get(r.product_id) }));
  res.json({ success: true, data, ambiguous: data.length > 1 });
};

/* ==========================================================================
   POST /api/products
   ========================================================================== */
export const create = async (req, res) => {
  const body = req.body || {};
  const error = firstError([checkName(body.name, 'Product name')]);
  if (error) return res.status(400).json({ success: false, message: error });

  let sellingPaise, purchasePaise;
  try {
    sellingPaise = toPaise(body.selling_price ?? 0);
    purchasePaise = toPaise(body.purchase_price ?? 0);
  } catch {
    return res.status(400).json({ success: false, message: 'Prices must be numbers' });
  }
  if (sellingPaise < 0 || purchasePaise < 0) {
    return res.status(400).json({ success: false, message: 'Prices cannot be negative' });
  }

  const kind = body.kind ? String(body.kind).toUpperCase() : 'DISH';
  if (!KINDS.includes(kind)) return res.status(400).json({ success: false, message: 'Kind must be DISH, INGREDIENT or PACKAGING' });
  const [food, foodError] = foodType(body.food_type);
  if (foodError) return res.status(400).json({ success: false, message: foodError });
  if (body.brand_id && !(await pool.query(`SELECT 1 FROM brands WHERE brand_id = $1 AND business_id = $2`, [body.brand_id, req.tenant.businessId])).rows.length) {
    return res.status(400).json({ success: false, message: 'Brand not found' });
  }

  const trackInventory = body.track_inventory !== false;
  // a named GST rate chosen from the business's list sets the number with it
  let namedRate = null;
  try { namedRate = await pickRate(pool, req.tenant.businessId, body.tax_rate_id); } catch (e) { return fail(res, e.status || 400, e.message); }
  if (namedRate) body.tax_rate = namedRate.rate;

  const refProblem = await ownsRefs(pool, req.tenant.businessId, body);
  if (refProblem) return fail(res, 400, refProblem);
  // a category given by name (the suggestion from the item's name) is the shop's own of that name, or is made with the product
  const newCategory = !body.category_id && body.category_name != null ? String(body.category_name).replace(/\s+/g, ' ').trim() : '';
  if (newCategory && checkName(newCategory, 'Category name')) return fail(res, 400, checkName(newCategory, 'Category name'));
  let mrpPaise = null;
  if (body.mrp != null && body.mrp !== '') {
    try { mrpPaise = toPaise(body.mrp); } catch { return fail(res, 400, 'MRP must be a number'); }
    if (mrpPaise < 0) return fail(res, 400, 'MRP cannot be negative');
  }
  const priceProblem = mrpProblem(sellingPaise, mrpPaise);
  if (priceProblem) return fail(res, 400, priceProblem);

  let sku; let barcode; let erpCode; const aliases = [];
  try {
    sku = identifier('sku', body.sku);
    barcode = identifier('barcode', body.barcode);
    erpCode = identifier('erp_code', body.erp_code);
    for (const a of Array.isArray(body.aliases) ? body.aliases : []) aliases.push(a);
  } catch (identityError) {
    if (identityError instanceof IdentityError) return fail(res, identityError.status, identityError.message, { code: identityError.code });
    throw identityError;
  }
  const settings = isRetail(req.tenant) ? await getRetailSettings(pool, req.tenant.businessId) : null;
  if (settings?.require_barcode && !barcode) return fail(res, 400, 'Add a barcode: your product settings ask for one on every product.', { code: 'BARCODE_REQUIRED' });
  const generate = !sku && settings && autoSkuOn(req.tenant, settings);
  const categoryName = body.category_id ? (await pool.query(`SELECT name FROM categories WHERE category_id = $1`, [body.category_id])).rows[0]?.name : newCategory || null;

  const client = await pool.connect();
  // the connection goes back as soon as the product is saved: what follows uses the pool, and holding one while
  // waiting for another is how a burst of cashiers would starve each other of connections
  let released = false;
  const release = () => { if (!released) { released = true; client.release(); } };
  let productId;
  try {
    // a generated SKU is taken and the product saved in one transaction; a clash with a hand-typed SKU just takes the next number
    for (let attempt = 0; ; attempt++) {
      await client.query('BEGIN');
      try {
        let categoryId = body.category_id || null;
        if (newCategory) {
          await client.query(`SELECT pg_advisory_xact_lock(7311, $1)`, [req.tenant.businessId]);   // two tills adding at once make one category
          const have = await client.query(`SELECT category_id FROM categories WHERE business_id = $1 AND lower(name) = lower($2) ORDER BY category_id LIMIT 1`, [req.tenant.businessId, newCategory]);
          categoryId = (have.rows[0] || (await client.query(`INSERT INTO categories (business_id, name) VALUES ($1,$2) RETURNING category_id`, [req.tenant.businessId, newCategory])).rows[0]).category_id;
        }
        const made = generate ? await generateSku(client, { businessId: req.tenant.businessId, categoryName, name: body.name }) : sku;
        const { rows } = await client.query(
          `INSERT INTO products
             (business_id, category_id, supplier_id, name, sku, barcode, unit,
              selling_price_paise, purchase_price_paise, tax_rate, hsn_sac,
              track_inventory, current_stock, min_stock, description, kind, food_type, brand_id, mrp_paise, erp_code, track_expiry, price_includes_tax, tax_rate_id)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23)
           RETURNING product_id`,
          [
            req.tenant.businessId,
            categoryId,
            body.supplier_id || null,
            String(body.name).trim(),
            made,
            barcode,
            body.unit ? String(body.unit).trim() : 'pc',
            sellingPaise,
            purchasePaise,
            Number(body.tax_rate) || 0,
            body.hsn_sac ? String(body.hsn_sac).trim() : null,
            trackInventory,
            0,   // opening stock is added below, through moveStock, so outlet and total agree
            Number(body.min_stock) || 0,
            body.description ? String(body.description).trim() : null,
            kind,
            food,
            body.brand_id || null,
            mrpPaise,
            erpCode,
            body.track_expiry === true,
            // goods sold at the MRP on the pack: a shop's new product has GST inside its price unless the form says otherwise
            typeof body.price_includes_tax === 'boolean' ? body.price_includes_tax : MRP_TYPES.includes(req.tenant.businessType),
            namedRate?.id ?? null
          ]
        );
        productId = rows[0].product_id;
        if (Number(body.cess_rate) > 0) await client.query('UPDATE products SET cess_rate = $2 WHERE product_id = $1', [productId, Number(body.cess_rate)]);
        for (const alias of aliases) await addAlias(client, { businessId: req.tenant.businessId, productId, alias, userId: req.auth.userId });
        await client.query('COMMIT');
        sku = made;
        break;
      } catch (inner) {
        await client.query('ROLLBACK').catch(() => {});
        if (generate && inner.code === '23505' && String(inner.constraint).includes('sku') && attempt < 3) continue;
        throw inner;
      }
    }
    release();

    /* Opening stock is itself a stock movement — it goes through the same
       ledger a sale or a purchase does, so "where did this product's stock
       come from" always has one answer: the transactions table. */
    if (trackInventory && Number(body.opening_stock) > 0) {
      await moveStock(pool, { businessId: req.tenant.businessId, branchId: req.tenant.branchId, productId, delta: Number(body.opening_stock) });
      await pool.query(
        `INSERT INTO inventory_transactions
           (business_id, branch_id, product_id, transaction_type, quantity, reference_type, created_by)
         VALUES ($1,$2,$3,'OPENING',$4,'manual',$5)`,
        [req.tenant.businessId, req.tenant.branchId, productId, Number(body.opening_stock), req.auth.userId]
      );
    }

    recordAudit(req, { action: 'product.created', resource_type: 'product', resource_id: productId, metadata: { sku, sku_generated: Boolean(generate), barcode, erp_code: erpCode, ...(body._via ? { via: body._via } : {}) } });
    if (body.name_i18n) await pool.query('UPDATE products SET name_i18n = $3::jsonb WHERE business_id = $1 AND product_id = $2', [req.tenant.businessId, productId, JSON.stringify(cleanNames(body.name_i18n))]);
    else void fillNames(req.tenant.businessId, productId, String(body.name).trim());
    const { rows: full } = await pool.query(`${SELECT} AND p.product_id = $2`, [req.tenant.businessId, productId]);
    res.status(201).json({ success: true, data: asProduct(full[0]) });
  } catch (dbError) {
    if (dbError instanceof IdentityError) return fail(res, dbError.status, dbError.message, { code: dbError.code });
    if (dbError.code === '23505') {
      const clash = await clashMessage(dbError, req.tenant.businessId, { barcode });
      return fail(res, clash.status, clash.message, { code: clash.code, data: clash.data });
    }
    console.error('[products] create failed:', dbError.message);
    fail(res, 500, 'Could not create the product');
  } finally {
    release();
  }
};

/* ==========================================================================
   GET /api/products/pos-catalog?after=<product_id>&limit=  (keyset pages)

   The till's offline copy of the catalogue: compact rows with every barcode, in product_id order, so a phone can keep
   a whole supermarket (barcode -> product, name search) and keep scanning with no connection. Prices and stock follow
   the outlet being worked in, like the list.
   ========================================================================== */
const POS_SELECT = `SELECT p.*, c.name AS category_name,
            COALESCE((SELECT array_agg(b.barcode ORDER BY b.barcode_id) FROM product_barcodes b WHERE b.product_id = p.product_id), '{}') AS barcodes,
            COALESCE((SELECT array_agg(pg.group_id ORDER BY pg.group_id) FROM product_modifier_groups pg WHERE pg.product_id = p.product_id), '{}') AS modifier_group_ids
     FROM products p LEFT JOIN categories c ON c.category_id = p.category_id`;

/** Catalogue rows as the till keeps them (this outlet's price and stock), for the pos-catalog pages and the sync deltas alike. */
const posShape = async (rows, tenant) => {
  const shaped = await forOutlet(rows, tenant);
  const barcodes = new Map(rows.map((r) => [r.product_id, r.barcodes]));
  // a pharmacy's phone also keeps what a medicine is (strength, maker, salt) and whether it needs a prescription or tracks batches and expiry
  const details = new Map();
  const wholesale = new Map();
  if (['WHOLESALE', 'DISTRIBUTOR'].includes(tenant.businessType) && rows.length) {
    const ids = rows.map((r) => r.product_id);
    const d = await pool.query(`SELECT product_id, wholesale_price_paise, moq, sale_unit FROM wholesale_item_details WHERE business_id = $1 AND product_id = ANY($2::int[])`, [tenant.businessId, ids]);
    const u = await pool.query(`SELECT product_id, unit_name, factor FROM wholesale_product_units WHERE business_id = $1 AND product_id = ANY($2::int[]) ORDER BY factor`, [tenant.businessId, ids]);
    for (const x of d.rows) wholesale.set(x.product_id, { wholesale_price: x.wholesale_price_paise == null ? null : toRupees(x.wholesale_price_paise), moq: Number(x.moq), sale_unit: x.sale_unit, units: [] });
    for (const x of u.rows) { if (!wholesale.has(x.product_id)) wholesale.set(x.product_id, { wholesale_price: null, moq: 1, sale_unit: null, units: [] }); wholesale.get(x.product_id).units.push({ unit_name: x.unit_name, factor: Number(x.factor) }); }
  }
  if (tenant.businessType === 'PHARMACY' && rows.length) {
    const found = await pool.query(
      `SELECT product_id, manufacturer, strength, dosage_form, salt_composition, schedule_class, prescription_required, batch_tracking, expiry_tracking
       FROM pharmacy_item_details WHERE business_id = $1 AND product_id = ANY($2::int[])`, [tenant.businessId, rows.map((r) => r.product_id)]);
    for (const d of found.rows) details.set(d.product_id, d);
  }
  return shaped.map((r) => {
    const p = asProduct(r);
    const d = details.get(r.product_id);
    return {
      product_id: p.product_id, name: p.name, name_i18n: p.name_i18n, sku: p.sku, barcodes: barcodes.get(r.product_id), unit: p.unit, selling_price: p.selling_price, mrp: p.mrp, tax_rate: p.tax_rate, cess_rate: p.cess_rate, price_includes_tax: p.price_includes_tax, image_url: p.image_url,
      track_inventory: p.track_inventory, current_stock: p.current_stock, category_name: p.category_name, is_quick: p.is_quick, is_available: p.is_available, modifier_group_ids: p.modifier_group_ids,
      ...(['WHOLESALE', 'DISTRIBUTOR'].includes(tenant.businessType) ? { wholesale: wholesale.get(r.product_id) ?? null } : {}),
      ...(tenant.businessType === 'PHARMACY' ? {
        pharmacy: d ? {
          manufacturer: d.manufacturer, strength: d.strength, dosage_form: d.dosage_form, salt_composition: d.salt_composition, schedule_class: d.schedule_class,
          prescription_required: Boolean(d.prescription_required), batch_tracking: Boolean(d.batch_tracking), expiry_tracking: Boolean(d.expiry_tracking)
        } : null
      } : {})
    };
  });
};

/** The sellable products among these ids, shaped for the till. Archived, services and other businesses' ids are simply absent. */
export const posRowsByIds = async (tenant, ids) => {
  if (!ids.length) return [];
  const { rows } = await pool.query(
    `${POS_SELECT} WHERE p.business_id = $1 AND p.status = 'ACTIVE' AND p.kind NOT IN ('SERVICE','INGREDIENT','PACKAGING') AND p.product_id = ANY($2::int[]) ORDER BY p.product_id`, [tenant.businessId, ids]);
  return posShape(rows, tenant);
};

export const posCatalog = async (req, res) => {
  const after = Math.max(0, Math.trunc(Number(req.query.after)) || 0);
  const limit = Math.min(Math.max(Math.trunc(Number(req.query.limit)) || 1000, 1), 2000);
  const { rows } = await pool.query(
    `${POS_SELECT} WHERE p.business_id = $1 AND p.status = 'ACTIVE' AND p.kind NOT IN ('SERVICE','INGREDIENT','PACKAGING') AND p.product_id > $2
     ORDER BY p.product_id LIMIT ${limit}`, [req.tenant.businessId, after]
  );
  res.json({ success: true, data: await posShape(rows, req.tenant), meta: { next_after: rows.length === limit ? rows[rows.length - 1].product_id : null } });
};

/* ==========================================================================
   POST /api/products/quick  (permission product_quick_add + billing)

   A missing product made from the till: only name, category, price, MRP, GST, unit and the scanned barcode are taken.
   It is the ordinary product service (SKU generation, barcode rules, MRP ceiling, audit), not a second copy of it.
   ========================================================================== */
/* GET /api/products/shared-name/:code — the name other shops in the shared barcode list use (modules/sharedBarcodes.js). Only a shop that joined may ask. */
export const sharedBarcodeName = async (req, res) => {
  const joined = (await pool.query(`SELECT share_barcode_names FROM businesses WHERE business_id = $1`, [req.tenant.businessId])).rows[0]?.share_barcode_names;
  res.json({ success: true, data: joined ? await sharedName(pool, String(req.params.code), req.tenant.businessId) : null });
};

export const quickCreate = async (req, res) => {
  const b = req.body || {};
  let price = null;
  try { price = toPaise(b.selling_price ?? 0); } catch { return fail(res, 400, 'Selling price must be a number'); }
  if (!(price > 0)) return fail(res, 400, 'Enter the selling price');
  // What is on the shelf, if the person knows. Blank means "not counting this yet": a tracked item with nothing in
  // stock could not be sold at all, and a cashier must never be stopped by an item that is physically in front of them.
  const counted = b.opening_stock != null && String(b.opening_stock).trim() !== '';
  if (counted && !(Number(b.opening_stock) >= 0)) return fail(res, 400, 'Stock on hand must be zero or more');
  req.body = {
    name: b.name, category_id: b.category_id, category_name: b.category_name, selling_price: b.selling_price, mrp: b.mrp, tax_rate: b.tax_rate, unit: b.unit, barcode: b.barcode,
    ...(typeof b.price_includes_tax === 'boolean' ? { price_includes_tax: b.price_includes_tax } : {}),
    track_inventory: counted, ...(counted ? { opening_stock: Number(b.opening_stock) } : {}), _via: 'till'
  };
  return create(req, res);
};

/* ==========================================================================
   PATCH /api/products/:id

   Pricing and stock levels are corrected here directly; the current_stock
   NUMBER itself is not — that only ever moves through a transaction (a sale,
   a purchase, or an explicit adjustment in inventory.controller.js), so this
   allowlist excludes it on purpose.
   ========================================================================== */
const EDITABLE = ['name', 'category_id', 'supplier_id', 'brand_id', 'sku', 'barcode', 'erp_code', 'is_quick', 'track_expiry', 'price_includes_tax', 'tax_rate_id', 'unit',
  'tax_rate', 'cess_rate', 'hsn_sac', 'min_stock', 'status', 'description', 'kind', 'lead_time_days', 'food_type'];
/* What the audit log keeps a before and after for: the things that decide what a product is called and what it sells for. */
const TRACKED = ['name', 'sku', 'barcode', 'erp_code', 'unit', 'tax_rate', 'category_id', 'status', 'selling_price_paise', 'purchase_price_paise', 'mrp_paise'];

export const update = async (req, res) => {
  const body = req.body || {};
  const updates = [];
  const values = [];

  const before = (await pool.query(`SELECT * FROM products WHERE business_id = $1 AND product_id = $2`, [req.tenant.businessId, req.params.id])).rows[0];
  if (!before) return fail(res, 404, 'Not found');
  if ('is_quick' in body && typeof body.is_quick !== 'boolean') return fail(res, 400, 'is_quick must be true or false');
  if ('track_expiry' in body && typeof body.track_expiry !== 'boolean') return fail(res, 400, 'track_expiry must be true or false');
  if ('price_includes_tax' in body && typeof body.price_includes_tax !== 'boolean') return fail(res, 400, 'price_includes_tax must be true or false');
  const refProblem = await ownsRefs(pool, req.tenant.businessId, body);
  if (refProblem) return fail(res, 400, refProblem);
  try {
    for (const field of ['sku', 'barcode', 'erp_code']) if (field in body) body[field] = identifier(field, body[field]);
  } catch (identityError) {
    if (identityError instanceof IdentityError) return fail(res, identityError.status, identityError.message, { code: identityError.code });
    throw identityError;
  }
  if ('barcode' in body && !body.barcode && before.barcode) {
    const settings = isRetail(req.tenant) ? await getRetailSettings(pool, req.tenant.businessId) : null;
    if (settings?.require_barcode) return fail(res, 400, 'Add a barcode: your product settings ask for one on every product.', { code: 'BARCODE_REQUIRED' });
  }
  // the selling price against the MRP, whichever of the two is being changed
  let nextSelling = Number(before.selling_price_paise); let nextMrp = before.mrp_paise == null ? null : Number(before.mrp_paise);
  try {
    if ('selling_price' in body) nextSelling = toPaise(body.selling_price);
    if ('mrp' in body) nextMrp = body.mrp == null || body.mrp === '' ? null : toPaise(body.mrp);
  } catch { return fail(res, 400, 'Prices must be numbers'); }
  if (nextMrp != null && nextMrp < 0) return fail(res, 400, 'MRP cannot be negative');
  const priceProblem = mrpProblem(nextSelling, nextMrp);
  if (priceProblem) return fail(res, 400, priceProblem);
  if ('mrp' in body) { values.push(nextMrp); updates.push(`mrp_paise = $${values.length}`); }

  if ('cess_rate' in body && !(Number(body.cess_rate) >= 0 && Number(body.cess_rate) <= 100)) return fail(res, 400, 'The cess rate must be from 0 to 100');
  if ('lead_time_days' in body && !(Number.isInteger(Number(body.lead_time_days)) && body.lead_time_days >= 0 && body.lead_time_days <= 30)) {
    return res.status(400).json({ success: false, message: 'Lead time must be a whole number of days from 0 to 30' });
  }
  if ('food_type' in body) {
    const [food, foodError] = foodType(body.food_type);
    if (foodError) return res.status(400).json({ success: false, message: foodError });
    body.food_type = food;
  }
  if ('kind' in body) {
    body.kind = String(body.kind).toUpperCase();
    if (!KINDS.includes(body.kind)) return res.status(400).json({ success: false, message: 'Kind must be DISH, INGREDIENT or PACKAGING' });
  }
  if (body.brand_id && !(await pool.query(`SELECT 1 FROM brands WHERE brand_id = $1 AND business_id = $2`, [body.brand_id, req.tenant.businessId])).rows.length) {
    return res.status(400).json({ success: false, message: 'Brand not found' });
  }
  // a named GST rate sets the number with it; a bare number typed instead leaves the named rate behind
  if ('tax_rate_id' in body) {
    try { const picked = await pickRate(pool, req.tenant.businessId, body.tax_rate_id); body.tax_rate_id = picked?.id ?? null; if (picked) body.tax_rate = picked.rate; }
    catch (e) { return fail(res, e.status || 400, e.message); }
  } else if ('tax_rate' in body && Number(body.tax_rate) !== Number(before.tax_rate)) body.tax_rate_id = null;
  // a cleared box arrives as '': a number becomes 0 and a link to another record becomes none, instead of failing in the database
  for (const f of ['tax_rate', 'cess_rate', 'min_stock']) if (body[f] === '') body[f] = 0;
  for (const f of ['category_id', 'supplier_id', 'brand_id']) if (body[f] === '') body[f] = null;
  for (const field of EDITABLE) {
    if (!(field in body)) continue;
    values.push(body[field]);
    updates.push(`${field} = $${values.length}`);
  }
  if ('selling_price' in body) {
    try { values.push(toPaise(body.selling_price)); updates.push(`selling_price_paise = $${values.length}`); }
    catch { return res.status(400).json({ success: false, message: 'Selling price must be a number' }); }
  }
  if ('purchase_price' in body) {
    try { values.push(toPaise(body.purchase_price)); updates.push(`purchase_price_paise = $${values.length}`); }
    catch { return res.status(400).json({ success: false, message: 'Purchase price must be a number' }); }
  }
  if (!updates.length) return res.status(400).json({ success: false, message: 'Nothing to update' });

  values.push(req.tenant.businessId, req.params.id);
  let rows;
  try {
    ({ rows } = await pool.query(
      `UPDATE products SET ${updates.join(', ')}, updated_at = CURRENT_TIMESTAMP
       WHERE business_id = $${values.length - 1} AND product_id = $${values.length}
       RETURNING *`,
      values
    ));
  } catch (dbError) {
    if (dbError.code !== '23505') throw dbError;
    const clash = await clashMessage(dbError, req.tenant.businessId, { barcode: body.barcode });
    return fail(res, clash.status, clash.message, { code: clash.code, data: clash.data });
  }
  if (!rows.length) return fail(res, 404, 'Not found');

  const changes = {};
  for (const field of TRACKED) {
    const a = before[field] ?? null; const b = rows[0][field] ?? null;
    if (String(a) !== String(b)) changes[field.replace('_paise', '')] = { from: field.endsWith('_paise') && a != null ? toRupees(a) : a, to: field.endsWith('_paise') && b != null ? toRupees(b) : b };
  }
  recordAudit(req, { action: 'product.updated', resource_type: 'product', resource_id: req.params.id, metadata: { fields: Object.keys(body), changes } });
  if ('name_i18n' in body) await pool.query('UPDATE products SET name_i18n = $3::jsonb WHERE business_id = $1 AND product_id = $2', [req.tenant.businessId, req.params.id, JSON.stringify(cleanNames(body.name_i18n))]);
  else if (changes.name) { await pool.query("UPDATE products SET name_i18n = '{}' WHERE business_id = $1 AND product_id = $2", [req.tenant.businessId, req.params.id]); void fillNames(req.tenant.businessId, Number(req.params.id), rows[0].name); }
  const { rows: full } = await pool.query(`${SELECT} AND p.product_id = $2`, [req.tenant.businessId, req.params.id]);
  res.json({ success: true, data: asProduct(full[0]) });
};

/* ==========================================================================
   POST /api/products/:id/image — multipart, one file field named "image"

   Runs after middleware/upload.js's multer instance has already written the
   file to disk and set req.file; this just confirms the product exists and
   points image_url at it. See upload.js for why this is local disk, not
   object storage, and what that limits.
   ========================================================================== */
export const uploadImage = async (req, res) => {
  if (!req.file) return res.status(400).json({ success: false, message: 'Choose an image to upload' });
  if (!looksLikeImage(req.file.buffer, req.file.mimetype)) return res.status(400).json({ success: false, message: 'That file is not a valid JPEG, PNG or WebP image' });

  const own = await pool.query(`SELECT image_url FROM products WHERE business_id = $1 AND product_id = $2`, [req.tenant.businessId, req.params.id]);
  if (!own.rows.length) return res.status(404).json({ success: false, message: 'Not found' });

  // Files are namespaced by business, so one tenant's files can never collide with another's.
  let imageUrl;
  try {
    imageUrl = await putFile({ key: `products/${req.tenant.businessId}/${req.params.id}-${uniqueStamp()}${EXT_BY_MIME[req.file.mimetype]}`, buffer: req.file.buffer, contentType: req.file.mimetype });
  } catch (error) {
    console.error('[products] photo upload failed:', error.message);
    return res.status(502).json({ success: false, message: 'Could not save the photo. Try again in a moment.' });
  }
  await pool.query(`UPDATE products SET image_url = $1, updated_at = CURRENT_TIMESTAMP WHERE business_id = $2 AND product_id = $3`, [imageUrl, req.tenant.businessId, req.params.id]);
  if (own.rows[0].image_url) removeFile(own.rows[0].image_url, req.tenant.businessId);   // the replaced photo, best effort

  recordAudit(req, { action: 'product.image_uploaded', resource_type: 'product', resource_id: req.params.id });
  const { rows: full } = await pool.query(`${SELECT} AND p.product_id = $2`, [req.tenant.businessId, req.params.id]);
  res.json({ success: true, data: asProduct(full[0]) });
};

/* Archived, not deleted — a product referenced by a year of invoices cannot
   be dropped without breaking every one of them. Archiving hides it from
   billing while every past invoice still reads correctly. */
export const archive = async (req, res) => {
  const { rowCount } = await pool.query(
    `UPDATE products SET status = 'ARCHIVED', updated_at = CURRENT_TIMESTAMP
     WHERE business_id = $1 AND product_id = $2`,
    [req.tenant.businessId, req.params.id]
  );
  if (!rowCount) return res.status(404).json({ success: false, message: 'Not found' });
  recordAudit(req, { action: 'product.archived', resource_type: 'product', resource_id: req.params.id });
  res.json({ success: true });
};

/* ==========================================================================
   GET/PUT /api/products/:id/outlets — per-outlet price and availability

   The menu is shared; an outlet may charge a different price for a dish or
   stop selling it. A price of null (or omitted) means "use the shared price".
   ========================================================================== */
export const getOutletSettings = async (req, res) => {
  const own = await pool.query(`SELECT selling_price_paise FROM products WHERE product_id = $1 AND business_id = $2`, [req.params.id, req.tenant.businessId]);
  if (!own.rows.length) return res.status(404).json({ success: false, message: 'Not found' });
  const params = [req.tenant.businessId, req.params.id];
  const { rows } = await pool.query(
    `SELECT b.branch_id, b.name, s.price_paise, COALESCE(s.is_available, TRUE) AS is_available
     FROM branches b LEFT JOIN product_branch_settings s ON s.branch_id = b.branch_id AND s.product_id = $2
     WHERE b.business_id = $1 AND b.status = 'ACTIVE'${branchFilter(req.tenant, 'b.branch_id', params)} ORDER BY b.is_primary DESC, b.branch_id`,
    params
  );
  res.json({ success: true, data: { shared_price: toRupees(own.rows[0].selling_price_paise), outlets: rows.map((r) => ({ branch_id: r.branch_id, name: r.name, price: r.price_paise == null ? null : toRupees(r.price_paise), is_available: r.is_available })) } });
};

export const setOutletSettings = async (req, res) => {
  const body = req.body || {};
  const branchId = Number(body.branch_id);
  if (req.tenant.pinned && branchId !== req.tenant.branchId) return res.status(403).json({ success: false, message: 'You can only change your own outlet' });
  const outlet = await pool.query(`SELECT 1 FROM branches WHERE branch_id = $1 AND business_id = $2 AND status = 'ACTIVE'`, [branchId, req.tenant.businessId]);
  const own = await pool.query(`SELECT mrp_paise FROM products WHERE product_id = $1 AND business_id = $2`, [req.params.id, req.tenant.businessId]);
  if (!outlet.rows.length || !own.rows.length) return res.status(404).json({ success: false, message: 'Not found' });

  let pricePaise = null;
  if (body.price != null && body.price !== '') {
    try { pricePaise = toPaise(body.price); } catch { return res.status(400).json({ success: false, message: 'Price must be a number' }); }
    if (pricePaise < 0) return res.status(400).json({ success: false, message: 'Price cannot be negative' });
    const priceProblem = mrpProblem(pricePaise, own.rows[0].mrp_paise == null ? null : Number(own.rows[0].mrp_paise));
    if (priceProblem) return fail(res, 400, priceProblem);
  }
  const available = body.is_available !== false;
  if (pricePaise == null && available) {
    await pool.query(`DELETE FROM product_branch_settings WHERE product_id = $1 AND branch_id = $2`, [req.params.id, branchId]);
  } else {
    await pool.query(
      `INSERT INTO product_branch_settings (product_id, branch_id, price_paise, is_available) VALUES ($1,$2,$3,$4)
       ON CONFLICT (product_id, branch_id) DO UPDATE SET price_paise = EXCLUDED.price_paise, is_available = EXCLUDED.is_available`,
      [req.params.id, branchId, pricePaise, available]
    );
  }
  recordAudit(req, { action: 'product.outlet_settings', resource_type: 'product', resource_id: req.params.id, metadata: { branch_id: branchId, price_paise: pricePaise, is_available: available } });
  res.json({ success: true });
};

/* ==========================================================================
   Menu on/off: one switch per item at the person's own outlet.
   GET   /api/products/availability?q=  every sellable item with is_available (and how many are off)
   PATCH /api/products/:id/availability { is_available }  keeps the outlet's own price if it has one
   ========================================================================== */
export const availability = async (req, res) => {
  const branchId = req.tenant.branchId;
  if (!branchId) return fail(res, 400, 'Choose an outlet first');
  const values = [req.tenant.businessId, branchId];
  let like = '';
  const q = String(req.query.q || '').trim().slice(0, 60);
  if (q) { values.push('%' + q.replace(/[\\%_]/g, (c) => '\\' + c) + '%'); like = ` AND p.name ILIKE $${values.length}`; }
  const { rows } = await pool.query(
    `SELECT p.product_id, p.name, p.name_i18n, p.food_type, c.name AS category_name, COALESCE(s.is_available, TRUE) AS is_available
     FROM products p
     LEFT JOIN categories c ON c.category_id = p.category_id
     LEFT JOIN product_branch_settings s ON s.product_id = p.product_id AND s.branch_id = $2
     WHERE p.business_id = $1 AND p.status = 'ACTIVE' AND p.kind NOT IN ('SERVICE','INGREDIENT','PACKAGING')${like}
     ORDER BY c.name NULLS LAST, p.name, p.product_id LIMIT 1000`, values);
  res.json({ success: true, data: { items: rows.map((r) => ({ product_id: r.product_id, name: r.name, name_i18n: r.name_i18n || {}, food_type: r.food_type, category_name: r.category_name, is_available: r.is_available })), off: rows.filter((r) => !r.is_available).length } });
};

export const setAvailability = async (req, res) => {
  if (typeof req.body?.is_available !== 'boolean') return fail(res, 400, 'Say whether the item is on or off');
  const branchId = req.tenant.branchId;
  if (!branchId) return fail(res, 400, 'Choose an outlet first');
  const own = await pool.query(`SELECT 1 FROM products WHERE product_id = $1 AND business_id = $2`, [req.params.id, req.tenant.businessId]);
  if (!own.rows.length) return fail(res, 404, 'Not found');
  const on = req.body.is_available;
  if (on) {
    // back on: forget the setting unless the outlet keeps its own price
    await pool.query(`UPDATE product_branch_settings SET is_available = TRUE WHERE product_id = $1 AND branch_id = $2`, [req.params.id, branchId]);
    await pool.query(`DELETE FROM product_branch_settings WHERE product_id = $1 AND branch_id = $2 AND price_paise IS NULL`, [req.params.id, branchId]);
  } else {
    await pool.query(
      `INSERT INTO product_branch_settings (product_id, branch_id, price_paise, is_available) VALUES ($1,$2,NULL,FALSE)
       ON CONFLICT (product_id, branch_id) DO UPDATE SET is_available = FALSE`, [req.params.id, branchId]);
  }
  recordAudit(req, { action: 'product.availability', resource_type: 'product', resource_id: req.params.id, metadata: { branch_id: branchId, is_available: on } });
  res.json({ success: true, data: { product_id: Number(req.params.id), is_available: on } });
};
