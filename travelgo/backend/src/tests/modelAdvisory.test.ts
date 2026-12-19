import assert from 'node:assert/strict';
import {test} from 'node:test';
import {MODEL_ADVISORY_SCHEMA,renderModelAdvisory} from '../agent/modelAdvisory.js';
import {serializeCoreRequest} from '../agent/coreProvider.js';

const facts={'option.0':'Khách sạn SYNTHETIC ở Đà Lạt.','details.0':'Dữ liệu TravelGo ghi nhận tiện nghi sân vườn.'};
const offered={...facts};
const proposal={kind:'advisory',factIds:['option.0'],advice:[{text:'Mình nghiêng về lựa chọn này để bạn xem thêm trước khi quyết định.',evidenceId:'option.0'}],nextQuestion:'Bạn muốn ưu tiên tiện nghi hay vị trí?'};

test('model prose is retained with server-rendered factual bundle and evidence reference',()=>{
 const result=renderModelAdvisory(proposal,offered,facts);
 assert.match(result.text,/Mình nghiêng về lựa chọn này/);
 assert.match(result.text,/Khách sạn SYNTHETIC/);
 assert.deepEqual(result.evidenceRefs,['option.0']);
});

test('unknown evidence, invented numbers and links fail closed',()=>{
 for(const raw of [
  {...proposal,factIds:['option.9']},
  {...proposal,advice:[{text:'Mình chọn nơi này vì giá chỉ 500000 VND.',evidenceId:'option.0'}]},
  {...proposal,advice:[{text:'Hãy xem https://example.com để kiểm tra lựa chọn này.',evidenceId:'option.0'}]},
  {...proposal,advice:[{text:'Mình chọn nơi này để bạn xem thêm.',evidenceId:'option.9'}]},
  {...proposal,advice:[{text:'Mình đã đặt phòng cho bạn rồi nhé.',evidenceId:'option.0'}]},
  {...proposal,nextQuestion:'Bạn muốn đặt ngay tại https://example.com?'}
 ])assert.throws(()=>renderModelAdvisory(raw,offered,facts));
});

test('model prose cannot enter through the old fact-ID-only response contract',()=>{
 assert.throws(()=>renderModelAdvisory({kind:'grounded',factIds:['option.0'],lead:'suggestion'},offered,facts));
});

test('unsupported qualitative review and comparison claims fail closed',()=>{
 for(const text of ['Nơi này rất yên tĩnh nên bạn cứ chọn nhé.','Khách sạn này sạch sẽ hơn mọi lựa chọn khác.','Nơi này ít đông khách và phù hợp nghỉ ngơi.','Đây là khách sạn rẻ nhất và tốt nhất.'])
  assert.throws(()=>renderModelAdvisory({...proposal,advice:[{text,evidenceId:'option.0'}]},offered,facts));
 const grounded={'reviews.0':'Mẫu review ghi nhận yên tĩnh nhưng còn ít đánh giá.'};
 assert.doesNotThrow(()=>renderModelAdvisory({...proposal,factIds:['reviews.0'],advice:[{text:'Một số đánh giá nhắc đến sự yên tĩnh, nhưng mẫu còn ít.',evidenceId:'reviews.0'}]},grounded,grounded));
});

test('Ollama serializer preserves the advisory schema and pinned model',()=>{
 const body=JSON.parse(serializeCoreRequest({system:'Synthetic test',messages:[{role:'user',content:'Synthetic input'}],tools:[],responseSchema:MODEL_ADVISORY_SCHEMA}));
 assert.deepEqual(body.format,MODEL_ADVISORY_SCHEMA);
 assert.equal(typeof body.model,'string');
 assert.equal(body.stream,false);
});
