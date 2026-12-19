import assert from 'node:assert/strict';
import {test} from 'node:test';
import {parseBoundedToolCards} from '../src/utils/boundedToolCards.ts';

const id='00000000-0000-4000-8000-000000000001';
const card={kind:'ticket',id,title:'Vé tham quan',href:`/tickets/${id}`,location:'Vũng Tàu',summary:'Đã công bố',priceVnd:200000,rating:null,reviewCount:null,durationDays:null,updatedAt:null};
test('published travel card uses only its canonical detail link',()=>{
  const parsed=parseBoundedToolCards({type:'bounded_tool_cards',items:[{tool:'catalog_tickets',card}]});
  assert.equal(parsed.items[0].card.href,`/tickets/${id}`);
  assert.throws(()=>parseBoundedToolCards({type:'bounded_tool_cards',items:[{tool:'catalog_tickets',card:{...card,href:'https://evil.example'}}]}));
  assert.throws(()=>parseBoundedToolCards({type:'bounded_tool_cards',items:[{tool:'travel_bundle',card:{...card,priceVnd:-1}}]}));
});
