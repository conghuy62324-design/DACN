import {stopTravelWebWorker} from './services/travelWebWorker.js';
import { stopBookingExpiryWorker } from './services/bookingExpiryJob.js';
import { RealtimeChatHub } from './services/realtimeChatHub.js';
import app from './app.js';
import { ENV } from './config/env.js';
import { sequelize, testDbConnection } from './config/database.js';
import { assertDatabaseSentinel, assertTestDatabaseWriteOptIn } from './utils/testDatabaseGuard.js';
import { closeAgentSharedState } from './agent/requestLimits.js';
import { smokeManifest } from './config/deploymentIdentity.js';
import { localDemoManifest } from './config/localDemoIdentity.js';
import { assertGpuStageLedger, assertGpuStageRow, GPU_STAGE_IDENTITY, gpuStageManifest } from './config/gpuStageIdentity.js';
import { assertMutableVpsLedger, assertMutableVpsRow, MUTABLE_VPS_IDENTITY, mutableVpsManifest } from './config/mutableVpsIdentity.js';
import { assertLocalGeminiLedger, assertLocalGeminiRow, LOCAL_GEMINI_IDENTITY, localGeminiManifest } from './config/localGeminiIdentity.js';
import { aiCatalogReadonlyActive, closeAiCatalogReadonly, verifyAiCatalogReadonlyReady } from './config/aiCatalogDatabase.js';
import { QueryTypes } from 'sequelize';
import path from 'node:path';
import { assertOtpDatabaseReady } from './services/authOtpService.js';

