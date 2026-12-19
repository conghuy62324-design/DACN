import { createHmac, randomUUID, randomBytes, timingSafeEqual } from 'node:crypto';
import { QueryTypes, Transaction } from 'sequelize';
import { sequelize } from '../config/database.js';
import { User } from '../models/User.js';
import { HttpError } from '../utils/httpError.js';
import { hashPassword } from './passwordService.js';
import { createSmtpOtpTransport, type OtpMailTransport, type OtpPurpose, smtpConfigured } from './authOtpMail.js';
import { securityEnabled } from '../web/common.js';
import { GPU_STAGE_IDENTITY, gpuStageManifest } from '../config/gpuStageIdentity.js';
import { MUTABLE_VPS_IDENTITY, mutableVpsManifest } from '../config/mutableVpsIdentity.js';
import { generateOtpCode, otpCodeHmac, otpCodeMatches, validOtpCode } from './authOtpPolicy.js';

const TTL_MS = 5 * 60_000, COOLDOWN_MS = 60_000, WINDOW_MS = 60 * 60_000;
const rejected = () => new HttpError(400, 'Mã xác thực không hợp lệ hoặc đã hết hạn.', 'AUTH_OTP_INVALID');
const sql = (statement: string, bind: unknown[], transaction: Transaction) =>
  sequelize.query(statement, { bind, transaction, type: QueryTypes.SELECT }) as Promise<any[]>;
const uuid = (v: unknown) => typeof v === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(v);
const email = (v: string) => v.trim().toLowerCase();
const hmacKey = () => {
  const raw = process.env.AUTH_OTP_HMAC_KEY_HEX;
  if (!raw || !/^[a-f0-9]{64}$/i.test(raw)) throw Error('AUTH_OTP_KEY_UNCONFIGURED');
  return Buffer.from(raw, 'hex');
};
const mac = (domain: string, value: string) => createHmac('sha256', hmacKey()).update(domain).update('\0').update(value).digest();
const codeMac = (id: string, userId: string, purpose: OtpPurpose, code: string) => otpCodeHmac(hmacKey(), id, userId, purpose, code);
const equal = (a: Buffer, b: Buffer) => a.length === b.length && timingSafeEqual(a, b);
const verified = async (userId: string, t: Transaction) => !!(await sql('SELECT email_verified_at FROM users WHERE id=$1', [userId], t))[0]?.email_verified_at;

