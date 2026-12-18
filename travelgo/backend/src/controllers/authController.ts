import { NextFunction, Request, Response } from 'express';
import { QueryTypes } from 'sequelize';
import { sequelize } from '../config/database.js';
import { AuthenticatedRequest } from '../middlewares/authMiddleware.js';
import { AuthService } from '../services/authService.js';
import { AuthOtpService, assertOtpReady } from '../services/authOtpService.js';
import { HttpError } from '../utils/httpError.js';

let extrasSchemaReady = false;
async function ensureProfileExtrasSchema() {
  if (extrasSchemaReady) return;
  await sequelize.query(`
    CREATE TABLE IF NOT EXISTS user_profile_extras (
      user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      bio TEXT NULL,
      gender VARCHAR(20) NULL,
      birth_date VARCHAR(20) NULL,
      cover_url TEXT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  extrasSchemaReady = true;
}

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

  static async getProfileExtras(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      await ensureProfileExtrasSchema();
      const [row] = await sequelize.query<any>(
        `SELECT bio, gender, birth_date, cover_url FROM user_profile_extras WHERE user_id = $1`,
        { bind: [req.user!.id], type: QueryTypes.SELECT }
      );
      res.json({
        success: true,
        data: {
          bio: row?.bio || '',
          gender: row?.gender || '',
          birthDate: row?.birth_date || '',
          coverUrl: row?.cover_url || '/images/travel/hue-1920.webp',
        },
      });
    } catch (error) {
      next(error);
    }
  }

  static async updateProfile(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      await ensureProfileExtrasSchema();
      const userId = req.user!.id;
      const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim().slice(0, 120) : undefined;
      const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim().slice(0, 30) : undefined;
      const avatarUrl = typeof req.body?.avatarUrl === 'string' ? req.body.avatarUrl.trim().slice(0, 500) : undefined;
      const bio = typeof req.body?.bio === 'string' ? req.body.bio.trim().slice(0, 400) : undefined;
      const gender = typeof req.body?.gender === 'string' ? req.body.gender.trim().slice(0, 20) : undefined;
      const birthDate = typeof req.body?.birthDate === 'string' ? req.body.birthDate.trim().slice(0, 20) : undefined;
      const coverUrl = typeof req.body?.coverUrl === 'string' ? req.body.coverUrl.trim().slice(0, 500) : undefined;

      if (fullName !== undefined && fullName.length < 2) {
        throw new HttpError(400, 'Họ và tên cần tối thiểu 2 ký tự.', 'INVALID_FULL_NAME');
      }

      const sets: string[] = [];
      const binds: any[] = [];
      if (fullName !== undefined) { binds.push(fullName); sets.push(`full_name = $${binds.length}`); }
      if (phone !== undefined) { binds.push(phone || null); sets.push(`phone = $${binds.length}`); }
      if (avatarUrl !== undefined) { binds.push(avatarUrl || null); sets.push(`avatar_url = $${binds.length}`); }
      if (sets.length > 0) {
        binds.push(userId);
        await sequelize.query(`UPDATE users SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $${binds.length}`, { bind: binds });
      }

      if (bio !== undefined || gender !== undefined || birthDate !== undefined || coverUrl !== undefined) {
        await sequelize.query(
          `INSERT INTO user_profile_extras(user_id, bio, gender, birth_date, cover_url, updated_at)
           VALUES ($1, $2, $3, $4, $5, NOW())
           ON CONFLICT (user_id) DO UPDATE SET
             bio = COALESCE($2, user_profile_extras.bio),
             gender = COALESCE($3, user_profile_extras.gender),
             birth_date = COALESCE($4, user_profile_extras.birth_date),
             cover_url = COALESCE($5, user_profile_extras.cover_url),
             updated_at = NOW()`,
          { bind: [userId, bio ?? null, gender ?? null, birthDate ?? null, coverUrl ?? null] }
        );
      }

      const user = await AuthService.getById(userId);
      const [extras] = await sequelize.query<any>(
        `SELECT bio, gender, birth_date, cover_url FROM user_profile_extras WHERE user_id = $1`,
        { bind: [userId], type: QueryTypes.SELECT }
      );
      res.json({
        success: true,
        message: 'Đã lưu thay đổi thông tin cá nhân!',
        data: {
          user,
          extras: {
            bio: extras?.bio || '',
            gender: extras?.gender || '',
            birthDate: extras?.birth_date || '',
            coverUrl: extras?.cover_url || '/images/travel/hue-1920.webp',
          },
        },
      });
    } catch (error) {
      next(error);
    }
  }
}
