import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {AgentCoreService,CORE_CONSENT} from '../services/agentCoreService.js';
import {RegisteredCatalogService} from '../services/registeredCatalogService.js';
import {TourPlannerService} from '../services/tourPlannerService.js';
import {CustomerMemoryService} from '../services/customerMemoryService.js';

const id=(n:number)=>'74000000-0000-4000-8000-'+String(n).padStart(12,'0');
const base={status:'APPROVED',businessId:null,city:'Đà Lạt',province:'Lâm Đồng',
  summary:'Nơi tham quan',description:'Nơi tham quan',rating:4.2,reviewCount:12,
  amenities:[],heroImage:'',catalogPriceAvailable:true};
const catalog:any[]=[
  ...Array.from({length:6},(_,i)=>({...base,id:id(i+1),name:'Điểm '+(i+1),category:'attraction',
    priceFrom:50000,latitude:11.94+i*.005,longitude:108.43,duration:'90 phút',
    highlights:['thiên nhiên'],openingHours:{daily:'08:00-21:00'}})),
  {...base,id:id(20),name:'Nhà hàng A',category:'restaurant',priceFrom:100000,latitude:11.94,longitude:108.44},
  {...base,id:id(30),name:'Khách sạn A',category:'hotel',priceFrom:500000,latitude:11.94,longitude:108.44},
  {...base,id:id(31),name:'Khách sạn B',category:'hotel',priceFrom:600000,latitude:11.945,longitude:108.445},
];

test('Agent retains verified trip fields through budget and duration changes without model or writes',async()=>{
  const saved={...process.env},previousMemory=CustomerMemoryService.forAdvice;
  Object.assign(process.env,{INTELLIGENT_PLANNING_ENABLED:'true',CONVERSATIONAL_INTELLIGENCE_ENABLED:'true',
    PERSONALIZED_DECISION_ENABLED:'true',ADAPTIVE_LANGUAGE_ENABLED:'false',REVIEW_INSIGHTS_ENABLED:'false',
    AI_LONG_TERM_MEMORY_ENABLED:'false',TRAVEL_KNOWLEDGE_ENABLED:'false',KG_HYBRID_ENABLED:'false',
    AI_NATIVE_HOTELS_ENABLED:'false',HOTEL_DOMAIN_ENABLED:'false'});
  CustomerMemoryService.forAdvice=async()=>[];
  let calls=0;
  const service=new AgentCoreService({
    catalog:new RegisteredCatalogService(async()=>structuredClone(catalog),new Set(catalog.map(p=>p.id))),
    knowledge:{approved:async()=>[]} as any,
    provider:{configured:false,generate:async()=>{throw Error('MODEL_FORBIDDEN');}} as any,
    limits:{consume:()=>{},providerCall:()=>{throw Error('MODEL_FORBIDDEN');}} as any,
    planner:async(...args)=>{calls++;return TourPlannerService.generatePersonalizedItinerary(...args);},
    writeGuard:async()=>{throw Error('WRITE_FORBIDDEN');},
  });
  const user={id:id(90),roles:['CUSTOMER']} as any;
  let previous:any;
  const chat=async(message:string)=>{
    const response:any=await service.chat(user,{message,intentVersion:'NATURAL_CHAT_V3',
      consentVersion:CORE_CONSENT,conversation:previous?{
        action:'continue',id:previous.conversation.id,revision:previous.conversation.revision,
        requestId:randomUUID(),consentVersion:CORE_CONSENT,
      }:{action:'start',requestId:randomUUID(),consentVersion:CORE_CONSENT}});
    previous=response;return response;
  };
  try{
    const first=await chat('Lập lịch trình từ Hà Nội đến Đà Lạt, đi01/06/2030-03/06/2030 bằng xe máy, 2 người lớn, ngân sách cả nhóm 7tr');
    assert.equal(first.result?.type,'itinerary');
    assert.equal(first.result.itinerary.daysCount,3);
    const budget=await chat('giảm ngân sách xuống còn 4 triệu');
    assert.equal(budget.result?.type,'itinerary');
    assert.equal(budget.result.itinerary.totalBudgetUserVND,4000000);
    assert.equal(budget.result.itinerary.startDate,first.result.itinerary.startDate);
    assert.equal(budget.result.itinerary.endDate,first.result.itinerary.endDate);
    const longer=await chat('thêm 1 ngày vào chuyến đi');
    assert.equal(longer.result?.type,'itinerary');
    assert.equal(longer.result.itinerary.daysCount,4);
    assert.equal(longer.result.itinerary.totalBudgetUserVND,4000000);
    const hotels=await chat('tìm khách sạn ở Đà Lạt');
    assert.equal(hotels.result?.type,'registered_options',JSON.stringify({status:hotels.status,reply:hotels.reply,result:hotels.result}));
    const shown=hotels.result.items.filter((item:any)=>item.category==='hotel');
    const alternate=shown.findIndex((item:any)=>item.id!==longer.result.itinerary.hotelSuggestion?.id);
    assert.ok(alternate>=0);
    const switched=await chat(`đổi sang khách sạn số ${alternate+1}`);
    assert.equal(switched.result?.type,'itinerary');
    assert.equal(switched.result.itinerary.hotelSuggestion?.id,shown[alternate].id);
    assert.equal(switched.result.itinerary.totalBudgetUserVND,4000000);
    const firstSight=switched.result.itinerary.days.flatMap((day:any)=>day.activities)
      .find((activity:any)=>activity.category==='sightseeing'&&activity.placeId)?.placeId;
    assert.ok(firstSight);
    const withoutSight=await chat('bỏ điểm tham quan số 1');
    assert.equal(withoutSight.result?.type,'itinerary');
    assert.ok(!withoutSight.result.itinerary.selectedPlaceIds.includes(firstSight));
    assert.equal(withoutSight.result.itinerary.hotelSuggestion?.id,shown[alternate].id);
    const preference=await chat('tôi thích thiên nhiên cho chuyến này');
    assert.equal(preference.result?.type,'itinerary');
    assert.equal(preference.result.itinerary.hotelSuggestion?.id,shown[alternate].id);
    assert.equal(preference.result.itinerary.totalBudgetUserVND,4000000);
    assert.equal(calls,6);
    assert.equal(preference.model.invoked,false);
  }finally{
    service.dispose();CustomerMemoryService.forAdvice=previousMemory;
    for(const key of Object.keys(process.env))if(!(key in saved))delete process.env[key];
    Object.assign(process.env,saved);
  }
});
