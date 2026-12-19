import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {READ_TOOLS,TRAVEL_PLAN_SCHEMA,compactToolFacts,isTravelPlanSchema,runBoundedTravelOrchestration,travelPlanSchemaFor,type ReadTool} from '../agent/boundedTravelOrchestration.js';
import {GeminiCoreProvider} from '../agent/geminiCoreProvider.js';
import {classifyTravelRequest,compactSynthesisContext,compactTravelContext,processingBudgetFor,routeTravelTools} from '../agent/smartTravelRouting.js';
import {AgentLimits} from '../agent/limits.js';
import {LocalVerifiedHistoryStore} from '../agent/verifiedHistory.js';
import {NATURAL_CHAT_V3} from '../agent/vietnameseConversation.js';
import {MockEmbeddingProvider} from '../agent/embeddingProvider.js';
import {AgentCoreService,CORE_CONSENT} from '../services/agentCoreService.js';
import {HybridCatalogService} from '../services/hybridCatalogService.js';
import {HybridKnowledgeService} from '../services/hybridKnowledgeService.js';
import {RegisteredCatalogService} from '../services/registeredCatalogService.js';

const available=new Set<ReadTool>(READ_TOOLS);
const direct={kind:'travel_plan',mode:'direct',tools:[],locationText:null,question:null,directAdvice:'Bạn có thể nêu rõ địa điểm để mình tư vấn phù hợp hơn.'};

test('routing narrows explicit simple and specialized requests while preserving combined planning and permission fence',()=>{
 assert.equal(classifyTravelRequest('Tìm khách sạn ở Vũng Tàu'),'SIMPLE');
 assert.equal(classifyTravelRequest('Nên chọn khách sạn nào yên tĩnh hơn?'),'ADVICE');
 assert.equal(classifyTravelRequest('Lập lịch trình ba ngày đi Đà Lạt'),'PLAN');
 assert.equal(classifyTravelRequest('Đổi khách sạn trong lịch trình',true),'EDIT');

 assert.equal(processingBudgetFor('SIMPLE').skipSynthesis,true);
 assert.equal(processingBudgetFor('ADVICE').skipSynthesis,false);
 assert.ok(processingBudgetFor('SIMPLE').maxFacts<processingBudgetFor('ADVICE').maxFacts);

 const hotel=routeTravelTools('Tìm khách sạn ở Vũng Tàu',available,{processingMode:'SIMPLE'});
 assert.deepEqual([...hotel],['catalog_hotels']);

 const nearby=routeTravelTools('Tìm khách sạn gần Bãi Sau ở Vũng Tàu',available,{processingMode:'SIMPLE'});
 assert.ok(nearby.has('resolve_location'));
 assert.ok(nearby.has('nearby_hotels'));
 assert.ok(nearby.has('catalog_hotels'));

 const standaloneCost=routeTravelTools('Chi phí đi Đà Lạt 3 ngày khoảng bao nhiêu?',available,{});
 assert.ok(standaloneCost.has('cost_advice'));
 assert.equal(standaloneCost.has('travel_blogs'),false);

 const discovery=routeTravelTools('Chưa biết đi đâu nghỉ dưỡng yên tĩnh',available,{});
 assert.ok(discovery.has('destination_discovery'));
 assert.ok(discovery.has('approved_knowledge'));

 const bundle=routeTravelTools('Tìm khách sạn, nhà hàng, vé tham quan và lập lịch trình',available,{});
 assert.ok(bundle.has('travel_bundle'));
 assert.ok(bundle.has('plan_itinerary'));

 const noGrant=new Set<ReadTool>(READ_TOOLS.filter(x=>x!=='personal_context'));
 assert.equal(routeTravelTools('Dùng đặt dịch vụ trước đây của tôi',noGrant,{personalContextAvailable:false}).has('personal_context'),false);
 assert.equal(routeTravelTools('Dùng đặt dịch vụ trước đây của tôi',available,{personalContextAvailable:true}).has('personal_context'),true);
 assert.equal(routeTravelTools('Ừ thì sao?',available,{}).size,available.size);
});

