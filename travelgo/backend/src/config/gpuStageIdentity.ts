import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { CORE_DIGEST, CORE_MODEL } from '../agent/coreModelIdentity.js';

/** A distinct, compiled staging identity. The private file must match every field. */
export const GPU_STAGE_IDENTITY = Object.freeze({
  id: 'TASK21.45-GPU-STAGING',
  mode: 'gpu-stage-2144',
  composeProject: 'hugo_2144_gpu_stage',
  database: 'hugo_2144_gpu_stage',
  sentinel: 'hugotravel-2144-gpu-stage-v1',
  host: 'postgres',
  port: 5432,
  migratorRole: 'stage_2144_migrator',
  appRole: 'stage_2144_runtime',
  authRole: 'stage_2144_auth',
  agentRole: 'stage_2144_agent_state',
  workerRole: 'stage_2144_review_worker',
  migrationCount: 24,
  migrationLedgerSha256: '25b2e53f01f1adc525188a4000da7e03dbb39b177176673a139009ec737e6578',
  migration22Sha256: '915f18550888e8ea2e43bf6875318114027dc84437f5e70df58095cf87070d7f',
  migration23Sha256: '93564b02779c2c1323d7c97d4bf2820e668751fcfc0e32301a74ad7c5712bae4',
  migration24Sha256: 'c9433cb2fde7938dc58f92cc7ad492fcc553c0298273dc1f6078f5873c1920a6',
});

type Manifest = typeof GPU_STAGE_IDENTITY;
const modelFlags = ['AGENT_CORE_LLM_ENABLED', 'LLM_LIVE_ENABLED', 'LLM_USAGE_APPROVED',
  'AI_NATIVE_CONSULTATION_MODEL_ENABLED'] as const;
const advancedFlags = ['CONVERSATIONAL_INTELLIGENCE_ENABLED', 'PERSONALIZED_DECISION_ENABLED',
  'INTELLIGENT_PLANNING_ENABLED', 'TRAVEL_COST_INTELLIGENCE_ENABLED'] as const;
export const gpuStageModelRequested = (env: NodeJS.ProcessEnv) => modelFlags.some(key => env[key] === 'true');

/** Exact, time-bounded staging model authorization; no network or DB write. */
export function assertGpuStageModelActivation(env: NodeJS.ProcessEnv, now = Date.now()): boolean {
  if (!gpuStageModelRequested(env)) return false;
  let stateUrl: URL;
  try { stateUrl = new URL(env.AGENT_STATE_DATABASE_URL ?? ''); }
  catch { throw Error('GPU_STAGE_MODEL_CONFIGURATION_REJECTED'); }
  if (env.NODE_ENV !== 'production' || env.TRAVELGO_DEPLOYMENT_MODE !== GPU_STAGE_IDENTITY.mode ||
      env.TRAVELGO_COMPOSE_PROJECT !== GPU_STAGE_IDENTITY.composeProject ||
      env.DB_HOST !== GPU_STAGE_IDENTITY.host || Number(env.DB_PORT) !== GPU_STAGE_IDENTITY.port ||
      env.DB_NAME !== GPU_STAGE_IDENTITY.database || env.DB_USER !== GPU_STAGE_IDENTITY.appRole ||
      env.AGENT_SHARED_STATE_MODE !== 'postgres' ||
      env.AGENT_STATE_DATABASE_NAME !== GPU_STAGE_IDENTITY.database ||
      !/^[a-f0-9]{64}$/i.test(env.AGENT_STATE_HMAC_KEY_HEX ?? '') ||
      !['postgres:', 'postgresql:'].includes(stateUrl.protocol) ||
      stateUrl.hostname !== GPU_STAGE_IDENTITY.host || stateUrl.port !== String(GPU_STAGE_IDENTITY.port) ||
      stateUrl.pathname !== '/' + GPU_STAGE_IDENTITY.database ||
      stateUrl.username !== GPU_STAGE_IDENTITY.agentRole || !stateUrl.password ||
      !!stateUrl.search || !!stateUrl.hash ||
      modelFlags.some(key => env[key] !== 'true') ||
      env.LLM_PROVIDER !== 'ollama' || env.OLLAMA_LOCAL_ONLY_CONFIRMED !== 'true' ||
      env.OLLAMA_MODEL !== CORE_MODEL || env.OLLAMA_MODEL_DIGEST !== CORE_DIGEST ||
      env.OLLAMA_BASE_URL !== 'http://127.0.0.1:11434' ||
      env.REVIEW_PERSISTENT_WORKER_ENABLED === 'true' ||
      env.REVIEW_WORKER_PRUNE_ENABLED === 'true') throw Error('GPU_STAGE_MODEL_CONFIGURATION_REJECTED');
  const filename = env.GPU_STAGE_MODEL_APPROVAL_FILE;
  if (!filename || !path.isAbsolute(filename)) throw Error('GPU_STAGE_MODEL_APPROVAL_REQUIRED');
  let raw: Record<string, unknown>;
  try { raw = JSON.parse(readFileSync(filename, 'utf8')); }
  catch { throw Error('GPU_STAGE_MODEL_APPROVAL_INVALID'); }
  const keys = ['id', 'project', 'database', 'sentinel', 'model', 'digest', 'maxCalls', 'expiresAt'];
  const remaining = typeof raw?.expiresAt === 'string' ? Date.parse(raw.expiresAt) - now : NaN;
  if (!raw || Array.isArray(raw) || JSON.stringify(Object.keys(raw).sort()) !== JSON.stringify(keys.sort()) ||
      raw.id !== 'TASK21.48-A-GPU-STAGING-MODEL-TRIAL' ||
      raw.project !== GPU_STAGE_IDENTITY.composeProject || raw.database !== GPU_STAGE_IDENTITY.database ||
      raw.sentinel !== GPU_STAGE_IDENTITY.sentinel || raw.model !== CORE_MODEL ||
      raw.digest !== CORE_DIGEST || raw.maxCalls !== 24 ||
      !Number.isFinite(remaining) || remaining <= 0 || remaining > 2 * 60 * 60_000) {
    throw Error('GPU_STAGE_MODEL_APPROVAL_INVALID');
  }
  return true;
}

