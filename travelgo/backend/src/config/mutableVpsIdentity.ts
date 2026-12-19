import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

/** Controlled, private VPS demo. Never points at the protected local demo. */
export const MUTABLE_VPS_IDENTITY = Object.freeze({
  id: 'TASK21.48-AUTH-C-MUTABLE-VPS',
  mode: 'mutable-vps-demo-2148',
  composeProject: 'hugo_2148_mutable_vps_demo',
  database: 'hugo_2148_mutable_vps_demo',
  sentinel: 'hugotravel-2148-mutable-vps-demo-v1',
  host: 'postgres',
  port: 5432,
  migratorRole: 'vps_demo_migrator',
  appRole: 'vps_demo_runtime',
  authRole: 'vps_demo_auth',
  teamRole: 'vps_demo_team',
  recoveryWorkerRole: 'vps_demo_auth_worker',
  migrationCount: 25,
  migrationLedgerSha256: '77cacc15831ab2e9d6b379409a8c51f599ea025b566cdc9ec0a2bf1219ecc864',
  migration23Sha256: '93564b02779c2c1323d7c97d4bf2820e668751fcfc0e32301a74ad7c5712bae4',
  migration24Sha256: 'c9433cb2fde7938dc58f92cc7ad492fcc553c0298273dc1f6078f5873c1920a6',
  migration25Sha256: '7197f6af4d58e52bcfada66d17bd24c4ce0e9af9d9999bb084b0c68c00ac86b9',
});

type Role = 'runtime' | 'migrator' | 'worker';
export function mutableVpsManifest(env: NodeJS.ProcessEnv, role: Role = 'runtime') {
  if (env.TRAVELGO_DEPLOYMENT_MODE !== MUTABLE_VPS_IDENTITY.mode) return null;
  const file = env.TRAVELGO_DEPLOYMENT_IDENTITY_FILE;
  if (!file || !path.isAbsolute(file)) throw Error('MUTABLE_VPS_MANIFEST_REQUIRED');
  let raw: Record<string, unknown>;
  try { raw = JSON.parse(readFileSync(file, 'utf8')); }
  catch { throw Error('MUTABLE_VPS_MANIFEST_INVALID'); }
  const keys = Object.keys(MUTABLE_VPS_IDENTITY).sort();
  if (!raw || Array.isArray(raw) || JSON.stringify(Object.keys(raw).sort()) !== JSON.stringify(keys) ||
      keys.some(k => raw[k] !== MUTABLE_VPS_IDENTITY[k as keyof typeof MUTABLE_VPS_IDENTITY]) ||
      env.NODE_ENV !== 'production' || env.TRAVELGO_COMPOSE_PROJECT !== MUTABLE_VPS_IDENTITY.composeProject ||
      env.DB_HOST !== MUTABLE_VPS_IDENTITY.host || Number(env.DB_PORT) !== MUTABLE_VPS_IDENTITY.port ||
      env.DB_NAME !== MUTABLE_VPS_IDENTITY.database ||
      env.DB_USER !== (role === 'runtime' ? MUTABLE_VPS_IDENTITY.appRole :
        role === 'worker' ? MUTABLE_VPS_IDENTITY.recoveryWorkerRole : MUTABLE_VPS_IDENTITY.migratorRole) ||
      env.TRAVELGO_PRIVATE_PROXY_ENABLED !== 'true' ||
      env.REVIEW_PERSISTENT_WORKER_ENABLED === 'true' || env.TRAVEL_WEB_WORKER_ENABLED === 'true' ||
      ['AGENT_CORE_LLM_ENABLED','LLM_LIVE_ENABLED','AI_NATIVE_CONSULTATION_MODEL_ENABLED'].some(k => env[k] === 'true') ||
      (env.ADMIN_TEAM_ENABLED === 'true' && (env.AUTH_EMAIL_OTP_ENABLED !== 'true' || env.WEB_ACCOUNT_SECURITY_ENABLED !== 'true'))) {
    throw Error('MUTABLE_VPS_IDENTITY_REJECTED');
  }
  return raw as typeof MUTABLE_VPS_IDENTITY;
}

