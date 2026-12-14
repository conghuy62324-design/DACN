import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {PostgresAgentLimits} from '../agent/postgresAgentLimits.js';
import {READ_TOOLS,TRAVEL_PLAN_SCHEMA,llmFirstOrchestrationEnabled,runBoundedTravelOrchestration,validateTravelPlan,type TravelPlan,type ReadTool} from '../agent/boundedTravelOrchestration.js';

const id=(n:number)=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const plan=(mode:TravelPlan['mode'],tools:ReadTool[]=[],extra:Partial<TravelPlan>={}):TravelPlan=>({kind:'travel_plan',mode,tools,locationText:null,anchorText:null,anchorKind:null,knowledgeTopic:null,question:null,directAdvice:null,...extra});
const advice=(id='hotel.0')=>({kind:'advisory',factIds:[id],advice:[{text:'Mình nghiêng về lựa chọn này để bạn cân nhắc thêm.',evidenceId:id}],nextQuestion:'Bạn muốn ưu tiên điều gì tiếp theo?'});
const base=(p:TravelPlan,adapters:any,extra:any={})=>{let calls=0;const phases:string[]=[];return{
 input:{message:'Tìm khách sạn gần Hồ SYNTHETIC ở Đà Lạt',context:{goal:'nghỉ ngơi'},
  invoke:async(request:any,phase:'plan'|'synthesis')=>{phases.push(phase);calls++;return phase==='plan'?p:advice();},
  adapters,allowed:new Set(READ_TOOLS),check:()=>{},signal:new AbortController().signal,getModelCalls:()=>calls,routeTools:false,...extra},phases};};

test('feature defaults OFF and requires exact GPU-stage mode',()=>{
 assert.equal(llmFirstOrchestrationEnabled({}),false);
 assert.equal(llmFirstOrchestrationEnabled({LLM_FIRST_ORCHESTRATION_ENABLED:'true',TRAVELGO_DEPLOYMENT_MODE:'local-demo-2142'}),false);
 assert.equal(llmFirstOrchestrationEnabled({LLM_FIRST_ORCHESTRATION_ENABLED:'true',TRAVELGO_DEPLOYMENT_MODE:'gpu-stage-2144'}),true);
});

test('direct model advice uses one admitted phase and no tool',async()=>{
 const b=base(plan('direct',[],{directAdvice:'Bạn có thể bắt đầu từ trải nghiệm mình muốn rồi chọn khu vực phù hợp.'}),{});
 const result=await runBoundedTravelOrchestration(b.input);
 assert.equal(result.modelCalls,1);assert.equal(result.toolCalls,0);assert.equal(result.synthesis,'DIRECT');assert.match(result.text,/trải nghiệm mình muốn/);
 assert.deepEqual(b.phases,['plan']);
});

test('model-selected read tool is executed and second call synthesizes bounded facts',async()=>{
 const b=base(plan('tools',['catalog_hotels']),{catalog_hotels:async()=>({facts:{'hotel.0':'Khách sạn SYNTHETIC từ TravelGo.'},cards:[{id:id(1)}]})});
 const result=await runBoundedTravelOrchestration(b.input);
 assert.deepEqual(b.phases,['plan','synthesis']);assert.equal(result.modelCalls,2);assert.equal(result.toolCalls,1);assert.equal(result.synthesis,'MODEL');
 assert.match(result.text,/Khách sạn SYNTHETIC/);assert.equal(result.cards.length,1);
});

test('three read tools run in dependency order and share only server evidence',async()=>{
 const order:string[]=[];
 const p=plan('tools',['nearby_hotels','approved_knowledge','resolve_location'],{anchorText:'Hồ SYNTHETIC',anchorKind:'PLACE',knowledgeTopic:'overview'});
 const adapters={resolve_location:async()=>{order.push('resolve');return{facts:{'anchor.0':'Mốc đã xác minh.'}};},approved_knowledge:async()=>{order.push('knowledge');return{facts:{'knowledge.0':'Nguồn TravelGo đã duyệt.'}};},nearby_hotels:async(_p:any,prior:any)=>{assert.ok(prior.resolve_location);order.push('nearby');return{facts:{'hotel.0':'Khách sạn SYNTHETIC từ TravelGo.'}};}};
 const result=await runBoundedTravelOrchestration(base(p,adapters).input);
 assert.deepEqual(order,['knowledge','resolve','nearby']);assert.equal(result.toolCalls,3);
});

test('tool plan rejects arbitrary location, unauthorized tool, missing anchor and mutation',()=>{
 const allowed=new Set<ReadTool>(['catalog_hotels','resolve_location','nearby_hotels']);
 assert.throws(()=>validateTravelPlan(plan('tools',['catalog_hotels'],{locationText:'Hà Nội'}),'Tìm khách sạn ở Đà Lạt',allowed));
 assert.throws(()=>validateTravelPlan(plan('tools',['approved_knowledge'],{knowledgeTopic:'overview'}),'Tìm hiểu Đà Lạt',allowed));
 assert.throws(()=>validateTravelPlan(plan('tools',['nearby_hotels']),'Gần hồ',allowed));
 assert.throws(()=>validateTravelPlan({...plan('tools',['catalog_hotels']),tools:['save_trip']} as any,'Tìm khách sạn',allowed));
 assert.throws(()=>validateTravelPlan(plan('direct',[],{directAdvice:'Mình đã đặt phòng cho bạn rồi.'}),'Tìm khách sạn',allowed));
 assert.throws(()=>validateTravelPlan({...plan('tools',['catalog_hotels']),tools:['catalog_hotels','catalog_restaurants','catalog_places','approved_knowledge']},'Tìm khách sạn',new Set(READ_TOOLS)));
 assert.equal(JSON.stringify(TRAVEL_PLAN_SCHEMA).includes('booking_mutation'),false);
});

