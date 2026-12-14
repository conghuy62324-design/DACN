import assert from 'node:assert/strict';
import {parseBoundedToolCards} from '../src/utils/boundedToolCards.ts';

const hotelId='22222222-2222-4222-8222-222222222222';
const preview={type:'ITINERARY_PREVIEW',source:'TourPlannerService',saved:false,
  days:[{date:'2030-06-01',dayNumber:1,dayCostVnd:700000,lodgingVnd:500000,
    activities:[{title:'Tham quan vườn hoa',costVnd:50000,reason:'Phù hợp sở thích thiên nhiên'}]}],
  cost:{estimatedVnd:700000,budgetVnd:1000000,overBudgetVnd:0,
    lodgingVnd:500000,foodVnd:150000,sightseeingVnd:50000},
  hotel:{id:hotelId,name:'Khách sạn A',priceFrom:500000},routeKm:5.2,
  feasibility:'FEASIBLE_UNDER_ASSUMPTIONS',signals:[{code:'PRICE_DATA_GAP',
    detail:'Một số giá cần xác nhận.',suggestion:'Kiểm tra với dịch vụ.'}]};
const parsed=parseBoundedToolCards({type:'bounded_tool_cards',items:[
  {tool:'plan_itinerary',card:preview},
  {tool:'replan_itinerary',card:{...preview,type:'ITINERARY_REPLAN_PREVIEW',
    changedDay:1,unchangedDays:[],estimatedVnd:700000}},
]});
assert.equal(parsed.items[0].tool,'plan_itinerary');
assert.equal((parsed.items[0].card as any).cost.lodgingVnd,500000);
assert.equal((parsed.items[0].card as any).days[0].activities[0].reason,'Phù hợp sở thích thiên nhiên');
assert.equal((parsed.items[0].card as any).signals[0].code,'PRICE_DATA_GAP');
assert.equal((parsed.items[1].card as any).details.hotel.id,hotelId);
assert.throws(()=>parseBoundedToolCards({type:'bounded_tool_cards',items:[
  {tool:'plan_itinerary',card:{...preview,cost:{...preview.cost,estimatedVnd:-1}}},
]}));
console.log('ADAPTIVE_ITINERARY_CARD_PASS');
