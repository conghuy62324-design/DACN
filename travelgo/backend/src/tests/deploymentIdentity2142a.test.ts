import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  assertSmokeHotelPrivileges, assertSmokeLedger, assertSmokeMigratorRow,
  assertSmokeRow, SMOKE_IDENTITY, smokeManifest,
} from '../config/deploymentIdentity.js';

const directory = mkdtempSync(path.join(tmpdir(), 'hugo-2142a-identity-'));
const file = path.join(directory, 'identity.json');
const expiry = new Date(Date.now() + 80 * 60_000).toISOString();
const manifest = () => ({ ...SMOKE_IDENTITY, expiresAt: expiry });
const write = (value: object) => writeFileSync(file, JSON.stringify(value));
const env = (): NodeJS.ProcessEnv => ({
  NODE_ENV: 'test', TRAVELGO_DEPLOYMENT_MODE: SMOKE_IDENTITY.mode,
  TRAVELGO_DEPLOYMENT_IDENTITY_FILE: file, DB_HOST: SMOKE_IDENTITY.host,
  DB_PORT: String(SMOKE_IDENTITY.port), DB_NAME: SMOKE_IDENTITY.database,
  DB_SSL: 'false', AGENT_SHARED_STATE_MODE: 'postgres',
  HOTEL_STAY_BOOKING_ENABLED: 'false', HOTEL_REFERENCE_LOCKS: 'disabled',
  REVIEW_PERSISTENT_WORKER_ENABLED: 'false', TRAVEL_WEB_WORKER_ENABLED: 'false',
  AGENT_CORE_LLM_ENABLED: 'false', AI_NATIVE_CONSULTATION_MODEL_ENABLED: 'false',
  LLM_LIVE_ENABLED: 'false', CATALOG_DEMO_ENABLED: 'false',
});
const row = () => ({ db: SMOKE_IDENTITY.database, role: SMOKE_IDENTITY.hotelRole,
  sentinel: SMOKE_IDENTITY.sentinel, rolsuper: false, rolcreatedb: false,
  rolcreaterole: false, rolbypassrls: false });
const migrations = path.resolve(process.cwd(), '../database/migrations');

