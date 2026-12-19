import assert from 'node:assert/strict';
import { test, after } from 'node:test';
import { mkdtempSync, rmSync, writeFileSync, readdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { assertGpuStageLedger, assertGpuStageMigrationApproval, assertGpuStageRow, assertGpuStageWorkerActivation,
  assertGpuStageWorkerPrivileges,
  GPU_STAGE_IDENTITY, gpuStageManifest } from '../config/gpuStageIdentity.js';
import { smokeManifest } from '../config/deploymentIdentity.js';
import { localDemoManifest } from '../config/localDemoIdentity.js';
import { configuredCoreProvider } from '../agent/coreProvider.js';
import { hotelStayWritesEnabled } from '../hotels/stayConfirmation.js';
import { openAgentCoordination } from '../agent/postgresAgentLimits.js';

const now = Date.parse('2026-11-30T04:00:00Z');
const dir = mkdtempSync(path.join(os.tmpdir(), 'hugo-gpu-stage-'));
const file = path.join(dir, 'identity.json');
writeFileSync(file, JSON.stringify(GPU_STAGE_IDENTITY));
const base: NodeJS.ProcessEnv = {
  NODE_ENV: 'production', TRAVELGO_DEPLOYMENT_MODE: GPU_STAGE_IDENTITY.mode,
  TRAVELGO_COMPOSE_PROJECT: GPU_STAGE_IDENTITY.composeProject,
  TRAVELGO_DEPLOYMENT_IDENTITY_FILE: file, DB_HOST: GPU_STAGE_IDENTITY.host,
  DB_PORT: String(GPU_STAGE_IDENTITY.port), DB_NAME: GPU_STAGE_IDENTITY.database,
  DB_USER: GPU_STAGE_IDENTITY.appRole, DB_SSL: 'false',
  HOTEL_DOMAIN_ENABLED: 'true', HOTEL_STAGE_READ_ENABLED: 'true',
  AI_NATIVE_HOTELS_ENABLED: 'true', AGENT_SHARED_STATE_MODE: 'postgres',
  HOTEL_STAY_BOOKING_ENABLED: 'false', ALLOW_TEST_DB_WRITES: 'false',
  REVIEW_PERSISTENT_WORKER_ENABLED: 'false', CATALOG_DEMO_ENABLED: 'false',
};

test('exact stage manifest is separate from smoke, demo and production', () => {
  assert.ok(gpuStageManifest(base));
  assert.equal(smokeManifest(base), null);
  assert.equal(localDemoManifest(base), null);
  for (const patch of [
    { DB_NAME: 'hugo_2142_local_demo' }, { DB_NAME: 'travelgo_staging_catalog_20261112' },
    { DB_USER: 'hotel_runtime' }, { DB_USER: GPU_STAGE_IDENTITY.migratorRole },
    { DB_HOST: '127.0.0.1' }, { TRAVELGO_COMPOSE_PROJECT: 'other' },
    { TRAVELGO_DEPLOYMENT_IDENTITY_FILE: '' }, { NODE_ENV: 'test' },
    { AGENT_SHARED_STATE_MODE: 'local' }, { HOTEL_STAGE_READ_ENABLED: 'false' },
    { HOTEL_STAY_BOOKING_ENABLED: 'true' }, { HOTEL_PRODUCTION_READ_APPROVED: 'true', HOTEL_STAGE_READ_ENABLED: 'false' },
    { AGENT_CORE_LLM_ENABLED: 'true' }, { LLM_LIVE_ENABLED: 'true' },
    { CONVERSATIONAL_INTELLIGENCE_ENABLED: 'true' }, { REVIEW_PERSISTENT_WORKER_ENABLED: 'true' },
    { AUTH_EMAIL_OTP_ENABLED: 'true' },
    { ALLOW_TEST_DB_WRITES: 'true' },
  ]) assert.throws(() => gpuStageManifest({ ...base, ...patch }));
  writeFileSync(file, JSON.stringify({ ...GPU_STAGE_IDENTITY, sentinel: 'hugotravel-production-v1' }));
  assert.throws(() => gpuStageManifest(base));
  writeFileSync(file, JSON.stringify(GPU_STAGE_IDENTITY));
});

test('database row rejects wrong sentinel, role, protected target and elevated membership', () => {
  const row = { db: GPU_STAGE_IDENTITY.database, role: GPU_STAGE_IDENTITY.appRole,
    sentinel: GPU_STAGE_IDENTITY.sentinel, rolsuper: false, rolcreatedb: false,
    rolcreaterole: false, rolbypassrls: false, rolinherit: false, auth_member: true, migrator_member: false,
    agent_member: false, worker_member: false, database_create: false,
    public_create: false, hotel_lock_usage: false };
  assert.doesNotThrow(() => assertGpuStageRow(row, GPU_STAGE_IDENTITY.appRole));
  for (const patch of [{ db: 'hugo_2142_local_demo' }, { sentinel: 'hugotravel-production-v1' },
    { role: GPU_STAGE_IDENTITY.workerRole }, { rolsuper: true }, { rolcreaterole: true },
    { migrator_member: true }, { worker_member: true }, { agent_member: true },
    { auth_member: false }, { rolinherit: true },
    { database_create: true }, { public_create: true }, { hotel_lock_usage: true }]) {
    assert.throws(() => assertGpuStageRow({ ...row, ...patch }, GPU_STAGE_IDENTITY.appRole));
  }
  assert.throws(() => assertGpuStageRow(undefined, GPU_STAGE_IDENTITY.appRole));
});

test('stage ledger requires all 24 exact source checksums', async () => {
  const migrations = path.resolve(__dirname, '../../../database/migrations');
  const rows = readdirSync(migrations).filter(name => name.endsWith('.sql') && name !== '20261204_25_auth_recovery_jobs.sql').sort().map(filename => ({
    filename, checksum: createHash('sha256').update(readFileSync(path.join(migrations, filename))).digest('hex'),
  }));
  assert.equal(rows.length, 24);
  await assert.doesNotReject(assertGpuStageLedger(async () => ({ rows }), migrations));
  await assert.rejects(assertGpuStageLedger(async () => ({ rows: rows.slice(1) }), migrations));
  await assert.rejects(assertGpuStageLedger(async () => ({ rows: rows.map((r, i) => i === 22 ? { ...r, checksum: '0'.repeat(64) } : r) }), migrations));
});

test('model and HotelStay remain OFF even with stage identity', () => {
  assert.equal(configuredCoreProvider({ ...base, AGENT_CORE_LLM_ENABLED: 'true', LLM_LIVE_ENABLED: 'true' }).configured, false);
  const previous = process.env;
  try { process.env = { ...base, HOTEL_STAY_BOOKING_ENABLED: 'true' }; assert.equal(hotelStayWritesEnabled(), false); }
  finally { process.env = previous; }
});

test('Agent state rejects a wrong stage database or role in its private DSN', () => {
  const key = '0'.repeat(64);
  for (const dsn of ['postgresql://stage_2144_agent_state:x@postgres:5432/hugo_2142_local_demo',
    'postgresql://agent_state_runtime:x@postgres:5432/hugo_2144_gpu_stage']) {
    assert.throws(() => openAgentCoordination({ ...base, AGENT_STATE_DATABASE_URL: dsn,
      AGENT_STATE_DATABASE_NAME: GPU_STAGE_IDENTITY.database, AGENT_STATE_HMAC_KEY_HEX: key }, true));
  }
});

test('Worker effective ACL rejects raw or unrelated table access', () => {
  const row = { user_read: false, raw_review_read: false, outbox_delete: false,
    sanitized_read: true, target_read: true, job_write: true, insight_write: true,
    event_write: true, state_write: true, queue_exec: true, other_access: false };
  assert.doesNotThrow(() => assertGpuStageWorkerPrivileges(row, true));
  for (const patch of [{ user_read: true }, { raw_review_read: true }, { outbox_delete: true },
    { other_access: true }, { sanitized_read: false }, { queue_exec: false }]) {
    assert.throws(() => assertGpuStageWorkerPrivileges({ ...row, ...patch }, true));
  }
  assert.throws(() => assertGpuStageWorkerPrivileges(row, false));
});

test('migration apply and worker activation require exact short-lived separate approval', () => {
  const migrator = { ...base, DB_USER: GPU_STAGE_IDENTITY.migratorRole };
  assert.ok(gpuStageManifest(migrator, 'migrator'));
  assert.throws(() => assertGpuStageMigrationApproval(migrator, now));
  const approval = path.join(dir, 'migration-approval.json');
  writeFileSync(approval, JSON.stringify({ id: 'TASK21.45-GPU-STAGING-MIGRATION-APPLY',
    project: GPU_STAGE_IDENTITY.composeProject, database: GPU_STAGE_IDENTITY.database,
    sentinel: GPU_STAGE_IDENTITY.sentinel, purpose: 'MIGRATIONS_01_24',
    expiresAt: new Date(now + 60_000).toISOString() }));
  assert.doesNotThrow(() => assertGpuStageMigrationApproval({ ...migrator, GPU_STAGE_MIGRATION_APPROVAL_FILE: approval }, now));
  assert.throws(() => assertGpuStageMigrationApproval({ ...migrator, GPU_STAGE_MIGRATION_APPROVAL_FILE: approval }, now + 60_001));

  const scope = '72000000-0000-4000-8000-000000000001';
  const worker = { ...base, DB_USER: GPU_STAGE_IDENTITY.workerRole,
    REVIEW_PERSISTENT_WORKER_ENABLED: 'true', REVIEW_WORKER_SCOPE_IDS: scope };
  assert.ok(gpuStageManifest(worker, 'worker'));
  assert.throws(() => assertGpuStageWorkerActivation(worker, now));
  const workerApproval = path.join(dir, 'worker-approval.json');
  writeFileSync(workerApproval, JSON.stringify({ id: 'TASK21.45-GPU-STAGING-WORKER-TRIAL',
    project: GPU_STAGE_IDENTITY.composeProject, database: GPU_STAGE_IDENTITY.database,
    sentinel: GPU_STAGE_IDENTITY.sentinel, role: GPU_STAGE_IDENTITY.workerRole,
    scopeIds: [scope], expiresAt: new Date(now + 60_000).toISOString() }));
  assert.doesNotThrow(() => assertGpuStageWorkerActivation({ ...worker, GPU_STAGE_WORKER_APPROVAL_FILE: workerApproval }, now));
  assert.throws(() => assertGpuStageWorkerActivation({ ...worker, GPU_STAGE_WORKER_APPROVAL_FILE: workerApproval,
    REVIEW_WORKER_SCOPE_IDS: '72000000-0000-4000-8000-000000000002' }, now));
});

after(() => rmSync(dir, { recursive: true, force: true }));
