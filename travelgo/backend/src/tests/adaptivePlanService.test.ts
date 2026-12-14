import assert from 'node:assert/strict';
import {test} from 'node:test';
import {TourPlannerService,type PlannerInput,type GeneratedItinerary} from '../services/tourPlannerService.js';
import {recalculateAdaptivePlan,adaptivePlanAdvice} from '../services/adaptivePlanService.js';

const id=(n:number)=>'73000000-0000-4000-8000-'+String(n).padStart(12,'0');
const base={status:'APPROVED',businessId:null,city:'Đà Lạt',province:'Lâm Đồng',
  summary:'Nơi tham quan',description:'Nơi tham quan',rating:4.2,reviewCount:12,
  amenities:[],heroImage:'',catalogPriceAvailable:true};
const catalog:any[]=[
  ...Array.from({length:7},(_,i)=>({...base,id:id(i+1),name:'Điểm tham quan '+(i+1),
    category:'attraction',priceFrom:50000,latitude:11.94+i*.005,longitude:108.43,
    duration:'90 phút',highlights:['thiên nhiên'],openingHours:{daily:'08:00-21:00'}})),
  {...base,id:id(20),name:'Nhà hàng A',category:'restaurant',priceFrom:100000,latitude:11.94,longitude:108.44},
  {...base,id:id(30),name:'Khách sạn A',category:'hotel',priceFrom:600000,latitude:11.94,longitude:108.44},
];
const input:PlannerInput={departureCity:'Hà Nội',destinationCity:'Đà Lạt',startDate:'2030-06-01',
  endDate:'2030-06-03',adults:2,children:0,totalBudget:7000000,transportation:'car',
  preferences:[],pacing:'balanced',planningVersion:'TIME_AWARE_V2'};

test('actual Planner recomputes budget while preserving dates, party and destination',async()=>{
  const baseline=await TourPlannerService.generatePersonalizedItinerary(input,{catalog});
  const before=JSON.stringify(input);
  const result=await recalculateAdaptivePlan(input,baseline,{patch:{totalBudget:300000}},catalog,
    (next,options)=>TourPlannerService.generatePersonalizedItinerary(next,options));
  assert.equal(result.input.totalBudget,300000);
  assert.equal(result.input.endDate,input.endDate);
  assert.equal(result.input.adults,input.adults);
  assert.equal(result.plan.totalBudgetUserVND,300000);
  assert.equal(JSON.stringify(input),before);
  assert.match(result.advice,/vượt ngân sách|chưa khả thi/i);
});

test('unscheduled requested place is rejected instead of silently dropped',async()=>{
  const baseline=await TourPlannerService.generatePersonalizedItinerary(input,{catalog});
  const requested=id(7);
  await assert.rejects(()=>recalculateAdaptivePlan(input,baseline,{patch:{},addPlaceId:requested},catalog,
    async()=>({...baseline,selectedPlaceIds:baseline.selectedPlaceIds.filter(id=>id!==requested)} as GeneratedItinerary)),
    (error:any)=>error.code==='ADAPTIVE_PLAN_UNSATISFIED');
});

test('requested sightseeing place is included when Planner can schedule it',async()=>{
  const baseline=await TourPlannerService.generatePersonalizedItinerary(input,{catalog});
  const requested=catalog.find(place=>place.category==='attraction'&&
    !baseline.selectedPlaceIds.includes(place.id));
  assert.ok(requested);
  const result=await recalculateAdaptivePlan(input,baseline,{patch:{},addPlaceId:requested.id},catalog,
    (next,options)=>TourPlannerService.generatePersonalizedItinerary(next,options));
  assert.ok(result.plan.selectedPlaceIds.includes(requested.id));
  assert.equal(result.input.totalBudget,input.totalBudget);
});

test('budget advice is based on computed plan, not an assumed discount',async()=>{
  const baseline=await TourPlannerService.generatePersonalizedItinerary(input,{catalog});
  const changed={...baseline,overBudgetVND:250000,totalEstimatedCostVND:7250000};
  assert.match(adaptivePlanAdvice(changed),/250\.000 VND/);
  assert.match(adaptivePlanAdvice(changed),/7\.250\.000 VND/);
});

test('hybrid candidate hint is limited to eligible sightseeing catalog IDs',async()=>{
  const baseline=await TourPlannerService.generatePersonalizedItinerary(input,{catalog});
  let hinted:string[]|undefined;
  await recalculateAdaptivePlan(input,baseline,{patch:{}},catalog,
    async(_next,options)=>{hinted=options.hybridCandidateIds;return baseline;},
    {hybridCandidateIds:[id(1),id(30),id(99)]});
  assert.deepEqual(hinted,[id(1)]);
});
