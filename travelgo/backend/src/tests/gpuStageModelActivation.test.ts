import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CORE_DIGEST, CORE_MODEL, configuredCoreProvider } from '../agent/coreProvider.js';
import { PostgresAgentLimits, modelTrialForEnvironment } from '../agent/postgresAgentLimits.js';
import { assertGpuStageModelActivation, gpuStageManifest, GPU_STAGE_IDENTITY } from '../config/gpuStageIdentity.js';

const dir = mkdtempSync(path.join(os.tmpdir(), 'hugo-stage-model-'));
const identityFile = path.join(dir, 'identity.json');
const approvalFile = path.join(dir, 'model-approval.json');
writeFileSync(identityFile, JSON.stringify(GPU_STAGE_IDENTITY));
const approval = (expiresAt: string) => ({
  id: 'TASK21.48-A-GPU-STAGING-MODEL-TRIAL',
  project: GPU_STAGE_IDENTITY.composeProject,
  database: GPU_STAGE_IDENTITY.database,
  sentinel: GPU_STAGE_IDENTITY.sentinel,
  model: CORE_MODEL, digest: CORE_DIGEST, maxCalls: 24, expiresAt,
});
const now = Date.now();
writeFileSync(approvalFile, JSON.stringify(approval(new Date(now + 60_000).toISOString())));
const base: NodeJS.ProcessEnv = {
  NODE_ENV: 'production', TRAVELGO_DEPLOYMENT_MODE: GPU_STAGE_IDENTITY.mode,
  TRAVELGO_COMPOSE_PROJECT: GPU_STAGE_IDENTITY.composeProject,
  TRAVELGO_DEPLOYMENT_IDENTITY_FILE: identityFile,
  DB_HOST: GPU_STAGE_IDENTITY.host, DB_PORT: String(GPU_STAGE_IDENTITY.port),
  DB_NAME: GPU_STAGE_IDENTITY.database, DB_USER: GPU_STAGE_IDENTITY.appRole, DB_SSL: 'false',
  AGENT_SHARED_STATE_MODE: 'postgres',
  AGENT_STATE_DATABASE_NAME: GPU_STAGE_IDENTITY.database,
  AGENT_STATE_DATABASE_URL: 'postgresql://stage_2144_agent_state:synthetic@postgres:5432/hugo_2144_gpu_stage',
  AGENT_STATE_HMAC_KEY_HEX: 'a'.repeat(64),
  HOTEL_DOMAIN_ENABLED: 'true', HOTEL_STAGE_READ_ENABLED: 'true', AI_NATIVE_HOTELS_ENABLED: 'true',
  HOTEL_STAY_BOOKING_ENABLED: 'false', ALLOW_TEST_DB_WRITES: 'false',
  REVIEW_PERSISTENT_WORKER_ENABLED: 'false',
};
const enabled: NodeJS.ProcessEnv = {
  ...base, AGENT_CORE_LLM_ENABLED: 'true', LLM_LIVE_ENABLED: 'true',
  LLM_USAGE_APPROVED: 'true', AI_NATIVE_CONSULTATION_MODEL_ENABLED: 'true',
  LLM_PROVIDER: 'ollama', OLLAMA_LOCAL_ONLY_CONFIRMED: 'true',
  OLLAMA_MODEL: CORE_MODEL, OLLAMA_MODEL_DIGEST: CORE_DIGEST,
  OLLAMA_BASE_URL: 'http://127.0.0.1:11434',
  GPU_STAGE_MODEL_APPROVAL_FILE: approvalFile,
};

