import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { Client } from 'pg';
import { ENV } from '../config/env.js';
import { assertSmokeMigratorRow, SMOKE_IDENTITY, smokeManifest } from '../config/deploymentIdentity.js';
import { executeSmokeHotelLockMigration } from './smokeHotelLockMigration.js';
import { assertLocalDemoRow, LOCAL_DEMO_IDENTITY, localDemoManifest } from '../config/localDemoIdentity.js';
import { assertGpuStageMigrationApproval, assertGpuStageRow, assertGpuStageSourceMigrations, GPU_STAGE_IDENTITY, gpuStageManifest } from '../config/gpuStageIdentity.js';
import { assertMutableVpsMigrationApproval, assertMutableVpsRow, MUTABLE_VPS_IDENTITY, mutableVpsManifest } from '../config/mutableVpsIdentity.js';
import { assertLocalGeminiMigrationApproval, assertLocalGeminiRow, LOCAL_GEMINI_IDENTITY, localGeminiManifest } from '../config/localGeminiIdentity.js';
import {
  assertDatabaseSentinel,
  assertIsolatedTestDatabase,
  assertTestDatabaseWriteOptIn,
} from '../utils/testDatabaseGuard.js';

const migrationDirectory = path.resolve(process.cwd(), '../database/migrations');
const apply = process.argv.includes('--apply');
const hotelLockPilot = '20261128_22_hotelstay_lock_pilot.sql';
const authMigration23 = '20261202_23_auth_email_otp.sql';
const adminMigration24 = '20261202_24_admin_team.sql';
const recoveryMigration25 = '20261204_25_auth_recovery_jobs.sql';
const includeHotelLockPilot = process.argv.includes('--include-hotel-lock-pilot');
const staging = process.argv.includes('--isolated-stage-2141c');
const smokeFlag = process.argv.includes('--isolated-smoke-2142a');
const demoFlag = process.argv.includes('--local-demo-2142');
const gpuStageFlag = process.argv.includes('--gpu-stage-2144');
const mutableVpsFlag = process.argv.includes('--mutable-vps-demo-2148');
const localGeminiFlag = process.argv.includes('--local-gemini-2156');

function checksum(sql: string): string {
  return createHash('sha256').update(sql).digest('hex');
}

function withoutEmbeddedTransaction(sql: string): string {
  return sql
    .replace(/^\s*BEGIN;\s*$/im, '')
    .replace(/^\s*COMMIT;\s*$/im, '');
}

