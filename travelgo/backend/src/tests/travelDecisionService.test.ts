import assert from 'node:assert/strict';
import {test} from 'node:test';
import {compareTravelOptions,itineraryDecisionSignals,rankTravelListings} from '../services/travelDecisionService.js';
import {TourPlannerService,type PlannerInput} from '../services/tourPlannerService.js';

const id=(n:number)=>'76000000-0000-4000-8000-'+String(n).padStart(12,'0');
const base={status:'APPROVED',businessId:null,city:'Đà Lạt',province:'Lâm Đồng',
  summary:'Điểm trong catalog',description:'Điểm trong catalog',rating:4.2,reviewCount:12,
  amenities:[],heroImage:'',catalogPriceAvailable:true};
const catalog:any[]=[
  ...Array.from({length:6},(_,i)=>({...base,id:id(i+1),name:'Điểm tham quan '+(i+1),
    category:'attraction',priceFrom:50000,latitude:11.94+i*.005,longitude:108.43,
    duration:'90 phút',highlights:['thiên nhiên'],openingHours:{daily:'08:00-21:00'}})),
  {...base,id:id(20),name:'Nhà hàng A',category:'restaurant',priceFrom:100000,latitude:11.94,longitude:108.44},
  {...base,id:id(30),name:'Khách sạn giá thấp',category:'hotel',priceFrom:350000,latitude:11.94,longitude:108.44},
  {...base,id:id(31),name:'Khách sạn giá cao',category:'hotel',priceFrom:850000,latitude:11.945,longitude:108.445},
  {...base,id:id(40),name:'Không công bố',status:'DRAFT',category:'hotel',priceFrom:100000},
  {...base,id:id(41),name:'Khác tỉnh',city:'Nha Trang',province:'Khánh Hòa',category:'hotel',priceFrom:100000},
];
const input:PlannerInput={departureCity:'Hà Nội',destinationCity:'Đà Lạt',startDate:'2030-06-01',
  endDate:'2030-06-03',adults:2,children:0,totalBudget:4000000,transportation:'car',
  preferences:['thien-nhien'],pacing:'balanced',planningVersion:'TIME_AWARE_V2'};

test('three travel alternatives preserve group budget and use eligible catalog only',async()=>{
  const before=JSON.stringify(input),received:any[]=[];
  const options=await compareTravelOptions(input,catalog,async(next,settings)=>{
    received.push({budget:next.totalBudget,hotelIds:next.mandatoryPlaceIds,hints:settings.hybridCandidateIds});
    return TourPlannerService.generatePersonalizedItinerary(next,settings);
  },[id(1),id(40),id(99)]);
  assert.deepEqual(options.map(option=>option.rank),[1,2,3]);
  assert.deepEqual(new Set(options.map(option=>option.mode)),new Set(['ECONOMY','BALANCED','EXPERIENCE']));
  assert.ok(options.every(option=>option.budgetVnd===4000000&&option.estimatedVnd>=0));
  assert.ok(options.every(option=>option.overBudgetVnd===Math.max(0,option.estimatedVnd-4000000)));
  assert.ok(options.every(option=>option.hotel?.id!==id(40)&&option.hotel?.id!==id(41)));
  assert.equal(options.find(option=>option.mode==='ECONOMY')?.hotel?.id,id(30));
  assert.ok(received.every(call=>call.budget===4000000&&JSON.stringify(call.hints)==='["'+id(1)+'"]'));
  assert.equal(JSON.stringify(input),before);
});

test('a customer-pinned hotel remains pinned in every comparison mode',async()=>{
  const options=await compareTravelOptions({...input,mandatoryPlaceIds:[id(31)]},catalog,
    (next,settings)=>TourPlannerService.generatePersonalizedItinerary(next,settings));
  assert.ok(options.every(option=>option.hotel?.id===id(31)));
});

test('listing comparison ranks one category in the selected destination with review limits',()=>{
  const ranks=rankTravelListings(catalog.filter(place=>place.category==='hotel'),
    {destinationCity:'Đà Lạt',preferences:['nghi-duong'],focus:'QUALITY'});
  assert.equal(ranks.size,2);
  assert.ok(ranks.has(id(30))&&ranks.has(id(31)));
  assert.ok(!ranks.has(id(40))&&!ranks.has(id(41)));
  assert.deepEqual(new Set([...ranks.values()].map(value=>value.rank)),new Set([1,2]));
  assert.ok([...ranks.values()].every(value=>value.limitations.some(text=>text.includes('đơn vị giá'))));
  const priceRank=rankTravelListings(catalog.filter(place=>place.category==='hotel'),
    {destinationCity:'Đà Lạt',preferences:[],focus:'PRICE'});
  assert.equal(priceRank.get(id(30))?.rank,1);
  assert.equal(rankTravelListings([catalog.find(p=>p.id===id(30)),catalog.find(p=>p.id===id(20))],
    {destinationCity:'Đà Lạt',preferences:[]}).size,0);
});

test('Planner diagnostics report budget, schedule, route and missing price without changing input',()=>{
  const plan={overBudgetVND:250000,totalBudgetUserVND:4000000,daysCount:2,
    costAssumptions:['Giả định planner: thiếu giá catalog'],constraintViolations:['Giờ mở cửa'],
    planning:{feasibility:'PARTIALLY_FEASIBLE',route:{afterKm:200}}} as any;
  const signals=itineraryDecisionSignals(plan);
  assert.deepEqual(signals.map(signal=>signal.code),[
    'OVER_BUDGET','SCHEDULE_CONFLICT','LONG_AERIAL_ROUTE','PRICE_DATA_GAP']);
  assert.match(signals[0].detail,/250\.000/);
  assert.equal(plan.totalBudgetUserVND,4000000);
});
