import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomUUID} from 'node:crypto';
import {AgentCoreService,CORE_CONSENT} from '../services/agentCoreService.js';
import {RegisteredCatalogService} from '../services/registeredCatalogService.js';
import {AgentLimits} from '../agent/limits.js';
import {PostgresAgentLimits} from '../agent/postgresAgentLimits.js';
import {GeminiCoreProvider} from '../agent/geminiCoreProvider.js';
import {READ_TOOLS} from '../agent/boundedTravelOrchestration.js';
import {LocalVerifiedHistoryStore} from '../agent/verifiedHistory.js';
import {NATURAL_CHAT_V3} from '../agent/vietnameseConversation.js';
import {TourService} from '../services/tourService.js';
import {BookingService} from '../services/bookingService.js';

const flags=['LLM_FIRST_ORCHESTRATION_ENABLED','TRAVELGO_DEPLOYMENT_MODE'] as const;
const user:any={id:'77777777-2222-4222-8222-777777777777',fullName:'SYNTHETIC',roles:['CUSTOMER']};
const evidence={id:randomUUID(),locationId:'da-lat',placeId:null,topic:'experience',title:'Thiên nhiên nghỉ dưỡng',content:'Thiên nhiên yên tĩnh và hồ nước.',sourceType:'OFFICIAL',sourceUrl:'https://example.org/travel',reviewedAt:'2026-11-30T00:00:00Z',status:'APPROVED',publicUse:true,version:1,provenance:{evidenceHash:'a'.repeat(64)}};
const planning=(tools:string[],extra:any={})=>({kind:'travel_plan',mode:'tools',tools,locationText:null,anchorText:null,anchorKind:null,knowledgeTopic:null,question:null,directAdvice:null,...extra});
async function withStage<T>(work:()=>Promise<T>){const old=Object.fromEntries(flags.map(k=>[k,process.env[k]]));process.env.LLM_FIRST_ORCHESTRATION_ENABLED='true';process.env.TRAVELGO_DEPLOYMENT_MODE='gpu-stage-2144';try{return await work();}finally{for(const k of flags){if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k];}}}

test('Agent Core actually wires approved destination discovery without a selected city',()=>withStage(async()=>{
 let calls=0;const service=new AgentCoreService({catalog:new RegisteredCatalogService(async()=>[]),knowledge:{approvedDiscovery:async()=>[evidence]} as any,
  limits:new AgentLimits(100,1),store:new LocalVerifiedHistoryStore(),provider:{configured:true,generate:async(req:any)=>{calls++;return req.responseSchema?.properties?.kind?.const==='travel_plan'?planning(['destination_discovery'],{knowledgeQuery:'thiên nhiên'}):{kind:'advisory',factIds:['destination.0'],advice:[{text:'Bạn có thể xem lựa chọn này rồi cân nhắc thêm.',evidenceId:'destination.0'}],nextQuestion:null};}} as any});
 try{const result:any=await service.chat(user,{message:'Tôi thích thiên nhiên nhưng chưa biết đi đâu',intentVersion:NATURAL_CHAT_V3,consentVersion:CORE_CONSENT,conversation:{action:'start',requestId:randomUUID(),consentVersion:CORE_CONSENT}});
  assert.equal(result.orchestration.modelCalls,2);assert.equal(calls,2);assert.equal(result.orchestration.toolCalls,1);assert.match(result.reply,/Đà Lạt/);assert.equal(result.orchestration.mutationAuthority,false);
 }finally{service.dispose();}
}));