test('model comparison focus needs evidence in the current message',()=>{
 const candidate=plan('tools',['compare_listings'],{decisionFocus:'PRICE'});
 assert.equal(validateTravelPlan({...candidate},'So sánh khách sạn này',new Set(READ_TOOLS)).decisionFocus,null);
 assert.equal(validateTravelPlan({...candidate},'So sánh giá khách sạn này',new Set(READ_TOOLS)).decisionFocus,'PRICE');
});
test('combined public services and planner fit the bounded tool budget; personal data is denied without grant',async()=>{
 const combined=base(plan('tools',['travel_bundle','plan_itinerary']),{
  travel_bundle:async()=>({facts:{'bundle.0':'Khách sạn và vé công bố ở Vũng Tàu.'},cards:[{kind:'ticket',id:id(20)}]}),
  plan_itinerary:async()=>({facts:{'planner.0':'Lịch trình theo ngân sách khách.'}})
 });
 const result=await runBoundedTravelOrchestration(combined.input);
 assert.equal(result.toolCalls,2);assert.equal(result.cards.length,1);
 assert.throws(()=>validateTravelPlan(plan('tools',['personal_context']),'Dùng lịch sử của tôi',new Set<ReadTool>(['travel_bundle'])));
});

test('fresh approved catalog is read on each request and model-selected knowledge is grounded',async()=>{
 const rows:string[]=[];
 const hotels={catalog_hotels:async()=>({facts:Object.fromEntries(rows.slice(0,1).map((name,i)=>[`hotel.${i}`,`${name} đã duyệt trong TravelGo.`]))})};
 let first=await runBoundedTravelOrchestration(base(plan('tools',['catalog_hotels']),hotels).input);
 assert.equal(first.status,'needs_input');
 rows.push('Khách sạn SYNTHETIC');
 first=await runBoundedTravelOrchestration(base(plan('tools',['catalog_hotels']),hotels).input);
 assert.equal(first.synthesis,'MODEL');assert.match(first.text,/Khách sạn SYNTHETIC/);
 const knowledge=base(plan('tools',['approved_knowledge'],{knowledgeTopic:'culture'}),{approved_knowledge:async p=>{assert.equal(p.knowledgeTopic,'culture');return{facts:{'hotel.0':'Kiến thức TravelGo đã duyệt, có nguồn và phiên bản.'}};}});
 assert.equal((await runBoundedTravelOrchestration(knowledge.input)).synthesis,'MODEL');
});

test('verified conversation context is passed to planning without client transcript authority',async()=>{
 let seen:any;
 const b=base(plan('direct',[],{directAdvice:'Bạn có thể cân nhắc nhịp nghỉ phù hợp với sở thích.'}),{},
  {context:{verified:{destinationCity:'Đà Lạt',totalBudget:5000000},goal:'nghỉ ngơi'},invoke:async(request:any)=>{seen=JSON.parse(request.messages[0].content);return plan('direct',[],{directAdvice:'Bạn có thể cân nhắc nhịp nghỉ phù hợp với sở thích.'});}});
 await runBoundedTravelOrchestration(b.input);
 assert.equal(seen.context.verified.destinationCity,'Đà Lạt');assert.equal(seen.context.transcript,undefined);
});

test('wrong evidence falls back to server facts; second-call cap failure never produces model prose',async()=>{
 const adapter={catalog_hotels:async()=>({facts:{'hotel.0':'Khách sạn SYNTHETIC từ TravelGo.'}})};
 const wrong=base(plan('tools',['catalog_hotels']),adapter,{invoke:async(_r:any,phase:string)=>phase==='plan'?plan('tools',['catalog_hotels']):advice('hotel.9')});
 const a=await runBoundedTravelOrchestration(wrong.input);assert.equal(a.synthesis,'SERVER_FALLBACK');assert.match(a.text,/AI chưa hoàn tất/);
 let admitted=0;const limit=base(plan('tools',['catalog_hotels']),adapter,{invoke:async(_r:any,phase:string)=>{if(phase==='plan'){admitted++;return plan('tools',['catalog_hotels']);}throw Object.assign(new Error('limit'),{code:'AGENT_STAGE_MODEL_TRIAL_LIMIT'});},getModelCalls:()=>admitted});
 const b=await runBoundedTravelOrchestration(limit.input);assert.equal(b.modelCalls,1);assert.equal(b.synthesis,'SERVER_FALLBACK');
});

