import { createHash, createHmac, randomUUID } from 'node:crypto';
import { Pool, type PoolClient } from 'pg';
import { HttpError } from '../utils/httpError.js';
import { assertSmokeLedger, SMOKE_IDENTITY, smokeManifest } from '../config/deploymentIdentity.js';
import path from 'node:path';
import { assertLocalDemoLedger, LOCAL_DEMO_IDENTITY, localDemoManifest } from '../config/localDemoIdentity.js';
import {localDemoModelRequested} from '../config/localDemoModelActivation.js';
import { assertGpuStageLedger, assertGpuStageRow, GPU_STAGE_IDENTITY, gpuStageManifest, gpuStageModelRequested } from '../config/gpuStageIdentity.js';
import { assertLocalGeminiLedger, assertLocalGeminiRow, LOCAL_GEMINI_IDENTITY, localGeminiManifest } from '../config/localGeminiIdentity.js';
import type { AgentRequestIdentity, AgentRequestLimits,ModelInvocationIdentity } from './limits.js';
import { GEMINI_USAGE } from './geminiUsage.js';

export const agentStateUnavailable = () => new HttpError(503,
  'Giới hạn Agent tạm thời không khả dụng. Vui lòng thử lại sau.', 'AGENT_STATE_UNAVAILABLE');
