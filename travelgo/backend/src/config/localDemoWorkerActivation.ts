import {readFileSync} from 'node:fs';
import path from 'node:path';
import {LOCAL_DEMO_IDENTITY} from './localDemoIdentity.js';

export const LOCAL_DEMO_WORKER_ROLE='local_demo_review_worker';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function assertLocalDemoWorkerActivation(env:NodeJS.ProcessEnv,now=Date.now()){
 if(env.REVIEW_PERSISTENT_WORKER_ENABLED!=='true')return false;
 if(env.TRAVELGO_DEPLOYMENT_MODE!==LOCAL_DEMO_IDENTITY.mode||env.NODE_ENV!=='test'||
  env.TRAVELGO_COMPOSE_PROJECT!==LOCAL_DEMO_IDENTITY.composeProject||env.DB_NAME!==LOCAL_DEMO_IDENTITY.database||
  env.DB_USER!==LOCAL_DEMO_WORKER_ROLE||env.REVIEW_WORKER_PRUNE_ENABLED==='true'||
  env.TRAVEL_WEB_WORKER_ENABLED==='true')throw Error('LOCAL_DEMO_WORKER_CONFIGURATION_REJECTED');
 const file=env.TRAVELGO_LOCAL_WORKER_ACTIVATION_FILE;
 if(!file||!path.isAbsolute(file))throw Error('LOCAL_DEMO_WORKER_MANIFEST_REQUIRED');
 let raw:any;try{raw=JSON.parse(readFileSync(file,'utf8'));}catch{throw Error('LOCAL_DEMO_WORKER_MANIFEST_INVALID');}
 const keys=['id','project','database','sentinel','role','scopeIds','expiresAt'],scope=env.REVIEW_WORKER_SCOPE_IDS?.split(',').filter(Boolean)||[];
 if(!raw||Array.isArray(raw)||typeof raw!=='object'||JSON.stringify(Object.keys(raw).sort())!==JSON.stringify([...keys].sort())||
  raw.id!=='TASK21.42-LOCAL-AI-INTEGRATION-CLOSURE'||raw.project!==LOCAL_DEMO_IDENTITY.composeProject||
  raw.database!==LOCAL_DEMO_IDENTITY.database||raw.sentinel!==LOCAL_DEMO_IDENTITY.sentinel||
  raw.role!==LOCAL_DEMO_WORKER_ROLE||!Array.isArray(raw.scopeIds)||raw.scopeIds.length<1||raw.scopeIds.length>3||
  raw.scopeIds.some((id:any)=>typeof id!=='string'||!uuid.test(id))||JSON.stringify(raw.scopeIds)!==JSON.stringify(scope)||
  typeof raw.expiresAt!=='string'||!Number.isFinite(Date.parse(raw.expiresAt))||
  Date.parse(raw.expiresAt)<=now||Date.parse(raw.expiresAt)-now>2*60*60_000)throw Error('LOCAL_DEMO_WORKER_MANIFEST_INVALID');
 return true;
}
export function assertLocalDemoWorkerRow(row:any){
 if(!row||row.db!==LOCAL_DEMO_IDENTITY.database||row.sentinel!==LOCAL_DEMO_IDENTITY.sentinel||
  row.role!==LOCAL_DEMO_WORKER_ROLE||row.rolsuper||row.rolcreatedb||row.rolcreaterole||row.rolbypassrls||
  row.user_read||row.raw_review_read||row.outbox_delete||
  !row.sanitized_read||!row.target_read||!row.job_write||!row.insight_write||
  !row.event_write||!row.state_write||!row.queue_exec||row.other_access)throw Error('LOCAL_DEMO_WORKER_PRIVILEGE_REJECTED');
}