/** Auth writes use a transaction-local role. The commercial stage connection stays read-only. */
export async function authTransaction<T>(work: (transaction: Transaction) => Promise<T>): Promise<T> {
  return sequelize.transaction(async transaction => {
    if (process.env.TRAVELGO_DEPLOYMENT_MODE === GPU_STAGE_IDENTITY.mode) {
      gpuStageManifest(process.env, 'runtime');
      // PostgreSQL requires SET TRANSACTION before the first query in this transaction.
      await sequelize.query('SET TRANSACTION READ WRITE', { transaction });
      const rows = await sequelize.query(`SELECT current_database() db,session_user login_role,
        shobj_description(d.oid,'pg_database') sentinel,r.rolinherit,
        pg_has_role(session_user,'stage_2144_auth','MEMBER') auth_member,
        current_setting('default_transaction_read_only') default_read_only,
        has_table_privilege(session_user,'public.auth_otp_challenges','INSERT') direct_otp_write,
        has_any_column_privilege(session_user,'public.users','UPDATE') direct_user_write
        FROM pg_database d JOIN pg_roles r ON r.rolname=session_user
        WHERE d.datname=current_database()`, { transaction, type: QueryTypes.SELECT }) as any[];
      const row = rows[0];
      if (row?.db !== GPU_STAGE_IDENTITY.database || row.login_role !== GPU_STAGE_IDENTITY.appRole ||
          row.sentinel !== GPU_STAGE_IDENTITY.sentinel || row.auth_member !== true || row.rolinherit !== false ||
          row.default_read_only !== 'on' || row.direct_otp_write !== false || row.direct_user_write !== false)
        throw Error('GPU_STAGE_AUTH_IDENTITY_REJECTED');
      await sequelize.query('SET LOCAL ROLE stage_2144_auth', { transaction });
      const effective = await sequelize.query(`SELECT current_user role,current_setting('transaction_read_only') read_only`,
        { transaction, type: QueryTypes.SELECT }) as any[];
      if (effective[0]?.role !== 'stage_2144_auth' || effective[0]?.read_only !== 'off')
        throw Error('GPU_STAGE_AUTH_ROLE_REJECTED');
    } else if (process.env.TRAVELGO_DEPLOYMENT_MODE === MUTABLE_VPS_IDENTITY.mode) {
      const recoveryWorker = process.env.AUTH_RECOVERY_WORKER_ENABLED === 'true';
      mutableVpsManifest(process.env, recoveryWorker ? 'worker' : 'runtime');
      const rows = await sequelize.query(`SELECT current_database() db,session_user login_role,
        shobj_description(d.oid,'pg_database') sentinel,r.rolinherit,
        pg_has_role(session_user,'vps_demo_auth','MEMBER') auth_member
        FROM pg_database d JOIN pg_roles r ON r.rolname=session_user WHERE d.datname=current_database()`,
        {transaction,type: QueryTypes.SELECT}) as any[];
      const row = rows[0];
      if (row?.db !== MUTABLE_VPS_IDENTITY.database || row.login_role !==
          (recoveryWorker ? MUTABLE_VPS_IDENTITY.recoveryWorkerRole : MUTABLE_VPS_IDENTITY.appRole) ||
          row.sentinel !== MUTABLE_VPS_IDENTITY.sentinel || row.auth_member !== true || row.rolinherit !== false)
        throw Error('MUTABLE_VPS_AUTH_IDENTITY_REJECTED');
      await sequelize.query('SET LOCAL ROLE vps_demo_auth',{transaction});
      const effective = await sequelize.query("SELECT current_user role,current_setting('transaction_read_only') ro",
        {transaction,type: QueryTypes.SELECT}) as any[];
      if (effective[0]?.role !== MUTABLE_VPS_IDENTITY.authRole || effective[0]?.ro !== 'off')
        throw Error('MUTABLE_VPS_AUTH_ROLE_REJECTED');
    } else if (process.env.NODE_ENV === 'production') {
      throw Error('AUTH_PRODUCTION_IDENTITY_REJECTED');
    }
    return work(transaction);
  });
}

export function otpEnabled(): boolean { return process.env.AUTH_EMAIL_OTP_ENABLED === 'true'; }
export function assertOtpReady() {
  if (!otpEnabled() || !securityEnabled() || !smtpConfigured()) throw Error('AUTH_EMAIL_OTP_NOT_READY');
  hmacKey();
}
export async function assertOtpDatabaseReady() {
  assertOtpReady();
  await authTransaction(async transaction => {
  const rows = await sequelize.query(`SELECT to_regclass('public.auth_otp_challenges') IS NOT NULL challenges,
    to_regclass('public.auth_otp_rate_limits') IS NOT NULL rates,
    to_regclass('public.auth_password_reset_grants') IS NOT NULL grants,
    EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='users' AND column_name='email_verified_at') verified_column,
    current_setting('transaction_read_only') read_only`, { transaction, type: QueryTypes.SELECT }) as any[];
  const row = rows[0];
  if (!row?.challenges || !row?.rates || !row?.grants || !row?.verified_column || row.read_only !== 'off')
    throw Error('AUTH_OTP_DATABASE_NOT_READY');
  const grants = await sequelize.query(`SELECT
    has_table_privilege(current_user,'public.users','SELECT') AND
      has_column_privilege(current_user,'public.users','id','INSERT') AND
      has_column_privilege(current_user,'public.users','full_name','INSERT') AND
      has_column_privilege(current_user,'public.users','email','INSERT') AND
      has_column_privilege(current_user,'public.users','password_hash','INSERT') AND
      has_column_privilege(current_user,'public.users','role','INSERT') AND
      has_column_privilege(current_user,'public.users','email_verified_at','UPDATE') AND
      has_column_privilege(current_user,'public.users','password_hash','UPDATE') users_ok,
    has_table_privilege(current_user,'public.user_roles','SELECT') AND
      has_column_privilege(current_user,'public.user_roles','id','INSERT') AND
      has_column_privilege(current_user,'public.user_roles','user_id','INSERT') AND
      has_column_privilege(current_user,'public.user_roles','role','INSERT') roles_ok,
    has_table_privilege(current_user,'public.auth_otp_challenges','SELECT') AND has_table_privilege(current_user,'public.auth_otp_challenges','INSERT') AND has_table_privilege(current_user,'public.auth_otp_challenges','UPDATE') challenges_ok,
    has_table_privilege(current_user,'public.auth_otp_rate_limits','SELECT') AND has_table_privilege(current_user,'public.auth_otp_rate_limits','INSERT') AND has_table_privilege(current_user,'public.auth_otp_rate_limits','UPDATE') rates_ok,
    has_table_privilege(current_user,'public.auth_password_reset_grants','SELECT') AND has_table_privilege(current_user,'public.auth_password_reset_grants','INSERT') AND has_table_privilege(current_user,'public.auth_password_reset_grants','UPDATE') reset_ok,
    has_table_privilege(current_user,'public.web_account_security','SELECT') AND
      has_column_privilege(current_user,'public.web_account_security','user_id','INSERT') AND
      has_column_privilege(current_user,'public.web_account_security','token_version','INSERT') AND
      has_column_privilege(current_user,'public.web_account_security','token_version','UPDATE') sessions_ok`, { transaction, type: QueryTypes.SELECT }) as any[];
  if (!Object.values(grants[0] ?? {}).every(Boolean)) throw Error('AUTH_OTP_DATABASE_ACL_NOT_READY');
  });
}