export function gpuStageManifest(env: NodeJS.ProcessEnv, role: 'runtime' | 'migrator' | 'worker' = 'runtime'): Manifest | null {
  if (env.TRAVELGO_DEPLOYMENT_MODE !== GPU_STAGE_IDENTITY.mode) return null;
  if (env.NODE_ENV !== 'production' || env.TRAVELGO_COMPOSE_PROJECT !== GPU_STAGE_IDENTITY.composeProject ||
      env.DB_HOST !== GPU_STAGE_IDENTITY.host || Number(env.DB_PORT) !== GPU_STAGE_IDENTITY.port ||
      env.DB_NAME !== GPU_STAGE_IDENTITY.database || env.DB_SSL === 'true' ||
      env.DB_USER !== GPU_STAGE_IDENTITY[role === 'runtime' ? 'appRole' : role === 'worker' ? 'workerRole' : 'migratorRole']) {
    throw Error('GPU_STAGE_TARGET_REJECTED');
  }
  const filename = env.TRAVELGO_DEPLOYMENT_IDENTITY_FILE;
  if (!filename || !path.isAbsolute(filename)) throw Error('GPU_STAGE_MANIFEST_REQUIRED');
  let parsed: Record<string, unknown>;
  try { parsed = JSON.parse(readFileSync(filename, 'utf8')); }
  catch { throw Error('GPU_STAGE_MANIFEST_INVALID'); }
  const keys = Object.keys(GPU_STAGE_IDENTITY).sort();
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) ||
      JSON.stringify(Object.keys(parsed).sort()) !== JSON.stringify(keys) ||
      keys.some(key => parsed[key] !== GPU_STAGE_IDENTITY[key as keyof Manifest])) {
    throw Error('GPU_STAGE_MANIFEST_INVALID');
  }
  const modelRequested = gpuStageModelRequested(env);
  if (modelRequested) {
    if (role !== 'runtime') throw Error('GPU_STAGE_FEATURE_REJECTED');
    assertGpuStageModelActivation(env);
  }
  if (env.HOTEL_STAY_BOOKING_ENABLED === 'true' || env.HOTEL_PRODUCTION_READ_APPROVED === 'true' ||
      (env.AUTH_EMAIL_OTP_ENABLED === 'true' && env.WEB_ACCOUNT_SECURITY_ENABLED !== 'true') ||
      !!env.HOTEL_PRODUCTION_READ_DATABASE || env.ALLOW_TEST_DB_WRITES === 'true' ||
      env.CATALOG_DEMO_ENABLED === 'true' || env.TRAVEL_WEB_WORKER_ENABLED === 'true' ||
      advancedFlags.some(key => env[key] === 'true') ||
      (role !== 'worker' && env.REVIEW_PERSISTENT_WORKER_ENABLED === 'true') ||
      env.REVIEW_WORKER_PRUNE_ENABLED === 'true' ||
      (role === 'runtime' && (env.AGENT_SHARED_STATE_MODE !== 'postgres' ||
        env.HOTEL_DOMAIN_ENABLED !== 'true' || env.AI_NATIVE_HOTELS_ENABLED !== 'true' ||
        env.HOTEL_STAGE_READ_ENABLED !== 'true'))) throw Error('GPU_STAGE_FEATURE_REJECTED');
  return parsed as Manifest;
}

