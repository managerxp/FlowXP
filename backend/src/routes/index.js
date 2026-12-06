/*
 * Every route in FlowXP.
 *
 * Auth, business and dashboard stay inline here — three small controllers
 * that were never going to grow their own file. Everything commerce-shaped
 * (products, customers, billing, purchases, reports...) got real enough that
 * one file per domain reads better than a routing table several screens long;
 * this file is now just the mount point for those, plus the handful of routes
 * that never fit anywhere else.
 */
import express, { Router } from 'express';
import rateLimit from 'express-rate-limit';
import pool from '../config/database.js';
import { requireAuth, withBusiness, requireOwner, requirePermission, requireAnyPermission, requirePlanFeature, clearSessionCookie } from '../middleware/auth.js';
import { backupLimiter, emailLimiter, restoreLimiter } from '../middleware/limits.js';
import * as auth from '../controllers/auth.controller.js';
import * as oauth from '../controllers/oauth.controller.js';
import * as security from '../controllers/security.controller.js';
import * as approvals from '../controllers/approvals.controller.js';
import * as business from '../controllers/business.controller.js';
import * as dashboard from '../controllers/dashboard.controller.js';
import * as siteAssistant from '../controllers/siteAssistant.controller.js';
import * as webhooks from '../controllers/webhooks.controller.js';
import * as contact from '../controllers/contact.controller.js';
import * as testimonials from '../controllers/testimonials.controller.js';
import * as deletion from '../controllers/accountDeletion.controller.js';
import * as accountantPack from '../controllers/accountantPack.controller.js';
import * as pin from '../controllers/pinLogin.controller.js';
import productsRoutes from './products.routes.js';
import menuRoutes from './menu.routes.js';
import brandsRoutes from './brands.routes.js';
import settlementsRoutes from './settlements.routes.js';
import profitabilityRoutes from './profitability.routes.js';
import leakageRoutes from './leakage.routes.js';
import forecastRoutes from './forecast.routes.js';
import notificationsRoutes from './notifications.routes.js';
import kitchenRoutes from './kitchen.routes.js';
import customersRoutes from './customers.routes.js';
import suppliersRoutes from './suppliers.routes.js';
import invoicesRoutes from './invoices.routes.js';
import paymentsRoutes from './payments.routes.js';
import inventoryRoutes from './inventory.routes.js';
import purchasesRoutes from './purchases.routes.js';
import expensesRoutes from './expenses.routes.js';
import otherIncomeRoutes from './otherIncome.routes.js';
import estimatesRoutes from './estimates.routes.js';
import taxRatesRoutes from './taxRates.routes.js';
import moneyAccountsRoutes from './moneyAccounts.routes.js';
import reportsRoutes from './reports.routes.js';
import ordersRoutes from './orders.routes.js';
import tablesRoutes from './tables.routes.js';
import integrationsRoutes from './integrations.routes.js';
import flowbookRoutes from './flowbook.routes.js';
import dayCloseRoutes from './dayClose.routes.js';
import recycleBinRoutes from './recycleBin.routes.js';
import adminRoutes from './admin.routes.js';
import outletsRoutes from './outlets.routes.js';
import loyaltyRoutes from './loyalty.routes.js';
import loyaltyEngineRoutes from './loyaltyEngine.routes.js';
import aiRoutes from './ai.routes.js';
import auditRoutes from './audit.routes.js';
import menuImportRoutes from './menuImport.routes.js';
import creditNoteRoutes from './creditNotes.routes.js';
import reservationRoutes from './reservations.routes.js';
import messagingRoutes from './messaging.routes.js';
import reviewsRoutes from './reviews.routes.js';
import printRoutes from './print.routes.js';
import buyingRoutes from './buying.routes.js';
import gstRoutes from './gst.routes.js';
import heldBillsRoutes from './heldBills.routes.js';
import locationsRoutes from './locations.routes.js';
import { uploadLogo } from '../middleware/upload.js';
import publicOrderingRoutes from './publicOrdering.routes.js';
import salonRoutes from './salon.routes.js';
import gymRoutes from './gym.routes.js';
import gamingRoutes from './gaming.routes.js';
import autopartsRoutes from './autoparts.routes.js';
import payrollRoutes from './payroll.routes.js';
import clothingRoutes from './clothing.routes.js';
import gymPublicRoutes from './gymPublic.routes.js';
import loyaltyCardRoutes from './loyaltyCard.routes.js';
import gymDeviceRoutes from './gymDevice.routes.js';
import wholesaleRoutes from './wholesale.routes.js';
import distributorRoutes from './distributor.routes.js';
import pharmacyRoutes from './pharmacy.routes.js';
import retailRoutes from './retail.routes.js';
import syncRoutes from './sync.routes.js';
import * as appErrors from '../controllers/appErrors.controller.js';
import * as supportTickets from '../controllers/support.controller.js';
import '../modules/trialReminders.js';   // registers the trial-ending emails with the worker
import '../modules/messaging/dueReminders.js';   // registers the weekly reminders for customers who owe money