async function rate(key: Buffer, limit: number, t: Transaction) {
  const rows = await sql(`INSERT INTO auth_otp_rate_limits(key_hmac,window_start,event_count) VALUES($1,now(),1)
    ON CONFLICT(key_hmac) DO UPDATE SET window_start=CASE WHEN auth_otp_rate_limits.window_start<now()-interval '1 hour' THEN now() ELSE auth_otp_rate_limits.window_start END,
    event_count=CASE WHEN auth_otp_rate_limits.window_start<now()-interval '1 hour' THEN 1 ELSE auth_otp_rate_limits.event_count+1 END
    RETURNING event_count`, [key], t);
  if (rows[0].event_count > limit) throw new HttpError(429, 'Quá nhiều yêu cầu. Vui lòng thử lại sau.', 'AUTH_OTP_RATE_LIMIT');
}
export async function chargeOtpEmailIssue(address: string, t: Transaction): Promise<void> {
  await rate(mac('email-rate', email(address)), 5, t);
}
async function rateBoth(address: string, ip: string, t: Transaction) {
  await rate(mac('email-rate', address), 5, t);
  await rate(mac('ip-rate', ip.slice(0, 100)), 20, t);
}

export class AuthOtpService {
  static transport: OtpMailTransport | undefined;
  static async rateAnonymous(ip: string) {
    await assertOtpDatabaseReady();
    await authTransaction(t => rate(mac('ip-rate', ip.slice(0, 100)), 20, t));
  }
  static async rateLoginAttempt(address: string, ip: string) {
    await assertOtpDatabaseReady();
    await authTransaction(async t => {
      await rate(mac('login-attempt', email(address)), 10, t);
      await rate(mac('login-ip', ip.slice(0, 100)), 30, t);
    });
  }
  static async begin(user: User, purpose: OtpPurpose, ip: string, ipAlreadyRated = false, sourceChallengeId?: string) {
    await assertOtpDatabaseReady();
    const data = await authTransaction(async t => {
      const locked = await User.findByPk(user.id, { transaction: t, lock: t.LOCK.UPDATE });
      if (!locked) throw rejected();
      const confirmed = await verified(user.id, t);
      if (purpose === 'registration' ? confirmed : !confirmed) throw rejected();
      const security = (await sql('SELECT status,token_version FROM web_account_security WHERE user_id=$1', [user.id], t))[0];
      if (security?.status === 'SUSPENDED') throw rejected();
      if (sourceChallengeId) {
        const source = (await sql('SELECT user_id,email,purpose,session_version,consumed_at,revoked_at,expires_at FROM auth_otp_challenges WHERE id=$1 FOR UPDATE', [sourceChallengeId], t))[0];
        if (!source || source.user_id !== user.id || source.email !== email(locked.email) || source.purpose !== purpose ||
            Number(source.session_version) !== Number(security?.token_version ?? 0) ||
            source.consumed_at || source.revoked_at || Date.parse(source.expires_at) <= Date.now()) throw rejected();
      }
      const previous = (await sql(`SELECT last_sent_at FROM auth_otp_challenges WHERE user_id=$1 AND purpose=$2
        AND session_version=$3 AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at>now()
        ORDER BY created_at DESC LIMIT 1`, [user.id, purpose, Number(security?.token_version ?? 0)], t))[0];
      if (previous && Date.now() - new Date(previous.last_sent_at).getTime() < COOLDOWN_MS)
        throw new HttpError(429, 'Vui lòng chờ 60 giây trước khi gửi lại mã.', 'AUTH_OTP_COOLDOWN');
      if (ipAlreadyRated) await rate(mac('email-rate', email(locked.email)), 5, t);
      else await rateBoth(email(locked.email), ip, t);
      await sql('UPDATE auth_otp_challenges SET revoked_at=now() WHERE user_id=$1 AND purpose=$2 AND consumed_at IS NULL AND revoked_at IS NULL', [user.id, purpose], t);
      if (purpose === 'password_reset') await sql('UPDATE auth_password_reset_grants SET consumed_at=now() WHERE user_id=$1 AND consumed_at IS NULL', [user.id], t);
      const id = randomUUID(), code = generateOtpCode(), expiresAt = new Date(Date.now() + TTL_MS);
      await sql(`INSERT INTO auth_otp_challenges(id,user_id,email,purpose,session_version,code_hmac,expires_at)
        VALUES($1,$2,$3,$4,$5,$6,$7)`, [id, user.id, email(locked.email), purpose,
          Number(security?.token_version ?? 0), codeMac(id,user.id,purpose,code), expiresAt], t);
      return { id, code, expiresAt, address: email(locked.email) };
    });
    try {
      await (this.transport ?? createSmtpOtpTransport())(data.address, purpose, data.code);
    } catch {
      await authTransaction(t => sql('UPDATE auth_otp_challenges SET revoked_at=now() WHERE id=$1 AND consumed_at IS NULL', [data.id], t));
      throw new HttpError(503, 'Chưa gửi được email xác thực. Vui lòng thử lại sau.', 'AUTH_MAIL_UNAVAILABLE');
    }
    return { challengeId: data.id, purpose, expiresAt: data.expiresAt.toISOString(), resendAfterSeconds: 60 };
  }

