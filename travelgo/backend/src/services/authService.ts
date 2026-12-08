import { UniqueConstraintError } from 'sequelize';
import { User } from '../models/User.js';
import { UserRole } from '../models/UserRole.js';
import { AuthUser, LEGACY_ROLE_MAP, Role } from '../types/auth.js';
import { HttpError } from '../utils/httpError.js';
import { hashPassword, verifyPassword } from './passwordService.js';
import { signAccessToken } from './tokenService.js';
import { loginSessionVersion } from '../web/accountSecurity.js';
import { sequelize } from '../config/database.js';
import { QueryTypes } from 'sequelize';
import { AuthOtpService, assertOtpDatabaseReady, authTransaction, otpEnabled } from './authOtpService.js';
import { randomUUID } from 'node:crypto';
import { MUTABLE_VPS_IDENTITY } from '../config/mutableVpsIdentity.js';
import { GPU_STAGE_IDENTITY } from '../config/gpuStageIdentity.js';
import { admitRecovery } from './authRecoveryQueue.js';

export interface PublicUser extends AuthUser {
  phone?: string;
  avatarUrl?: string;
}

async function resolveRoles(user: User): Promise<Role[]> {
  const records = await UserRole.findAll({ where: { userId: user.id }, attributes: ['role'] });
  if (records.length > 0) return [...new Set(records.map((record) => record.role))];
  return [LEGACY_ROLE_MAP[user.role] || 'CUSTOMER'];
}

async function toPublicUser(user: User): Promise<PublicUser> {
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    avatarUrl: user.avatarUrl,
    roles: await resolveRoles(user),
  };
}

export class AuthService {
  static async login(email: string, password: string, ip = '') {
    if (otpEnabled()) { await assertOtpDatabaseReady(); await AuthOtpService.rateLoginAttempt(email, ip); }
    const user = await User.findOne({ where: { email: email.trim().toLowerCase() } });
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      throw new HttpError(401, 'Email hoặc mật khẩu không chính xác', 'INVALID_CREDENTIALS');
    }
    if (otpEnabled()) {
      await loginSessionVersion(user.id);
      if (!await this.emailVerified(user.id)) throw new HttpError(403, 'Vui lòng xác minh email trước khi đăng nhập.', 'EMAIL_UNVERIFIED');
      return AuthOtpService.begin(user, 'login', ip);
    }
    const publicUser = await toPublicUser(user);
    const sessionVersion = await loginSessionVersion(user.id);
    const claims = sessionVersion === undefined ? publicUser : { ...publicUser, sessionVersion };
    return { user: publicUser, token: signAccessToken(claims) };
  }

  static async register(input: { fullName: string; email: string; password: string; phone?: string }, ip = '') {
    if (otpEnabled()) { await assertOtpDatabaseReady(); await AuthOtpService.rateAnonymous(ip); }
    try {
      const user = await (otpEnabled() ? authTransaction : sequelize.transaction.bind(sequelize))(async transaction => {
        const created = await User.create({
        fullName: input.fullName.trim(),
        email: input.email.trim().toLowerCase(),
        passwordHash: await hashPassword(input.password),
        phone: input.phone?.trim(),
        role: 'user',
        }, { transaction });
        await UserRole.create({ userId: created.id, role: 'CUSTOMER' }, { transaction });
        return created;
      });
      if (otpEnabled()) return AuthOtpService.begin(user, 'registration', ip, true);
      const publicUser = await toPublicUser(user);
      return { user: publicUser, token: signAccessToken(publicUser) };
    } catch (error) {
      if (error instanceof UniqueConstraintError) {
        throw new HttpError(409, 'Email đã được sử dụng', 'EMAIL_EXISTS');
      }
      throw error;
    }
  }

  private static async emailVerified(userId: string) {
    const rows = await sequelize.query('SELECT email_verified_at FROM users WHERE id=$1',
      { bind: [userId], type: QueryTypes.SELECT }) as any[];
    return !!rows[0]?.email_verified_at;
  }

  static async requestRegistrationVerification(email: string, password: string, ip: string) {
    await assertOtpDatabaseReady();
    await AuthOtpService.rateLoginAttempt(email, ip);
    const user = await User.findOne({ where: { email: email.trim().toLowerCase() } });
    if (!user || !await verifyPassword(password, user.passwordHash) || await this.emailVerified(user.id))
      throw new HttpError(401, 'Không thể xác minh yêu cầu.', 'AUTH_VERIFICATION_REQUEST_INVALID');
    return AuthOtpService.begin(user, 'registration', ip);
  }

  static async completeLogin(challengeId: string, code: string) {
    const { user, sessionVersion } = await AuthOtpService.verify(challengeId, 'login', code);
    const publicUser = await toPublicUser(user);
    const version = await loginSessionVersion(user.id);
    if (sessionVersion !== version) throw new HttpError(401, 'Phiên xác thực đã hết hiệu lực.', 'SESSION_REVOKED');
    const claims = { ...publicUser, sessionVersion, otpVerified: true };
    return { user: publicUser, token: signAccessToken(claims) };
  }

  static async completeRegistration(challengeId: string, code: string) {
    await AuthOtpService.verify(challengeId, 'registration', code);
    return { verified: true };
  }

  static async requestPasswordReset(address: string, ip: string) {
    if (process.env.TRAVELGO_DEPLOYMENT_MODE === MUTABLE_VPS_IDENTITY.mode)
      return admitRecovery(address, ip);
    if (process.env.TRAVELGO_DEPLOYMENT_MODE === GPU_STAGE_IDENTITY.mode)
      throw new HttpError(503, 'Chưa thể tiếp nhận yêu cầu. Vui lòng thử lại sau.', 'AUTH_RECOVERY_UNAVAILABLE');
    await assertOtpDatabaseReady();
    await AuthOtpService.rateAnonymous(ip);
    const user = await User.findOne({ where: { email: address.trim().toLowerCase() } });
    if (!user || !await this.emailVerified(user.id)) return { accepted: true, challengeId: randomUUID() };
    try {
      await loginSessionVersion(user.id);
      const issued = await AuthOtpService.begin(user, 'password_reset', ip, true);
      return { accepted: true, challengeId: issued.challengeId };
    } catch {
      // Keep account-specific cooldown, suspension and delivery failures indistinguishable.
      // The IP-wide admission check above still reports its shared rate limit.
      return { accepted: true, challengeId: randomUUID() };
    }
  }

  static async getById(userId: string): Promise<PublicUser> {
    const user = await User.findByPk(userId);
    if (!user) throw new HttpError(401, 'Tài khoản không còn tồn tại', 'USER_NOT_FOUND');
    return toPublicUser(user);
  }
}