async function run(): Promise<void> {
  const smoke = smokeManifest(process.env);
  const demo = localDemoManifest(process.env);
  const gpuStage = gpuStageManifest(process.env, 'migrator');
  const mutableVps = mutableVpsManifest(process.env, 'migrator');
  const localGemini = localGeminiManifest(process.env, 'migrator');
  if (Boolean(smoke) !== smokeFlag || (smoke && (staging || gpuStageFlag || localGeminiFlag || ENV.DB_USER !== SMOKE_IDENTITY.migratorRole))) {
    throw new Error('Migration runner smoke identity requires the exact manifest and migrator role');
  }
  if (Boolean(demo) !== demoFlag || (demo && (staging || smoke || gpuStageFlag || localGeminiFlag || ENV.DB_USER !== LOCAL_DEMO_IDENTITY.migratorRole))) {
    throw new Error('Migration runner local demo identity requires the exact manifest and migrator role');
  }
  if (Boolean(gpuStage) !== gpuStageFlag || (gpuStage && (staging || smoke || demo || localGeminiFlag ||
      ENV.DB_USER !== GPU_STAGE_IDENTITY.migratorRole || !includeHotelLockPilot))) {
    throw new Error('Migration runner GPU stage requires the exact manifest, migrator and all 23 migrations');
  }
  if (gpuStage && apply) assertGpuStageMigrationApproval(process.env);
  if (Boolean(mutableVps) !== mutableVpsFlag || (mutableVps && (!includeHotelLockPilot || smoke || demo || gpuStage || staging || localGeminiFlag)))
    throw Error('MUTABLE_VPS_MIGRATION_MODE_REJECTED');
  if (mutableVps && apply) assertMutableVpsMigrationApproval(process.env);
  if (Boolean(localGemini) !== localGeminiFlag || (localGemini && (!includeHotelLockPilot || smoke || demo || gpuStage || mutableVps || staging)))
    throw Error('LOCAL_GEMINI_MIGRATION_MODE_REJECTED');
  if (localGemini && apply) assertLocalGeminiMigrationApproval(process.env);
  if (gpuStage) assertGpuStageSourceMigrations(migrationDirectory);
  if (staging) {
    if (includeHotelLockPilot || ENV.NODE_ENV !== 'test' || ENV.DB_HOST !== 'postgres' || ENV.DB_PORT !== 5432 ||
        ENV.DB_USER !== 'stage_2141c_migrator' || ENV.DB_NAME !== 'hugo_2141c_stage_test' || process.env.DB_SSL === 'true') {
      throw new Error('Migration runner staging requires the exact isolated Compose identity');
    }
  } else if (!gpuStage && !mutableVps && !localGemini) assertIsolatedTestDatabase('Migration runner');
  const sourceFiles = (await readdir(migrationDirectory))
    .filter((name) => name.endsWith('.sql') && (name !== hotelLockPilot || includeHotelLockPilot) &&
      (name !== recoveryMigration25 || mutableVpsFlag || localGeminiFlag))
    .sort();
  if ((smoke || demo) && (sourceFiles.length !== 24 || sourceFiles.at(-1) !== adminMigration24 || !sourceFiles.includes(authMigration23)))
    throw Error('LEGACY_22_SOURCE_MIGRATIONS_REJECTED');
  if (mutableVps) {
    const lines = await Promise.all(sourceFiles.map(async name => `${name} ${checksum(await readFile(path.join(migrationDirectory,name),'utf8'))}`));
    if (sourceFiles.length !== 25 || checksum(lines.join('\n')+'\n') !== MUTABLE_VPS_IDENTITY.migrationLedgerSha256)
      throw Error('MUTABLE_VPS_SOURCE_REJECTED');
  }
  if (localGemini) {
    const lines = await Promise.all(sourceFiles.map(async name => `${name} ${checksum(await readFile(path.join(migrationDirectory,name),'utf8'))}`));
    if (sourceFiles.length !== 25 || checksum(lines.join('\n')+'\n') !== LOCAL_GEMINI_IDENTITY.migrationLedgerSha256)
      throw Error('LOCAL_GEMINI_SOURCE_REJECTED');
  }
  const files = sourceFiles.filter(name => !(smoke || demo) || name !== authMigration23 && name !== adminMigration24);
  if (files.length === 0) throw new Error(`No SQL migrations found in ${migrationDirectory}`);
  if (includeHotelLockPilot && !smoke && !demo && !gpuStage && !mutableVps && !localGemini && (
    ENV.DB_HOST !== '127.0.0.1' || ENV.DB_PORT !== 15457 ||
    ENV.DB_NAME !== 'hugotravel_web_integration_test_20261125' ||
    !files.includes(hotelLockPilot)
  )) throw new Error('HotelStay locking pilot requires the exact integration target');
  if (includeHotelLockPilot && apply && !gpuStage && !mutableVps && !localGemini) {
    const reviewedDigest = process.env.HOTEL_LOCK_PILOT_APPROVED_SHA256;
    const pilotSql = await readFile(path.join(migrationDirectory, hotelLockPilot), 'utf8');
    if (process.env.HOTEL_LOCK_PILOT_MIGRATION_APPROVED !== 'true' || reviewedDigest !== checksum(pilotSql)) {
      throw new Error('HotelStay locking pilot requires explicit approval and the reviewed migration checksum');
    }
  }

  console.log(`Target: postgresql://${ENV.DB_USER}@${ENV.DB_HOST}:${ENV.DB_PORT}/${ENV.DB_NAME}`);
  console.log(`Mode: ${apply ? 'APPLY' : 'DRY RUN'}`);
  files.forEach((file) => console.log(`- ${file}`));
  if (!apply) {
    console.log('No database changes made. Re-run with --apply after confirming the isolated target.');
    return;
  }

  if (staging || smoke || demo) {
    if (process.env.ALLOW_TEST_DB_WRITES !== 'true' || process.env.TEST_DATABASE_NAME !== ENV.DB_NAME) {
      throw new Error('Migration runner staging requires explicit opt-in and the exact isolated database');
    }
  } else if (!gpuStage && !mutableVps && !localGemini) assertTestDatabaseWriteOptIn('Migration runner');

  const client = new Client({
    host: ENV.DB_HOST,
    port: ENV.DB_PORT,
    user: ENV.DB_USER,
    password: ENV.DB_PASSWORD,
    database: ENV.DB_NAME,
    ssl: false,
  });
  await client.connect();
  try {
    const identity = await client.query('SELECT current_database() AS database, current_user AS username, version() AS version');
    console.log(`Connected: ${identity.rows[0].database} as ${identity.rows[0].username}`);
    if (localGemini) {
      const [target] = (await client.query(`SELECT current_database() db,session_user role,
        shobj_description(d.oid,'pg_database') sentinel,r.rolsuper,r.rolcreatedb,r.rolcreaterole,r.rolbypassrls,
        has_database_privilege(session_user,current_database(),'CREATE') database_create,
        has_schema_privilege(session_user,'public','CREATE') public_create
        FROM pg_database d JOIN pg_roles r ON r.rolname=session_user WHERE d.datname=current_database()`)).rows;
      assertLocalGeminiRow(target,LOCAL_GEMINI_IDENTITY.migratorRole,true);
      if (target.rolcreaterole !== true) throw Error('LOCAL_GEMINI_MIGRATOR_CREATEROLE_REQUIRED');
    } else if (mutableVps) {
      const [target] = (await client.query(`SELECT current_database() db,session_user role,
        shobj_description(d.oid,'pg_database') sentinel,r.rolsuper,r.rolcreatedb,r.rolcreaterole,r.rolbypassrls,
        has_database_privilege(session_user,current_database(),'CREATE') database_create,
        has_schema_privilege(session_user,'public','CREATE') public_create
        FROM pg_database d JOIN pg_roles r ON r.rolname=session_user WHERE d.datname=current_database()`)).rows;
      assertMutableVpsRow(target,MUTABLE_VPS_IDENTITY.migratorRole,true);
      if (target.rolcreaterole !== true) throw Error('MUTABLE_VPS_MIGRATOR_CREATEROLE_REQUIRED');
    } else if (gpuStage) {
      const [target] = (await client.query(`SELECT current_database() db,session_user role,
        shobj_description(d.oid,'pg_database') sentinel,
        r.rolsuper,r.rolcreatedb,r.rolcreaterole,r.rolbypassrls,
        pg_has_role(session_user,'stage_2144_runtime','MEMBER') runtime_member,
        pg_has_role(session_user,'stage_2144_review_worker','MEMBER') worker_member,
        pg_has_role(session_user,'stage_2144_agent_state','MEMBER') agent_member
        FROM pg_database d JOIN pg_roles r ON r.rolname=session_user
        WHERE d.datname=current_database()`)).rows;
      assertGpuStageRow(target, GPU_STAGE_IDENTITY.migratorRole, true);
      if (target.rolcreaterole !== true) throw Error('GPU_STAGE_MIGRATOR_TEMPORARY_CREATEROLE_REQUIRED');
    } else if (demo) {
      const [target] = (await client.query(`SELECT current_database() db, session_user role,
        shobj_description(d.oid, 'pg_database') sentinel,
        r.rolsuper,r.rolcreatedb,r.rolcreaterole,r.rolbypassrls
        FROM pg_database d JOIN pg_roles r ON r.rolname=session_user
        WHERE d.datname=current_database()`)).rows;
      assertLocalDemoRow(target, LOCAL_DEMO_IDENTITY.migratorRole, true);
    } else if (smoke) {
      const [target] = (await client.query(`SELECT current_database() db, session_user role,
        shobj_description(d.oid, 'pg_database') sentinel,
        r.rolsuper,r.rolcreatedb,r.rolcreaterole,r.rolbypassrls
        FROM pg_database d JOIN pg_roles r ON r.rolname=session_user
        WHERE d.datname=current_database()`)).rows;
      assertSmokeMigratorRow(target);
    } else if (staging) {
      const [target] = (await client.query(`SELECT current_database() db, session_user username,
        shobj_description(oid, 'pg_database') sentinel FROM pg_database WHERE datname=current_database()`)).rows;
      if (target?.db !== ENV.DB_NAME || target.username !== ENV.DB_USER || target.sentinel !== 'hugotravel-2141c-stage-bootstrap-v1') {
        throw new Error('Migration runner staging bootstrap sentinel is missing');
      }
    } else await assertDatabaseSentinel(client, 'Migration runner');
    await client.query("SELECT pg_advisory_lock(hashtext('hugotravel_schema_migrations'))");

    const tracked = await client.query("SELECT to_regclass('public.schema_migrations') AS table_name");
    if (!tracked.rows[0].table_name) {
      if (includeHotelLockPilot && !mutableVps && !localGemini) throw new Error('HotelStay locking pilot requires the existing migration ledger');
      const existing = await client.query(
        "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' AND table_name <> 'spatial_ref_sys' ORDER BY table_name"
      );
      if (existing.rowCount) {
        throw new Error(
          `Refusing an untracked non-empty schema (${existing.rows.map((row) => row.table_name).join(', ')}). ` +
          'Audit or back it up manually first, or create a new isolated test database.'
        );
      }
      await client.query(`CREATE TABLE schema_migrations (
        filename VARCHAR(255) PRIMARY KEY,
        checksum CHAR(64) NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`);
    }

    const applied = await client.query('SELECT filename, checksum FROM schema_migrations ORDER BY filename');
    const appliedByName = new Map(applied.rows.map((row) => [row.filename, row.checksum]));
    const pilotIndex = files.indexOf(hotelLockPilot);
    if (includeHotelLockPilot && !appliedByName.has(hotelLockPilot) &&
        !((mutableVps || localGemini) && appliedByName.size === 0) &&
        (pilotIndex !== 21 || appliedByName.size !== pilotIndex ||
          files.slice(0,pilotIndex).some(name => !appliedByName.has(name))))
      throw new Error('HotelStay locking pilot requires all 21 baseline migrations already applied');
    for (const filename of files) {
      const sql = await readFile(path.join(migrationDirectory, filename), 'utf8');
      const digest = checksum(sql);
      const previous = appliedByName.get(filename);
      if (previous) {
        if (previous !== digest) throw new Error(`Checksum changed after migration was applied: ${filename}`);
        console.log(`SKIP ${filename}`);
        continue;
      }

      await client.query('BEGIN');
      try {
        if ((smoke || demo || gpuStage || mutableVps || localGemini) && filename === hotelLockPilot) await executeSmokeHotelLockMigration(client, sql,
          localGemini ? LOCAL_GEMINI_IDENTITY.migratorRole : mutableVps ? MUTABLE_VPS_IDENTITY.migratorRole : gpuStage ? GPU_STAGE_IDENTITY.migratorRole : demo ? LOCAL_DEMO_IDENTITY.migratorRole : SMOKE_IDENTITY.migratorRole);
        else await client.query(withoutEmbeddedTransaction(sql));
        await client.query('INSERT INTO schema_migrations(filename, checksum) VALUES ($1, $2)', [filename, digest]);
        await client.query('COMMIT');
        console.log(`APPLIED ${filename}`);
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    }
  } finally {
    try { await client.query("SELECT pg_advisory_unlock(hashtext('hugotravel_schema_migrations'))"); } catch {}
    await client.end();
  }
}

run().catch((error) => {
  console.error('Migration failed:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
