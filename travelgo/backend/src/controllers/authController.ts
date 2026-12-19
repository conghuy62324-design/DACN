import { NextFunction, Request, Response } from 'express';
import { AuthenticatedRequest } from '../middlewares/authMiddleware.js';
import { AuthService } from '../services/authService.js';
import { AuthOtpService, assertOtpReady } from '../services/authOtpService.js';
import { HttpError } from '../utils/httpError.js';

const id = (v: unknown) => typeof v === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(v);
const code = (v: unknown) => typeof v === 'string' && /^\d{6}$/.test(v);
const email = (v: unknown) => typeof v === 'string' && v.length <= 255 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const invalid = () => new HttpError(400, 'Yêu cầu xác thực không hợp lệ.', 'AUTH_OTP_INPUT_INVALID');

export class AuthController {
  static async login(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await AuthService.login(req.body.email, req.body.password, (req.ip || ''));
      res.json({ success: true, message: 'Đã xử lý yêu cầu đăng nhập', data: result });
    } catch (error) {
      next(error);
    }
  }

  static async register(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await AuthService.register(req.body, (req.ip || ''));
      res.status(201).json({ success: true, message: 'Đã xử lý yêu cầu đăng ký', data: result });
    } catch (error) {
      next(error);
    }
  }

  static async verifyLogin(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!id(req.body?.challengeId) || !code(req.body?.code)) throw invalid();
      const result = await AuthService.completeLogin(req.body.challengeId, req.body.code);
      res.json({ success: true, data: result });
    } catch (error) { next(error); }
  }

  static async verifyRegistration(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!id(req.body?.challengeId) || !code(req.body?.code)) throw invalid();
      res.json({ success: true, data: await AuthService.completeRegistration(req.body.challengeId, req.body.code) });
    } catch (error) { next(error); }
  }

  static async requestRegistrationVerification(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!email(req.body?.email) || typeof req.body?.password !== 'string') throw invalid();
      res.json({ success: true, data: await AuthService.requestRegistrationVerification(req.body.email, req.body.password, (req.ip || '')) });
    } catch (error) { next(error); }
  }

  static async resend(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { challengeId, purpose } = req.body ?? {};
      // Recovery retry is a fresh generic /password/forgot admission. Challenge-based
      // resend would disclose whether the queued address produced a real challenge.
      if (!id(challengeId) || !['registration', 'login'].includes(purpose)) throw invalid();
      res.json({ success: true, data: await AuthOtpService.resend(challengeId, purpose, (req.ip || '')) });
    } catch (error) { next(error); }
  }

  static async forgotPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!email(req.body?.email)) throw invalid();
      res.json({ success: true, data: await AuthService.requestPasswordReset(req.body.email, (req.ip || '')) });
    } catch (error) { next(error); }
  }

  static async verifyPasswordReset(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!id(req.body?.challengeId) || !code(req.body?.code)) throw invalid();
      const result = await AuthOtpService.verify(req.body.challengeId, 'password_reset', req.body.code);
      if (!('grantId' in result) || !('resetAuthorization' in result)) throw invalid();
      res.json({ success: true, data: { grantId: result.grantId, resetAuthorization: result.resetAuthorization } });
    } catch (error) { next(error); }
  }

  static async resetPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      assertOtpReady();
      if (!id(req.body?.grantId) || typeof req.body?.resetAuthorization !== 'string' || typeof req.body?.newPassword !== 'string') throw invalid();
      res.json({ success: true, data: await AuthOtpService.completePasswordReset(req.body.grantId, req.body.resetAuthorization, req.body.newPassword) });
    } catch (error) { next(error); }
  }

  static async getProfile(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = await AuthService.getById(req.user!.id);
      res.json({ success: true, data: user });
    } catch (error) {
      next(error);
    }
  }
}
