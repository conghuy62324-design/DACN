import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readAdaptivePlanEdit} from '../agent/adaptivePlanEdit.js';
import type {PlannerInput,GeneratedItinerary} from '../services/tourPlannerService.js';
import type {ShownListingMemory} from '../agent/sessionWorkingMemory.js';

const input={departureCity:'Hồ Chí Minh',destinationCity:'Vũng Tàu',startDate:'2030-06-01',
  endDate:'2030-06-03',adults:2,children:0,totalBudget:5000000,transportation:'car',
  preferences:[],pacing:'balanced'} as PlannerInput;
const place='11111111-1111-4111-8111-111111111111';
const hotel='22222222-2222-4222-8222-222222222222';
const plan={days:[{activities:[{category:'sightseeing',placeId:place}]}]} as GeneratedItinerary;
const shown=[{id:hotel,name:'Biển Xanh',category:'hotel'}] as ShownListingMemory[];

test('budget and duration edits retain every other confirmed input field',()=>{
  const budget=readAdaptivePlanEdit('giảm ngân sách xuống còn 4 triệu',input,plan,shown);
  assert.equal(budget?.patch.totalBudget,4000000);
  assert.equal(budget?.patch.endDate,undefined);
  const duration=readAdaptivePlanEdit('thêm 2 ngày vào chuyến đi',input,plan,shown);
  assert.equal(duration?.patch.endDate,'2030-06-05');
  assert.deepEqual({...input,...duration?.patch}.totalBudget,5000000);
});

test('catalog and plan references resolve only to shown or scheduled IDs',()=>{
  assert.equal(readAdaptivePlanEdit('đổi sang khách sạn số 1',input,plan,shown)?.replacementHotelId,hotel);
  assert.equal(readAdaptivePlanEdit('bỏ điểm tham quan số 1',input,plan,shown)?.removePlaceId,place);
  assert.match(readAdaptivePlanEdit('đổi sang khách sạn số 2',input,plan,shown)?.question||'',/chưa nằm/);
  assert.equal(readAdaptivePlanEdit('nếu đổi sang khách sạn số 1 thì sao',input,plan,shown),undefined);
  assert.equal(readAdaptivePlanEdit('thêm điểm tham quan số 1',input,plan,
    [{id:place,name:'Điểm A',category:'attraction'}] as ShownListingMemory[])?.addPlaceId,place);
});

test('explicit dates and party edits preserve unrelated trip conditions',()=>{
  const end=readAdaptivePlanEdit('đổi ngày về sang 04/06/2030',input,plan,shown);
  assert.equal(end?.patch.endDate,'2030-06-04');
  assert.equal(end?.patch.startDate,undefined);
  const start=readAdaptivePlanEdit('đổi ngày khởi hành sang 05/06/2030',input,plan,shown);
  assert.equal(start?.patch.startDate,'2030-06-05');
  assert.equal(start?.patch.endDate,'2030-06-07');
  const party=readAdaptivePlanEdit('đổi thành 3 người',input,plan,shown);
  assert.equal(party?.patch.adults,3);
  assert.equal(party?.patch.totalBudget,undefined);
  const interest=readAdaptivePlanEdit('tôi thích thiên nhiên cho chuyến này',input,plan,shown);
  assert.deepEqual(interest?.patch.preferences,['thien-nhien']);
  const replacement=readAdaptivePlanEdit('đổi sở thích sang ẩm thực',
    {...input,preferences:['thien-nhien']},plan,shown);
  assert.deepEqual(replacement?.patch.preferences,['am-thuc']);
});
