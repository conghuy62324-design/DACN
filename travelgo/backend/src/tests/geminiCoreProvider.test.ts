import assert from 'node:assert/strict';
import {test} from 'node:test';
import {configuredCoreProvider} from '../agent/coreProvider.js';
import {GeminiCoreProvider} from '../agent/geminiCoreProvider.js';
import {TRAVEL_PLAN_SCHEMA} from '../agent/boundedTravelOrchestration.js';
import {GEMINI_ADAPTIVE_DECISION_SCHEMA} from '../agent/geminiAdaptiveDecision.js';
import {PostgresAgentLimits} from '../agent/postgresAgentLimits.js';

const config={LLM_PROVIDER:'gemini',GEMINI_CORE_ENABLED:'true',LLM_LIVE_ENABLED:'true',LLM_USAGE_APPROVED:'true',
 LLM_EXTERNAL_PROCESSING_APPROVED:'true',GEMINI_BUDGET_APPROVED:'true',AGENT_SHARED_STATE_MODE:'postgres',
 GEMINI_API_KEY:'synthetic-test-key',GEMINI_MODEL:'gemini-3.8-flash',GEMINI_TIMEOUT_MS:'5500',GEMINI_MAX_OUTPUT_TOKENS:'1024'};
const input={system:'Choose a read tool.',messages:[{role:'user' as const,content:'Tìm khách sạn Đà Lạt'}],tools:[],responseSchema:TRAVEL_PLAN_SCHEMA};
const plan={kind:'travel_plan',mode:'clarify',tools:[],locationText:null,anchorText:null,anchorKind:null,knowledgeTopic:null,question:'Bạn muốn ở khu vực nào?',directAdvice:null};
const envelope=(body:unknown=plan)=>({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(body)}]}}],
 usageMetadata:{promptTokenCount:100,candidatesTokenCount:50,totalTokenCount:150}});
const response=(body:unknown=plan,status=200)=>new Response(JSON.stringify(envelope(body)),{status,headers:{'Content-Type':'application/json'}});

