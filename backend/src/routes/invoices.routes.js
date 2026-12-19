import { Router } from 'express';
import { requireAuth, withBusiness, requirePermission, requireOutlet } from '../middleware/auth.js';
import * as invoices from '../controllers/invoices.controller.js';
import { idempotent, idempotentTwin } from '../middleware/idempotency.js';

const router = Router();
const authed = [requireAuth, withBusiness(), requirePermission('billing')];
const write = [requireAuth, withBusiness({ requireActive: true }), requirePermission('billing')];

router.get('/', ...authed, invoices.list);
router.get('/summary', ...authed, invoices.summary);
router.get('/:id', ...authed, invoices.get);
router.post('/offline-series', ...write, invoices.offlineSeries);
router.post('/', ...write, requireOutlet, invoices.keepPrintedNumber, idempotent(), invoices.create);
router.post('/:id/payments', ...write, idempotentTwin(), invoices.addPayment);
router.post('/:id/refund', requireAuth, withBusiness({ requireActive: true }), requirePermission('refunds'), idempotent(), invoices.refund);
router.patch('/:id/print-details', ...write, invoices.updatePrintDetails);
router.post('/:id/cancel', ...write, idempotent(), invoices.cancel);

export default router;