  static async resend(challengeId: string, purpose: OtpPurpose, ip: string) {
    if (purpose === 'password_reset') throw rejected();
    await assertOtpDatabaseReady();
    await this.rateAnonymous(ip);
    if (!uuid(challengeId)) throw rejected();
    const row = (await sequelize.query('SELECT user_id,purpose,consumed_at,revoked_at,expires_at FROM auth_otp_challenges WHERE id=$1',
      { bind: [challengeId], type: QueryTypes.SELECT }) as any[])[0];
    if (!row || row.purpose !== purpose || row.consumed_at || row.revoked_at || Date.parse(row.expires_at) <= Date.now()) throw rejected();
    const user = await User.findByPk(row.user_id);
    if (!user) throw rejected();
    return this.begin(user, purpose, ip, true, challengeId);
  }

  static async verify(challengeId: string, purpose: OtpPurpose, code: string) {
    await assertOtpDatabaseReady();
    if (!uuid(challengeId) || !validOtpCode(code)) throw rejected();
    return authTransaction(async t => {
      const initial = (await sql('SELECT user_id FROM auth_otp_challenges WHERE id=$1', [challengeId], t))[0];
      if (!initial) throw rejected();
      const user = await User.findByPk(initial.user_id, { transaction: t, lock: t.LOCK.UPDATE });
      if (!user) throw rejected();
      const security = (await sql('SELECT status,token_version FROM web_account_security WHERE user_id=$1', [user.id], t))[0];
      if (security?.status === 'SUSPENDED') throw rejected();
      const row = (await sql('SELECT * FROM auth_otp_challenges WHERE id=$1 FOR UPDATE', [challengeId], t))[0];
      if (!row || row.user_id !== user.id || row.purpose !== purpose || row.email !== email(user.email) ||
          Number(row.session_version) !== Number(security?.token_version ?? 0) ||
          row.consumed_at || row.revoked_at || Date.parse(row.expires_at) <= Date.now() || row.attempts >= 5) throw rejected();
      const stored = Buffer.from(row.code_hmac);
      if (!otpCodeMatches(stored, codeMac(challengeId, user.id, purpose, code))) {
        await sql(`UPDATE auth_otp_challenges SET attempts=attempts+1,
          revoked_at=CASE WHEN attempts+1>=5 THEN now() ELSE revoked_at END WHERE id=$1`, [challengeId], t);
        return { valid: false as const };
      }
      await sql('UPDATE auth_otp_challenges SET consumed_at=now() WHERE id=$1', [challengeId], t);
      if (purpose === 'registration') {
        if (await verified(user.id, t)) throw rejected();
        await sql('UPDATE users SET email_verified_at=now() WHERE id=$1', [user.id], t);
        await sql(`INSERT INTO web_account_security(user_id,status,version,token_version)
          VALUES($1,'ACTIVE',1,1) ON CONFLICT(user_id) DO UPDATE SET token_version=web_account_security.token_version+1,updated_at=now()`, [user.id], t);
      } else if (!await verified(user.id, t)) throw rejected();
      if (purpose === 'password_reset') {
        const grantId = randomUUID(), token = randomBytes(32).toString('base64url');
        await sql(`INSERT INTO auth_password_reset_grants(id,user_id,session_version,grant_hmac,expires_at)
          VALUES($1,$2,$3,$4,now()+interval '5 minutes')`, [grantId, user.id,
            Number(row.session_version), mac('reset-grant', `${grantId}:${token}`)], t);
        return { valid: true as const, user, sessionVersion: Number(row.session_version), grantId, resetAuthorization: token };
      }
      return { valid: true as const, user, sessionVersion: Number(row.session_version) };
    }).then(result => { if (!result.valid) throw rejected(); return result; });
  }

