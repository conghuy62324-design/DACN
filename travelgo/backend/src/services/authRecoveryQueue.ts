import { createCipheriv, createDecipheriv, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { QueryTypes, type Transaction } from 'sequelize';
import { sequelize } from '../config/database.js';
import { MUTABLE_VPS_IDENTITY, mutableVpsManifest } from '../config/mutableVpsIdentity.js';
import { HttpError } from '../utils/httpError.js';
import { authTransaction, AuthOtpService, assertOtpReady, chargeOtpEmailIssue } from './authOtpService.js';
import { createSmtpOtpTransport } from './authOtpMail.js';
import { generateOtpCode, otpCodeHmac } from './authOtpPolicy.js';

const MAX_ACTIVE = 1000;
const MAX_RETAINED = 10000;
const MAX_ATTEMPTS = 3;
const genericUnavailable = () => new HttpError(503, 'Chưa thể tiếp nhận yêu cầu. Vui lòng thử lại sau.', 'AUTH_RECOVERY_UNAVAILABLE');
const query = (statement: string, bind: unknown[], transaction: Transaction) =>
  sequelize.query(statement, { bind, transaction, type: QueryTypes.SELECT }) as Promise<any[]>;
const normalized = (address: string) => address.trim().toLowerCase();
const hmacKey = () => {
  const raw = process.env.AUTH_OTP_HMAC_KEY_HEX;
  if (!raw || !/^[a-f0-9]{64}$/i.test(raw)) throw Error('AUTH_OTP_KEY_UNCONFIGURED');
  return Buffer.from(raw, 'hex');
};
const emailDigest = (address: string) => createHmac('sha256', hmacKey()).update('recovery-email\0').update(address).digest();
const encryptionKey = () => {
  if (process.env.AUTH_RECOVERY_WORKER_ENABLED !== 'true') throw Error('AUTH_RECOVERY_WORKER_DISABLED');
  const raw = process.env.AUTH_RECOVERY_ENC_KEY_HEX;
  if (!raw || !/^[a-f0-9]{64}$/i.test(raw) || raw.toLowerCase() === process.env.AUTH_OTP_HMAC_KEY_HEX?.toLowerCase())
    throw Error('AUTH_RECOVERY_ENCRYPTION_KEY_REJECTED');
  return Buffer.from(raw, 'hex');
};
function encrypt(code: string, jobId: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  cipher.setAAD(Buffer.from(jobId));
  return { ciphertext: Buffer.concat([cipher.update(code, 'utf8'), cipher.final()]), iv, tag: cipher.getAuthTag() };
}
function decrypt(job: any): string {
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(job.code_iv));
  decipher.setAAD(Buffer.from(job.id));
  decipher.setAuthTag(Buffer.from(job.code_tag));
  const code = Buffer.concat([decipher.update(Buffer.from(job.code_ciphertext)), decipher.final()]).toString('utf8');
  if (!/^\d{6}$/.test(code)) throw Error('AUTH_RECOVERY_CIPHERTEXT_REJECTED');
  return code;
}

/** Account-independent, bounded admission. The public ID becomes the OTP challenge ID only after eligible processing. */
export async function admitRecovery(address: string, ip: string): Promise<{ accepted: true; challengeId: string }> {
  if (process.env.TRAVELGO_DEPLOYMENT_MODE !== MUTABLE_VPS_IDENTITY.mode) throw genericUnavailable();
  mutableVpsManifest(process.env);
  try {
    await AuthOtpService.rateAnonymous(ip);
  } catch (error) {
    if (error instanceof HttpError && error.statusCode === 429) throw error;
    throw genericUnavailable();
  }
  try {
    return await authTransaction(async t => {
      const ready = await query(`SELECT to_regclass('public.auth_recovery_jobs') IS NOT NULL queue,
        EXISTS(SELECT 1 FROM auth_recovery_worker_state WHERE singleton=true AND heartbeat_at>now()-interval '90 seconds') worker`, [], t);
      if (!ready[0]?.queue || !ready[0]?.worker) throw genericUnavailable();
      await query("SELECT pg_advisory_xact_lock(hashtext('travelgo_auth_recovery_admission'))", [], t);
      const digest = emailDigest(normalized(address));
      const recent = await query(`SELECT id FROM auth_recovery_jobs WHERE email_hmac=$1
        AND created_at>now()-interval '60 seconds' ORDER BY created_at DESC LIMIT 1`, [digest], t);
      if (recent[0]) return { accepted: true, challengeId: recent[0].id };
      const count = await query(`SELECT count(*)::int total,
        count(*) FILTER (WHERE state IN ('PENDING','LEASED') AND expires_at>now())::int active
        FROM auth_recovery_jobs`, [], t);
      if (Number(count[0].active) >= MAX_ACTIVE || Number(count[0].total) >= MAX_RETAINED)
        throw genericUnavailable();
      const id = randomUUID();
      await query('INSERT INTO auth_recovery_jobs(id,email,email_hmac) VALUES($1,$2,$3)',
        [id, normalized(address), digest], t);
      return { accepted: true, challengeId: id };
    });
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw genericUnavailable();
  }
}