test('simple published search uses one model call, pruned schema and version check before returning facts',async()=>{
 let modelCalls=0,sourceChecks=0;
 const result=await runBoundedTravelOrchestration({message:'Tìm tour ở Vũng Tàu',context:{},allowed:available,
  invoke:async()=>{modelCalls++;return {kind:'travel_plan',mode:'tools',tools:['catalog_tours'],locationText:null,question:null,directAdvice:null};},
  adapters:{catalog_tours:async()=>({facts:{'tour.0':'Tour công bố ở Vũng Tàu.'},validateFresh:async()=>{sourceChecks++;}})},
  check:()=>{},signal:new AbortController().signal});
 assert.equal(result.synthesis,'SERVER_FACTS');
 assert.equal(result.processingMode,'SIMPLE');
 assert.equal(result.toolCalls,1);
 assert.deepEqual(result.usedTools,['catalog_tours']);
 assert.equal(modelCalls,1);
 assert.equal(sourceChecks,1);
});

test('context retains verified trip slots, preferences and confirmed selections while removing redundant history',()=>{
 const raw={
  verified:{destinationCity:'Vũng Tàu',totalBudget:3000000,adults:2},
  optional:{preferences:['biển']},
  confirmedSelections:{hotelName:'Khách sạn Biển Xanh',mandatoryCount:2},
  sessionPreferences:{roomView:'SEA',nearBeach:true},
  activePlan:{budgetVnd:3000000},
  activeSearch:{category:'hotel',locationId:'vung-tau',ignored:'x'.repeat(400)},
  recentTurns:Array.from({length:10},(_,i)=>({user:'q'.repeat(150),assistant:'a'.repeat(120)+' Bạn có thể hỏi tiếp kiểu "so sánh 2 chỗ vừa tìm".',turn:i})),
  recentShown:Array.from({length:8},(_,i)=>({index:i+1,name:'Hotel',category:'hotel',city:'Vũng Tàu',priceFrom:1000000,roomViews:['SEA'],ignored:'x'.repeat(50)})),
 };
 const compact=compactTravelContext(raw);
 assert.deepEqual(compact.verified,raw.verified);
 assert.deepEqual(compact.optional,raw.optional);
 assert.deepEqual(compact.confirmedSelections,raw.confirmedSelections);
 assert.deepEqual(compact.sessionPreferences,raw.sessionPreferences);
 assert.deepEqual(compact.activePlan,raw.activePlan);
 assert.ok((compact.recentTurns?.length??0)<=2);
 assert.equal(compact.recentShown?.length,3);
 assert.ok(Buffer.byteLength(JSON.stringify(compact))<Buffer.byteLength(JSON.stringify(raw))/2);

 const synth=compactSynthesisContext('Nên chọn chỗ nào?',{...compact,processingMode:'ADVICE'});
 assert.deepEqual(synth.verified,raw.verified);
 assert.deepEqual(synth.confirmedSelections,raw.confirmedSelections);
 assert.equal((synth as any).recentTurns,undefined);
 assert.equal((synth as any).recentShown,undefined);
});

