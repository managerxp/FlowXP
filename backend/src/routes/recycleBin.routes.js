import { Router } from 'express';
import { requireAuth, withBusiness, requirePlanFeature } from '../middleware/auth.js';
import * as bin from '../controllers/recycleBin.controller.js';

/* Who may see or bring back what is decided per kind in the controller (expenses, products). */
const router = Router();
const feature = requirePlanFeature('recycle_bin');
const read = [requireAuth, withBusiness(), feature];
const write = [requireAuth, withBusiness({ requireActive: true }), feature];

router.get('/', ...read, bin.list);
router.post('/products/:id/restore', ...write, bin.restoreProduct);
router.post('/:id/restore', ...write, bin.restore);
router.delete('/:id', ...write, bin.destroy);

export default router;