const router = Router();

/*
 * Rate limits on the endpoints where a wrong answer is cheap to retry.
 *
 * Login and password reset are the only routes an attacker gains anything by
 * hammering, and signup is the one that costs us rows. Everything else is
 * behind a token, which is its own limit. Blanket-limiting the whole API just
 * throttles the billing screen during a lunch rush.
 */
const limiter = (max, minutes, message, options = {}) => rateLimit({
  windowMs: minutes * 60 * 1000,
  max,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message },
  ...options
});

/* Only FAILED attempts count against an address: a restaurant with a dozen staff behind one router signs in every
   morning, and those successes must not use up the allowance a guesser would. Each account has its own lockout on top
   (5 wrong passwords, 15 minutes: modules/security.js), so spreading guesses over many emails does not get around it. */
const loginLimiter = limiter(20, 15, 'Too many attempts. Try again in a few minutes.', { skipSuccessfulRequests: true });
const signupLimiter = limiter(5, 60, 'Too many accounts created from here. Try again later.');
const resetLimiter = limiter(5, 60, 'Too many reset requests. Try again later.');
const resendLimiter = limiter(10, 60, 'Too many new codes were asked for from here. Try again later.');
const placesLimiter = limiter(30, 10, 'Too many searches. Try again in a few minutes.');
const contactLimiter = limiter(5, 60, 'Too many messages sent. Try again later.');
const deletionLimiter = limiter(5, 60, 'Too many requests from here. Try again later.');
/* The website chat calls the AI provider, which costs money per message: generous for a person, tight for a script. */
const appErrorLimiter = limiter(30, 15, 'Too many reports from here.');
const appReportLimiter = limiter(10, 15, 'You have sent a few reports already. Please wait a little before sending another.');
const supportLimiter = limiter(10, 60, 'You have raised a few tickets already. Please wait a little, or add to one you have open.');
const assistantLimiter = limiter(30, 15, 'Too many questions in a short time. Try again in a few minutes.');
const packLimiter = limiter(20, 60, 'Too many downloads from here. Try again later.');

/* ── Public ─────────────────────────────────────────────────────────────── */

router.post('/app-reports', requireAuth, appReportLimiter, appErrors.create);   // what a signed-in person types under "Report a problem"
router.post('/support/tickets', requireAuth, withBusiness(), supportLimiter, supportTickets.create);   // the support center: raise a ticket, read answers, write back
router.get('/support/tickets', requireAuth, withBusiness(), supportTickets.mine);
router.get('/support/unread', requireAuth, withBusiness(), supportTickets.unreadMine);
router.get('/support/tickets/:id', requireAuth, withBusiness(), supportTickets.getMine);
router.post('/support/tickets/:id/reply', requireAuth, withBusiness(), supportLimiter, supportTickets.replyMine);
router.post('/support/tickets/:id/close', requireAuth, withBusiness(), supportTickets.closeMine);
router.post('/app-errors', appErrorLimiter, appErrors.report);   // the mobile app's crash reports (no sign-in: a crash can come first)
router.post('/auth/signup', signupLimiter, emailLimiter, auth.signup);
router.post('/auth/login', loginLimiter, auth.login);
router.post('/auth/login/2fa', loginLimiter, auth.loginTwoFactor);
router.get('/auth/oauth/providers', oauth.providers);
router.get('/auth/google/start', loginLimiter, oauth.googleStart);
router.post('/auth/google/app', loginLimiter, oauth.googleApp);
router.get('/auth/google/callback', loginLimiter, oauth.googleCallback);
router.post('/auth/verify-email', loginLimiter, auth.verifyEmailOtp);
router.post('/auth/resend-email-otp', resendLimiter, auth.resendEmailOtp);   // successes count here: each one sends an email (the per-person wait is in the controller)
router.post('/auth/forgot-password', resetLimiter, emailLimiter, auth.forgotPassword);
router.post('/auth/reset-password', resetLimiter, auth.resetPassword);
router.post('/contact', contactLimiter, contact.send);
router.get('/testimonials', testimonials.publicList);   // the published client reviews on the home page
// deleting an account: yourself when signed in, or a request when you cannot sign in (nothing is deleted from the public one until support has checked who is asking)
router.post('/auth/delete-account', requireAuth, loginLimiter, deletion.deleteMe);
router.post('/public/account-deletion', deletionLimiter, deletion.publicRequest);
router.post('/public/assistant', assistantLimiter, siteAssistant.ask);
router.get('/public/accountant-pack/:token', packLimiter, accountantPack.publicDownload);   // a shared accountant pack (signed link, 7 days)