export function assertGpuStageWorkerActivation(env: NodeJS.ProcessEnv, now = Date.now()): void {
  if (env.REVIEW_PERSISTENT_WORKER_ENABLED !== 'true' ||
      env.DB_USER !== GPU_STAGE_IDENTITY.workerRole || env.REVIEW_WORKER_PRUNE_ENABLED === 'true') {
    throw Error('GPU_STAGE_WORKER_CONFIGURATION_REJECTED');
  }
  const filename = env.GPU_STAGE_WORKER_APPROVAL_FILE;
  if (!filename || !path.isAbsolute(filename)) throw Error('GPU_STAGE_WORKER_APPROVAL_REQUIRED');
  let raw: Record<string, unknown>;
  try { raw = JSON.parse(readFileSync(filename, 'utf8')); }
  catch { throw Error('GPU_STAGE_WORKER_APPROVAL_INVALID'); }
  const scope = env.REVIEW_WORKER_SCOPE_IDS?.split(',').filter(Boolean) ?? [];
  const keys = ['id', 'project', 'database', 'sentinel', 'role', 'scopeIds', 'expiresAt'];
  const remaining = typeof raw?.expiresAt === 'string' ? Date.parse(raw.expiresAt) - now : NaN;
  if (!raw || Array.isArray(raw) || JSON.stringify(Object.keys(raw).sort()) !== JSON.stringify(keys.sort()) ||
      raw.id !== 'TASK21.45-GPU-STAGING-WORKER-TRIAL' ||
      raw.project !== GPU_STAGE_IDENTITY.composeProject || raw.database !== GPU_STAGE_IDENTITY.database ||
      raw.sentinel !== GPU_STAGE_IDENTITY.sentinel || raw.role !== GPU_STAGE_IDENTITY.workerRole ||
      !Array.isArray(raw.scopeIds) || scope.length < 1 || scope.length > 3 ||
      scope.some(id => !/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(id)) ||
      JSON.stringify(raw.scopeIds) !== JSON.stringify(scope) ||
      !Number.isFinite(remaining) || remaining <= 0 || remaining > 2 * 60 * 60_000) {
    throw Error('GPU_STAGE_WORKER_APPROVAL_INVALID');
  }
}

export type GpuStageRow = { db?: string; role?: string; sentinel?: string;
  rolsuper?: boolean; rolcreatedb?: boolean; rolcreaterole?: boolean; rolbypassrls?: boolean; rolinherit?: boolean;
  migrator_member?: boolean; runtime_member?: boolean; worker_member?: boolean; agent_member?: boolean; auth_member?: boolean;
  database_create?: boolean; public_create?: boolean; hotel_lock_usage?: boolean };
export function assertGpuStageRow(row: GpuStageRow | undefined, role: string, allowCreateRole = false): void {
  if (!row || row.db !== GPU_STAGE_IDENTITY.database || row.sentinel !== GPU_STAGE_IDENTITY.sentinel ||
      row.role !== role || row.rolsuper || row.rolcreatedb || (!allowCreateRole && row.rolcreaterole) || row.rolbypassrls ||
      (role !== GPU_STAGE_IDENTITY.migratorRole && row.migrator_member) ||
      (role !== GPU_STAGE_IDENTITY.appRole && row.runtime_member) ||
      (role === GPU_STAGE_IDENTITY.appRole && (row.rolinherit !== false || row.auth_member !== true)) ||
      (role !== GPU_STAGE_IDENTITY.appRole && row.auth_member) ||
      (role !== GPU_STAGE_IDENTITY.workerRole && row.worker_member) ||
      (role !== GPU_STAGE_IDENTITY.agentRole && row.agent_member) ||
      (role !== GPU_STAGE_IDENTITY.migratorRole &&
        (row.database_create !== false || row.public_create !== false || row.hotel_lock_usage !== false))) {
    throw Error('GPU_STAGE_DATABASE_REJECTED');
  }
}

