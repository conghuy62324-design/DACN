import assert from 'node:assert/strict';
import {test} from 'node:test';
import {geographicEvidence,currentGeographicRoles} from '../agent/geographicEvidence.js';
import {readVietnameseConversation,naturalQuestion} from '../agent/vietnameseConversation.js';

const now=Date.parse('2026-11-29T03:00:00Z');

test('exact alias and role cue outrank a fuzzy span that consumes the cue',()=>{
  for(const sentence of ['đi vt, 30/11 từ hcm','đi vũng tàu và xuất phát từ hcm','từ Sài Gòn xuống Vũng Tàu']){
    const roles=currentGeographicRoles(sentence);
    assert.equal(roles.patch.departureCity,'Thành phố Hồ Chí Minh');
    assert.equal(roles.patch.destinationCity,'Vũng Tàu');
    assert.equal(geographicEvidence(sentence).candidates.some(c=>c.name==='Thành phố Hồ Chí Minh'&&c.role==='destinationCity'),false);
  }
});

test('owner four-turn synthetic conversation retains origin, destination, date and party',()=>{
  const previous=process.env.PERSONALIZED_DECISION_ENABLED;
  process.env.PERSONALIZED_DECISION_ENABLED='false';
  try{
    const one=readVietnameseConversation('hello',{}, {}, {},now);
    assert.match(one.social||'',/Chào/);
    const two=readVietnameseConversation('đi vt, 30/11 từ hcm',{}, {},one.state,now);
    assert.match(two.interpretation.canonical,/Nơi xuất phát: Thành phố Hồ Chí Minh/);
    assert.match(two.interpretation.canonical,/Điểm đến: Vũng Tàu/);
    assert.match(two.interpretation.canonical,/Ngày bắt đầu: 2026-11-30/);
    const values={departureCity:'Thành phố Hồ Chí Minh',destinationCity:'Vũng Tàu',startDate:'2026-11-30'};
    assert.match(naturalQuestion(two.state,values,{},now)||'',/bao nhiêu người lớn/);
    const three=readVietnameseConversation('đi vũng tàu và xuất phát từ hcm',values,{},two.state,now);
    assert.equal(three.interpretation.error,undefined);
    assert.match(naturalQuestion(three.state,values,{},now)||'',/bao nhiêu người lớn/);
    const four=readVietnameseConversation('2',values,{},three.state,now);
    assert.match(four.interpretation.canonical,/Số người lớn: 2/);
  }finally{if(previous===undefined)delete process.env.PERSONALIZED_DECISION_ENABLED;else process.env.PERSONALIZED_DECISION_ENABLED=previous;}
});