export function assertMutableVpsRow(row: any, role: string, allowCreateRole = false): void {
  if (!row || row.db !== MUTABLE_VPS_IDENTITY.database || row.sentinel !== MUTABLE_VPS_IDENTITY.sentinel ||
      row.role !== role || row.rolsuper || row.rolcreatedb || (!allowCreateRole && row.rolcreaterole) || row.rolbypassrls ||
      (!allowCreateRole && (row.public_create || row.database_create))) throw Error('MUTABLE_VPS_DATABASE_REJECTED');
}

export function assertMutableVpsMigrationApproval(env: NodeJS.ProcessEnv, now = Date.now()): void {
  const file = env.MUTABLE_VPS_MIGRATION_APPROVAL_FILE;
  if (!file || !path.isAbsolute(file)) throw Error('MUTABLE_VPS_MIGRATION_APPROVAL_REQUIRED');
  let raw: Record<string, unknown>;
  try { raw = JSON.parse(readFileSync(file,'utf8')); }
  catch { throw Error('MUTABLE_VPS_MIGRATION_APPROVAL_INVALID'); }
  const remaining = typeof raw?.expiresAt === 'string' ? Date.parse(raw.expiresAt) - now : NaN;
  if (!raw || Array.isArray(raw) || JSON.stringify(Object.keys(raw).sort()) !==
      JSON.stringify(['database','expiresAt','id','ledger','project','sentinel'].sort()) ||
      raw.id !== 'TASK21.49-A-MIGRATIONS_01_25' || raw.database !== MUTABLE_VPS_IDENTITY.database ||
      raw.project !== MUTABLE_VPS_IDENTITY.composeProject || raw.sentinel !== MUTABLE_VPS_IDENTITY.sentinel ||
      raw.ledger !== MUTABLE_VPS_IDENTITY.migrationLedgerSha256 ||
      !Number.isFinite(remaining) || remaining <= 0 || remaining > 2*60*60_000)
    throw Error('MUTABLE_VPS_MIGRATION_APPROVAL_INVALID');
}

export async function assertMutableVpsLedger(
  query: (sql: string) => Promise<{ rows: Array<{ filename: string; checksum: string }> }>, dir: string,
): Promise<void> {
  const names = readdirSync(dir).filter(n => n.endsWith('.sql')).sort();
  if (names.length !== MUTABLE_VPS_IDENTITY.migrationCount) throw Error('MUTABLE_VPS_SOURCE_REJECTED');
  const lines = names.map(n => `${n} ${createHash('sha256').update(readFileSync(path.join(dir,n))).digest('hex')}`);
  const sourceLedger = createHash('sha256').update(lines.join('\n')+'\n').digest('hex');
  if (sourceLedger !== MUTABLE_VPS_IDENTITY.migrationLedgerSha256 ||
      !lines.includes(`20261202_23_auth_email_otp.sql ${MUTABLE_VPS_IDENTITY.migration23Sha256}`) ||
      !lines.includes(`20261202_24_admin_team.sql ${MUTABLE_VPS_IDENTITY.migration24Sha256}`) ||
      !lines.includes(`20261204_25_auth_recovery_jobs.sql ${MUTABLE_VPS_IDENTITY.migration25Sha256}`)) throw Error('MUTABLE_VPS_SOURCE_REJECTED');
  const { rows } = await query('SELECT filename,checksum FROM public.schema_migrations ORDER BY filename');
  if (rows.length !== names.length || rows.some((r,i) => r.filename !== names[i] || r.checksum.trim() !== lines[i].split(' ')[1]))
    throw Error('MUTABLE_VPS_LEDGER_REJECTED');
}