/** The worker uses a dedicated NOINHERIT LOGIN with no commercial table privileges. */
export async function assertRecoveryWorkerReady(): Promise<void> {
  mutableVpsManifest(process.env, 'worker');
  assertOtpReady();
  encryptionKey();
  await authTransaction(async t => {
    const rows = await query(`SELECT current_user role,current_setting('transaction_read_only') read_only,
      to_regclass('public.auth_recovery_jobs') IS NOT NULL queue,
      to_regclass('public.auth_recovery_worker_state') IS NOT NULL heartbeat,
      has_table_privilege(current_user,'public.auth_recovery_jobs','SELECT,INSERT,UPDATE,DELETE') queue_access,
      has_table_privilege(current_user,'public.auth_recovery_worker_state','SELECT,INSERT,UPDATE') heartbeat_access`, [], t);
    const row = rows[0];
    if (row?.role !== MUTABLE_VPS_IDENTITY.authRole || row.read_only !== 'off' || !row.queue || !row.heartbeat ||
        !row.queue_access || !row.heartbeat_access) throw Error('AUTH_RECOVERY_WORKER_ACL_REJECTED');
  });
  const direct = await sequelize.query(`SELECT current_user role,
    has_table_privilege(current_user,
      (SELECT c.oid FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
       WHERE n.nspname='public' AND c.relname='bookings'),'INSERT') booking_write,
    has_table_privilege(current_user,
      (SELECT c.oid FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
       WHERE n.nspname='public' AND c.relname='admin_permissions'),'INSERT') admin_write`,
    { type: QueryTypes.SELECT }) as any[];
  if (direct[0]?.role !== MUTABLE_VPS_IDENTITY.recoveryWorkerRole || direct[0].booking_write || direct[0].admin_write)
    throw Error('AUTH_RECOVERY_WORKER_DIRECT_PRIVILEGE_REJECTED');
}

