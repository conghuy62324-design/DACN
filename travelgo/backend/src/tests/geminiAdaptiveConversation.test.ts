import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {AgentCoreService,CORE_CONSENT} from '../services/agentCoreService.js';
import {RegisteredCatalogService} from '../services/registeredCatalogService.js';
import {TourPlannerService} from '../services/tourPlannerService.js';
import {CustomerMemoryService} from '../services/customerMemoryService.js';
import {TRAVEL_PLAN_SCHEMA,isTravelPlanSchema} from '../agent/boundedTravelOrchestration.js';
import {MODEL_ADVISORY_SCHEMA} from '../agent/modelAdvisory.js';

const id=(n:number)=>'75000000-0000-4000-8000-'+String(n).padStart(12,'0');
const base={status:'APPROVED',businessId:null,city:'Đà Lạt',province:'Lâm Đồng',
  summary:'Nơi tham quan',description:'Nơi tham quan',rating:4.2,reviewCount:12,
  amenities:[],heroImage:'',catalogPriceAvailable:true};
const catalog:any[]=[
  ...Array.from({length:5},(_,i)=>({...base,id:id(i+1),name:'Điểm '+(i+1),category:'attraction',
    priceFrom:50000,latitude:11.94+i*.005,longitude:108.43,duration:'90 phút',
    highlights:['thiên nhiên'],openingHours:{daily:'08:00-21:00'}})),
  {...base,id:id(20),name:'Nhà hàng A',category:'restaurant',priceFrom:100000,latitude:11.94,longitude:108.44},
  {...base,id:id(30),name:'Khách sạn A',category:'hotel',priceFrom:500000,latitude:11.94,longitude:108.44},
];
const proposal=(intent:string,value:string,quote:string)=>({kind:'adaptive_plan_decision',intent,
  changes:[{field:'totalBudget',value,quote}]});

