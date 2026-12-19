import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {LOCAL_DEMO_IDENTITY} from '../config/localDemoIdentity.js';
import {assertLocalDemoModelActivation} from '../config/localDemoModelActivation.js';
import {assertLocalDemoWorkerActivation,assertLocalDemoWorkerRow,LOCAL_DEMO_WORKER_ROLE} from '../config/localDemoWorkerActivation.js';
import {CORE_MODEL,CORE_DIGEST,configuredCoreProvider} from '../agent/coreProvider.js';
import {localOllamaUrl} from '../agent/ollamaReadiness.js';
import {PostgresAgentLimits} from '../agent/postgresAgentLimits.js';

const now=Date.parse('2026-11-29T03:00:00Z');
test('model activation requires exact target, role, digest, endpoint and short-lived manifest',()=>{
 const dir=mkdtempSync(path.join(os.tmpdir(),'hugo-model-gate-'));
 try{const file=path.join(dir,'activation.json'),manifest={id:'TASK21.42-LOCAL-AI-INTEGRATION-CLOSURE',project:LOCAL_DEMO_IDENTITY.composeProject,database:LOCAL_DEMO_IDENTITY.database,sentinel:LOCAL_DEMO_IDENTITY.sentinel,model:CORE_MODEL,digest:CORE_DIGEST,maxCalls:24,expiresAt:new Date(now+60_000).toISOString()};writeFileSync(file,JSON.stringify(manifest));
  const env:NodeJS.ProcessEnv={TRAVELGO_DEPLOYMENT_MODE:LOCAL_DEMO_IDENTITY.mode,NODE_ENV:'test',TRAVELGO_COMPOSE_PROJECT:LOCAL_DEMO_IDENTITY.composeProject,DB_NAME:LOCAL_DEMO_IDENTITY.database,DB_USER:LOCAL_DEMO_IDENTITY.appRole,AGENT_SHARED_STATE_MODE:'postgres',AGENT_CORE_LLM_ENABLED:'true',LLM_LIVE_ENABLED:'true',LLM_USAGE_APPROVED:'true',LLM_PROVIDER:'ollama',OLLAMA_LOCAL_ONLY_CONFIRMED:'true',OLLAMA_MODEL:CORE_MODEL,OLLAMA_MODEL_DIGEST:CORE_DIGEST,OLLAMA_BASE_URL:'http://host.docker.internal:11434',TRAVELGO_LOCAL_MODEL_ACTIVATION_FILE:file};
  assert.equal(assertLocalDemoModelActivation(env,now),true);
  for(const patch of [{DB_NAME:'travelgo'},{DB_USER:'postgres'},{TRAVELGO_COMPOSE_PROJECT:'other'},{OLLAMA_MODEL_DIGEST:'0'.repeat(64)},{OLLAMA_BASE_URL:'https://example.invalid'},{LLM_USAGE_APPROVED:'false'},{REVIEW_PERSISTENT_WORKER_ENABLED:'true'}])assert.throws(()=>assertLocalDemoModelActivation({...env,...patch},now));
  assert.throws(()=>assertLocalDemoModelActivation(env,now+60_001));
  writeFileSync(file,JSON.stringify({...manifest,expiresAt:new Date(Date.now()+60_000).toISOString()}));
  assert.equal(configuredCoreProvider(env).configured,true);
  assert.equal(configuredCoreProvider({...env,TRAVELGO_COMPOSE_PROJECT:'other'}).configured,false);
  assert.throws(()=>localOllamaUrl('http://host.docker.internal:11434'));
  assert.equal(localOllamaUrl('http://host.docker.internal:11434',true),'http://host.docker.internal:11434');
  writeFileSync(file,JSON.stringify({...manifest,maxCalls:25}));assert.throws(()=>assertLocalDemoModelActivation(env,now));
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test('worker activation requires exact dedicated role, bounded scope and no pruning',()=>{
 const dir=mkdtempSync(path.join(os.tmpdir(),'hugo-worker-gate-'));
 try{const file=path.join(dir,'activation.json'),scope='72000000-0000-4000-8000-000000000001',manifest={id:'TASK21.42-LOCAL-AI-INTEGRATION-CLOSURE',project:LOCAL_DEMO_IDENTITY.composeProject,database:LOCAL_DEMO_IDENTITY.database,sentinel:LOCAL_DEMO_IDENTITY.sentinel,role:LOCAL_DEMO_WORKER_ROLE,scopeIds:[scope],expiresAt:new Date(now+60_000).toISOString()};writeFileSync(file,JSON.stringify(manifest));
  const env:NodeJS.ProcessEnv={TRAVELGO_DEPLOYMENT_MODE:LOCAL_DEMO_IDENTITY.mode,NODE_ENV:'test',TRAVELGO_COMPOSE_PROJECT:LOCAL_DEMO_IDENTITY.composeProject,DB_NAME:LOCAL_DEMO_IDENTITY.database,DB_USER:LOCAL_DEMO_WORKER_ROLE,REVIEW_PERSISTENT_WORKER_ENABLED:'true',REVIEW_WORKER_SCOPE_IDS:scope,TRAVELGO_LOCAL_WORKER_ACTIVATION_FILE:file};
  assert.equal(assertLocalDemoWorkerActivation(env,now),true);
  for(const patch of [{DB_NAME:'travelgo'},{DB_USER:'review_worker'},{REVIEW_WORKER_PRUNE_ENABLED:'true'},{REVIEW_WORKER_SCOPE_IDS:'72000000-0000-4000-8000-000000000002'},{TRAVELGO_COMPOSE_PROJECT:'other'}])assert.throws(()=>assertLocalDemoWorkerActivation({...env,...patch},now));
  assert.throws(()=>assertLocalDemoWorkerActivation(env,now+60_001));
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test('trial admission is fail closed and shared across service restart',async()=>{
 let used=0,called=0;const query=async(sql:string)=>{if(sql.includes('claim_provider'))return 1;if(sql.includes('finish_provider'))return true;if(sql.includes('claim_local_model_trial'))return used++<24?'ACCEPTED':'LIMIT';throw Error('UNEXPECTED_SQL');};
 const key=Buffer.alloc(32,7);let limits=new PostgresAgentLimits(query,key,true);
 for(let i=0;i<12;i++)assert.equal(await limits.providerCall(async()=>{called++;return 'ok';}),'ok');
 limits=new PostgresAgentLimits(query,key,true);
 for(let i=0;i<12;i++)assert.equal(await limits.providerCall(async()=>{called++;return 'ok';}),'ok');
 await assert.rejects(limits.providerCall(async()=>{called++;return 'forbidden';}),(e:any)=>e.code==='AGENT_LOCAL_MODEL_TRIAL_LIMIT');
 assert.equal(called,24);
});
test('worker database identity and effective ACL reject extra public access',()=>{
 const row={db:LOCAL_DEMO_IDENTITY.database,sentinel:LOCAL_DEMO_IDENTITY.sentinel,role:LOCAL_DEMO_WORKER_ROLE,rolsuper:false,rolcreatedb:false,rolcreaterole:false,rolbypassrls:false,user_read:false,raw_review_read:false,outbox_delete:false,sanitized_read:true,target_read:true,job_write:true,insight_write:true,event_write:true,state_write:true,queue_exec:true,other_access:false};
 assert.doesNotThrow(()=>assertLocalDemoWorkerRow(row));
 for(const patch of [{role:'review_worker'},{sentinel:'hugotravel-production-v1'},{raw_review_read:true},{user_read:true},{outbox_delete:true},{sanitized_read:false},{job_write:false},{queue_exec:false},{other_access:true},{rolsuper:true}])assert.throws(()=>assertLocalDemoWorkerRow({...row,...patch}));
});