export async function recoveryWorkerCycle(workerId: string): Promise<'IDLE' | 'DONE' | 'RETRY' | 'EXPIRED'> {
  const leaseToken = randomUUID();
  const claimed = await authTransaction(async t => {
    await query(`INSERT INTO auth_recovery_worker_state(singleton,heartbeat_at,worker_id) VALUES(true,now(),$1)
      ON CONFLICT(singleton) DO UPDATE SET heartbeat_at=now(),worker_id=$1`, [workerId], t);
    await query(`UPDATE auth_recovery_jobs SET state='EXPIRED',finished_at=now(),
      code_ciphertext=NULL,code_iv=NULL,code_tag=NULL,lease_token=NULL,lease_until=NULL
      WHERE id IN (SELECT id FROM auth_recovery_jobs WHERE state IN ('PENDING','LEASED') AND expires_at<=now()
        ORDER BY expires_at LIMIT 100 FOR UPDATE SKIP LOCKED)`, [], t);
    const rows = await query(`UPDATE auth_recovery_jobs SET state='LEASED',lease_token=$1,
      lease_until=now()+interval '90 seconds',attempts=attempts+1
      WHERE id=(SELECT id FROM auth_recovery_jobs WHERE state IN ('PENDING','LEASED')
        AND (state='PENDING' OR lease_until<now()) AND next_attempt_at<=now()
        AND expires_at>now() AND attempts<$2 ORDER BY created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED)
      RETURNING id,email,attempts`, [leaseToken, MAX_ATTEMPTS], t);
    await query(`DELETE FROM auth_recovery_jobs WHERE id IN
      (SELECT id FROM auth_recovery_jobs WHERE state IN ('DONE','FAILED','EXPIRED')
       AND finished_at<now()-interval '24 hours' ORDER BY finished_at LIMIT 100 FOR UPDATE SKIP LOCKED)`, [], t);
    return rows[0] ?? null;
  });
  if (!claimed) return 'IDLE';
  const jobId = claimed.id as string;
  try {
    const prepared = await authTransaction(async t => {
      const rows = await query('SELECT * FROM auth_recovery_jobs WHERE id=$1 FOR UPDATE', [jobId], t);
      const job = rows[0];
      if (!job || job.state !== 'LEASED' || job.lease_token !== leaseToken) return null;
      if (new Date(job.expires_at).getTime() <= Date.now()) return null;
      const retire = async () => {
        await query(`UPDATE auth_recovery_jobs SET state='DONE',finished_at=now(),lease_token=NULL,lease_until=NULL,
          code_ciphertext=NULL,code_iv=NULL,code_tag=NULL WHERE id=$1`, [jobId], t);
        await query(`UPDATE auth_otp_challenges SET revoked_at=now()
          WHERE id=$1 AND consumed_at IS NULL AND revoked_at IS NULL`, [jobId], t);
        return null;
      };
      const users = await query('SELECT id,email,email_verified_at FROM users WHERE email=$1 FOR UPDATE', [job.email], t);
      const user = users[0];
      if (!user?.email_verified_at) return retire();
      const security = await query('SELECT status,token_version FROM web_account_security WHERE user_id=$1', [user.id], t);
      if (security[0]?.status === 'SUSPENDED') return retire();
      if (job.code_ciphertext) {
        const challenges = await query(`SELECT user_id,session_version,consumed_at,revoked_at,expires_at
          FROM auth_otp_challenges WHERE id=$1`, [jobId], t);
        const challenge = challenges[0];
        if (!challenge || challenge.user_id !== user.id || challenge.consumed_at || challenge.revoked_at ||
            new Date(challenge.expires_at).getTime() <= Date.now() ||
            Number(challenge.session_version) !== Number(security[0]?.token_version ?? 0)) return retire();
        return { address: job.email as string, code: decrypt(job) };
      }
      const previous = await query(`SELECT last_sent_at FROM auth_otp_challenges WHERE user_id=$1
        AND purpose='password_reset' AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at>now()
        ORDER BY created_at DESC LIMIT 1`, [user.id], t);
      if (previous[0] && Date.now() - new Date(previous[0].last_sent_at).getTime() < 60_000) {
        return retire();
      }
      await chargeOtpEmailIssue(job.email, t);
      const code = generateOtpCode();
      const cipher = encrypt(code, jobId);
      await query(`UPDATE auth_otp_challenges SET revoked_at=now() WHERE user_id=$1 AND purpose='password_reset'
        AND consumed_at IS NULL AND revoked_at IS NULL`, [user.id], t);
      await query('UPDATE auth_password_reset_grants SET consumed_at=now() WHERE user_id=$1 AND consumed_at IS NULL', [user.id], t);
      await query(`INSERT INTO auth_otp_challenges(id,user_id,email,purpose,session_version,code_hmac,expires_at)
        VALUES($1,$2,$3,'password_reset',$4,$5,$6)`, [jobId, user.id, job.email,
        Number(security[0]?.token_version ?? 0), otpCodeHmac(hmacKey(), jobId, user.id, 'password_reset', code), job.expires_at], t);
      await query(`UPDATE auth_recovery_jobs SET code_ciphertext=$2,code_iv=$3,code_tag=$4 WHERE id=$1`,
        [jobId, cipher.ciphertext, cipher.iv, cipher.tag], t);
      return { address: job.email as string, code };
    });
    if (!prepared) return 'DONE';
    await (AuthOtpService.transport ?? createSmtpOtpTransport())(prepared.address, 'password_reset', prepared.code);
    await authTransaction(async t => {
      await query(`UPDATE auth_recovery_jobs SET state='DONE',finished_at=now(),lease_token=NULL,lease_until=NULL,
        code_ciphertext=NULL,code_iv=NULL,code_tag=NULL WHERE id=$1 AND state='LEASED' AND lease_token=$2`,
        [jobId, leaseToken], t);
    });
    return 'DONE';
  } catch {
    await authTransaction(async t => {
      await query(`UPDATE auth_recovery_jobs SET
        state=CASE WHEN attempts>=3 OR expires_at<=now() THEN 'FAILED' ELSE 'PENDING' END,
        finished_at=CASE WHEN attempts>=3 OR expires_at<=now() THEN now() ELSE NULL END,
        next_attempt_at=now()+make_interval(secs=>30*attempts),lease_token=NULL,lease_until=NULL,
        code_ciphertext=CASE WHEN attempts>=3 OR expires_at<=now() THEN NULL ELSE code_ciphertext END,
        code_iv=CASE WHEN attempts>=3 OR expires_at<=now() THEN NULL ELSE code_iv END,
        code_tag=CASE WHEN attempts>=3 OR expires_at<=now() THEN NULL ELSE code_tag END
        WHERE id=$1 AND state='LEASED' AND lease_token=$2`, [jobId, leaseToken], t);
    });
    return 'RETRY';
  }
}