test('Gemini structured edit recalculates one active plan; hypothetical leaves it intact',async()=>{
  const env={...process.env},previousMemory=CustomerMemoryService.forAdvice;
  Object.assign(process.env,{INTELLIGENT_PLANNING_ENABLED:'true',CONVERSATIONAL_INTELLIGENCE_ENABLED:'true',
    PERSONALIZED_DECISION_ENABLED:'true',ADAPTIVE_LANGUAGE_ENABLED:'false',REVIEW_INSIGHTS_ENABLED:'false',
    AI_LONG_TERM_MEMORY_ENABLED:'false',TRAVEL_KNOWLEDGE_ENABLED:'false',KG_HYBRID_ENABLED:'false',
    AI_NATIVE_HOTELS_ENABLED:'false',HOTEL_DOMAIN_ENABLED:'false',LLM_FIRST_ORCHESTRATION_ENABLED:'false'});
  CustomerMemoryService.forAdvice=async()=>[];
  const provider:any={kind:'gemini',configured:false,external:false,generate:async(input:any)=>{
    if(isTravelPlanSchema(input.responseSchema))return {kind:'travel_plan',mode:'tools',
      tools:[JSON.parse(input.messages[0].content).message.startsWith('so sánh')?'compare_itineraries':'plan_itinerary'],
      locationText:null,anchorText:null,anchorKind:null,
      knowledgeTopic:null,question:null,directAdvice:null};
    if(input.responseSchema===MODEL_ADVISORY_SCHEMA){const factId=Object.keys(JSON.parse(input.messages[0].content).facts)[0];
      return {kind:'advisory',factIds:[factId],
      advice:[{text:'Tôi đã đối chiếu yêu cầu với dự toán chuyến đi của bạn.',evidenceId:factId}],
      nextQuestion:null};}
    const context=JSON.parse(input.messages[0].content),message=context.message as string;
    if(message.startsWith('Giảm ngân sách'))return {kind:'adaptive_plan_decision',intent:'EDIT',changes:[
      {field:'totalBudget',value:'4000000',quote:'Giảm ngân sách xuống còn 4 triệu'},
      {field:'durationDays',value:String(Math.round((Date.parse(context.activePlan.endDate)-Date.parse(context.activePlan.startDate))/86400000)+2),quote:'thêm 1 ngày'}]};
    if(message.startsWith('Nếu'))return proposal('HYPOTHETICAL','3000000','giảm ngân sách xuống còn 3 triệu');
    if(message.startsWith('Nên'))return {kind:'adaptive_plan_decision',intent:'ADVICE',changes:[]};
    throw Error('UNEXPECTED_MODEL_INPUT');
  }};
  const service=new AgentCoreService({
    catalog:new RegisteredCatalogService(async()=>structuredClone(catalog),new Set(catalog.map(p=>p.id))),
    knowledge:{approved:async()=>[]} as any,provider,
    limits:{consume:async()=>{},providerCall:async(work:any,signal:AbortSignal)=>work(signal)} as any,
    planner:(...args)=>TourPlannerService.generatePersonalizedItinerary(...args),
    writeGuard:async()=>{throw Error('WRITE_FORBIDDEN');},
  });
  const user={id:id(90),roles:['CUSTOMER']} as any;
  let previous:any;
  const chat=async(message:string)=>{
    const result:any=await service.chat(user,{message,intentVersion:'NATURAL_CHAT_V3',
      consentVersion:CORE_CONSENT,conversation:previous?{
        action:'continue',id:previous.conversation.id,revision:previous.conversation.revision,
        requestId:randomUUID(),consentVersion:CORE_CONSENT,
      }:{action:'start',requestId:randomUUID(),consentVersion:CORE_CONSENT}});
    previous=result;return result;
  };
  try{
    const initial=await chat('Lập lịch trình từ Hà Nội đến Đà Lạt, đi 01/06/2030-03/06/2030 bằng ô tô, 2 người lớn, ngân sách cả nhóm 7tr');
    assert.equal(initial.result?.type,'itinerary');
    provider.configured=true;
    const edited=await chat('Giảm ngân sách xuống còn 4 triệu và thêm 1 ngày');
    assert.equal(edited.result?.type,'itinerary');
    assert.equal(edited.result.itinerary.totalBudgetUserVND,4000000);
    assert.equal(edited.result.itinerary.daysCount,4);
    assert.equal(edited.model.invoked,true);
    assert.match(edited.reply,/đối chiếu yêu cầu/);
    const state=(service as any).states.get(edited.conversation.id);
    assert.equal(state.planState.input.totalBudget,4000000);
    assert.equal(state.planState.plan.daysCount,4);
    assert.ok(!Object.keys(state).includes('lastPlan'));
    assert.ok(!Object.keys(state).includes('aiPreview'));
    const before=JSON.stringify(state.planState);
    const hypothetical=await chat('Nếu giảm ngân sách xuống còn 3 triệu thì sao?');
    assert.equal(hypothetical.result?.type,'itinerary');
    assert.equal(hypothetical.hypothetical?.verifiedStateChanged,false);
    assert.equal(hypothetical.result.itinerary.totalBudgetUserVND,3000000);
    assert.equal(JSON.stringify(state.planState),before);
    const advice=await chat('Nên đổi ngân sách hay giữ lịch này?');
    assert.equal(advice.status,'completed');
    assert.match(advice.reply,/đối chiếu yêu cầu/);
    assert.equal(JSON.stringify(state.planState),before);
    Object.assign(process.env,{LLM_FIRST_ORCHESTRATION_ENABLED:'true',GEMINI_CORE_ENABLED:'true',
      LLM_PROVIDER:'gemini'});
    const preview=await chat('lập lịch trình theo thông tin hiện tại');
    assert.equal(preview.result?.type,'bounded_tool_cards');
    assert.ok(preview.result.items.some((item:any)=>item.tool==='plan_itinerary'));
    assert.equal(state.planState.input.totalBudget,4000000);
    assert.ok(state.aiPreview);
    assert.equal(state.lastPlan.daysCount,state.planState.plan.daysCount);
    const editedPreview=await chat('Giảm ngân sách xuống còn 4 triệu và thêm 1 ngày');
    assert.equal(editedPreview.result?.type,'itinerary',JSON.stringify(editedPreview));
    assert.equal(editedPreview.result.itinerary.daysCount,state.planState.plan.daysCount);
    assert.equal(state.planState.input.totalBudget,4000000);
    assert.equal(state.aiPreview,undefined);
    const compared=await chat('so sánh ba phương án lịch trình');
    assert.equal(compared.result?.type,'bounded_tool_cards');
    const card=compared.result.items.find((item:any)=>item.tool==='compare_itineraries')?.card;
    assert.equal(card?.type,'ITINERARY_OPTIONS');
    assert.equal(card.options.length,3);
    assert.ok(card.options.every((option:any)=>option.budgetVnd===4000000));
    assert.equal(state.planState.input.totalBudget,4000000);
  }finally{
    service.dispose();CustomerMemoryService.forAdvice=previousMemory;
    for(const key of Object.keys(process.env))if(!(key in env))delete process.env[key];
    Object.assign(process.env,env);
  }
});