test('mock payload measures routed and pruned schema reduction versus unrouted baseline',async()=>{
 const legacyPlanSystem='Choose at most 3 authorized TravelGo read tools. catalog_* reads public services; travel_blogs reads approved articles; travel_bundle combines services. Use compare_listings/compare_itineraries for comparison, plan/replan only with verified trip slots, and personal_context only with its separate grant. KG/vector evidence exists only through available tools. Map hotel view to roomView enum. Never invent IDs, prices, availability, distance, dates, bookings or payments. Quote location, anchor and knowledgeQuery only from this message. Ask one clarification if needed.';
 const context={verified:{destinationCity:'Vũng Tàu'},confirmedSelections:{hotelName:'Seaside'},recentTurns:Array.from({length:6},(_,i)=>({user:'Khách hỏi khách sạn '+i,assistant:'Tư vấn ở Vũng Tàu '+i+' Bạn có thể hỏi tiếp kiểu so sánh.'}))};
 const legacyBaselineBytes=Buffer.byteLength(JSON.stringify({
  system:legacyPlanSystem,
  messages:[{role:'user',content:JSON.stringify({message:'Tìm khách sạn ở Vũng Tàu',context,availableTools:[...available]})}],
  tools:[],
  responseSchema:TRAVEL_PLAN_SCHEMA,
 }));
 const capture=async(routeTools:boolean)=>{let request:any;await runBoundedTravelOrchestration({message:'Tìm khách sạn ở Vũng Tàu',context,
  invoke:async r=>{request=r;return direct;},adapters:{},allowed:available,check:()=>{},signal:new AbortController().signal,routeTools});return request;};
 const unrouted=await capture(false),routed=await capture(true);
 const unroutedBytes=Buffer.byteLength(JSON.stringify(unrouted)),routedBytes=Buffer.byteLength(JSON.stringify(routed));
 assert.ok(routedBytes<unroutedBytes,`${routedBytes} < ${unroutedBytes}`);
 assert.ok(routedBytes<legacyBaselineBytes,`${routedBytes} < ${legacyBaselineBytes}`);
 console.log(`MOCK_PAYLOAD_BYTES legacy=${legacyBaselineBytes} unrouted=${unroutedBytes} routed=${routedBytes} reductionVsLegacy=${Math.round((1-routedBytes/legacyBaselineBytes)*100)}% reductionVsUnrouted=${Math.round((1-routedBytes/unroutedBytes)*100)}%`);
 assert.equal(JSON.parse(routed.messages[0].content).availableTools.length,1);
 assert.equal(Object.hasOwn(routed.responseSchema.properties,'anchorText'),false);
 assert.equal(Object.hasOwn(routed.responseSchema.properties,'knowledgeTopic'),false);
 assert.equal(isTravelPlanSchema(routed.responseSchema),true);
 assert.equal(isTravelPlanSchema({...travelPlanSchemaFor(available)}),false);
});

test('fact packing prioritizes query and preferences, deduplicates identical facts and keeps one source per tool',()=>{
 const facts=compactToolFacts({
  hotel:{facts:{'hotel.0':'Khách sạn A ở Vũng Tàu.','hotel.1':'Khách sạn A ở Vũng Tàu.','hotel.2':'Khách sạn B yên tĩnh view biển.'}},
  ticket:{facts:{'ticket.0':'Vé tham quan ở Vũng Tàu.'}},
 },'Khách sạn ở Vũng Tàu',3,{preferences:['yên tĩnh','biển']});
 assert.deepEqual(Object.keys(facts),['hotel.0','ticket.0','hotel.2']);
 assert.ok(Buffer.byteLength(JSON.stringify(facts))<500);
});

