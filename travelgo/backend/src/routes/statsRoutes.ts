import { Router } from 'express';
import { StatsController } from '../controllers/statsController.js';
import { authenticate, requireAdminPermission } from '../middlewares/authMiddleware.js';

const router = Router();

router.get('/dashboard', authenticate, requireAdminPermission('VIEW_ANALYTICS'), StatsController.getDashboardStats);

export default router;
