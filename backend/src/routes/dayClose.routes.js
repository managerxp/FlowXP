import { Router } from 'express';
import { requireAuth, withBusiness, requirePermission, requirePlanFeature, requireOutlet } from '../middleware/auth.js';
import { idempotent } from '../middleware/idempotency.js';
import * as day from '../controllers/dayClose.controller.js';

/* End of Day is the till's job (billing), one outlet at a time. */
const router = Router();
const feature = requirePlanFeature('day_close');
const read = [requireAuth, withBusiness(), feature, requirePermission('billing'), requireOutlet];
const write = [requireAuth, withBusiness({ requireActive: true }), feature, requirePermission('billing'), requireOutlet, idempotent()];

router.get('/', ...read, day.current);
router.get('/overdue', ...read, day.overdue);
router.put('/settings', requireAuth, withBusiness({ requireActive: true }), feature, requirePermission('settings'), day.saveSettings);
router.post('/', ...write, day.close);
router.post('/cash', ...write, day.moveCash);

export default router;
