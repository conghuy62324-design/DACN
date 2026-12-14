import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import {assertLocalDemoModelActivation} from './localDemoModelActivation.js';
import {assertLocalDemoWorkerActivation} from './localDemoWorkerActivation.js';

export const LOCAL_DEMO_IDENTITY = Object.freeze({
  id: 'TASK21.42-LOCAL-DEMO',
  mode: 'local-demo-2142',
  composeProject: 'hugo_2142_local_demo_20261129',
  database: 'hugo_2142_local_demo',
  sentinel: 'hugotravel-2142-local-demo-v1',
  host: 'postgres',
  port: 5432,
  migratorRole: 'local_demo_migrator',
  appRole: 'local_demo_runtime',
  agentRole: 'agent_state_runtime',
  migrationCount: 22,
  migration22Sha256: '915f18550888e8ea2e43bf6875318114027dc84437f5e70df58095cf87070d7f',
});
const authMigration23 = '20261202_23_auth_email_otp.sql';
const adminMigration24 = '20261202_24_admin_team.sql';

type Manifest = typeof LOCAL_DEMO_IDENTITY;
export function localDemoManifest(env: NodeJS.ProcessEnv): Manifest | null {
  const mode = env.TRAVELGO_DEPLOYMENT_MODE;
  if (mode === undefined || mode === '' || mode === 'isolated-smoke-2142a' || mode === 'gpu-stage-2144' || mode === 'mutable-vps-demo-2148' || mode === 'local-gemini-2156') return null;
  if (mode !== LOCAL_DEMO_IDENTITY.mode || env.NODE_ENV !== 'test') throw Error('LOCAL_DEMO_MODE_REJECTED');
  const filename = env.TRAVELGO_DEPLOYMENT_IDENTITY_FILE;
  if (!filename || !path.isAbsolute(filename)) throw Error('LOCAL_DEMO_MANIFEST_REQUIRED');
  let parsed: Record<string, unknown>;
  try { parsed = JSON.parse(readFileSync(filename, 'utf8')); }
  catch { throw Error('LOCAL_DEMO_MANIFEST_INVALID'); }
  const keys = Object.keys(LOCAL_DEMO_IDENTITY).sort();
  if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object' ||
      JSON.stringify(Object.keys(parsed).sort()) !== JSON.stringify(keys) ||
      keys.some(k => parsed[k] !== LOCAL_DEMO_IDENTITY[k as keyof Manifest])) throw Error('LOCAL_DEMO_MANIFEST_INVALID');
  if (env.DB_HOST !== LOCAL_DEMO_IDENTITY.host || Number(env.DB_PORT) !== 5432 ||
      env.DB_NAME !== LOCAL_DEMO_IDENTITY.database || env.DB_SSL === 'true' ||
      env.AGENT_SHARED_STATE_MODE !== 'postgres' ||
      env.CATALOG_DEMO_ENABLED === 'true' || env.TRAVEL_WEB_WORKER_ENABLED === 'true') {
    throw Error('LOCAL_DEMO_TARGET_OR_FEATURE_REJECTED');
  }
  assertLocalDemoModelActivation(env);
  assertLocalDemoWorkerActivation(env);
  return parsed as Manifest;
}

export function assertLocalDemoRow(row: any, role: string, allowCreateRole = false): void {
  if (!row || row.db !== LOCAL_DEMO_IDENTITY.database || row.sentinel !== LOCAL_DEMO_IDENTITY.sentinel ||
      row.role !== role || row.rolsuper || row.rolcreatedb || (!allowCreateRole && row.rolcreaterole) || row.rolbypassrls) {
    throw Error('LOCAL_DEMO_DATABASE_REJECTED');
  }
}

export async function assertLocalDemoLedger(query: (sql: string) => Promise<{rows: any[]}>, dir: string): Promise<void> {
  const { rows } = await query('SELECT filename, checksum FROM public.schema_migrations ORDER BY filename');
  const source = readdirSync(dir).filter(n => n.endsWith('.sql') && n !== '20261204_25_auth_recovery_jobs.sql').sort();
  const names = source.filter(n => n !== authMigration23 && n !== adminMigration24);
  if (source.length !== 24 || source.at(-1) !== adminMigration24 || !source.includes(authMigration23) || rows.length !== 22 ||
      names.length !== 22 || rows.some((r, i) => r.filename !== names[i])) throw Error('LOCAL_DEMO_LEDGER_REJECTED');
  for (const r of rows) {
    const hash = createHash('sha256').update(readFileSync(path.join(dir, r.filename))).digest('hex');
    if (hash !== r.checksum.trim() ||
        r.filename === '20261128_22_hotelstay_lock_pilot.sql' && hash !== LOCAL_DEMO_IDENTITY.migration22Sha256) {
      throw Error('LOCAL_DEMO_LEDGER_REJECTED');
    }
  }
}