const busy = () => new HttpError(503, 'Agent đang bận. Vui lòng thử lại sau.', 'AGENT_BUSY');
const fenced = () => new HttpError(503, 'Phiên xử lý model đã hết hiệu lực.', 'AGENT_MODEL_LEASE_LOST');
const source = 'agent_reliability';
const methods = {
  consume: 'SELECT agent_reliability.consume($1::bytea,$2::bytea,$3::bytea) AS value',
  claim: 'SELECT agent_reliability.claim_provider($1::bytea,$2::uuid,$3::uuid) AS value',
  finish: 'SELECT agent_reliability.finish_provider($1::bytea,$2::smallint,$3::uuid,$4::uuid) AS value',
  localTrial: 'SELECT agent_reliability.claim_local_model_trial($1::bytea,$2::uuid) AS value',
  stageTrial: 'SELECT agent_reliability.claim_stage_model_trial($1::bytea,$2::uuid) AS value',
  stageTrialV2: 'SELECT agent_reliability.claim_stage_model_trial_v2($1::bytea,$2::uuid,$3::bytea,$4::smallint) AS value',
  geminiReserve: 'SELECT agent_reliability.reserve_gemini_call($1::bytea,$2::bytea,$3::bytea,$4::integer) AS value',
  geminiRecord: 'SELECT agent_reliability.record_gemini_usage($1::bytea,$2::bytea,$3::bytea,$4::integer,$5::integer) AS value',
};
type PgValue = string | number | boolean | null;
export type CoordinationQuery = (sql: string, values: readonly unknown[]) => Promise<PgValue>;
export function modelTrialForEnvironment(env: NodeJS.ProcessEnv, gpuStage: boolean, demo: boolean): false | true | 'stage' {
  return gpuStage && gpuStageModelRequested(env) ? 'stage' : !!demo && localDemoModelRequested(env);
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function agentRequestHeader(raw?: string) {
  if (raw === undefined) return;
  if (!uuid.test(raw)) throw new HttpError(400, 'Idempotency-Key của Agent phải là UUID.', 'AGENT_REQUEST_ID_INVALID');
  return raw.toLowerCase();
}

export class PostgresAgentLimits implements AgentRequestLimits {
  private readonly ownerToken = randomUUID();
  private readonly fingerprint: Buffer;
  constructor(private readonly query: CoordinationQuery, private readonly key: Buffer,
    private readonly modelTrial: false | true | 'stage' = false,private readonly geminiBudget=false) {
    if (key.length !== 32) throw agentStateUnavailable();
    this.fingerprint = createHash('sha256').update(key).digest();
  }
  private keyFor(domain: string, parts: string[]) {
    return createHmac('sha256', this.key).update(JSON.stringify([domain, ...parts])).digest();
  }
  private async call(sql: string, ...values: unknown[]) {
    try { return await this.query(sql, [this.fingerprint, ...values]); }
    catch { throw agentStateUnavailable(); }
  }
  async consume(principal: string, request?: AgentRequestIdentity) {
    if (!principal) throw agentStateUnavailable();
    const owner = this.keyFor('agent-owner-v1', [principal.toLowerCase()]);
    // A client retry routed to another chat surface should still use the original claim.
    const requestKey = request ? this.keyFor('agent-request-v1',
      [request.lane.endsWith('-confirm') ? 'confirm' : 'chat',
        request.sessionId?.toLowerCase() ?? '', request.requestId.toLowerCase()]) : null;
    const result = await this.call(methods.consume, owner, requestKey);
    if (result === 'ACCEPTED') return;
    if (result === 'LIMIT') throw new HttpError(429, 'Bạn đã đạt giới hạn yêu cầu Agent.', 'AGENT_RATE_LIMITED');
    if (result === 'REPLAY') throw new HttpError(409, 'Yêu cầu Agent đã được tiếp nhận. Hãy dùng mã mới để truy vấn dữ liệu hiện tại.', 'AGENT_G2_REPLAY');
    throw agentStateUnavailable();
  }
  async providerCall<T>(work: (signal: AbortSignal) => Promise<T>,
    caller = new AbortController().signal,invocation?:ModelInvocationIdentity): Promise<T> {
    caller.throwIfAborted();
    if(invocation&&(!invocation.principal||!uuid.test(invocation.sessionId)||!uuid.test(invocation.requestId)||![1,2].includes(invocation.ordinal)||this.modelTrial!=='stage'&&!this.geminiBudget))throw agentStateUnavailable();
    if(this.geminiBudget&&!invocation)throw agentStateUnavailable();
    const safetyDeadline = AbortSignal.timeout(30000);
    const signal = AbortSignal.any([caller, safetyDeadline]);
    const token = randomUUID();
    const slot = await this.call(methods.claim, this.ownerToken, token);
    if (slot === null) throw busy();
    if (typeof slot !== 'number' || !Number.isInteger(slot) || slot < 1 || slot > 8) throw agentStateUnavailable();
    let result: T;
    try {
      signal.throwIfAborted();
      const geminiOwner=invocation&&this.geminiBudget?this.keyFor('gemini-owner-v1',[invocation.principal.toLowerCase()]):undefined;
      const geminiRequest=invocation&&this.geminiBudget?this.keyFor('gemini-call-v1',[invocation.sessionId.toLowerCase(),invocation.requestId.toLowerCase(),String(invocation.ordinal)]):undefined;
      if(geminiOwner&&geminiRequest){
        const admitted=await this.call(methods.geminiReserve,geminiOwner,geminiRequest,14336);
        if(admitted==='LIMIT')throw new HttpError(429,'Gemini đã đạt ngân sách trong ngày.','AGENT_PROVIDER_QUOTA');
        if(admitted!=='ACCEPTED')throw agentStateUnavailable();
      }
      if(this.modelTrial){
        const stage = this.modelTrial === 'stage';
        const requestKey=invocation?this.keyFor('agent-model-turn-v2',[invocation.principal.toLowerCase(),invocation.sessionId.toLowerCase(),invocation.requestId.toLowerCase()]):undefined;
        const admission = await this.call(stage?(invocation?methods.stageTrialV2:methods.stageTrial):methods.localTrial,...(invocation?[token,requestKey,invocation.ordinal]:[token]));
        if (admission !== 'ACCEPTED') {
          if (stage && admission === 'REPLAY') throw new HttpError(409,'Lượt thử model đã được tiếp nhận.','AGENT_STAGE_MODEL_TRIAL_REPLAY');
          if (stage && admission !== 'LIMIT') throw agentStateUnavailable();
          throw new HttpError(429,stage?'Đã hết lượt thử model staging được duyệt.':'Đã hết lượt thử model local được duyệt.',
            stage?'AGENT_STAGE_MODEL_TRIAL_LIMIT':'AGENT_LOCAL_MODEL_TRIAL_LIMIT');
        }
      }
      signal.throwIfAborted();
      // Hold the lease until the underlying operation settles, even if the caller stops waiting.
      result = await work(signal);
      signal.throwIfAborted();
      if(geminiOwner&&geminiRequest){
        const usage=(result as any)?.[GEMINI_USAGE];
        if(!usage||!Number.isSafeInteger(usage.input)||!Number.isSafeInteger(usage.output)||usage.input<0||usage.output<0)
          throw agentStateUnavailable();
        if(await this.call(methods.geminiRecord,geminiOwner,geminiRequest,usage.input,usage.output)!==true)
          throw agentStateUnavailable();
      }
    } catch (error) {
      await this.call(methods.finish, slot, this.ownerToken, token).catch(() => {});
      throw error;
    }
    // This atomically checks the fencing token and DB expiry before any result escapes.
    const valid = await this.call(methods.finish, slot, this.ownerToken, token);
    signal.throwIfAborted();
    if (valid !== true) throw fenced();
    return result;
  }
}

const identitySql = "SELECT current_database() AS db,session_user AS role,shobj_description(d.oid,'pg_database') AS sentinel,"+
  "r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolbypassrls AS elevated,"+
  "current_setting('default_transaction_read_only')='on' AS readonly,"+
  "EXISTS (SELECT 1 FROM pg_tables WHERE schemaname='public' AND ("+
  "has_table_privilege(format('%I.%I',schemaname,tablename),'INSERT,UPDATE,DELETE,TRUNCATE') OR "+
  "tablename IN ('users','reviews','bookings') AND has_table_privilege(format('%I.%I',schemaname,tablename),'SELECT'))) AS public_access,"+
  "EXISTS (SELECT 1 FROM pg_tables WHERE schemaname='agent_reliability' AND "+
  "has_table_privilege(format('%I.%I',schemaname,tablename),'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')) AS direct_access "+
  "FROM pg_database d JOIN pg_roles r ON r.rolname=session_user WHERE d.datname=current_database()";

export function openAgentCoordination(env: NodeJS.ProcessEnv, production: boolean) {
  const smoke = smokeManifest(env);
  const demo = localDemoManifest(env);
  const gpuStage = gpuStageManifest(env);
  const localGemini = localGeminiManifest(env, 'agent_state');
  const geminiBudget = env.LLM_PROVIDER === 'gemini' && env.GEMINI_CORE_ENABLED === 'true';
  const { AGENT_STATE_DATABASE_URL: dsn, AGENT_STATE_DATABASE_NAME: db,
    AGENT_STATE_HMAC_KEY_HEX: key } = env;
  if (!dsn || !db || !key || !/^[a-f0-9]{64}$/i.test(key)) throw agentStateUnavailable();
  let url: URL;
  try { url=new URL(dsn); } catch { throw agentStateUnavailable(); }
  const role = localGemini ? LOCAL_GEMINI_IDENTITY.agentRole : gpuStage ? GPU_STAGE_IDENTITY.agentRole : demo ? LOCAL_DEMO_IDENTITY.agentRole : smoke ? SMOKE_IDENTITY.agentRole : production ? 'agent_state_runtime' : 'agent_p12_runtime';
  const sentinel = localGemini ? LOCAL_GEMINI_IDENTITY.sentinel : gpuStage ? GPU_STAGE_IDENTITY.sentinel : demo ? LOCAL_DEMO_IDENTITY.sentinel : smoke ? SMOKE_IDENTITY.sentinel : production ? 'hugotravel-production-v1' : 'hugotravel-isolated-test-database-v1';
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || url.search || url.hash ||
    url.pathname !== '/' + db || url.username !== role || !url.password ||
    (localGemini ? (url.hostname !== localGemini.host || (url.port || '5432') !== String(LOCAL_GEMINI_IDENTITY.port) ||
      db !== LOCAL_GEMINI_IDENTITY.database) : gpuStage ? (url.hostname !== GPU_STAGE_IDENTITY.host || url.port !== String(GPU_STAGE_IDENTITY.port) ||
      db !== GPU_STAGE_IDENTITY.database) : demo ? (url.hostname !== LOCAL_DEMO_IDENTITY.host || url.port !== String(LOCAL_DEMO_IDENTITY.port) ||
      db !== LOCAL_DEMO_IDENTITY.database) : smoke ? (url.hostname !== SMOKE_IDENTITY.host || url.port !== String(SMOKE_IDENTITY.port) ||
      db !== SMOKE_IDENTITY.database) : !production && (env.NODE_ENV !== 'test' || url.hostname !== '127.0.0.1' || url.port !== '15457' ||
      db !== 'hugotravel_web_integration_test_20261125' ||
      !Number.isFinite(Date.parse(env.AGENT_STATE_TEST_UNTIL ?? ''))))) throw agentStateUnavailable();
  // The approval window gates isolated acceptance queries, including already-open connections.
  const checkWindow = () => {
    if(localGemini){localGeminiManifest(env,'agent_state');return;}
    if(gpuStage){gpuStageManifest(env);return;}
    if(demo){localDemoManifest(env);return;}
    if(smoke){smokeManifest(env);return;}
    if (production) return;
    const remaining = Date.parse(env.AGENT_STATE_TEST_UNTIL ?? '') - Date.now();
    if (!Number.isFinite(remaining) || remaining <= 0 || remaining > 7200000) throw agentStateUnavailable();
  };
  checkWindow();
  const pool = new Pool({
    connectionString: dsn, max:4, connectionTimeoutMillis:2000, idleTimeoutMillis:5000,
    statement_timeout:1500, query_timeout:2200, application_name:source, allowExitOnIdle:true,
    ssl:env.AGENT_STATE_TLS==='true'?{rejectUnauthorized:true}:false,
  });
  // Idle connection errors are surfaced to the next protected request; log no database strings.
  pool.on('error', () => {});
  const verified = new WeakSet<PoolClient>();
  const query: CoordinationQuery = async (sql, values) => {
    checkWindow();
    const client = await pool.connect();
    let error: unknown;
    try {
      if (!verified.has(client)) {
        const {rows:[r]} = await client.query(identitySql);
        if (!r || r.db !== db || r.role !== role || r.sentinel !== sentinel || r.elevated !== false ||
          r.readonly !== false || r.public_access !== false || r.direct_access !== false) throw agentStateUnavailable();
        if(smoke)await assertSmokeLedger((statement)=>client.query(statement),path.resolve(__dirname,'../../../database/migrations'));
        if(demo)await assertLocalDemoLedger((statement)=>client.query(statement),path.resolve(__dirname,'../../../database/migrations'));
        if(gpuStage){
          const {rows:[membership]}=await client.query("SELECT pg_has_role(session_user,'stage_2144_migrator','MEMBER') migrator_member,pg_has_role(session_user,'stage_2144_runtime','MEMBER') runtime_member,pg_has_role(session_user,'stage_2144_review_worker','MEMBER') worker_member,has_database_privilege(session_user,current_database(),'CREATE') database_create,has_schema_privilege(session_user,'public','CREATE') public_create,has_schema_privilege(session_user,'hotel_lock','USAGE') hotel_lock_usage");
          assertGpuStageRow({...r,...membership,role:r.role},GPU_STAGE_IDENTITY.agentRole);
          await assertGpuStageLedger((statement)=>client.query(statement),path.resolve(__dirname,'../../../database/migrations'));
        }
        if(localGemini){
          const {rows:[membership]}=await client.query("SELECT r.rolinherit,pg_has_role(session_user,'local_gemini_migrator','MEMBER') migrator_member,pg_has_role(session_user,'local_gemini_runtime','MEMBER') runtime_member,pg_has_role(session_user,'local_gemini_ai_readonly','MEMBER') ai_member,has_database_privilege(session_user,current_database(),'CREATE') database_create,has_schema_privilege(session_user,'public','CREATE') public_create,has_schema_privilege(session_user,'hotel_lock','USAGE') hotel_lock_usage FROM pg_roles r WHERE r.rolname=session_user");
          assertLocalGeminiRow({...r,...membership,rolsuper:false,rolcreatedb:false,rolcreaterole:false,rolbypassrls:false},LOCAL_GEMINI_IDENTITY.agentRole);
          if(membership?.rolinherit!==false||membership.migrator_member!==false||membership.runtime_member!==false||membership.ai_member!==false||membership.hotel_lock_usage!==false)throw agentStateUnavailable();
          await assertLocalGeminiLedger((statement)=>client.query(statement),path.resolve(__dirname,'../../../database/migrations'));
        }
        if(geminiBudget){
          const {rows:[budgetFn]}=await client.query("SELECT to_regprocedure('agent_reliability.reserve_gemini_call(bytea,bytea,bytea,integer)') IS NOT NULL AND to_regprocedure('agent_reliability.record_gemini_usage(bytea,bytea,bytea,integer,integer)') IS NOT NULL AND has_function_privilege(session_user,'agent_reliability.reserve_gemini_call(bytea,bytea,bytea,integer)','EXECUTE') AND has_function_privilege(session_user,'agent_reliability.record_gemini_usage(bytea,bytea,bytea,integer,integer)','EXECUTE') AS ready");
          if(budgetFn?.ready!==true)throw agentStateUnavailable();
        }
        verified.add(client);
      }
      checkWindow();
      const { rows:[row] } = await client.query(sql, [...values]);
      if (!row || !Object.hasOwn(row, 'value')) throw agentStateUnavailable();
      return row.value;
    } catch (e) { error=e; throw e; }
    finally { client.release(!!error); }
  };
   const modelTrial = modelTrialForEnvironment(env, !!gpuStage, !!demo);
   return { limits:new PostgresAgentLimits(query, Buffer.from(key, 'hex'),modelTrial,geminiBudget), close:() => pool.end() };
}
