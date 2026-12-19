import {readFileSync} from 'node:fs';
import path from 'node:path';
import {LOCAL_DEMO_IDENTITY} from './localDemoIdentity.js';
import {CORE_DIGEST,CORE_MODEL} from '../agent/coreProvider.js';

const MODEL_FLAGS=['AGENT_CORE_LLM_ENABLED','LLM_LIVE_ENABLED','LLM_USAGE_APPROVED','AI_NATIVE_CONSULTATION_MODEL_ENABLED'] as const;
export const localDemoModelRequested=(env:NodeJS.ProcessEnv)=>MODEL_FLAGS.some(k=>env[k]==='true');
/** Exact, short-lived demo-only authorization. This does not replace DB identity or resource checks. */
export function assertLocalDemoModelActivation(env:NodeJS.ProcessEnv,now=Date.now()){
 if(!localDemoModelRequested(env))return false;
 if(env.TRAVELGO_DEPLOYMENT_MODE!==LOCAL_DEMO_IDENTITY.mode||env.NODE_ENV!=='test'||
  env.TRAVELGO_COMPOSE_PROJECT!==LOCAL_DEMO_IDENTITY.composeProject||env.DB_NAME!==LOCAL_DEMO_IDENTITY.database||
  env.DB_USER!==LOCAL_DEMO_IDENTITY.appRole||env.AGENT_SHARED_STATE_MODE!=='postgres'||
  env.AGENT_CORE_LLM_ENABLED!=='true'||env.LLM_LIVE_ENABLED!=='true'||env.LLM_USAGE_APPROVED!=='true'||
  env.LLM_PROVIDER!=='ollama'||env.OLLAMA_LOCAL_ONLY_CONFIRMED!=='true'||
  env.OLLAMA_MODEL!==CORE_MODEL||env.OLLAMA_MODEL_DIGEST!==CORE_DIGEST||
  env.OLLAMA_BASE_URL!=='http://host.docker.internal:11434'||env.REVIEW_PERSISTENT_WORKER_ENABLED==='true')throw Error('LOCAL_DEMO_MODEL_CONFIGURATION_REJECTED');
 const filename=env.TRAVELGO_LOCAL_MODEL_ACTIVATION_FILE;
 if(!filename||!path.isAbsolute(filename))throw Error('LOCAL_DEMO_MODEL_MANIFEST_REQUIRED');
 let raw:any;try{raw=JSON.parse(readFileSync(filename,'utf8'));}catch{throw Error('LOCAL_DEMO_MODEL_MANIFEST_INVALID');}
 const keys=['id','project','database','sentinel','model','digest','maxCalls','expiresAt'];
 if(!raw||Array.isArray(raw)||typeof raw!=='object'||JSON.stringify(Object.keys(raw).sort())!==JSON.stringify([...keys].sort())||
  raw.id!=='TASK21.42-LOCAL-AI-INTEGRATION-CLOSURE'||raw.project!==LOCAL_DEMO_IDENTITY.composeProject||
  raw.database!==LOCAL_DEMO_IDENTITY.database||raw.sentinel!==LOCAL_DEMO_IDENTITY.sentinel||
  raw.model!==CORE_MODEL||raw.digest!==CORE_DIGEST||raw.maxCalls!==24||
  typeof raw.expiresAt!=='string'||!Number.isFinite(Date.parse(raw.expiresAt))||
  Date.parse(raw.expiresAt)<=now||Date.parse(raw.expiresAt)-now>2*60*60_000)throw Error('LOCAL_DEMO_MODEL_MANIFEST_INVALID');
 return true;
}