test('Gemini Core requires every explicit gate; SIWC never wins the Gemini selection',()=>{
 for(const key of ['GEMINI_CORE_ENABLED','LLM_LIVE_ENABLED','LLM_USAGE_APPROVED','LLM_EXTERNAL_PROCESSING_APPROVED','GEMINI_BUDGET_APPROVED','AGENT_SHARED_STATE_MODE','GEMINI_API_KEY','GEMINI_MODEL','GEMINI_TIMEOUT_MS','GEMINI_MAX_OUTPUT_TOKENS']){
  const env={...config,[key]:''};assert.equal(configuredCoreProvider(env).configured,false,key);
 }
 const selected=configuredCoreProvider({...config,SIWC_LOCAL_ENABLED:'true',NODE_ENV:'development',PORT:'5000',DB_HOST:'127.0.0.1'});
 assert.equal(selected.kind,'gemini');assert.equal(selected.external,true);assert.equal(selected.capabilities?.boundedReadTools,true);
});
test('Gemini Core sends allowlisted structured tool plan to official endpoint and validates reply',async()=>{
 let calls=0;
 const fetcher:typeof fetch=async(url,init)=>{calls++;assert.equal(String(url),'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent');
  assert.equal((init?.headers as Record<string,string>)['x-goog-api-key'],config.GEMINI_API_KEY);
  const body=JSON.parse(String(init?.body));assert.equal(body.generationConfig.responseMimeType,'application/json');
  assert.equal(body.generationConfig.responseJsonSchema.properties.kind.type,'string');
  assert.equal(body.generationConfig.responseJsonSchema.properties.tools.maxItems,3);assert.equal(body.tools,undefined);
  assert(!String(init?.body).includes('synthetic-test-key'));return response();};
 const provider=configuredCoreProvider(config,fetcher);
 assert.deepEqual(await provider.generate(input,new AbortController().signal),plan);assert.equal(calls,1);
});
test('Gemini Core sends adaptive decision schema and validates its structured reply',async()=>{
 const decision={kind:'adaptive_plan_decision',intent:'ADVICE',changes:[]};
 const provider=new GeminiCoreProvider('synthetic-test-key','gemini-3.8-flash',5500,1024,
  async(_url,init)=>{const body=JSON.parse(String(init?.body));
   assert.equal(body.generationConfig.responseJsonSchema.properties.kind.enum[0],'adaptive_plan_decision');
   assert(body.generationConfig.responseJsonSchema.properties.intent.enum.includes('HYPOTHETICAL'));
   return response(decision);});
 assert.deepEqual(await provider.generate({...input,responseSchema:GEMINI_ADAPTIVE_DECISION_SCHEMA},
  new AbortController().signal),decision);
});
test('Gemini Core rejects unsafe output, quota, missing usage and private input without retry',async()=>{
 for(const [body,status,code] of [[{...plan,tools:['delete_booking']},200,'AGENT_INVALID_PROVIDER_OUTPUT'],[plan,429,'AGENT_PROVIDER_QUOTA']] as const){
  let calls=0;const provider=new GeminiCoreProvider('synthetic-test-key','gemini-3.8-flash',5500,1024,async()=>{calls++;return response(body,status);});
  await assert.rejects(provider.generate(input,new AbortController().signal),(e:any)=>e.code===code);assert.equal(calls,1);
 }
 const missing=new GeminiCoreProvider('synthetic-test-key','gemini-3.8-flash',5500,1024,async()=>new Response(JSON.stringify({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(plan)}]}}]})));
 await assert.rejects(missing.generate(input,new AbortController().signal),(e:any)=>e.code==='AGENT_PROVIDER_USAGE_INVALID');
 let calls=0;const privateProvider=new GeminiCoreProvider('synthetic-test-key','gemini-3.8-flash',5500,1024,async()=>{calls++;return response();});
 await assert.rejects(privateProvider.generate({...input,messages:[{role:'user',content:'Mật khẩu của tôi là secret'}]},new AbortController().signal),(e:any)=>e.code==='AGENT_PRIVATE_INPUT_REJECTED');assert.equal(calls,0);
});
test('Gemini Core honors cancellation and does not retry a failed request',async()=>{
 let calls=0;const controller=new AbortController();
 const provider=new GeminiCoreProvider('synthetic-test-key','gemini-3.8-flash',1000,1024,async(_url,init)=>{calls++;return new Promise<Response>((_resolve,reject)=>{
  init?.signal?.addEventListener('abort',()=>reject(new Error('aborted')),{once:true});
 });});
 const pending=provider.generate(input,controller.signal);controller.abort();
 await assert.rejects(pending,(error:any)=>error.code==='AGENT_TIMEOUT');assert.equal(calls,1);
});
test('durable Gemini budget reserves before HTTP and records usage before result escapes',async()=>{
 const calls:string[]=[];const limits=new PostgresAgentLimits(async(sql)=>{
  const operation=sql.includes('claim_provider')?'lease':sql.includes('reserve_gemini_call')?'reserve':sql.includes('record_gemini_usage')?'usage':'finish';calls.push(operation);
  return operation==='lease'?1:operation==='reserve'?'ACCEPTED':true;
 },Buffer.alloc(32,7),false,true);
 const provider=new GeminiCoreProvider('synthetic-test-key','gemini-3.8-flash',5500,1024,async()=>{calls.push('http');return response();});
 const invocation={principal:'77777777-2222-4222-8222-777777777777',sessionId:'11111111-1111-4111-8111-111111111111',requestId:'22222222-2222-4222-8222-222222222222',ordinal:1 as const};
 await limits.providerCall(signal=>provider.generate(input,signal),new AbortController().signal,invocation);
 assert.deepEqual(calls,['lease','reserve','http','usage','finish']);
});
test('durable Gemini budget blocks HTTP when daily admission is unavailable',async()=>{
 let http=0;const limits=new PostgresAgentLimits(async(sql)=>sql.includes('claim_provider')?1:sql.includes('reserve_gemini_call')?'LIMIT':true,Buffer.alloc(32,7),false,true);
 const provider=new GeminiCoreProvider('synthetic-test-key','gemini-3.8-flash',5500,1024,async()=>{http++;return response();});
 await assert.rejects(limits.providerCall(signal=>provider.generate(input,signal),new AbortController().signal,
  {principal:'77777777-2222-4222-8222-777777777777',sessionId:'11111111-1111-4111-8111-111111111111',requestId:'22222222-2222-4222-8222-222222222222',ordinal:1}),
  (error:any)=>error.code==='AGENT_PROVIDER_QUOTA');assert.equal(http,0);
});
