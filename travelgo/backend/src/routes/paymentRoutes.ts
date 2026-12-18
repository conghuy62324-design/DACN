import { Router, Response, NextFunction } from 'express';
import { authenticate, AuthenticatedRequest, requireAdminPermission } from '../middlewares/authMiddleware.js';
import { PaymentProvider, PaymentService } from '../services/paymentService.js';
import { runExpiredBookingsSweep } from '../services/bookingExpiryJob.js';
import { EmailService } from '../services/emailService.js';

const router = Router();

router.post('/create', authenticate, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const bookingId = String(req.body?.bookingId || '').trim();
    const provider = String(req.body?.provider || 'VNPAY').toUpperCase() as PaymentProvider;
    const isAdmin = req.user!.roles.includes('SUPER_ADMIN') || req.user!.roles.includes('ADMIN');
    const data = await PaymentService.createSession(req.user!.id, bookingId, provider, isAdmin);
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.post('/:txId/confirm', authenticate, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const txId = String(req.params.txId || '').trim();
    const signature = typeof req.body?.signature === 'string' ? req.body.signature : undefined;
    const isAdmin = req.user!.roles.includes('SUPER_ADMIN') || req.user!.roles.includes('ADMIN');
    const data = await PaymentService.confirmSandboxPayment(req.user!.id, txId, signature, isAdmin);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.get('/booking/:bookingId', authenticate, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const bookingId = String(req.params.bookingId || '').trim();
    const isAdmin = req.user!.roles.includes('SUPER_ADMIN') || req.user!.roles.includes('ADMIN');
    const data = await PaymentService.getBookingPayments(req.user!.id, bookingId, isAdmin);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.post('/run-expiry', authenticate, requireAdminPermission('MANAGE_BOOKINGS'), async (_req, res, next) => {
  try {
    const data = await runExpiredBookingsSweep();
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.get('/emails', authenticate, requireAdminPermission('MANAGE_BOOKINGS'), async (req, res, next) => {
  try {
    const limit = Number(req.query.limit || 50);
    const items = await EmailService.listOutbox(limit);
    res.json({ success: true, data: { items, smtpEnabled: Boolean(process.env.SMTP_HOST && process.env.SMTP_USER) } });
  } catch (err) {
    next(err);
  }
});

export default router;
