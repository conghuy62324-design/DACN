import {HttpError} from '../utils/httpError.js';
import {assertStructuredOutput} from './structuredOutput.js';
import {renderGrounded} from './naturalGrounding.js';
import {normalizeVietnamese} from './vietnameseNormalizer.js';

/** Optional one-call synthesis over server-fetched evidence; it grants no tool or mutation authority. */
export const MODEL_ADVISORY_SCHEMA={
 type:'object',additionalProperties:false,required:['kind','factIds','advice','nextQuestion'],
 properties:{kind:{const:'advisory'},factIds:{type:'array',minItems:1,maxItems:3,uniqueItems:true,items:{type:'string'}},
  advice:{type:'array',minItems:1,maxItems:3,items:{type:'object',additionalProperties:false,required:['text','evidenceId'],properties:{text:{type:'string',minLength:12,maxLength:220},evidenceId:{type:'string'}}}},
  nextQuestion:{type:['string','null'],maxLength:160}}
} as const;

const unsafe=(value:string)=>/[\d<>]|https?:\/\/|www\.|(?:VND|VNĐ|USD|₫|\$)/iu.test(value)||/[\u0000-\u001f]/u.test(value)||
 /(?:đã|vừa)\s+(?:đặt|hủy|lưu|thanh toán|hoàn tiền|xác nhận còn phòng)|(?:chắc chắn|cam kết|đảm bảo|an toàn tuyệt đối)/iu.test(value);
const qualitativeSupported=(advice:string,fact:string)=>{
 const a=normalizeVietnamese(advice).normalized,f=normalizeVietnamese(fact).normalized;
 if(/\b(?:tot nhat|re nhat|an toan nhat|hoan toan vang|luon luon)\b/.test(a))return false;
 const claims=[[/\b(?:yen tinh|khong on ao|it on)\b/,/\b(?:yen tinh|it on|khong on ao)\b/],
  [/\b(?:sach se|ve sinh tot)\b/,/\b(?:sach se|ve sinh)\b/],
  [/\b(?:it dong|vang khach|khong dong)\b/,/\b(?:it dong|vang khach|khong dong)\b/],
  [/\b(?:re hon|tiet kiem hon|chi phi thap hon)\b/,/\b(?:re hon|thap hon|chenh lech|du toan)\b/]] as const;
 return claims.every(([claim,source])=>!claim.test(a)||source.test(f));
};

export function renderModelAdvisory(raw:unknown,offered:Record<string,unknown>,facts:Record<string,string>){
 try{assertStructuredOutput(MODEL_ADVISORY_SCHEMA,raw);}catch{throw new HttpError(502,'Diễn giải AI chưa đúng hợp đồng dữ liệu.','AGENT_UNGROUNDED_RESPONSE');}
 const value=raw as {kind:'advisory';factIds:string[];advice:{text:string;evidenceId:string}[];nextQuestion:string|null};
 if(value.factIds.some(id=>!Object.hasOwn(offered,id)||!Object.hasOwn(facts,id)))throw new HttpError(502,'Dẫn chứng AI không có trong dữ liệu đã xác minh.','AGENT_UNGROUNDED_RESPONSE');
 if(value.advice.some(item=>!value.factIds.includes(item.evidenceId)||unsafe(item.text)||item.text.trim()!==item.text||!qualitativeSupported(item.text,facts[item.evidenceId]))||value.nextQuestion&&(unsafe(value.nextQuestion)||value.nextQuestion.trim()!==value.nextQuestion))
  throw new HttpError(502,'Diễn giải AI chứa khẳng định hoặc dẫn chứng chưa kiểm chứng.','AGENT_UNGROUNDED_RESPONSE');
 const localDev = process.env.NODE_ENV === 'development' && !process.env.TRAVELGO_DEPLOYMENT_MODE;
 if (localDev) {
  const adviceText = value.advice.map(item => item.text).join(' ');
  const knowledgeFacts = value.factIds
   .filter(id => id.startsWith('knowledge.') || id.startsWith('discovery.'))
   .map(id => facts[id])
   .filter(Boolean);
  const parts = [adviceText, ...knowledgeFacts, value.nextQuestion || ''].filter(Boolean);
  return { text: parts.join('\n\n'), factIds: value.factIds, evidenceRefs: value.advice.map(item => item.evidenceId) };
 }
 const optionScoped=/^(?:option|price|unknownPrice|reason|details|source|reviews|reviewSummary|reviewEvidence|demo)\.(\d+)$/;
 const standalone=value.factIds.some(id=>{const match=optionScoped.exec(id);return match&&!Object.hasOwn(facts,'option.'+match[1]);});
 const grounded=standalone?'Mình tóm tắt thông tin từ công cụ TravelGo. '+value.factIds.map(id=>facts[id]).join('\n\n'):
  renderGrounded({kind:'grounded',lead:'summary',factIds:value.factIds},facts);
 return{text:value.advice.map(item=>item.text).join(' ')+ '\n\n'+grounded+(value.nextQuestion?'\n\n'+value.nextQuestion:''),factIds:value.factIds,evidenceRefs:value.advice.map(item=>item.evidenceId)};
}