test('Agent Core reads a newly approved Tour and stops showing it after revocation',()=>withStage(async()=>{
 const original=TourService.listPublic;
 const tour:any={id:'10000000-0000-4000-8000-000000000099',status:'APPROVED',title:'Tour biển SYNTHETIC',destinationCity:'Vũng Tàu',summary:'Tham quan bờ biển',priceVND:1200000,durationDays:2,rating:4.5,reviewCount:8};
 (TourService as any).listPublic=async()=>({items:[tour]});
 const service=new AgentCoreService({catalog:new RegisteredCatalogService(async()=>[]),limits:new AgentLimits(100,1),store:new LocalVerifiedHistoryStore(),
  provider:{configured:true,generate:async(req:any)=>req.responseSchema?.properties?.kind?.const==='travel_plan'
   ?planning(['catalog_tours'],{locationText:'Vũng Tàu'})
   :{kind:'advisory',factIds:['tour.0'],advice:[{text:'Bạn có thể cân nhắc tour này.',evidenceId:'tour.0'}],nextQuestion:null}} as any});
 try{
  const input=(conversation:any)=>({message:'Tìm tour ở Vũng Tàu',intentVersion:NATURAL_CHAT_V3,consentVersion:CORE_CONSENT,
    conversation:conversation?{action:'continue',id:conversation.id,revision:conversation.revision,requestId:randomUUID(),consentVersion:CORE_CONSENT}:{action:'start',requestId:randomUUID(),consentVersion:CORE_CONSENT}});
  const first:any=await service.chat(user,input(null));
  assert.equal(first.result?.items?.[0]?.tool,'catalog_tours');
  assert.equal(first.result.items[0].card.href,`/tours/${tour.id}`);
  tour.status='SUSPENDED';
  const second:any=await service.chat(user,input(first.conversation));
  assert.equal(second.result,undefined);
  assert.equal(second.status,'needs_input');
 }finally{service.dispose();(TourService as any).listPublic=original;}
}));

test('recent booking facts need an explicit per-turn grant and exclude contact details',()=>withStage(async()=>{
 const original=BookingService.getRecentBookingFacts;
 let reads=0,seen='';
 (BookingService as any).getRecentBookingFacts=async()=>{reads++;return [{serviceType:'tour',serviceName:'Tour SYNTHETIC',status:'COMPLETED',totalAmount:200000,createdAt:'2026-12-01T00:00:00Z',customerEmail:'private@example.test'}];};
 const service=new AgentCoreService({catalog:new RegisteredCatalogService(async()=>[]),limits:new AgentLimits(100,1),store:new LocalVerifiedHistoryStore(),
  provider:{configured:true,generate:async(req:any)=>{if(req.responseSchema?.properties?.kind?.const==='travel_plan')return planning(['personal_context']);
    seen=req.messages[0].content;return {kind:'advisory',factIds:['personal.booking0'],advice:[{text:'Bạn đã dùng tour trước đây.',evidenceId:'personal.booking0'}],nextQuestion:null};}} as any});
 const input=(grant:boolean)=>({message:'Dựa vào đặt dịch vụ trước đây, gợi ý chuyến đi',intentVersion:NATURAL_CHAT_V3,consentVersion:CORE_CONSENT,
  conversation:{action:'start',requestId:randomUUID(),consentVersion:CORE_CONSENT},...(grant?{useBookingHistory:true}:{})});
 try{
  await assert.rejects(()=>service.chat(user,input(false)),(error:any)=>error.code==='AGENT_TOOL_FORBIDDEN');
  assert.equal(reads,0);
  const result:any=await service.chat(user,input(true));
  assert.equal(result.orchestration.toolCalls,1);assert.equal(reads,2);
  assert.equal(seen.includes('private@example.test'),false);
 }finally{service.dispose();(BookingService as any).getRecentBookingFacts=original;}
}));