export function assertGpuStageWorkerPrivileges(row: Record<string, unknown> | undefined, scoped: boolean): void {
  if (!row || !scoped || row.user_read || row.raw_review_read || row.outbox_delete || row.other_access ||
      row.sanitized_read !== true || row.target_read !== true || row.job_write !== true ||
      row.insight_write !== true || row.event_write !== true || row.state_write !== true ||
      row.queue_exec !== true) throw Error('GPU_STAGE_WORKER_PRIVILEGES_REJECTED');
}

/** This is deliberately absent from the candidate Compose; migration apply needs a later operator decision. */
export function assertGpuStageMigrationApproval(env: NodeJS.ProcessEnv, now = Date.now()): void {
  const filename = env.GPU_STAGE_MIGRATION_APPROVAL_FILE;
  if (!filename || !path.isAbsolute(filename)) throw Error('GPU_STAGE_MIGRATION_APPROVAL_REQUIRED');
  let raw: Record<string, unknown>;
  try { raw = JSON.parse(readFileSync(filename, 'utf8')); }
  catch { throw Error('GPU_STAGE_MIGRATION_APPROVAL_INVALID'); }
  const keys = ['id', 'project', 'database', 'sentinel', 'purpose', 'expiresAt'];
  const remaining = typeof raw?.expiresAt === 'string' ? Date.parse(raw.expiresAt) - now : NaN;
  if (!raw || Array.isArray(raw) || JSON.stringify(Object.keys(raw).sort()) !== JSON.stringify(keys.sort()) ||
      raw.id !== 'TASK21.45-GPU-STAGING-MIGRATION-APPLY' ||
      raw.project !== GPU_STAGE_IDENTITY.composeProject || raw.database !== GPU_STAGE_IDENTITY.database ||
      raw.sentinel !== GPU_STAGE_IDENTITY.sentinel || raw.purpose !== 'MIGRATIONS_01_24' ||
      !Number.isFinite(remaining) || remaining <= 0 || remaining > 2 * 60 * 60_000) {
    throw Error('GPU_STAGE_MIGRATION_APPROVAL_INVALID');
  }
}

export async function assertGpuStageLedger(
  query: (sql: string) => Promise<{ rows: Array<{ filename: string; checksum: string }> }>, dir: string,
): Promise<void> {
  assertGpuStageSourceMigrations(dir);
  const { rows } = await query('SELECT filename, checksum FROM public.schema_migrations ORDER BY filename');
  const names = readdirSync(dir).filter(name => name.endsWith('.sql') && name !== '20261204_25_auth_recovery_jobs.sql').sort();
  if (names.length !== GPU_STAGE_IDENTITY.migrationCount || rows.length !== names.length ||
      rows.some((row, i) => row.filename !== names[i])) throw Error('GPU_STAGE_LEDGER_REJECTED');
  for (const row of rows) {
    const digest = createHash('sha256').update(readFileSync(path.join(dir, row.filename))).digest('hex');
    if (row.checksum.trim() !== digest ||
        (row.filename === '20261128_22_hotelstay_lock_pilot.sql' && digest !== GPU_STAGE_IDENTITY.migration22Sha256) ||
        (row.filename === '20261202_23_auth_email_otp.sql' && digest !== GPU_STAGE_IDENTITY.migration23Sha256) ||
        (row.filename === '20261202_24_admin_team.sql' && digest !== GPU_STAGE_IDENTITY.migration24Sha256)) {
      throw Error('GPU_STAGE_LEDGER_REJECTED');
    }
  }
}

export function assertGpuStageSourceMigrations(dir: string): void {
  const names = readdirSync(dir).filter(name => name.endsWith('.sql') && name !== '20261204_25_auth_recovery_jobs.sql').sort();
  if (names.length !== GPU_STAGE_IDENTITY.migrationCount) throw Error('GPU_STAGE_SOURCE_MIGRATIONS_REJECTED');
  const lines = names.map(name => `${name} ${createHash('sha256').update(readFileSync(path.join(dir, name))).digest('hex')}`);
  const ledger = createHash('sha256').update(lines.join('\n') + '\n').digest('hex');
  if (ledger !== GPU_STAGE_IDENTITY.migrationLedgerSha256) throw Error('GPU_STAGE_SOURCE_MIGRATIONS_REJECTED');
}