const startServer = async () => {
  const smoke = smokeManifest(process.env);
  const demo = localDemoManifest(process.env);
  const gpuStage = gpuStageManifest(process.env);
  const mutableVps = mutableVpsManifest(process.env);
  const localGemini = localGeminiManifest(process.env);
  const testWritesEnabled = process.env.ALLOW_TEST_DB_WRITES === 'true';
  if (testWritesEnabled) assertTestDatabaseWriteOptIn('Write-enabled test server');

  // Test database connection (PostgreSQL / PostGIS)
  const connected = await testDbConnection();
  if (connected && testWritesEnabled) {
    await assertDatabaseSentinel(sequelize, 'Write-enabled test server');
  }
  if (!connected) throw new Error('PostgreSQL không khả dụng');

  if (gpuStage) {
    const [row] = await sequelize.query<any>(`SELECT current_database() db,session_user role,
      shobj_description(d.oid,'pg_database') sentinel,
      r.rolsuper,r.rolcreatedb,r.rolcreaterole,r.rolbypassrls,r.rolinherit,
      pg_has_role(session_user,'stage_2144_migrator','MEMBER') migrator_member,
      pg_has_role(session_user,'stage_2144_review_worker','MEMBER') worker_member,
      pg_has_role(session_user,'stage_2144_agent_state','MEMBER') agent_member,
      pg_has_role(session_user,'stage_2144_auth','MEMBER') auth_member,
      has_database_privilege(session_user,current_database(),'CREATE') database_create,
      has_schema_privilege(session_user,'public','CREATE') public_create,
      has_schema_privilege(session_user,'hotel_lock','USAGE') hotel_lock_usage
      FROM pg_database d JOIN pg_roles r ON r.rolname=session_user
      WHERE d.datname=current_database()`, {type: QueryTypes.SELECT});
    assertGpuStageRow(row, GPU_STAGE_IDENTITY.appRole);
    const [access] = await sequelize.query<any>(`SELECT current_setting('default_transaction_read_only') readonly,
      EXISTS (SELECT 1 FROM pg_tables WHERE schemaname='public' AND
        has_table_privilege(format('%I.%I',schemaname,tablename),'INSERT,UPDATE,DELETE,TRUNCATE')) writable,
      has_schema_privilege(current_user,'agent_reliability','USAGE') agent_schema_usage`, {type: QueryTypes.SELECT});
    if (access?.readonly !== 'on' || access.writable !== false || access.agent_schema_usage !== false) {
      throw Error('GPU_STAGE_RUNTIME_PRIVILEGES_REJECTED');
    }
    await assertGpuStageLedger(async sql => ({rows: await sequelize.query<any>(sql, {type: QueryTypes.SELECT})}),
      path.resolve(__dirname, '../../database/migrations'));
  }
  if (mutableVps) {
    const [row] = await sequelize.query<any>(`SELECT current_database() db,session_user role,
      shobj_description(d.oid,'pg_database') sentinel,r.rolsuper,r.rolcreatedb,r.rolcreaterole,r.rolbypassrls,
      has_database_privilege(session_user,current_database(),'CREATE') database_create,
      has_schema_privilege(session_user,'public','CREATE') public_create
      FROM pg_database d JOIN pg_roles r ON r.rolname=session_user WHERE d.datname=current_database()`,
      {type: QueryTypes.SELECT});
    assertMutableVpsRow(row, MUTABLE_VPS_IDENTITY.appRole);
    await assertMutableVpsLedger(async sql => ({rows: await sequelize.query<any>(sql,{type: QueryTypes.SELECT})}),
      path.resolve(__dirname,'../../database/migrations'));
  }
  if (localGemini) {
    const [row] = await sequelize.query<any>(`SELECT current_database() db,session_user role,
      shobj_description(d.oid,'pg_database') sentinel,r.rolsuper,r.rolcreatedb,r.rolcreaterole,r.rolbypassrls,r.rolinherit,
      has_database_privilege(session_user,current_database(),'CREATE') database_create,
      has_schema_privilege(session_user,'public','CREATE') public_create,
      has_schema_privilege(session_user,'agent_reliability','USAGE') agent_schema_usage,
      has_schema_privilege(session_user,'hotel_lock','USAGE') hotel_lock_usage
      FROM pg_database d JOIN pg_roles r ON r.rolname=session_user WHERE d.datname=current_database()`,
      {type: QueryTypes.SELECT});
    assertLocalGeminiRow(row, LOCAL_GEMINI_IDENTITY.appRole);
    if (row?.rolinherit !== false || row.agent_schema_usage !== false || row.hotel_lock_usage !== false) {
      throw Error('LOCAL_GEMINI_RUNTIME_PRIVILEGES_REJECTED');
    }
    await assertLocalGeminiLedger(async sql => ({rows: await sequelize.query<any>(sql,{type: QueryTypes.SELECT})}),
      path.resolve(__dirname,'../../database/migrations'));
  }
  if (aiCatalogReadonlyActive()) await verifyAiCatalogReadonlyReady();
  if (process.env.AUTH_EMAIL_OTP_ENABLED === 'true') await assertOtpDatabaseReady();
  const privateProxy=ENV.NODE_ENV==='production'&&process.env.TRAVELGO_PRIVATE_PROXY_ENABLED==='true';
  // The smoke API has no published port; its gateway reaches it over the private app network.
  const bindHost=process.env.SIWC_LOCAL_ENABLED==='true'&&process.env.LLM_PROVIDER!=='gemini'?'127.0.0.1':localGemini?localGemini.host==='127.0.0.1'?'127.0.0.1':'0.0.0.0':smoke||demo||gpuStage||mutableVps?'0.0.0.0':process.env.HOTEL_DOMAIN_ENABLED==='true'&&!privateProxy?'127.0.0.1':'0.0.0.0';
  const server = app.listen(ENV.PORT, bindHost, () => {
    console.log(`=======================================================`);
    console.log(`🚀 HuGo Travel API Server đang chạy tại: http://localhost:${ENV.PORT}`);
    console.log(`📡 Health Check: http://localhost:${ENV.PORT}/api/health`);
    console.log(`🗺️ Danh sách địa điểm: http://localhost:${ENV.PORT}/api/places`);
    console.log(`💬 WebSocket Realtime Chat: ws://localhost:${ENV.PORT}/ws/chat`);
    console.log(`💳 Payment Sandbox (VNPay/MoMo) & 15m Auto-Expiry: Active`);
    console.log(`⭐ Thuật toán Bayesian Average: Đang hoạt động (m=${ENV.BAYESIAN_MIN_REVIEWS}, C=${ENV.BAYESIAN_MEAN_PRIOR})`);
    console.log(`=======================================================`);
    if (ENV.NODE_ENV === 'development' && !process.env.TRAVELGO_DEPLOYMENT_MODE && process.env.LLM_PROVIDER === 'ollama' && process.env.OLLAMA_MODEL) {
      const base = (process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/$/, '');
      void fetch(`${base}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: process.env.OLLAMA_MODEL, prompt: 'ok', stream: false, keep_alive: '2h', options: { num_ctx: 4096, num_predict: 1 } }),
      })
        .then((r) => { if (r.ok) console.log(`🤖 HuGo AI local model warmed up: ${process.env.OLLAMA_MODEL}`); })
        .catch(() => { /* Ollama may not be running; deterministic fallback remains active */ });
    }
  });

  RealtimeChatHub.attach(server);

  let stopping=false;
  const stop=()=>{
    if(stopping)return;
    stopping=true;
    stopTravelWebWorker();
    stopBookingExpiryWorker();
    console.log(JSON.stringify({event:'API_DRAIN_STARTED'}));
    const timer=setTimeout(()=>server.closeAllConnections(),25000);
    timer.unref();
    server.close(async error => {
      clearTimeout(timer);
      try{
        await Promise.all([sequelize.close(),closeAgentSharedState(),closeAiCatalogReadonly()]);
        console.log(JSON.stringify({event:'API_DRAIN_COMPLETED',ok:!error}));
        if(error)process.exitCode=1;
      }catch{
        console.error(JSON.stringify({event:'API_DRAIN_FAILED'}));
        process.exitCode=1;
      }
    });
  };
  process.on('SIGTERM',stop);
  process.on('SIGINT',stop);
};

startServer().catch((err) => {
  console.error('Lỗi khi khởi động HuGo Travel server:', err);
  process.exitCode = 1;
});