test('Agent Core planner tool uses verified fields and does not write a Trip',()=>withStage(async()=>{
 let plannerCalls=0,modelCalls=0;
 const itinerary:any={daysCount:2,nightsCount:1,days:[{date:'2036-04-22',dayNumber:1,activities:[],dayEstimatedCostVND:0,lodgingEstimatedCostVND:0},{date:'2036-04-23',dayNumber:2,activities:[],dayEstimatedCostVND:0,lodgingEstimatedCostVND:0}],totalEstimatedCostVND:1200000,totalBudgetUserVND:6400000,overBudgetVND:0,selectedPlaceIds:[],costBasis:'GROUP_VND_V1'};
 const service=new AgentCoreService({catalog:new RegisteredCatalogService(async()=>[]),planner:async(input:any)=>{plannerCalls++;assert.equal(input.destinationCity,'Đà Nẵng');assert.equal(input.totalBudget,6400000);return itinerary;},
  limits:new AgentLimits(100,1),store:new LocalVerifiedHistoryStore(),provider:{configured:true,generate:async(req:any)=>{modelCalls++;return req.responseSchema?.properties?.kind?.const==='travel_plan'?planning(['plan_itinerary']):{kind:'advisory',factIds:['planner.0'],advice:[{text:'Bạn có thể dùng bản dự tính này để cân nhắc lịch trình.',evidenceId:'planner.0'}],nextQuestion:null};}} as any});
 try{const result:any=await service.chat(user,{message:'Lập lịch trình; Nơi xuất phát: Huế; Điểm đến: Đà Nẵng; Ngày bắt đầu: 2036-04-22; Ngày kết thúc: 2036-04-23; Số người lớn: 2; Ngân sách cả nhóm: 6400000 VND; Phương tiện: ô tô',intentVersion:NATURAL_CHAT_V3,consentVersion:CORE_CONSENT,conversation:{action:'start',requestId:randomUUID(),consentVersion:CORE_CONSENT}});
  assert.equal(plannerCalls,1);assert.equal(modelCalls,2);assert.equal(result.orchestration.toolCalls,1);assert.equal(result.result.type,'bounded_tool_cards');assert.equal(result.result.items[0].tool,'plan_itinerary');assert.equal(result.result.items[0].card.saved,false);assert.match(result.reply,/chưa lưu Trip/);
 }finally{service.dispose();}
}));

test('external Gemini capability reaches bounded TravelGo tools without granting writes',async()=>{
 const keys=['LLM_FIRST_ORCHESTRATION_ENABLED','LLM_PROVIDER','GEMINI_CORE_ENABLED','TRAVELGO_DEPLOYMENT_MODE'] as const;
 const old=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
 process.env.LLM_FIRST_ORCHESTRATION_ENABLED='true';process.env.LLM_PROVIDER='gemini';process.env.GEMINI_CORE_ENABLED='true';delete process.env.TRAVELGO_DEPLOYMENT_MODE;
 let calls=0;const service=new AgentCoreService({catalog:new RegisteredCatalogService(async()=>[]),knowledge:{approvedDiscovery:async()=>[evidence]} as any,
  limits:new AgentLimits(100,1),store:new LocalVerifiedHistoryStore(),provider:{configured:true,external:true,kind:'gemini',capabilities:{boundedReadTools:true,nativeConsultation:true},
   generate:async(req:any)=>{calls++;return req.responseSchema?.properties?.kind?.const==='travel_plan'?planning(['destination_discovery'],{knowledgeQuery:'thiên nhiên'}):{kind:'advisory',factIds:['destination.0'],advice:[{text:'Bạn có thể xem lựa chọn này rồi cân nhắc thêm.',evidenceId:'destination.0'}],nextQuestion:null};}} as any});
 try{const result:any=await service.chat(user,{message:'Tôi thích thiên nhiên nhưng chưa biết đi đâu',intentVersion:NATURAL_CHAT_V3,consentVersion:CORE_CONSENT,conversation:{action:'start',requestId:randomUUID(),consentVersion:CORE_CONSENT}});
  assert.equal(result.orchestration.modelCalls,2);assert.equal(result.orchestration.toolCalls,1);assert.equal(result.orchestration.mutationAuthority,false);assert.equal(calls,2);
 }finally{service.dispose();for(const key of keys){if(old[key]===undefined)delete process.env[key];else process.env[key]=old[key];}}
});