test('stage defaults OFF and requires exact identity, authorization, digest and endpoint', () => {
  assert.ok(gpuStageManifest(base));
  assert.equal(assertGpuStageModelActivation(base), false);
  assert.equal(configuredCoreProvider(base).configured, false);
  assert.equal(modelTrialForEnvironment(base, true, false), false);
  assert.equal(assertGpuStageModelActivation(enabled, now), true);
  assert.ok(gpuStageManifest(enabled));
  assert.equal(configuredCoreProvider(enabled).configured, true);
  assert.equal(modelTrialForEnvironment(enabled, true, false), 'stage');
  assert.equal(modelTrialForEnvironment(enabled, false, false), false);
  for (const patch of [
    { GPU_STAGE_MODEL_APPROVAL_FILE: '' },
    { LLM_USAGE_APPROVED: 'false' },
    { AI_NATIVE_CONSULTATION_MODEL_ENABLED: 'false' },
    { DB_NAME: 'hugo_2142_local_demo' },
    { DB_USER: 'hotel_runtime' },
    { AGENT_STATE_DATABASE_URL: 'postgresql://stage_2144_agent_state:x@postgres:5432/hugo_2142_local_demo' },
    { AGENT_STATE_HMAC_KEY_HEX: '' },
    { TRAVELGO_COMPOSE_PROJECT: 'other' },
    { OLLAMA_MODEL_DIGEST: '0'.repeat(64) },
    { OLLAMA_MODEL: 'other' },
    { OLLAMA_BASE_URL: 'http://example.invalid:11434' },
    { REVIEW_PERSISTENT_WORKER_ENABLED: 'true' },
    { HOTEL_STAY_BOOKING_ENABLED: 'true' },
  ]) {
    const env = { ...enabled, ...patch };
    assert.throws(() => gpuStageManifest(env));
    assert.equal(configuredCoreProvider(env).configured, false);
  }
  assert.throws(() => gpuStageManifest(enabled, 'worker'));
  assert.throws(() => assertGpuStageModelActivation(enabled, now + 60_001));
  writeFileSync(approvalFile, JSON.stringify({ ...approval(new Date(now + 60_000).toISOString()), maxCalls: 25 }));
  assert.throws(() => assertGpuStageModelActivation(enabled, now));
  writeFileSync(approvalFile, JSON.stringify(approval(new Date(now + 60_000).toISOString())));
});

const code = (expected: string) => (e: any) => e?.code === expected;
test('stage admission orders lease, durable claim, inference, finish; cap survives new limits instance', async () => {
  const events: string[] = [];
  let used = 0, modelCalls = 0;
  const query = async (sql: string, values: readonly unknown[]) => {
    if (sql.includes('claim_provider')) { events.push('lease'); return 1; }
    if (sql.includes('claim_stage_model_trial')) {
      events.push('cap');
      assert.equal(typeof values[1], 'string');
      return used++ < 24 ? 'ACCEPTED' : 'LIMIT';
    }
    if (sql.includes('finish_provider')) { events.push('finish'); return true; }
    throw Error('UNEXPECTED_SQL');
  };
  let limits = new PostgresAgentLimits(query, Buffer.alloc(32, 7), 'stage');
  assert.equal(await limits.providerCall(async () => { events.push('model'); modelCalls++; return 'ok'; }), 'ok');
  assert.deepEqual(events, ['lease', 'cap', 'model', 'finish']);
  for (let i = 1; i < 12; i++) await limits.providerCall(async () => { modelCalls++; });
  limits = new PostgresAgentLimits(query, Buffer.alloc(32, 7), 'stage');
  for (let i = 12; i < 24; i++) await limits.providerCall(async () => { modelCalls++; });
  await assert.rejects(limits.providerCall(async () => { modelCalls++; }), code('AGENT_STAGE_MODEL_TRIAL_LIMIT'));
  assert.equal(modelCalls, 24);
  assert.deepEqual(events.slice(-3), ['lease', 'cap', 'finish']);
});

test('invalid lease, replay, unknown cap result and cap error fail closed before inference', async () => {
  for (const result of ['REPLAY', 'INVALID_LEASE', 'THROW'] as const) {
    const events: string[] = [];
    const query = async (sql: string) => {
      if (sql.includes('claim_provider')) { events.push('lease'); return 1; }
      if (sql.includes('claim_stage_model_trial')) {
        events.push('cap');
        if (result === 'THROW') throw Error('DB_UNAVAILABLE');
        return result;
      }
      if (sql.includes('finish_provider')) { events.push('finish'); return true; }
      throw Error('UNEXPECTED_SQL');
    };
    const limits = new PostgresAgentLimits(query, Buffer.alloc(32, 8), 'stage');
    await assert.rejects(limits.providerCall(async () => { events.push('model'); }),
      code(result === 'REPLAY' ? 'AGENT_STAGE_MODEL_TRIAL_REPLAY' : 'AGENT_STATE_UNAVAILABLE'));
    assert.deepEqual(events, ['lease', 'cap', 'finish']);
  }
  const limits = new PostgresAgentLimits(async sql => sql.includes('claim_provider') ? null : 'UNEXPECTED',
    Buffer.alloc(32, 8), 'stage');
  await assert.rejects(limits.providerCall(async () => { throw Error('MODEL_MUST_NOT_RUN'); }), code('AGENT_BUSY'));
});

after(() => rmSync(dir, { recursive: true, force: true }));
