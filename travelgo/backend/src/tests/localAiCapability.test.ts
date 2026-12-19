import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readVietnameseConversation} from '../agent/vietnameseConversation.js';
import {moneyMentions,normalizeVietnamese} from '../agent/vietnameseNormalizer.js';
import {understandConsultation,consultantMemory,attributeAnswer} from '../agent/travelConsultant.js';

const now=Date.parse('2026-11-29T03:00:00Z');
const read=(message:string,values:Record<string,any>={},optional:Record<string,any>={},state:any={})=>readVietnameseConversation(message,values,optional,state,now);

test('generic party total is not adults; child count is retained for a targeted follow-up',()=>{
 for(const message of ['4 khách, 2 bé','4 người, 2 trẻ em','nhóm 4 người, có 2 bé']){
  const first=read(message);
  assert.equal(first.interpretation.canonical.includes('Số người lớn:'),false,message);
  assert.match(first.interpretation.canonical,/Số trẻ em: 2/);
  assert.equal(first.state.totalParty,4);
  assert.match(first.question||'',/bao nhiêu người lớn/);
  const second=read('2 người lớn',{}, {children:2},first.state);
  assert.match(second.interpretation.canonical,/Số người lớn: 2/);
  assert.equal(second.state.totalParty,undefined);
 }
});

test('nightly money before or after amount never becomes trip budget',()=>{
 for(const message of ['mỗi đêm dưới 900k','900k một đêm','khách sạn tối đa 800k mỗi đêm']){
  const mentions=moneyMentions(normalizeVietnamese(message).normalized);
  assert.equal(mentions[0]?.scope,'unknown',message);
  const result=read(message);
  assert.equal(result.interpretation.canonical.includes('Ngân sách cả nhóm:'),false,message);
  assert.match(result.question||'',/mỗi đêm/);
 }
 assert.equal(read('ngân sách cả nhóm 5 triệu').interpretation.canonical.includes('Ngân sách cả nhóm: 5000000'),true);
});

test('service area without a preposition becomes a filter, not a confirmed trip destination',()=>{
 for(const [message,operation,id] of [
  ['kiếm khách sạn Đà Lạt','search_registered_hotels','destination:da-lat'],
  ['tìm khách sạn Hà Nội','search_registered_hotels','destination:ha-noi'],
  ['kiếm nhà hàng Hội An','search_registered_restaurants','destination:hoi-an']
 ] as const){const result=read(message);assert.equal(result.interpretation.operation,operation);assert.equal(result.interpretation.filters?.locationId,id);assert.equal(result.interpretation.canonical.includes('Điểm đến:'),false);}
});

test('review request asks for a verified listing referent and does not invent insight',()=>{
 for(const message of ['cho mình xem đánh giá nơi này','khách sạn đó có nhận xét gì','review chỗ này thế nào']){
  const advice=understandConsultation(message,consultantMemory());
  assert.equal(advice.reference?.kind,'details',message);
  assert.equal(advice.attribute,'reviews');
 }
 const answer=attributeAnswer({reviewCount:2},'reviews');
 assert.match(answer||'',/2 đánh giá/);
 assert.match(answer||'',/chưa bật/);
 assert.doesNotMatch(answer||'',/chắc chắn tốt/);
});
