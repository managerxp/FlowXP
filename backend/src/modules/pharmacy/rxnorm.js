/*
 * Medicine name suggestions from RxNorm (the US National Library of Medicine's free drug vocabulary, RxNav REST API).
 *
 * What it is good for: turning a typed generic / ingredient name ("paracetamol", "amoxicillin 500") into a standard
 * generic name, strength and dosage form, so the pharmacist does not retype them.
 * What it cannot do: it is a US list. Indian brands (Dolo, Augmentin...), MRP, HSN, GST rate, manufacturer and the
 * Indian drug schedule are not in it, so this only ever FILLS SUGGESTIONS the pharmacist can change.
 *
 * Privacy: the only thing sent out is the medicine text the pharmacist typed. No business, user or customer data.
 * Free, no key. NLM asks for under 20 requests a second per address, so every answer is cached for a day, a lookup
 * never makes more than a handful of calls, and any failure returns no suggestions instead of an error.
 */
const BASE = process.env.RXNORM_BASE_URL || 'https://rxnav.nlm.nih.gov/REST';
const TTL_MS = 24 * 60 * 60 * 1000;
const MAX_CACHE = 2000;
const TIMEOUT_MS = 10000;
const MAX_CANDIDATES = 4;

const cache = new Map();
let fetchImpl = (url, opts) => fetch(url, opts);
/** Tests swap the network out. */
export const setFetch = (fn) => { fetchImpl = fn; cache.clear(); };

const getJson = async (path) => {
  const res = await fetchImpl(`${BASE}${path}`, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`RxNav ${res.status}`);
  return res.json();
};

const titleCase = (s) => String(s || '').replace(/\b([a-z])/g, (m) => m.toUpperCase());

const namesOf = (group, tty) => (group?.relatedGroup?.conceptGroup || []).find((g) => g.tty === tty)?.conceptProperties?.map((c) => c.name).filter(Boolean) || [];

/** "metformin hydrochloride 500 MG" -> "500 mg": the number and unit, without the ingredient in front of it. */
const strengthOf = (component) => {
  const m = String(component).match(/\d[\d.,]*\s*[a-zA-Z%/].*$/);
  return m ? m[0].replace(/\bMG\b/g, 'mg').replace(/\bML\b/g, 'ml').replace(/\bMCG\b/g, 'mcg').replace(/\bUNT\b/g, 'units') : '';
};

/**
 * One RxNorm concept id -> { rxcui, generic, strength, form, name }.
 * A concept that points at an ingredient gives the strength and form of that exact product; a bare ingredient
 * (no ingredient above it) gives just the generic name, since it stands for every strength and form.
 */
const describe = async (rxcui) => {
  const id = encodeURIComponent(rxcui);
  const props = (await getJson(`/rxcui/${id}/properties.json`))?.properties;
  if (!props?.name) return null;
  // a bare ingredient or brand-of-ingredient stands for every strength and form: only the generic name is suggested (and the big related list is never fetched)
  if (props.tty === 'IN' || props.tty === 'MIN' || props.tty === 'PIN') return { rxcui: String(rxcui), name: titleCase(props.name), generic: titleCase(props.name), strength: '', form: '' };
  const rel = await getJson(`/rxcui/${id}/related.json?tty=IN+DF+SCDC`);
  const ingredients = namesOf(rel, 'IN');
  if (!ingredients.length) return { rxcui: String(rxcui), name: titleCase(props.name), generic: titleCase(props.name), strength: '', form: '' };
  const generic = ingredients.map(titleCase).join(' + ');
  const strength = namesOf(rel, 'SCDC').map(strengthOf).filter(Boolean).join(' + ');
  const form = titleCase(namesOf(rel, 'DF')[0] || '');
  return { rxcui: String(rxcui), name: [generic, strength, form].filter(Boolean).join(' '), generic, strength, form };
};

export const suggest = async (rawTerm) => {
  const term = String(rawTerm || '').trim().replace(/\s+/g, ' ').slice(0, 60);
  if (term.length < 3 || process.env.RXNORM_ENABLED === 'false') return [];
  const key = term.toLowerCase();
  const hit = cache.get(key);
  if (hit && hit.at > Date.now()) return hit.rows;
  try {
    const found = await getJson(`/approximateTerm.json?term=${encodeURIComponent(term)}&maxEntries=8&option=1`);
    const ids = [...new Set((found?.approximateGroup?.candidate || []).map((c) => c.rxcui).filter(Boolean))].slice(0, MAX_CANDIDATES);
    let failed = false;
    const rows = (await Promise.all(ids.map((id) => describe(id).catch(() => { failed = true; return null; })))).filter(Boolean);
    if (failed) return rows;                                // a slow or failed lookup is never remembered as "no match"
    if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
    cache.set(key, { rows, at: Date.now() + TTL_MS });
    return rows;
  } catch {
    return [];                                              // the service being down never blocks adding a medicine
  }
};