test('G01 legacy mode remains separate', () => {
  assert.equal(smokeManifest({ NODE_ENV: 'test' }), null);
});
test('G02 exact smoke manifest and target accepted', () => {
  write(manifest());
  assert.equal(smokeManifest(env())?.database, SMOKE_IDENTITY.database);
  assert.doesNotThrow(() => assertSmokeRow(row(), SMOKE_IDENTITY.hotelRole));
});
test('G03 wrong database name rejected', () => {
  assert.throws(() => smokeManifest({ ...env(), DB_NAME: 'hugo_2142a_smoke_copy' }), /TARGET_REJECTED/);
  assert.throws(() => assertSmokeRow({ ...row(), db: 'hugo_2142a_smoke_copy' }, SMOKE_IDENTITY.hotelRole));
});
test('G04 wrong database sentinel rejected', () => {
  assert.throws(() => assertSmokeRow({ ...row(), sentinel: 'hugotravel-isolated-test-database-v1' }, SMOKE_IDENTITY.hotelRole));
});
test('G05 wrong role rejected', () => {
  assert.throws(() => assertSmokeRow({ ...row(), role: 'postgres' }, SMOKE_IDENTITY.hotelRole));
  assert.throws(() => assertSmokeMigratorRow({ ...row(), role: 'postgres' }));
});
test('G06 wrong host, port and environment rejected', () => {
  for (const change of [{ DB_HOST: '127.0.0.1' }, { DB_PORT: '15457' }, { NODE_ENV: 'production' }]) {
    assert.throws(() => smokeManifest({ ...env(), ...change }));
  }
});
test('G07 exact 22 migration checksums required', async () => {
  const files = readdirSync(migrations).filter(name => name.endsWith('.sql') && !['20261202_23_auth_email_otp.sql','20261202_24_admin_team.sql','20261204_25_auth_recovery_jobs.sql'].includes(name)).sort();
  const rows = files.map(filename => ({ filename, checksum: createHash('sha256').update(readFileSync(path.join(migrations, filename))).digest('hex') }));
  assert.equal(rows.length, 22);
  assert.equal(rows.at(-1)?.checksum, SMOKE_IDENTITY.migration22Sha256);
  await assertSmokeLedger(async () => ({ rows }), migrations);
  await assert.rejects(assertSmokeLedger(async () => ({ rows: rows.map((r, i) => i === 21 ? { ...r, checksum: '0'.repeat(64) } : r) }), migrations));
  await assert.rejects(assertSmokeLedger(async () => ({ rows: rows.slice(0, 21) }), migrations));
});
test('G08 elevated or writable Hotel runtime rejected', () => {
  assert.throws(() => assertSmokeRow({ ...row(), rolcreaterole: true }, SMOKE_IDENTITY.hotelRole));
  assert.throws(() => assertSmokeHotelPrivileges({ readonly: 'off', writable: false }));
  assert.throws(() => assertSmokeHotelPrivileges({ readonly: 'on', writable: true }));
  assert.doesNotThrow(() => assertSmokeHotelPrivileges({ readonly: 'on', writable: false }));
});
test('G09 production cannot use smoke mode', () => {
  assert.throws(() => smokeManifest({ ...env(), NODE_ENV: 'production' }), /MODE_REJECTED/);
});
test('G10 missing, changed and expired manifests fail closed', () => {
  assert.throws(() => smokeManifest({ ...env(), TRAVELGO_DEPLOYMENT_IDENTITY_FILE: undefined }), /MANIFEST_REQUIRED/);
  assert.throws(() => smokeManifest({ ...env(), TRAVELGO_DEPLOYMENT_MODE: undefined }), /MODE_REQUIRED/);
  write({ ...manifest(), database: 'wrong' });
  assert.throws(() => smokeManifest(env()), /MANIFEST_INVALID/);
  write({ ...manifest(), expiresAt: new Date(Date.now() - 1000).toISOString() });
  assert.throws(() => smokeManifest(env()), /WINDOW_INVALID/);
  write(manifest());
});
test('G11 HotelStay pilot and model/worker flags stay disabled', () => {
  for (const change of [
    { HOTEL_STAY_BOOKING_ENABLED: 'true' }, { HOTEL_REFERENCE_LOCKS: 'capability' },
    { AGENT_CORE_LLM_ENABLED: 'true' }, { REVIEW_PERSISTENT_WORKER_ENABLED: 'true' },
  ]) assert.throws(() => smokeManifest({ ...env(), ...change }), /FEATURE_REJECTED/);
});
test('G12 shared coordination is mandatory in smoke', () => {
  assert.throws(() => smokeManifest({ ...env(), AGENT_SHARED_STATE_MODE: 'local' }), /FEATURE_REJECTED/);
  const script = "import {agentRequestLimits} from './src/agent/requestLimits.ts'; try {agentRequestLimits.consume('customer')} catch (e) { console.log(e.code) }";
  const child = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script], {
    cwd: process.cwd(), encoding: 'utf8',
    env: { ...process.env, ...env(), AGENT_SHARED_STATE_MODE: 'local' },
  });
  assert.equal(child.status, 0, child.stderr);
  assert.match(child.stdout, /AGENT_STATE_UNAVAILABLE/);
});
test('G14 raw SQL source pin remains 22/22', () => {
  const files = readdirSync(migrations).filter(name => name.endsWith('.sql'));
  assert.equal(files.length, 25);
  assert.equal(files.filter(name => !['20261202_23_auth_email_otp.sql','20261202_24_admin_team.sql','20261204_25_auth_recovery_jobs.sql'].includes(name)).length, 22);
  const digest = createHash('sha256').update(readFileSync(path.join(migrations, '20261128_22_hotelstay_lock_pilot.sql'))).digest('hex');
  assert.equal(digest, SMOKE_IDENTITY.migration22Sha256);
});

process.on('exit', () => { try { unlinkSync(file); } catch {} try { rmdirSync(directory); } catch {} });
