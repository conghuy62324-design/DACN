import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  assertLocalGeminiLedger,
  assertLocalGeminiMigrationApproval,
  assertLocalGeminiRow,
  LOCAL_GEMINI_IDENTITY,
  localGeminiManifest,
} from '../config/localGeminiIdentity.js';
import { assertAiCatalogIdentityRow, assertAiCatalogReadonlyConfig } from '../config/aiCatalogDatabase.js';
import { configuredCoreProvider } from '../agent/coreProvider.js';
import { smokeManifest } from '../config/deploymentIdentity.js';
import { localDemoManifest } from '../config/localDemoIdentity.js';

test('Local Gemini identity pins exact 25-migration ledger without modifying migrations 01-25', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'tg-gemini-2156-'));
  try {
    const manifestPath = path.join(dir, 'local-gemini.json');
    writeFileSync(manifestPath, JSON.stringify({ ...LOCAL_GEMINI_IDENTITY, host: '127.0.0.1' }));
    const baseEnv: NodeJS.ProcessEnv = {
      NODE_ENV: 'test',
      TRAVELGO_DEPLOYMENT_MODE: 'local-gemini-2156',
      TRAVELGO_COMPOSE_PROJECT: 'hugo_2156_local_gemini',
      TRAVELGO_DEPLOYMENT_IDENTITY_FILE: manifestPath,
      DB_HOST: '127.0.0.1',
      DB_PORT: '5432',
      DB_NAME: 'hugo_2156_local_gemini',
      DB_USER: 'local_gemini_runtime',
      DB_SSL: 'false',
      AGENT_SHARED_STATE_MODE: 'postgres',
      AI_CATALOG_READONLY_ENABLED: 'true',
      AI_CATALOG_DATABASE_URL: 'postgresql://local_gemini_ai_readonly:secret@127.0.0.1:5432/hugo_2156_local_gemini',
      LLM_PROVIDER: 'gemini',
      SIWC_LOCAL_ENABLED: 'false',
      OLLAMA_LOCAL_ONLY_CONFIRMED: 'false',
      AGENT_CORE_LLM_ENABLED: 'false',
    };
    assert.equal(smokeManifest(baseEnv), null);
    assert.equal(localDemoManifest(baseEnv), null);
    const manifest = localGeminiManifest(baseEnv);
    assert.equal(manifest?.database, 'hugo_2156_local_gemini');
    assert.equal(manifest?.host, '127.0.0.1');

    // Reject SIWC, Ollama, wrong role, or missing AI read-only catalog boundary
    assert.throws(() => localGeminiManifest({ ...baseEnv, SIWC_LOCAL_ENABLED: 'true' }), /LOCAL_GEMINI_IDENTITY_REJECTED/);
    assert.throws(() => localGeminiManifest({ ...baseEnv, LLM_PROVIDER: 'ollama' }), /LOCAL_GEMINI_IDENTITY_REJECTED/);
    assert.throws(() => localGeminiManifest({ ...baseEnv, DB_USER: 'postgres' }), /LOCAL_GEMINI_IDENTITY_REJECTED/);
    assert.throws(() => localGeminiManifest({ ...baseEnv, AI_CATALOG_READONLY_ENABLED: 'false' }), /LOCAL_GEMINI_IDENTITY_REJECTED/);

    // Verify migration directory 01-25 matches exact pinned SHA-256 ledger
    const migrationsDir = path.resolve(__dirname, '../../../database/migrations');
    const approvalPath = path.join(dir, 'approval.json');
    writeFileSync(approvalPath, JSON.stringify({
      id: 'TASK21.56-MIGRATIONS_01_25',
      project: LOCAL_GEMINI_IDENTITY.composeProject,
      database: LOCAL_GEMINI_IDENTITY.database,
      sentinel: LOCAL_GEMINI_IDENTITY.sentinel,
      ledger: LOCAL_GEMINI_IDENTITY.migrationLedgerSha256,
      expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(),
    }));
    assertLocalGeminiMigrationApproval({ LOCAL_GEMINI_MIGRATION_APPROVAL_FILE: approvalPath });

    // Build synthetic ledger rows from unmodified disk files and assert exact match
    const { readdirSync } = await import('node:fs');
    const { createHash } = await import('node:crypto');
    const rows = readdirSync(migrationsDir).filter(n => n.endsWith('.sql')).sort().map(filename => ({
      filename,
      checksum: createHash('sha256').update(readFileSync(path.join(migrationsDir, filename))).digest('hex'),
    }));
    assert.equal(rows.length, 25);
    await assertLocalGeminiLedger(async () => ({ rows }), migrationsDir);
    await assert.rejects(
      assertLocalGeminiLedger(async () => ({ rows: rows.slice(0, 24) }), migrationsDir),
      /LOCAL_GEMINI_LEDGER_REJECTED/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('AI catalog read-only role boundary enforces read-only transaction and zero PII/write privileges', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'tg-ai-ro-'));
  try {
    const manifestPath = path.join(dir, 'local-gemini.json');
    writeFileSync(manifestPath, JSON.stringify({ ...LOCAL_GEMINI_IDENTITY, host: '127.0.0.1' }));
    const env: NodeJS.ProcessEnv = {
      NODE_ENV: 'test',
      TRAVELGO_DEPLOYMENT_MODE: 'local-gemini-2156',
      TRAVELGO_COMPOSE_PROJECT: 'hugo_2156_local_gemini',
      TRAVELGO_DEPLOYMENT_IDENTITY_FILE: manifestPath,
      DB_HOST: '127.0.0.1',
      DB_PORT: '5432',
      DB_NAME: 'hugo_2156_local_gemini',
      DB_USER: 'local_gemini_runtime',
      DB_SSL: 'false',
      AGENT_SHARED_STATE_MODE: 'postgres',
      AI_CATALOG_READONLY_ENABLED: 'true',
      AI_CATALOG_DATABASE_URL: 'postgresql://local_gemini_ai_readonly:secret@127.0.0.1:5432/hugo_2156_local_gemini',
      LLM_PROVIDER: 'gemini',
      GEMINI_CORE_ENABLED: 'true',
      LLM_LIVE_ENABLED: 'true',
      LLM_USAGE_APPROVED: 'true',
      LLM_EXTERNAL_PROCESSING_APPROVED: 'true',
      GEMINI_BUDGET_APPROVED: 'true',
      GEMINI_API_KEY: 'synthetic-key',
      GEMINI_MODEL: 'gemini-3.8-flash',
      GEMINI_TIMEOUT_MS: '5500',
      GEMINI_MAX_OUTPUT_TOKENS: '1024',
    };
    const target = assertAiCatalogReadonlyConfig(env);
    assert.equal(target.role, 'local_gemini_ai_readonly');
    assert.equal(configuredCoreProvider(env).configured, true);
    assert.equal(configuredCoreProvider({ ...env, AI_CATALOG_DATABASE_URL: 'postgresql://local_gemini_runtime:secret@127.0.0.1:5432/hugo_2156_local_gemini' }).configured, false);

    const validRow = {
      db: 'hugo_2156_local_gemini',
      role: 'local_gemini_ai_readonly',
      sentinel: 'hugotravel-2156-local-gemini-v1',
      rolsuper: false, rolcreatedb: false, rolcreaterole: false, rolbypassrls: false, rolinherit: false,
      database_create: false, public_create: false, agent_schema_usage: false, hotel_lock_usage: false,
      readonly: true, writable: false, forbidden_table_select: false, forbidden_column_select: false,
    };
    assertLocalGeminiRow(validRow, 'local_gemini_ai_readonly');
    assertAiCatalogIdentityRow(validRow, target);
    for (const badField of ['readonly', 'writable', 'forbidden_table_select', 'forbidden_column_select', 'agent_schema_usage', 'hotel_lock_usage', 'rolsuper', 'rolinherit'] as const) {
      const broken = { ...validRow, [badField]: badField === 'readonly' ? false : true };
      assert.throws(() => assertAiCatalogIdentityRow(broken, target));
    }

    const aclSql = readFileSync(path.resolve(__dirname, '../../../database/local_gemini_2156/01_post_migration_acl.candidate.sql'), 'utf8');
    assert.match(aclSql, /SET default_transaction_read_only = on/);
    assert.match(aclSql, /GRANT SELECT\(id, name, type, status\) ON public\.businesses TO local_gemini_ai_readonly/);
    assert.match(aclSql, /reserve_gemini_call\(bytea, bytea, bytea, integer\)/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