  static async completePasswordReset(grantId: string, token: string, newPassword: string) {
    await assertOtpDatabaseReady();
    if (!uuid(grantId) || !/^[A-Za-z0-9_-]{40,60}$/.test(token) ||
        newPassword.length < 12 || newPassword.length > 200 ||
        !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) throw rejected();
    const nextHash = await hashPassword(newPassword);
    await authTransaction(async t => {
      const initial = (await sql('SELECT user_id FROM auth_password_reset_grants WHERE id=$1', [grantId], t))[0];
      if (!initial) throw rejected();
      const user = await User.findByPk(initial.user_id, { transaction: t, lock: t.LOCK.UPDATE });
      if (!user || !await verified(user.id, t)) throw rejected();
      const security = (await sql('SELECT status,token_version FROM web_account_security WHERE user_id=$1', [user.id], t))[0];
      if (security?.status === 'SUSPENDED') throw rejected();
      const grant = (await sql('SELECT * FROM auth_password_reset_grants WHERE id=$1 FOR UPDATE', [grantId], t))[0];
      if (!grant || grant.consumed_at || Date.parse(grant.expires_at) <= Date.now() ||
          Number(grant.session_version) !== Number(security?.token_version ?? 0) ||
          !equal(Buffer.from(grant.grant_hmac), mac('reset-grant', `${grantId}:${token}`))) throw rejected();
      await user.update({ passwordHash: nextHash }, { transaction: t });
      await sql('UPDATE auth_password_reset_grants SET consumed_at=now() WHERE user_id=$1 AND consumed_at IS NULL', [user.id], t);
      await sql('UPDATE auth_otp_challenges SET revoked_at=now() WHERE user_id=$1 AND consumed_at IS NULL AND revoked_at IS NULL', [user.id], t);
      await sql(`INSERT INTO web_account_security(user_id,status,version,token_version)
        VALUES($1,'ACTIVE',1,1) ON CONFLICT(user_id) DO UPDATE SET token_version=web_account_security.token_version+1,updated_at=now()`, [user.id], t);
    });
    return { reset: true };
  }
}