/* The public pricing page reads this. Prices live in the database so they can
   change without a deploy — see the note in database.js. */
router.get('/plans', async (_req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT plan_code, name, description, price_monthly_paise, price_yearly_paise,
              price_bundle_yearly_paise, price_mobile_yearly_paise, limits, features
       FROM plans WHERE is_active AND is_public ORDER BY sort_order`
    );
    res.json({ success: true, data: rows });
  } catch (error) {
    console.error('[plans] read failed:', error.message);
    res.status(500).json({ success: false, message: 'Could not load plans' });
  }
});

/* A customer's own phone, no session at all — identified purely by the
   table's qr_token in the URL. See publicOrdering.routes.js. */
router.use('/public', publicOrderingRoutes);

/* Cashfree calling us back, not a person — verified by signature, not a token. */
router.post('/webhooks/cashfree', webhooks.cashfree);
router.get('/webhooks/whatsapp', webhooks.whatsappVerify);   // Meta's check when the callback URL is saved
router.post('/webhooks/whatsapp', webhooks.whatsappEvents);   // delivery and read receipts, and customers' STOP

/* ── Signed in, no business needed ──────────────────────────────────────── */

router.get('/auth/me', requireAuth, auth.me);
router.patch('/auth/language', requireAuth, auth.setLanguage);
// signed in: confirm the email (or the mobile number on WhatsApp) that signup did not confirm
router.post('/auth/confirm/send', requireAuth, resendLimiter, auth.sendConfirmCode);
router.post('/auth/confirm', requireAuth, loginLimiter, auth.confirmCode);

/* Account security. These only need a signed-in person (not a business), so an owner whose business requires
   two-step verification can still reach them to set it up. Password and code checks share the login limiter. */
router.get('/auth/2fa', requireAuth, security.status);
router.post('/auth/2fa/setup', requireAuth, security.setup);
router.post('/auth/2fa/enable', requireAuth, loginLimiter, security.enable);
router.post('/auth/2fa/disable', requireAuth, loginLimiter, security.disable);
router.post('/auth/2fa/recovery-codes', requireAuth, loginLimiter, security.newCodes);
router.post('/auth/change-password', requireAuth, loginLimiter, security.changePassword);
router.post('/auth/sign-out-everywhere', requireAuth, security.signOutEverywhere);
router.get('/auth/login-history', requireAuth, security.loginHistory);
/* Manager approval: a manager's PIN lets a cashier cancel a bill or give a large discount (modules/approvals.js). */
router.get('/auth/approval-pin', requireAuth, approvals.pinStatus);
router.put('/auth/approval-pin', requireAuth, loginLimiter, approvals.setPin);
router.delete('/auth/approval-pin', requireAuth, loginLimiter, approvals.clearPin);
router.get('/approvals', requireAuth, withBusiness(), requireAnyPermission('billing', 'settings'), approvals.get);
router.put('/approvals', requireAuth, withBusiness({ requireActive: true }), requirePermission('settings'), approvals.update);
router.get('/security/team', requireAuth, withBusiness(), requirePermission('settings'), security.team);
router.put('/security/policy', requireAuth, withBusiness({ requireActive: true }), requireOwner, security.setPolicy);
router.post('/businesses', requireAuth, business.createBusiness);

/*
 * Logout is client-side: the token is stateless, so signing out means dropping
 * it. This endpoint exists so the frontend has something to call and the audit
 * trail has something to record; it deliberately does not maintain a
 * denylist. Add one when tokens outlive a session in a way that matters.
 */
router.post('/auth/logout', (req, res) => {
  // Clears the session cookie. No sign-in needed: an expired session must still be able to clear its cookie.
  // The X-Requested-With check keeps another site from signing people out with a hidden form.
  if (req.headers['x-requested-with'] !== 'FlowXP' && !req.headers.authorization) return res.status(403).json({ success: false, message: 'This request did not come from the FlowXP app.' });
  clearSessionCookie(res);
  res.json({ success: true, message: 'Signed out' });
});

/* PIN sign-in on a known computer (controllers/pinLogin.controller.js). The sign-in and check share the login limiter; each PIN also has its own five tries. */
router.get('/auth/pin/people', pin.people);
router.post('/auth/pin/login', loginLimiter, pin.loginWithPin);
router.get('/auth/pin', requireAuth, pin.myPinHere);
router.post('/auth/pin', requireAuth, pin.setPin);
router.delete('/auth/pin', requireAuth, pin.removePin);
router.post('/auth/pin/check', requireAuth, loginLimiter, pin.checkPin);
router.get('/auth/pin/devices', requireAuth, pin.myDevices);
router.delete('/auth/pin/devices/:id', requireAuth, pin.removeMyDevice);
const ownerOrAdmin = (req, res, next) => (['OWNER', 'ADMIN'].includes(req.tenant?.role) ? next() : res.status(403).json({ success: false, message: 'Only an owner or admin can do this' }));
router.get('/business/pin-devices', requireAuth, withBusiness(), ownerOrAdmin, pin.businessDevices);
router.delete('/business/pin-devices/:id', requireAuth, withBusiness({ requireActive: true }), ownerOrAdmin, pin.removeBusinessDevice);

/* ── Signed in, scoped to one business ──────────────────────────────────── */

router.get('/businesses/places', requireAuth, withBusiness(), requireOwner, placesLimiter, business.searchPlacesHandler);
router.get('/businesses/current', requireAuth, withBusiness(), business.getCurrent);
router.patch('/businesses/current', requireAuth, withBusiness({ requireActive: true }), requireOwner, business.updateCurrent);
router.get('/businesses/current/start-fresh', requireAuth, withBusiness(), requireOwner, business.startFreshStatus);
router.post('/businesses/current/start-fresh', requireAuth, withBusiness({ requireActive: true }), requireOwner, business.startFreshRun);
router.put('/businesses/current/workshop-mode', requireAuth, withBusiness({ requireActive: true }), requireOwner, business.setWorkshopMode);
router.get('/businesses/current/backup', requireAuth, withBusiness(), requireOwner, backupLimiter, business.downloadBackup);
router.post('/businesses/current/restore', requireAuth, withBusiness({ requireActive: true }), requireOwner, restoreLimiter, requirePlanFeature('backup_restore'), express.raw({ type: '*/*', limit: '60mb' }), business.restoreBackup);
router.post('/businesses/current/logo', requireAuth, withBusiness({ requireActive: true }), requireOwner, uploadLogo, business.uploadLogo);
router.delete('/businesses/current/logo', requireAuth, withBusiness({ requireActive: true }), requireOwner, business.removeLogo);
router.get('/businesses/current/subscription', requireAuth, withBusiness(), business.getSubscription);
router.get('/businesses/current/phone-prices', requireAuth, withBusiness(), business.getPhonePrices);   // the plans and add-ons with the price Super Admin chose to show in the phone app (off until Google Play is ready)
router.post('/businesses/current/subscription/checkout', requireAuth, withBusiness(), business.checkout);

/* Readable after the trial ends, on purpose — see withBusiness(). */
router.get('/dashboard', requireAuth, withBusiness(), dashboard.getDashboard);

/* ── Commerce ───────────────────────────────────────────────────────────── */

router.use('/', productsRoutes);           // /categories, /products
router.use('/', creditNoteRoutes);         // /invoices/:id/credit-notes, /credit-notes
router.use('/', gstRoutes);                // /gst/* (GSTR-1, GSTR-3B, e-invoice, e-way bill)
router.use('/', heldBillsRoutes);          // /held-bills (bills parked at the till)
router.use('/', buyingRoutes);             // /suppliers/:id/prices, /debit-notes, /transfer-requests
router.use('/', printRoutes);              // /invoices/:id/escpos, /kitchen/kots/:id/escpos, /print/*
router.use('/', messagingRoutes);          // /messaging, /customers/:id/marketing
router.use('/', reviewsRoutes);            // /reviews (post-bill feedback, AI reply drafts)
router.use('/', reservationRoutes);        // /reservations, /waitlist
router.use('/', loyaltyEngineRoutes);   // /loyalty/programmes, /loyalty/members
router.use('/', loyaltyRoutes);            // /loyalty, /coupons
router.use('/', outletsRoutes);            // /outlets, /staff
router.use('/', menuRoutes);               // /modifier-groups, /products/:id/recipe
router.use('/', brandsRoutes);             // /brands
router.use('/', settlementsRoutes);        // /settlements (aggregator statement import + reconciliation)
router.use('/customers', customersRoutes);
router.use('/suppliers', suppliersRoutes);
router.use('/sync', syncRoutes);            // /sync/head, /sync/changes (the mobile app's catalogue copy)
router.use('/invoices', invoicesRoutes);
router.use('/payments', paymentsRoutes);
router.use('/inventory', inventoryRoutes);
router.use('/purchases', purchasesRoutes);
router.use('/expenses', expensesRoutes);
router.use('/other-income', otherIncomeRoutes);
router.use('/day-close', dayCloseRoutes);
router.use('/recycle-bin', recycleBinRoutes);
router.use('/estimates', estimatesRoutes);
router.use('/tax-rates', taxRatesRoutes);
router.use('/money-accounts', moneyAccountsRoutes);
router.use('/reports', reportsRoutes);
router.use('/profitability', profitabilityRoutes);
router.use('/leakage', leakageRoutes);
router.use('/forecast', forecastRoutes);
router.use('/notifications', notificationsRoutes);
router.use('/kitchen', kitchenRoutes);
router.use('/locations', locationsRoutes);
router.use('/orders', ordersRoutes);
router.use('/tables', tablesRoutes);
router.use('/integrations', integrationsRoutes);
router.use('/flowbook', flowbookRoutes);   // the link that sends sales to FlowBook (accounting)
router.use('/ai', aiRoutes);
router.use('/audit', auditRoutes);
router.use('/menu-import', menuImportRoutes);
router.use('/distributor', distributorRoutes);   // the distributor layer: principals, territories, beats, schemes, targets, field sales, vans
router.use('/wholesale', wholesaleRoutes);   // the wholesale / distribution module (WHOLESALE and DISTRIBUTOR businesses only)
router.use('/salon', salonRoutes);          // the salon module (salon businesses only)
router.use('/device/v1', gymDeviceRoutes);   // gate and reader devices: signed requests, no staff session (see GYM_DEVICES.md)
router.use('/public/gym', gymPublicRoutes);   // a gym's public page, its entrance QR page and the signed-in member's own endpoints
router.use('/public/card', loyaltyCardRoutes);   // a loyalty programme's join page and a member's own card (secret link)
router.use('/clothing', clothingRoutes);   // the clothing catalogue (CLOTHING businesses only): styles with size and colour variants
router.use('/payroll', payrollRoutes);       // the Payroll add-on (any business with the payroll feature): PF, ESI, professional tax, TDS, loans, payslips and the bank, PF and ESI files
router.use('/autoparts', autopartsRoutes);   // the automotive spare parts module (AUTO_PARTS businesses only): parts catalogue, fitment, racks and bins, receiving, counts
router.use('/gaming', gamingRoutes);        // the gaming lounge module (GAMING_CAFE businesses only): stations, timed sessions, rates, wallet, bookings
router.use('/gym', gymRoutes);              // the gym module (GYM businesses only): members, memberships, QR cards, reception scanning, attendance
router.use('/pharmacy', pharmacyRoutes);    // the pharmacy module (PHARMACY businesses only)
router.use('/retail', retailRoutes);        // supermarket / retail settings (SUPERMARKET and RETAIL businesses only)

/* ── Platform administration — not a tenant, sits outside the business
   model entirely; see admin.routes.js for its own auth gate. ──────────── */
router.use('/admin', adminRoutes);

export default router;
