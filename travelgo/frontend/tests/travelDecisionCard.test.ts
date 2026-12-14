import assert from 'node:assert/strict';
import {parseBoundedToolCards} from '../src/utils/boundedToolCards.ts';

const id='22222222-2222-4222-8222-222222222222';
const modes=['ECONOMY','BALANCED','EXPERIENCE'] as const;
const options=modes.map((mode,index)=>({mode,rank:index+1,score:80-index*10,
  estimatedVnd:2000000+index*500000,budgetVnd:3000000,overBudgetVnd:0,
  daysCount:3,sightseeingCount:2+index,routeKm:10+index,
  feasibility:'FEASIBLE_UNDER_ASSUMPTIONS',hotel:{id,name:'Khách sạn A'},
  strengths:['Dự toán trong ngân sách nhóm.'],limitations:['Giá cần xác nhận.'],assumptions:['Giá catalog tham khảo.']}));
const card={type:'ITINERARY_OPTIONS',source:'TourPlannerService',saved:false,budgetVnd:3000000,options};
const envelope=(value:unknown)=>({type:'bounded_tool_cards',items:[{tool:'compare_itineraries',card:value}]});
const parsed=parseBoundedToolCards(envelope(card));
assert.equal(parsed.items[0].tool,'compare_itineraries');
assert.equal((parsed.items[0].card as any).options.length,3);
assert.throws(()=>parseBoundedToolCards(envelope({...card,options:[
  {...options[0],overBudgetVnd:500000},...options.slice(1)]})));
assert.throws(()=>parseBoundedToolCards(envelope({...card,options:[
  {...options[0],hotel:{id:'fabricated',name:'X'}},...options.slice(1)]})));
const listing={id,name:'Khách sạn A',source:'TRAVELGO_REGISTERED_CATALOG',category:'hotel',
  city:'Đà Lạt',province:'Lâm Đồng',address:null,priceFrom:500000,
  rating:4.2,reviewCount:12,amenities:[],reasons:[],retrievalEvidence:[],isDemo:false,
  decision:{score:82,rank:1,strengths:['Có đánh giá trong catalog.'],
    limitations:['Đơn vị giá cần xác nhận.']}};
const compared=parseBoundedToolCards({type:'bounded_tool_cards',items:[{tool:'compare_listings',card:listing}]});
assert.equal((compared.items[0].card as any).decision.score,82);
assert.throws(()=>parseBoundedToolCards({type:'bounded_tool_cards',items:[
  {tool:'compare_listings',card:{...listing,decision:{...listing.decision,score:120}}}]}));
console.log('TRAVEL_DECISION_CARD_PASS');