test('Gemini Core advertises new public reads and executes existing bounded tools with durable Postgres quota',async()=>{
 const keys=['LLM_FIRST_ORCHESTRATION_ENABLED','LLM_PROVIDER','GEMINI_CORE_ENABLED','TRAVELGO_DEPLOYMENT_MODE','REVIEW_PERSISTENCE_ENABLED','REVIEW_INSIGHTS_ENABLED'] as const;
 const old=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
 process.env.LLM_FIRST_ORCHESTRATION_ENABLED='true';process.env.LLM_PROVIDER='gemini';process.env.GEMINI_CORE_ENABLED='true';delete process.env.TRAVELGO_DEPLOYMENT_MODE;delete process.env.REVIEW_PERSISTENCE_ENABLED;delete process.env.REVIEW_INSIGHTS_ENABLED;
 const p1='10000000-0000-4000-8000-000000000011',p2='10000000-0000-4000-8000-000000000012',p3='10000000-0000-4000-8000-000000000013',p4='10000000-0000-4000-8000-000000000014';
 const catalogRows=[
  {id:p1,name:'SYNTHETIC Pine Hotel',slug:'pine-hotel',category:'hotel',city:'Đà Lạt',province:'Lâm Đồng',address:'Đà Lạt',summary:'Hotel',description:'Hotel',amenities:['wifi'],highlights:[],rating:4.6,reviewCount:12,bayesianRating:4.5,latitude:11.94,longitude:108.44,heroImage:'/h1.jpg',status:'APPROVED',businessId:'30000000-0000-4000-8000-000000000011',business:{status:'ACTIVE'},catalogPriceAvailable:true,priceFrom:900000},
  {id:p2,name:'SYNTHETIC Lake Hotel',slug:'lake-hotel',category:'hotel',city:'Đà Lạt',province:'Lâm Đồng',address:'Đà Lạt',summary:'Hotel 2',description:'Hotel 2',amenities:['wifi'],highlights:[],rating:4.4,reviewCount:8,bayesianRating:4.3,latitude:11.95,longitude:108.45,heroImage:'/h2.jpg',status:'APPROVED',businessId:'30000000-0000-4000-8000-000000000012',business:{status:'ACTIVE'},catalogPriceAvailable:true,priceFrom:1100000},
  {id:p3,name:'SYNTHETIC Bistro',slug:'bistro',category:'restaurant',city:'Đà Lạt',province:'Lâm Đồng',address:'Đà Lạt',summary:'Food',description:'Food',amenities:[],highlights:[],rating:4.5,reviewCount:10,bayesianRating:4.4,latitude:11.941,longitude:108.441,heroImage:'/r1.jpg',status:'APPROVED',businessId:'30000000-0000-4000-8000-000000000013',business:{status:'ACTIVE'},catalogPriceAvailable:true,priceFrom:250000},
  {id:p4,name:'Hồ Tuyền Lâm',slug:'ho-tuyen-lam',category:'attraction',city:'Đà Lạt',province:'Lâm Đồng',address:'Đà Lạt',summary:'Lake',description:'Lake',amenities:[],highlights:[],rating:4.8,reviewCount:30,bayesianRating:4.7,latitude:11.90,longitude:108.43,heroImage:'/a1.jpg',status:'APPROVED',businessId:null,business:null,catalogPriceAvailable:true,priceFrom:50000},
 ];
 const nativeItem={placeId:p1,name:'SYNTHETIC Pine Hotel',address:{fullAddress:'1 Trần Phú, Đà Lạt'},propertyAmenities:['wifi'],availability:'UNKNOWN',priceBasis:'UNDATED_PER_ROOM_NIGHT_REFERENCE',selected:null,asOf:new Date().toISOString(),validUntil:new Date(Date.now()+60000).toISOString(),sourceVersion:'v1',isDemo:false,distanceMeters:350,coordinateStatus:'VERIFIED'};
 const nativeHotels:any={search:async(_u:any,_c:any,_p:any,scope?:any)=>{if(scope?.spatialLookup)assert.equal(typeof scope.spatialLookup,'function');return{items:[nativeItem]};}};
 const anchorResolver=async()=>({status:'RESOLVED' as const,anchor:{id:p4,name:'Hồ Tuyền Lâm',locationId:'da-lat',latitude:11.90,longitude:108.43,source:'TRAVELGO_PLACE' as const,verification:'VERIFIED' as const,precision:'POINT' as const}});
 const itinerary:any={daysCount:2,nightsCount:1,destinationCity:'Đà Lạt',departureCity:'TP. Hồ Chí Minh',adults:2,children:0,transportation:'car',pacing:'balanced',days:[{date:'2036-05-10',dayNumber:1,activities:[{id:'act-1',placeId:p4,title:'Hồ Tuyền Lâm',category:'sightseeing',expectedStart:'09:00',estimatedCostVND:100000}],dayEstimatedCostVND:100000,lodgingEstimatedCostVND:900000},{date:'2036-05-11',dayNumber:2,activities:[],dayEstimatedCostVND:0,lodgingEstimatedCostVND:0}],totalEstimatedCostVND:1000000,totalBudgetUserVND:6000000,overBudgetVND:0,selectedPlaceIds:[p4],costBasis:'GROUP_VND_V1',costAssumptions:[],constraintViolations:[]};
 let currentPlan:any=null,advertised:string[]=[],reserveCount=0,recordCount=0;
 const limits=new PostgresAgentLimits(async(sql)=>{
  if(sql.includes('consume'))return 'ACCEPTED';
  if(sql.includes('claim_provider'))return 1;
  if(sql.includes('reserve_gemini_call')){reserveCount++;return 'ACCEPTED';}
  if(sql.includes('record_gemini_usage')){recordCount++;return true;}
  return true;
 },Buffer.alloc(32,9),false,true);
 const gemini=new GeminiCoreProvider('synthetic-key','gemini-3.8-flash',5500,1024,async(_url,init)=>{
  const reqBody=JSON.parse(String(init?.body));
  const userPayload=JSON.parse(reqBody.contents[0].parts[0].text);
  let replyObj:any;
  if(userPayload.availableTools){
   advertised=userPayload.availableTools;
   replyObj=currentPlan;
  }else{
   const firstFactId=Object.keys(userPayload.facts)[0];
   const schemaKind=reqBody.generationConfig?.responseJsonSchema?.properties?.kind?.enum?.[0];
   replyObj=schemaKind==='grounded'?{kind:'grounded',lead:'suggestion',factIds:[firstFactId]}:{kind:'advisory',factIds:[firstFactId],advice:[{text:'Bạn có thể tham khảo thông tin đã xác minh từ TravelGo.',evidenceId:firstFactId}],nextQuestion:null};
  }
  return new Response(JSON.stringify({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(replyObj)}]}}],usageMetadata:{promptTokenCount:120,candidatesTokenCount:45,totalTokenCount:165}}),{status:200,headers:{'Content-Type':'application/json'}});
 });
 const service=new AgentCoreService({
  toolRouting:false,
  catalog:new RegisteredCatalogService(async()=>structuredClone(catalogRows),new Set([p1,p2,p3,p4])),
  knowledge:{approved:async()=>[evidence],approvedBatch:async()=>[evidence],approvedDiscovery:async()=>[evidence],costDestinations:async()=>['da-lat']} as any,
  nativeHotels,anchorResolver,planner:async()=>structuredClone(itinerary),
  limits,store:new LocalVerifiedHistoryStore(),provider:gemini,
 });
 try{
  let conv:any;
  const send=async(message:string,planOverride?:any,extra:any={})=>{
   currentPlan=planOverride;
   const r:any=await service.chat(user,{message,intentVersion:NATURAL_CHAT_V3,consentVersion:CORE_CONSENT,conversation:conv?{action:'continue',id:conv.id,revision:conv.revision,requestId:randomUUID(),consentVersion:CORE_CONSENT}:{action:'start',requestId:randomUUID(),consentVersion:CORE_CONSENT},...extra});
   conv=r.conversation;return r;
  };
  await send('Lập lịch trình; Nơi xuất phát: TP. Hồ Chí Minh; Điểm đến: Đà Lạt; Ngày bắt đầu: 2036-05-10; Ngày kết thúc: 2036-05-11; Số người lớn: 2; Số trẻ em: 0; Ngân sách cả nhóm: 6000000 VND; Phương tiện: ô tô',planning(['plan_itinerary']));
  assert.equal(advertised.length,17);
  assert.deepEqual([...advertised].sort(),READ_TOOLS.filter(tool=>!['compare_itineraries','personal_context'].includes(tool)).sort());
  const state=(service as any).states.get(conv.id);
  state.lastPlan=structuredClone(itinerary);
  state.lastPlanningInput={departureCity:'TP. Hồ Chí Minh',destinationCity:'Đà Lạt',startDate:'2036-05-10',
    endDate:'2036-05-11',adults:2,children:0,totalBudget:6000000,transportation:'car',
    preferences:[],pacing:'balanced',planningVersion:'TIME_AWARE_V2'};
  const options=await send('So sánh phương án lịch trình tiết kiệm cân bằng và trải nghiệm',planning(['compare_itineraries']));
  assert.equal(options.orchestration?.mutationAuthority,false,JSON.stringify(options));
  assert.equal(advertised.length,18);
  assert.deepEqual([...advertised].sort(),READ_TOOLS.filter(tool=>tool!=='personal_context').sort());
  await send('So sánh các lựa chọn này',undefined,{selectedIds:[p1,p2]});
  const executedTools=new Set<string>(['plan_itinerary','compare_itineraries']);
  const batches:[string,any][]=[
   ['Tìm khách sạn nhà hàng và điểm tham quan ở Đà Lạt',planning(['catalog_hotels','catalog_restaurants','catalog_places'],{locationText:'Đà Lạt'})],
   ['Tìm khách sạn gần Hồ Tuyền Lâm ở Đà Lạt và thông tin văn hóa',planning(['resolve_location','nearby_hotels','approved_knowledge'],{locationText:'Đà Lạt',anchorText:'Hồ Tuyền Lâm',anchorKind:'PLACE',knowledgeTopic:'experience'})],
   ['So sánh đánh giá và chi phí chuyến Đà Lạt 2 người 2 ngày ngân sách 6 triệu',planning(['compare_listings','review_insights','cost_advice'])],
   ['Gợi ý thiên nhiên và xem dự tính booking khách sạn và chỉnh ngày 1 bỏ điểm đầu',planning(['destination_discovery','booking_preview','replan_itinerary'],{knowledgeQuery:'thiên nhiên'})],
  ];
  for(const [msg,planObj] of batches){
   const res=await send(msg,planObj);
   assert.equal(res.orchestration?.mutationAuthority,false,`${msg}: ${JSON.stringify(res)}`);
   for(const t of planObj.tools)executedTools.add(t);
  }
  assert.equal(executedTools.size,14);
  assert.equal(reserveCount,13);
  assert.equal(recordCount,13);
  const usage=service.usageMetrics();
  assert.equal(usage.modelCalls,13);assert.equal(usage.inputTokens,13*120);assert.equal(usage.outputTokens,13*45);
  assert.ok(usage.toolCalls>=14);assert.ok(usage.payloadBytes>0);assert.ok(usage.responseMs>=0);
 }finally{service.dispose();for(const key of keys){if(old[key]===undefined)delete process.env[key];else process.env[key]=old[key];}}
});