test('stale catalog before synthesis fails closed; cancellation and exhausted turn budget do not invoke synthesis',async()=>{
 let fresh=0;
 const adapter={catalog_hotels:async()=>({facts:{'hotel.0':'Khách sạn SYNTHETIC.'},validateFresh:async()=>{if(++fresh===1)throw Object.assign(new Error('stale'),{code:'AGENT_CATALOG_CHANGED'});}})};
 await assert.rejects(()=>runBoundedTravelOrchestration(base(plan('tools',['catalog_hotels']),adapter).input));
 const controller=new AbortController();const canceled=base(plan('tools',['catalog_hotels']),{catalog_hotels:async()=>{controller.abort();return{facts:{'hotel.0':'Khách sạn SYNTHETIC.'}};}},{signal:controller.signal});
 await assert.rejects(()=>runBoundedTravelOrchestration(canceled.input));assert.deepEqual(canceled.phases,['plan']);
 let now=0;const exhausted=base(plan('tools',['catalog_hotels']),{catalog_hotels:async()=>{now=16000;return{facts:{'hotel.0':'Khách sạn SYNTHETIC.'}};}},{now:()=>now});
 const result=await runBoundedTravelOrchestration(exhausted.input);assert.equal(result.synthesis,'SERVER_FALLBACK');assert.deepEqual(exhausted.phases,['plan']);
});

test('stale catalog after synthesis and revoked session are rejected, provider timeout gives labelled fallback',async()=>{
 let checks=0;
 const adapter={catalog_hotels:async()=>({facts:{'hotel.0':'Khách sạn SYNTHETIC.'},validateFresh:async()=>{if(++checks===1)throw Object.assign(new Error('stale'),{code:'AGENT_CATALOG_CHANGED'});}})};
 await assert.rejects(()=>runBoundedTravelOrchestration(base(plan('tools',['catalog_hotels']),adapter).input));
 let current=true;const revoked=base(plan('tools',['catalog_hotels']),{catalog_hotels:async()=>{current=false;return{facts:{'hotel.0':'Khách sạn SYNTHETIC.'}};}},{check:()=>{if(!current)throw Object.assign(new Error('revoked'),{code:'AGENT_G2_STALE_TURN'});}});
 await assert.rejects(()=>runBoundedTravelOrchestration(revoked.input));
 const timeout=base(plan('tools',['catalog_hotels']),{catalog_hotels:async()=>({facts:{'hotel.0':'Khách sạn SYNTHETIC.'}})},{invoke:async(_r:any,phase:string)=>{if(phase==='plan')return plan('tools',['catalog_hotels']);throw Object.assign(new Error('timeout'),{code:'AGENT_TIMEOUT'});}});
 const fallback=await runBoundedTravelOrchestration(timeout.input);assert.equal(fallback.synthesis,'SERVER_FALLBACK');assert.match(fallback.text,/AI chưa hoàn tất/);
});

test('stage Postgres admission uses separate v2 claim and ordinal for each inference',async()=>{
 const calls:{sql:string;values:readonly unknown[]}[]=[];
 const limits=new PostgresAgentLimits(async(sql,values)=>{calls.push({sql,values});return sql.includes('claim_provider')?1:sql.includes('claim_stage_model_trial_v2')?'ACCEPTED':sql.includes('finish_provider')?true:'ACCEPTED';},Buffer.alloc(32,7),'stage');
 const identity={principal:id(9),sessionId:id(10),requestId:id(11)};
 await limits.providerCall(async()=>true,undefined,{...identity,ordinal:1});
 await limits.providerCall(async()=>true,undefined,{...identity,ordinal:2});
 const claims=calls.filter(c=>c.sql.includes('claim_stage_model_trial_v2'));
 assert.equal(claims.length,2);assert.notEqual(claims[0].values[1],claims[1].values[1]);
 assert.deepEqual(claims.map(c=>c.values[3]),[1,2]);assert.deepEqual(claims[0].values[2],claims[1].values[2]);
});

test('stage replay, cap exhaustion and database error reject before provider callback',async()=>{
 for(const result of ['REPLAY','LIMIT','THROW']){
  let invoked=0;
  const limits=new PostgresAgentLimits(async(sql)=>{if(sql.includes('claim_provider'))return 1;if(sql.includes('claim_stage_model_trial_v2')){if(result==='THROW')throw Error('db');return result;}if(sql.includes('finish_provider'))return true;return 'ACCEPTED';},Buffer.alloc(32,8),'stage');
  await assert.rejects(()=>limits.providerCall(async()=>{invoked++;return true;},undefined,{principal:id(9),sessionId:id(10),requestId:id(11),ordinal:2}));
  assert.equal(invoked,0);
 }
});

test('candidate SQL retains durable 24 cap and request/ordinal replay identity without editing migrations',()=>{
 const sql=readFileSync(join(__dirname,'../../../database/gpu_stage_2144/04_model_trial_ordinals.candidate.sql'),'utf8');
 assert.match(sql,/claim_stage_model_trial_v2/);assert.match(sql,/request_fingerprint,call_ordinal/);
 assert.match(sql,/used<max_calls/);assert.match(sql,/call_ordinal=1/);
});
