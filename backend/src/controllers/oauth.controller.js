/*
 * Sign in with Google, for existing accounts (modules/oauth.js has the protocol and the reasoning).
 *
 *   GET /api/auth/oauth/providers       which providers are set up, so the sign-in page only shows a working button
 *   GET /api/auth/google/start          sends the browser to Google
 *   GET /api/auth/google/callback       Google sends it back here with a one-time code
 *
 * Every outcome is a redirect to a page of the app (this is a browser navigation, not an API call): the dashboard when
 * it worked, the sign-in page with ?oauth=<reason> when it did not, or the sign-in page with the two-step challenge in
 * the URL fragment when the account has an authenticator app (a fragment is never sent to a server or written to a log).
 */
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import pool from '../config/database.js';
import config from '../config/env.js';
import { cookieValue, setSessionCookie, signChallenge, signToken } from '../middleware/auth.js';
import { alertNewDevice, recordLogin } from '../modules/security.js';
import { beginGoogle, googleConfigured, identify, readState, STATE_COOKIE, stateMatches } from '../modules/oauth.js';

const cookieOptions = () => ({ httpOnly: true, secure: config.isProduction, sameSite: 'lax', path: '/api/auth' });
/* The phone app opens this same flow in the phone's browser. It sends a random nonce; only its hash rides in this cookie, and the app trades
   the short one-time code for a session by showing the nonce again, so another app that catches the flowxp:// link cannot use the code. */
const APP_COOKIE = 'flowxp_oauth_app';
const sha = (v) => crypto.createHash('sha256').update(String(v)).digest('hex');
const appHash = (req) => cookieValue(req, APP_COOKIE) || '';
const back = (res, reason, req) => {
  res.clearCookie(STATE_COOKIE, cookieOptions());
  if (req && appHash(req)) { res.clearCookie(APP_COOKIE, cookieOptions()); return res.redirect(`flowxp://oauth?error=${reason}`); }
  return res.redirect(`/login?oauth=${reason}`);
};

export const providers = (_req, res) => res.json({ success: true, data: { google: googleConfigured() } });

export const googleStart = (req, res) => {
  const nonce = String(req.query.app_nonce || '');
  if (!googleConfigured()) return nonce ? res.redirect('flowxp://oauth?error=unavailable') : res.redirect('/login?oauth=unavailable');
  if (nonce.length >= 20) res.cookie(APP_COOKIE, sha(nonce), { ...cookieOptions(), maxAge: 10 * 60 * 1000 });
  const { url, cookie } = beginGoogle();
  res.cookie(STATE_COOKIE, cookie, { ...cookieOptions(), maxAge: 10 * 60 * 1000 });
  res.redirect(url);
};

export const googleCallback = async (req, res) => {
  if (!googleConfigured()) return back(res, 'unavailable', req);
  if (req.query.error) return back(res, 'cancelled', req);           // the person pressed Cancel on Google's page

  const saved = readState(cookieValue(req, STATE_COOKIE));
  if (!saved || !stateMatches(saved, req.query.state) || !req.query.code) return back(res, 'failed', req);

  let who;
  try {
    who = await identify({ code: String(req.query.code), verifier: saved.verifier, nonce: saved.nonce });
  } catch (error) {
    console.error('[oauth] google sign-in failed:', error.message);
    return back(res, 'failed', req);
  }
  if (!who.emailVerified) return back(res, 'unverified_google', req);

  try {
    const user = (await pool.query(
      `SELECT user_id, name, email, email_verified, is_super_admin, token_version, totp_enabled FROM users WHERE email = $1`, [who.email])).rows[0];
    if (!user) return back(res, 'no_account', req);                    // sign-up stays on the free-trial form
    if (user.is_super_admin) return back(res, 'not_allowed', req);     // the platform console has its own sign-in
    if (!user.email_verified) return back(res, 'verify_first', req);   // see modules/oauth.js: an unfinished sign-up is not ours to trust

    res.clearCookie(STATE_COOKIE, cookieOptions());
    // an account with an authenticator app still needs its code: Google proves the email, not the second step
    const fromApp = appHash(req);
    if (fromApp) res.clearCookie(APP_COOKIE, cookieOptions());
    if (user.totp_enabled) return res.redirect(fromApp ? `flowxp://oauth?second=${encodeURIComponent(signChallenge(user))}` : `/login#second=${encodeURIComponent(signChallenge(user))}`);

    const { newDevice } = await recordLogin(pool, { userId: user.user_id, email: user.email, req, outcome: 'SUCCESS', method: 'GOOGLE' });
    if (newDevice) alertNewDevice(user, req);
    pool.query(`UPDATE users SET last_login_at = CURRENT_TIMESTAMP WHERE user_id = $1`, [user.user_id]).catch(() => {});
    if (fromApp) return res.redirect(`flowxp://oauth?code=${encodeURIComponent(jwt.sign({ purpose: 'oauth_app', uid: user.user_id, h: fromApp }, config.jwtSecret, { expiresIn: '60s', algorithm: 'HS256' }))}`);
    setSessionCookie(res, signToken(user));
    return res.redirect('/app');
  } catch (error) {
    console.error('[oauth] google sign-in failed:', error.message);
    return back(res, 'failed', req);
  }
};

/* POST /api/auth/google/app { code, nonce } -> { token }: the phone app trades the one-time code from the redirect for a session. */
export const googleApp = async (req, res) => {
  try {
    const p = jwt.verify(String(req.body?.code ?? ''), config.jwtSecret, { algorithms: ['HS256'] });
    if (p.purpose !== 'oauth_app' || sha(req.body?.nonce ?? '') !== p.h) throw new Error('mismatch');
    const user = (await pool.query(`SELECT user_id, name, email, is_super_admin, token_version FROM users WHERE user_id = $1`, [p.uid])).rows[0];
    if (!user || user.is_super_admin) throw new Error('no user');
    return res.json({ success: true, data: { token: signToken(user) } });
  } catch {
    return res.status(401).json({ success: false, message: 'That Google sign-in expired. Try again.' });
  }
};