test('hybrid catalog and knowledge retrieval filter vector noise and reuse cached results only while data version matches',async()=>{
 let catalogVersion='v1',catalogLoads=0,embedCalls=0,vectorQueries=0;
 const h1={id:'30000000-0000-4000-8000-000000000011',name:'Khách sạn Biển Xanh',slug:'bien-xanh',category:'hotel',city:'Vũng Tàu',province:'Vũng Tàu',address:'Vũng Tàu',summary:'View biển yên tĩnh',description:'View biển',amenities:['Hồ bơi'],status:'APPROVED',businessId:null,latitude:10.3,longitude:107.1,priceFrom:900000,catalogPriceAvailable:true,rating:4.5,reviewCount:18,bayesianRating:4.4,heroImage:'/h1.jpg'};
 const h2={...h1,id:'30000000-0000-4000-8000-000000000012',name:'Khách sạn Đồi Thông',summary:'Trung tâm',priceFrom:950000};
 const rows=[h1,h2];
 const catalog=new RegisteredCatalogService(async()=>{catalogLoads++;return structuredClone(rows);},new Set([h1.id,h2.id]),async()=>catalogVersion);
 const baseEmbed=new MockEmbeddingProvider({'khách sạn view biển':[1,0,0,0,0,0,0,0]});
 const embedding={...baseEmbed,embedQuery:async(q:string)=>{embedCalls++;return baseEmbed.embedQuery(q);},embedDocument:baseEmbed.embedDocument.bind(baseEmbed),embedBatch:baseEmbed.embedBatch.bind(baseEmbed)};
 const hybrid=new HybridCatalogService(catalog,async(sql)=>{
  if(sql.includes('knowledge_embeddings')){
   vectorQueries++;
   return [{entity_id:h2.id,similarity:0.03},{entity_id:h1.id,similarity:0.88}];
  }
  return [];
 },embedding as any);

 const first=await hybrid.search('hotel',{locationId:'destination:vung-tau'},'khách sạn view biển');
 assert.equal(first.items[0].id,h1.id);
 assert.equal(first.items.find(x=>x.id===h2.id)?.retrievalEvidence?.includes('Nội dung tương đồng với yêu cầu'),false);
 assert.equal(catalogLoads,1);assert.equal(embedCalls,1);assert.equal(vectorQueries,1);

 const second=await hybrid.search('hotel',{locationId:'destination:vung-tau'},'khách sạn view biển');
 assert.equal(second.retrieval.cached,true);
 assert.equal(catalogLoads,1);assert.equal(embedCalls,1);assert.equal(vectorQueries,1);

 // Empty keyword query skips lexical/vector/graph channels completely
 const filterOnly=await hybrid.search('hotel',{locationId:'destination:vung-tau'},'');
 assert.equal(filterOnly.retrieval.vectorStatus,'DISABLED');
 assert.equal(embedCalls,1);

 // Version bump invalidates both hybrid cache and catalog eligible cache
 rows[0]={...h1,priceFrom:780000};
 catalogVersion='v2';
 const third=await hybrid.search('hotel',{locationId:'destination:vung-tau'},'khách sạn view biển');
 assert.equal(third.retrieval.cached,undefined);
 assert.equal(third.items.find(x=>x.id===h1.id)?.priceFrom,780000);
 assert.equal(catalogLoads,2);assert.equal(embedCalls,2);

 // HybridKnowledgeService short-circuits empty rows and caches by knowledge version
 let kVectorCalls=0;
 const hk=new HybridKnowledgeService(async()=>{kVectorCalls++;return[];},baseEmbed);
 const emptyK=await hk.retrieve({rows:[],query:'biển',locationId:'destination:vung-tau',now:Date.now(),eligibleIds:new Set()});
 assert.equal(emptyK.items.length,0);assert.equal(kVectorCalls,0);
});

