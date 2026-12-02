import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomUUID} from 'node:crypto';
import {AgentCoreService,CORE_CONSENT} from '../services/agentCoreService.js';
import {RegisteredCatalogService} from '../services/registeredCatalogService.js';
import {AgentLimits} from '../agent/limits.js';
import {LocalVerifiedHistoryStore} from '../agent/verifiedHistory.js';
import {NATURAL_CHAT_V3} from '../agent/vietnameseConversation.js';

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

test('Agent Core planner tool uses verified fields and does not write a Trip',()=>withStage(async()=>{
 let plannerCalls=0,modelCalls=0;
 const itinerary:any={daysCount:2,nightsCount:1,days:[{date:'2036-04-22',dayNumber:1,activities:[],dayEstimatedCostVND:0,lodgingEstimatedCostVND:0},{date:'2036-04-23',dayNumber:2,activities:[],dayEstimatedCostVND:0,lodgingEstimatedCostVND:0}],totalEstimatedCostVND:1200000,totalBudgetUserVND:6400000,overBudgetVND:0,selectedPlaceIds:[],costBasis:'GROUP_VND_V1'};
 const service=new AgentCoreService({catalog:new RegisteredCatalogService(async()=>[]),planner:async(input:any)=>{plannerCalls++;assert.equal(input.destinationCity,'Đà Nẵng');assert.equal(input.totalBudget,6400000);return itinerary;},
  limits:new AgentLimits(100,1),store:new LocalVerifiedHistoryStore(),provider:{configured:true,generate:async(req:any)=>{modelCalls++;return req.responseSchema?.properties?.kind?.const==='travel_plan'?planning(['plan_itinerary']):{kind:'advisory',factIds:['planner.0'],advice:[{text:'Bạn có thể dùng bản dự tính này để cân nhắc lịch trình.',evidenceId:'planner.0'}],nextQuestion:null};}} as any});
 try{const result:any=await service.chat(user,{message:'Lập lịch trình; Nơi xuất phát: Huế; Điểm đến: Đà Nẵng; Ngày bắt đầu: 2036-04-22; Ngày kết thúc: 2036-04-23; Số người lớn: 2; Ngân sách cả nhóm: 6400000 VND; Phương tiện: ô tô',intentVersion:NATURAL_CHAT_V3,consentVersion:CORE_CONSENT,conversation:{action:'start',requestId:randomUUID(),consentVersion:CORE_CONSENT}});
  assert.equal(plannerCalls,1);assert.equal(modelCalls,2);assert.equal(result.orchestration.toolCalls,1);assert.equal(result.result.type,'bounded_tool_cards');assert.equal(result.result.items[0].tool,'plan_itinerary');assert.equal(result.result.items[0].card.saved,false);assert.match(result.reply,/chưa lưu Trip/);
 }finally{service.dispose();}
}));
