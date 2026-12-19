import { Router } from 'express';
import { requireAuth, withBusiness, requirePermission, requireOutlet } from '../middleware/auth.js';
import * as payments from '../controllers/payments.controller.js';
import { idempotent, idempotentTwin } from '../middleware/idempotency.js';

const router = Router();

router.get('/', requireAuth, withBusiness(), requirePermission('payments'), payments.list);
router.get('/summary', requireAuth, withBusiness(), requirePermission('payments'), payments.summary);
router.post('/', requireAuth, withBusiness({ requireActive: true }), requirePermission('payments'), requireOutlet, idempotentTwin(), payments.create);

export default router;
