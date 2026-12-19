import { Router } from 'express';
import { requireAuth, withBusiness, requirePermission, requirePlanFeature, requireOutlet } from '../middleware/auth.js';
import { idempotent, idempotentTwin } from '../middleware/idempotency.js';
import * as income from '../controllers/otherIncome.controller.js';

const router = Router();
const feature = requirePlanFeature('other_income');
const authed = [requireAuth, withBusiness(), feature, requirePermission('expenses')];
const write = [requireAuth, withBusiness({ requireActive: true }), feature, requirePermission('expenses')];

router.get('/', ...authed, income.list);
router.post('/', ...write, requireOutlet, idempotentTwin(), income.create);
router.delete('/:id', ...write, income.remove);

export default router;
