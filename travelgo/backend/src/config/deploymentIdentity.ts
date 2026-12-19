import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

/** This profile is compiled into the candidate. An env file alone cannot authorize a target. */
export const SMOKE_IDENTITY = Object.freeze({
  id: 'TASK21.42-A1-IDENTITY-FIX',
  mode: 'isolated-smoke-2142a',
  composeProject: 'hugo_2142a_smoke_20261129',
  database: 'hugo_2142a_smoke',
  sentinel: 'hugotravel-2142a-smoke-v1',
  host: 'postgres',
  port: 5432,
  migratorRole: 'hugo_2142a_migrator',
  hotelRole: 'hotel_runtime',
  agentRole: 'agent_state_runtime',
  migrationCount: 22,
  migration22Sha256: '915f18550888e8ea2e43bf6875318114027dc84437f5e70df58095cf87070d7f',
});

export type SmokeManifest = typeof SMOKE_IDENTITY & { expiresAt: string };
const authMigration23 = '20261202_23_auth_email_otp.sql';
const adminMigration24 = '20261202_24_admin_team.sql';
const fixedKeys = Object.keys(SMOKE_IDENTITY);
const allKeys = [...fixedKeys, 'expiresAt'].sort();

export function smokeManifest(env: NodeJS.ProcessEnv, now = Date.now()): SmokeManifest | null {
  const mode = env.TRAVELGO_DEPLOYMENT_MODE;
  if (mode === undefined || mode === '') {
    if (env.TRAVELGO_DEPLOYMENT_IDENTITY_FILE) throw Error('DEPLOYMENT_IDENTITY_MODE_REQUIRED');
    return null;
  }
  if (mode === 'local-demo-2142' || mode === 'gpu-stage-2144' || mode === 'mutable-vps-demo-2148' || mode === 'local-gemini-2156') return null;
  if (mode !== SMOKE_IDENTITY.mode || env.NODE_ENV !== 'test') throw Error('DEPLOYMENT_IDENTITY_MODE_REJECTED');
  const filename = env.TRAVELGO_DEPLOYMENT_IDENTITY_FILE;
  if (!filename || !path.isAbsolute(filename)) throw Error('DEPLOYMENT_IDENTITY_MANIFEST_REQUIRED');
  let parsed: Record<string, unknown>;
  try { parsed = JSON.parse(readFileSync(filename, 'utf8')); }
  catch { throw Error('DEPLOYMENT_IDENTITY_MANIFEST_INVALID'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) ||
      JSON.stringify(Object.keys(parsed).sort()) !== JSON.stringify(allKeys) ||
      fixedKeys.some(key => parsed[key] !== SMOKE_IDENTITY[key as keyof typeof SMOKE_IDENTITY])) {
    throw Error('DEPLOYMENT_IDENTITY_MANIFEST_INVALID');
  }
  const expiresAt = parsed.expiresAt;
  const remaining = typeof expiresAt === 'string' ? Date.parse(expiresAt) - now : NaN;
  if (!Number.isFinite(remaining) || remaining <= 0 || remaining > 90 * 60_000) {
    throw Error('DEPLOYMENT_IDENTITY_WINDOW_INVALID');
  }
  if (env.DB_HOST !== SMOKE_IDENTITY.host || Number(env.DB_PORT) !== SMOKE_IDENTITY.port ||
      env.DB_NAME !== SMOKE_IDENTITY.database || env.DB_SSL === 'true') {
    throw Error('DEPLOYMENT_IDENTITY_TARGET_REJECTED');
  }
  if (env.HOTEL_STAY_BOOKING_ENABLED === 'true' || env.HOTEL_REFERENCE_LOCKS === 'capability' ||
      env.REVIEW_PERSISTENT_WORKER_ENABLED === 'true' || env.TRAVEL_WEB_WORKER_ENABLED === 'true' ||
      env.AGENT_CORE_LLM_ENABLED === 'true' || env.AI_NATIVE_CONSULTATION_MODEL_ENABLED === 'true' ||
      env.LLM_LIVE_ENABLED === 'true' || env.CATALOG_DEMO_ENABLED === 'true' ||
      env.AGENT_SHARED_STATE_MODE !== 'postgres') {
    throw Error('DEPLOYMENT_IDENTITY_FEATURE_REJECTED');
  }
  return parsed as SmokeManifest;
}

export type IdentityRow = {
  db?: string; role?: string; sentinel?: string;
  rolsuper?: boolean; rolcreatedb?: boolean; rolcreaterole?: boolean; rolbypassrls?: boolean;
};

export function assertSmokeRow(row: IdentityRow | undefined, role: string): void {
  if (!row || row.db !== SMOKE_IDENTITY.database || row.sentinel !== SMOKE_IDENTITY.sentinel ||
      row.role !== role || row.rolsuper || row.rolcreatedb || row.rolcreaterole || row.rolbypassrls) {
    throw Error('DEPLOYMENT_IDENTITY_DATABASE_REJECTED');
  }
}

export function assertSmokeMigratorRow(row: IdentityRow | undefined): void {
  if (!row || row.db !== SMOKE_IDENTITY.database || row.sentinel !== SMOKE_IDENTITY.sentinel ||
      row.role !== SMOKE_IDENTITY.migratorRole || row.rolsuper || row.rolcreatedb || row.rolbypassrls) {
    throw Error('DEPLOYMENT_IDENTITY_MIGRATOR_REJECTED');
  }
}

export function assertSmokeHotelPrivileges(access: { readonly?: string; writable?: boolean } | undefined): void {
  if (access?.readonly !== 'on' || access.writable !== false) throw Error('HOTEL_SMOKE_READ_ONLY_REQUIRED');
}

export async function assertSmokeLedger(
  query: (sql: string) => Promise<{ rows: Array<{ filename: string; checksum: string }> }>,
  migrationDirectory: string,
): Promise<void> {
  const { rows } = await query('SELECT filename, checksum FROM public.schema_migrations ORDER BY filename');
  const sourceFiles = readdirSync(migrationDirectory).filter(name => name.endsWith('.sql') && name !== '20261204_25_auth_recovery_jobs.sql').sort();
  const expectedFiles = sourceFiles.filter(name => name !== authMigration23 && name !== adminMigration24);
  if (sourceFiles.length !== 24 || sourceFiles.at(-1) !== adminMigration24 || !sourceFiles.includes(authMigration23) ||
      rows.length !== SMOKE_IDENTITY.migrationCount || expectedFiles.length !== SMOKE_IDENTITY.migrationCount ||
      rows.some((entry, index) => entry.filename !== expectedFiles[index])) {
    throw Error('DEPLOYMENT_IDENTITY_LEDGER_REJECTED');
  }
  for (const entry of rows) {
    if (!/^\d{8}_\d{2}_[a-z0-9_]+\.sql$/.test(entry.filename)) throw Error('DEPLOYMENT_IDENTITY_LEDGER_REJECTED');
    let raw: Buffer;
    try { raw = readFileSync(path.join(migrationDirectory, entry.filename)); }
    catch { throw Error('DEPLOYMENT_IDENTITY_LEDGER_REJECTED'); }
    const digest = createHash('sha256').update(raw).digest('hex');
    if (digest !== entry.checksum.trim() ||
        (entry.filename === '20261128_22_hotelstay_lock_pilot.sql' && digest !== SMOKE_IDENTITY.migration22Sha256)) {
      throw Error('DEPLOYMENT_IDENTITY_LEDGER_REJECTED');
    }
  }
}