test('Agent Core reuses valid response when data version is unchanged, invalidates on version bump, and keeps usage metrics PII-free',async()=>{
 const keys=['LLM_FIRST_ORCHESTRATION_ENABLED','LLM_PROVIDER','GEMINI_CORE_ENABLED','TRAVELGO_DEPLOYMENT_MODE','REVIEW_PERSISTENCE_ENABLED','REVIEW_INSIGHTS_ENABLED'] as const;
 const old=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
 process.env.LLM_FIRST_ORCHESTRATION_ENABLED='true';
 process.env.LLM_PROVIDER='gemini';
 process.env.GEMINI_CORE_ENABLED='true';
 delete process.env.TRAVELGO_DEPLOYMENT_MODE;
 delete process.env.REVIEW_PERSISTENCE_ENABLED;
 delete process.env.REVIEW_INSIGHTS_ENABLED;

 const hid='40000000-0000-4000-8000-000000000001';
 let currentPrice=850000,currentVersion='ver-1',geminiHttpCalls=0;
 const catalog=new RegisteredCatalogService(
  async()=>[{id:hid,name:'SYNTHETIC Seaside Hotel',slug:'seaside-hotel',category:'hotel',city:'Vũng Tàu',province:'Bà Rịa - Vũng Tàu',address:'1 Thùy Vân',summary:'View biển',description:'View biển',amenities:['wifi','hồ bơi'],highlights:[],rating:4.6,reviewCount:15,bayesianRating:4.5,latitude:10.34,longitude:107.09,heroImage:'/h.jpg',status:'APPROVED',businessId:'50000000-0000-4000-8000-000000000001',business:{status:'ACTIVE'},catalogPriceAvailable:true,priceFrom:currentPrice}],
  new Set([hid]),
  async()=>currentVersion,
 );
 const provider=new GeminiCoreProvider('synthetic-key','gemini-2.5-flash',5000,1024,async(_url,init)=>{
  geminiHttpCalls++;
  const reqBody=JSON.parse(String(init?.body));
  const payload=JSON.parse(reqBody.contents[0].parts[0].text);
  const replyObj=payload.availableTools
   ?{kind:'travel_plan',mode:'tools',tools:['catalog_hotels'],locationText:'Vũng Tàu',roomView:null,question:null,directAdvice:null}
   :{kind:'advisory',factIds:['cataloghotel.0'],advice:[{text:'Lựa chọn này phù hợp nhu cầu gần biển để bạn cân nhắc.',evidenceId:'cataloghotel.0'}],nextQuestion:null};
  return new Response(JSON.stringify({
   candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(replyObj)}]}}],
   usageMetadata:{promptTokenCount:95,candidatesTokenCount:30,totalTokenCount:125},
  }),{status:200,headers:{'Content-Type':'application/json'}});
 });
 const service=new AgentCoreService({catalog,limits:new AgentLimits(100,1),store:new LocalVerifiedHistoryStore(),provider});
 const sensitiveUser:any={id:'88888888-3333-4333-8333-888888888888',fullName:'Nguyen Bi Mat',email:'secret.user@example.org',roles:['CUSTOMER']};
 try{
  let conv:any;
  const ask=async(message:string)=>{
   const res:any=await service.chat(sensitiveUser,{
    message,intentVersion:NATURAL_CHAT_V3,consentVersion:CORE_CONSENT,
    conversation:conv?{action:'continue',id:conv.id,revision:conv.revision,requestId:randomUUID(),consentVersion:CORE_CONSENT}:{action:'start',requestId:randomUUID(),consentVersion:CORE_CONSENT},
   });
   conv=res.conversation;
   return res;
  };
  const turn1=await ask('Tư vấn nên chọn khách sạn nào ở Vũng Tàu? Email tôi là secret.user@example.org, sđt 0912345678');
  assert.equal(turn1.orchestration.processingMode,'ADVICE');
  assert.equal(turn1.orchestration.cachedResponse,false);
  assert.equal(geminiHttpCalls,2);

  // Repeat identical query in a fresh session with same data version -> 0 Gemini HTTP calls
  conv=undefined;
  const turn2=await ask('Tư vấn nên chọn khách sạn nào ở Vũng Tàu? Email tôi là secret.user@example.org, sđt 0912345678');
  assert.equal(turn2.orchestration.cachedResponse,true);
  assert.equal(turn2.orchestration.modelCalls,0);
  assert.equal(geminiHttpCalls,2);

  // Bump catalog version -> cache invalidates and calls Gemini freshly with updated price
  currentPrice=720000;
  currentVersion='ver-2';
  conv=undefined;
  const turn3=await ask('Tư vấn nên chọn khách sạn nào ở Vũng Tàu? Email tôi là secret.user@example.org, sđt 0912345678');
  assert.equal(turn3.orchestration.cachedResponse,false);
  assert.equal(geminiHttpCalls,4);
  assert.equal(turn3.result.items[0].card.priceFrom,720000);

  const metrics=service.usageMetrics();
  assert.equal(metrics.turns,3);
  assert.equal(metrics.modelCalls,4);
  assert.equal(metrics.toolCalls,2);
  assert.equal(metrics.inputTokens,4*95);
  assert.equal(metrics.outputTokens,4*30);
  assert.equal(metrics.totalTokens,4*125);
  assert.equal(metrics.responseCacheHits,1);
  assert.ok(metrics.retrievalCacheHits>=1);
  assert.equal(metrics.byMode.ADVICE,3);
  assert.equal(metrics.toolCounts.catalog_hotels,2);
  assert.ok(metrics.avgResponseMs>=0);

  const serializedMetrics=JSON.stringify(metrics);
  for(const forbidden of ['secret.user@example.org','0912345678','Nguyen Bi Mat',sensitiveUser.id,'Vũng Tàu','synthetic-key']){
   assert.equal(serializedMetrics.includes(forbidden),false,`Leak detected: ${forbidden}`);
  }
 }finally{
  service.dispose();
  for(const k of keys){if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k];}
 }
});
