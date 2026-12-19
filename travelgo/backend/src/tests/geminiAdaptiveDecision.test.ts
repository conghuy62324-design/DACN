import assert from 'node:assert/strict';
import {test} from 'node:test';
import {verifyGeminiAdaptiveDecision} from '../agent/geminiAdaptiveDecision.js';
import type {PlannerInput,GeneratedItinerary} from '../services/tourPlannerService.js';
import type {ShownListingMemory} from '../agent/sessionWorkingMemory.js';

const input={departureCity:'Hà Nội',destinationCity:'Đà Lạt',startDate:'2030-06-01',
  endDate:'2030-06-03',adults:2,children:0,totalBudget:7000000,transportation:'car',
  preferences:[],pacing:'balanced'} as PlannerInput;
const hotel='11111111-1111-4111-8111-111111111111';
const shown=[{id:hotel,name:'Khách sạn A',category:'hotel'}] as ShownListingMemory[];
const plan={days:[{activities:[]}]} as GeneratedItinerary;
const decision=(intent:string,changes:any[])=>({kind:'adaptive_plan_decision',intent,changes});

test('Gemini proposal can combine verified budget and duration edits',()=>{
  const message='Giảm ngân sách xuống còn 4 triệu và thêm 1 ngày';
  const result=verifyGeminiAdaptiveDecision(decision('EDIT',[
    {field:'totalBudget',value:'4000000',quote:'Giảm ngân sách xuống còn 4 triệu'},
    {field:'durationDays',value:'4',quote:'thêm 1 ngày'},
  ]),message,input,plan,shown);
  assert.equal(result.edit?.patch.totalBudget,4000000);
  assert.equal(result.edit?.patch.endDate,'2030-06-04');
});

test('Gemini cannot turn a hypothetical or invented value into a trip mutation',()=>{
  const message='Nếu giảm ngân sách xuống còn 4 triệu thì sao?';
  assert.throws(()=>verifyGeminiAdaptiveDecision(decision('EDIT',[
    {field:'totalBudget',value:'4000000',quote:'giảm ngân sách xuống còn 4 triệu'},
  ]),message,input,plan,shown));
  const hypothetical=verifyGeminiAdaptiveDecision(decision('HYPOTHETICAL',[
    {field:'totalBudget',value:'4000000',quote:'giảm ngân sách xuống còn 4 triệu'},
  ]),message,input,plan,shown);
  assert.equal(hypothetical.intent,'HYPOTHETICAL');
  assert.throws(()=>verifyGeminiAdaptiveDecision(decision('EDIT',[
    {field:'totalBudget',value:'5000000',quote:'giảm ngân sách xuống còn 4 triệu'},
  ]),'giảm ngân sách xuống còn 4 triệu',input,plan,shown));
});

test('catalog IDs derive only from visible ordinal and matching category',()=>{
  const message='đổi sang ks số 1';
  const result=verifyGeminiAdaptiveDecision(decision('EDIT',[
    {field:'hotel',value:'1',quote:message},
  ]),message,input,plan,shown);
  assert.equal(result.edit?.replacementHotelId,hotel);
  assert.throws(()=>verifyGeminiAdaptiveDecision(decision('EDIT',[
    {field:'hotel',value:'2',quote:message},
  ]),message,input,plan,shown));
});
