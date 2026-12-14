import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

/** Isolated Local Gemini profile: pins unmodified migrations 01-25 plus dedicated AI read-only & agent-state roles. */
export const LOCAL_GEMINI_IDENTITY = Object.freeze({
  id: 'TASK21.56-LOCAL-GEMINI',
  mode: 'local-gemini-2156',
  composeProject: 'hugo_2156_local_gemini',
  database: 'hugo_2156_local_gemini',
  sentinel: 'hugotravel-2156-local-gemini-v1',
  port: 5432,
  migratorRole: 'local_gemini_migrator',
  appRole: 'local_gemini_runtime',
  authRole: 'local_gemini_auth',
  teamRole: 'local_gemini_team',
  aiReadRole: 'local_gemini_ai_readonly',
  agentRole: 'local_gemini_agent_state',
  migrationCount: 25,
  migrationLedgerSha256: '77cacc15831ab2e9d6b379409a8c51f599ea025b566cdc9ec0a2bf1219ecc864',
  migration22Sha256: '915f18550888e8ea2e43bf6875318114027dc84437f5e70df58095cf87070d7f',
  migration23Sha256: '93564b02779c2c1323d7c97d4bf2820e668751fcfc0e32301a74ad7c5712bae4',
  migration24Sha256: 'c9433cb2fde7938dc58f92cc7ad492fcc553c0298273dc1f6078f5873c1920a6',
  migration25Sha256: '7197f6af4d58e52bcfada66d17bd24c4ce0e9af9d9999bb084b0c68c00ac86b9',
});

export type LocalGeminiManifest = typeof LOCAL_GEMINI_IDENTITY & { host: '127.0.0.1' | 'postgres' };
type RoleKind = 'runtime' | 'migrator' | 'ai_readonly' | 'agent_state';
const fixedKeys = Object.keys(LOCAL_GEMINI_IDENTITY);
const manifestKeys = [...fixedKeys, 'host'].sort();

export function localGeminiManifest(env: NodeJS.ProcessEnv, role: RoleKind = 'runtime'): LocalGeminiManifest | null {
  if (env.TRAVELGO_DEPLOYMENT_MODE !== LOCAL_GEMINI_IDENTITY.mode) return null;
  const file = env.TRAVELGO_DEPLOYMENT_IDENTITY_FILE;
  if (!file || !path.isAbsolute(file)) throw Error('LOCAL_GEMINI_MANIFEST_REQUIRED');
  let raw: Record<string, unknown>;
  try { raw = JSON.parse(readFileSync(file, 'utf8')); }
  catch { throw Error('LOCAL_GEMINI_MANIFEST_INVALID'); }
  if (!raw || Array.isArray(raw) || typeof raw !== 'object' ||
      JSON.stringify(Object.keys(raw).sort()) !== JSON.stringify(manifestKeys) ||
      !['127.0.0.1', 'postgres'].includes(String(raw.host)) ||
      fixedKeys.some(k => raw[k] !== LOCAL_GEMINI_IDENTITY[k as keyof typeof LOCAL_GEMINI_IDENTITY])) {
    throw Error('LOCAL_GEMINI_MANIFEST_INVALID');
  }
  const expectedUser = role === 'runtime' ? LOCAL_GEMINI_IDENTITY.appRole :
    role === 'migrator' ? LOCAL_GEMINI_IDENTITY.migratorRole :
    role === 'ai_readonly' ? LOCAL_GEMINI_IDENTITY.aiReadRole : LOCAL_GEMINI_IDENTITY.agentRole;
  if (!['test', 'production'].includes(env.NODE_ENV || '') ||
      env.TRAVELGO_COMPOSE_PROJECT !== LOCAL_GEMINI_IDENTITY.composeProject ||
      env.DB_HOST !== raw.host || Number(env.DB_PORT) !== LOCAL_GEMINI_IDENTITY.port ||
      env.DB_NAME !== LOCAL_GEMINI_IDENTITY.database || env.DB_SSL === 'true' ||
      (role === 'runtime' || role === 'migrator') && env.DB_USER !== expectedUser ||
      env.SIWC_LOCAL_ENABLED === 'true' || env.OLLAMA_LOCAL_ONLY_CONFIRMED === 'true' ||
      env.AGENT_CORE_LLM_ENABLED === 'true' ||
      (env.LLM_PROVIDER !== undefined && env.LLM_PROVIDER !== '' && env.LLM_PROVIDER !== 'gemini') ||
      env.REVIEW_PERSISTENT_WORKER_ENABLED === 'true' || env.TRAVEL_WEB_WORKER_ENABLED === 'true' ||
      env.HOTEL_STAY_BOOKING_ENABLED === 'true' ||
      (role === 'runtime' && (env.AGENT_SHARED_STATE_MODE !== 'postgres' || env.AI_CATALOG_READONLY_ENABLED !== 'true'))) {
    throw Error('LOCAL_GEMINI_IDENTITY_REJECTED');
  }
  return raw as LocalGeminiManifest;
}

