/*
 * The only place that talks to the API.
 *
 * Plain fetch. Axios buys interceptors and a slightly nicer error object; this
 * file is forty lines and already has both, so it would be a dependency paying
 * for itself in convenience we already have.
 */

import { clearOfflineCaches } from './pwa.js';
import { getDisplay } from './display.js';

/* The session is a cookie the server sets (flowxp_session: httpOnly, so this code never sees it; the browser sends
   it with every /api request on its own). TOKEN_KEY is only the old place a session token was kept: a browser
   signed in before the cookie still sends it once, the server answers /auth/me with a cookie, and
   forgetLegacyToken() then removes it for good. Nothing writes TOKEN_KEY any more. */
const TOKEN_KEY = 'flowxp.token';
const BUSINESS_KEY = 'flowxp.business';
const BRANCH_KEY = 'flowxp.branch';

export const getToken = () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } };
export const forgetLegacyToken = () => { try { localStorage.removeItem(TOKEN_KEY); } catch { /* storage blocked */ } };
/* Sent with every request: the server refuses a cookie-signed change without it, which is what stops another
   website from making changes with a visitor's session (cross-site request forgery). */
export const APP_HEADER = { 'X-Requested-With': 'FlowXP' };

export const clearToken = () => {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(BUSINESS_KEY);
  localStorage.removeItem(BRANCH_KEY);
  clearOfflineCaches();   // the menu and floor cached for offline use belong to whoever just signed out
};

export const getBusinessId = () => localStorage.getItem(BUSINESS_KEY) || null;
export const setBusinessId = (id) =>
  id == null ? localStorage.removeItem(BUSINESS_KEY) : localStorage.setItem(BUSINESS_KEY, String(id));

/* The outlet being viewed: an outlet id, or 'all' for a group user reading across outlets.
   Sent as a claim (X-Branch-Id); the server verifies it and forces it for people pinned to one outlet. */
export const getBranchId = () => localStorage.getItem(BRANCH_KEY) || null;
export const setBranchId = (id) =>
  id == null ? localStorage.removeItem(BRANCH_KEY) : localStorage.setItem(BRANCH_KEY, String(id));

/** Thrown for every non-2xx response, carrying the parts a caller acts on. */
export class ApiError extends Error {
  constructor(message, status, code, data) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;     // TRIAL_ENDED, NO_BUSINESS, BUSINESS_REQUIRED
    this.data = data;
  }
}

/** The request never got an answer: no connection, or the server is unreachable. A TypeError on purpose, so
    retry logic that keeps an idempotency key across a dropped connection (lib/idempotency.js) still works. */
export class NetworkError extends TypeError {
  constructor() { super("You're offline, or the server can't be reached. Check the connection and try again."); this.name = 'NetworkError'; }
}

export const api = async (path, { method = 'GET', body, businessId, idempotencyKey, withMeta = false, confirmed = false } = {}) => {
  // A file upload (product photos) passes a FormData body — it must never be
  // JSON.stringify'd, and the Content-Type header must be left for the
  // browser to set itself (multipart/form-data with the boundary it chose),
  // not fixed to application/json.
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
  // A file sent as it is (a backup ZIP to restore) is a Blob: sent untouched, with its own type.
  const isFile = typeof Blob !== 'undefined' && body instanceof Blob;
  const headers = isFormData ? { ...APP_HEADER } : isFile ? { 'Content-Type': body.type || 'application/octet-stream', ...APP_HEADER } : { 'Content-Type': 'application/json', ...APP_HEADER };

  const token = getToken();   // only a session from before the cookie (see TOKEN_KEY)
  if (token) headers.Authorization = `Bearer ${token}`;

  /* Which business this request is about. Sent as a header rather than woven
     into every URL, so switching businesses does not mean rewriting routes —
     and the server treats it as a claim to verify either way. */
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;

  const scope = businessId ?? getBusinessId();
  if (scope) headers['X-Business-Id'] = String(scope);
  const outlet = getBranchId();
  if (outlet) headers['X-Branch-Id'] = outlet;

  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers,
      credentials: 'same-origin',
      body: body === undefined ? undefined : isFormData || isFile ? body : JSON.stringify(body)
    });
  } catch {
    throw new NetworkError();
  }

  /* A 502 from a proxy is HTML, not JSON. Parsing defensively means a failed
     deploy shows "Something went wrong" instead of a JSON syntax error. */
  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    /* An expired or forged token means the session is over. Clearing it here,
       once, saves every caller from checking — and leaving a dead token in
       localStorage puts the app in a loop of 401s. 402 is the trial ending,
       which is not a session problem. */
    if (response.status === 401) clearToken();
    // the business requires two-step verification and this person has not set it up: send them to do that
    if (payload.code === 'TWO_FACTOR_REQUIRED' && !location.pathname.startsWith('/app/security')) location.assign('/app/security');
    throw new ApiError(
      payload.message || 'Something went wrong',
      response.status,
      payload.code,
      payload.data
    );
  }

  // withMeta: paged lists also send { meta: { total, limit, offset } }, which `data` alone would lose
  if (withMeta) return { data: payload.data, meta: payload.meta };
  return payload.data ?? payload;
};

const fetchBlob = async (path) => {
  const headers = { ...APP_HEADER };
  const token = getToken(); if (token) headers.Authorization = `Bearer ${token}`;
  const scope = getBusinessId(); if (scope) headers['X-Business-Id'] = String(scope);
  const outlet = getBranchId(); if (outlet) headers['X-Branch-Id'] = outlet;
  const response = await fetch(`/api${path}`, { headers });
  if (!response.ok) { const payload = await response.json().catch(() => ({})); throw new ApiError(payload.message || 'Could not download that', response.status); }
  return response.blob();
};

const saveBlob = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = filename; document.body.appendChild(link); link.click(); link.remove();
  URL.revokeObjectURL(url);
};

/** Download a file the API produces (a CSV export) under the person's own session. */
export const downloadFile = async (path, filename) => saveBlob(await fetchBlob(path), filename);

/** Hand a file the API produces to the phone's share sheet (WhatsApp is in it, with the file attached). Where the browser cannot share files it downloads the file instead and returns false. */
export const shareFile = async (path, filename, text) => {
  const blob = await fetchBlob(path);
  const file = new File([blob], filename, { type: blob.type });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], text }); return true; } catch (e) { if (e?.name === 'AbortError') return true; }
  }
  saveBlob(blob, filename);
  return false;
};

/* Plans still quote prices in paise (see backend/src/config/database.js) —
   this divides by 100. */
export const formatMoney = (paise, currency = 'INR') =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0
  }).format((paise || 0) / 100);

/* Every commerce endpoint (products, invoices, reports...) converts paise to
   rupees server-side before it reaches JSON — see backend/src/utils/money.js.
   This formats that decimal directly; it must never divide by 100 again. */
export const formatCurrency = (amount, currency = 'INR') =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    minimumFractionDigits: getDisplay().decimals,   // the decimal places this device chose (2 by default)
    maximumFractionDigits: getDisplay().decimals
  }).format(amount || 0);