export function assertLocalGeminiRow(row: any, role: string, allowCreateRole = false): void {
  if (!row || row.db !== LOCAL_GEMINI_IDENTITY.database || row.sentinel !== LOCAL_GEMINI_IDENTITY.sentinel ||
      row.role !== role || row.rolsuper || row.rolcreatedb || (!allowCreateRole && row.rolcreaterole) || row.rolbypassrls ||
      (!allowCreateRole && (row.public_create || row.database_create))) {
    throw Error('LOCAL_GEMINI_DATABASE_REJECTED');
  }
}

export function assertLocalGeminiMigrationApproval(env: NodeJS.ProcessEnv, now = Date.now()): void {
  const file = env.LOCAL_GEMINI_MIGRATION_APPROVAL_FILE;
  if (!file || !path.isAbsolute(file)) throw Error('LOCAL_GEMINI_MIGRATION_APPROVAL_REQUIRED');
  let raw: Record<string, unknown>;
  try { raw = JSON.parse(readFileSync(file, 'utf8')); }
  catch { throw Error('LOCAL_GEMINI_MIGRATION_APPROVAL_INVALID'); }
  const remaining = typeof raw?.expiresAt === 'string' ? Date.parse(raw.expiresAt) - now : NaN;
  if (!raw || Array.isArray(raw) || JSON.stringify(Object.keys(raw).sort()) !==
      JSON.stringify(['database', 'expiresAt', 'id', 'ledger', 'project', 'sentinel'].sort()) ||
      raw.id !== 'TASK21.56-MIGRATIONS_01_25' || raw.database !== LOCAL_GEMINI_IDENTITY.database ||
      raw.project !== LOCAL_GEMINI_IDENTITY.composeProject || raw.sentinel !== LOCAL_GEMINI_IDENTITY.sentinel ||
      raw.ledger !== LOCAL_GEMINI_IDENTITY.migrationLedgerSha256 ||
      !Number.isFinite(remaining) || remaining <= 0 || remaining > 2 * 60 * 60_000) {
    throw Error('LOCAL_GEMINI_MIGRATION_APPROVAL_INVALID');
  }
}

export async function assertLocalGeminiLedger(
  query: (sql: string) => Promise<{ rows: Array<{ filename: string; checksum: string }> }>, dir: string,
): Promise<void> {
  const names = readdirSync(dir).filter(n => n.endsWith('.sql')).sort();
  if (names.length !== LOCAL_GEMINI_IDENTITY.migrationCount) throw Error('LOCAL_GEMINI_SOURCE_REJECTED');
  const lines = names.map(n => `${n} ${createHash('sha256').update(readFileSync(path.join(dir, n))).digest('hex')}`);
  const sourceLedger = createHash('sha256').update(lines.join('\n') + '\n').digest('hex');
  if (sourceLedger !== LOCAL_GEMINI_IDENTITY.migrationLedgerSha256 ||
      !lines.includes(`20261128_22_hotelstay_lock_pilot.sql ${LOCAL_GEMINI_IDENTITY.migration22Sha256}`) ||
      !lines.includes(`20261202_23_auth_email_otp.sql ${LOCAL_GEMINI_IDENTITY.migration23Sha256}`) ||
      !lines.includes(`20261202_24_admin_team.sql ${LOCAL_GEMINI_IDENTITY.migration24Sha256}`) ||
      !lines.includes(`20261204_25_auth_recovery_jobs.sql ${LOCAL_GEMINI_IDENTITY.migration25Sha256}`)) {
    throw Error('LOCAL_GEMINI_SOURCE_REJECTED');
  }
  const { rows } = await query('SELECT filename, checksum FROM public.schema_migrations ORDER BY filename');
  if (rows.length !== names.length || rows.some((r, i) => r.filename !== names[i] || r.checksum.trim() !== lines[i].split(' ')[1])) {
    throw Error('LOCAL_GEMINI_LEDGER_REJECTED');
  }
}
