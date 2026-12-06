/** Independent frozen offline Core holdout for integration closure. No model, DB or writes. */
import {randomUUID} from 'node:crypto';
import {AgentCoreService,CORE_CONSENT} from '../services/agentCoreService.js';
import {RegisteredCatalogService} from '../services/registeredCatalogService.js';
import {LocalVerifiedHistoryStore} from '../agent/verifiedHistory.js';
import {AgentLimits} from '../agent/limits.js';

const mode=process.env.INTEGRATION_HOLDOUT_MODE||'baseline',advanced=mode==='advanced';
process.env.CONVERSATIONAL_INTELLIGENCE_ENABLED=String(advanced||mode==='conversation');
process.env.PERSONALIZED_DECISION_ENABLED=String(advanced||mode==='decision');
process.env.INTELLIGENT_PLANNING_ENABLED=String(mode==='planning');
process.env.TRAVEL_COST_INTELLIGENCE_ENABLED=String(mode==='cost');
process.env.AI_NATIVE_HOTELS_ENABLED='false';
process.env.AGENT_CORE_LLM_ENABLED='false';
const clock=Date.parse('2026-11-29T03:00:00Z');
const rows:any[]=[
 {id:'72000000-0000-4000-8000-000000000001',name:'SYNTHETIC Pine Inn',category:'hotel',status:'APPROVED',city:'Đà Lạt',province:'Lâm Đồng',priceFrom:630000,rating:4.1,reviewCount:2,amenities:['Wi-Fi','Bãi đỗ xe'],latitude:11.94,longitude:108.44,summary:'SYNTHETIC'},
 {id:'72000000-0000-4000-8000-000000000002',name:'SYNTHETIC Lake Inn',category:'hotel',status:'APPROVED',city:'Đà Lạt',province:'Lâm Đồng',priceFrom:820000,rating:4.3,reviewCount:3,amenities:['Wi-Fi','Hồ bơi'],latitude:11.95,longitude:108.45,summary:'SYNTHETIC'},
 {id:'72000000-0000-4000-8000-000000000003',name:'SYNTHETIC Garden Kitchen',category:'restaurant',status:'APPROVED',city:'Đà Lạt',province:'Lâm Đồng',priceFrom:120000,rating:4.0,reviewCount:1,amenities:[],latitude:11.95,longitude:108.44,summary:'SYNTHETIC'},
 {id:'72000000-0000-4000-8000-000000000004',name:'SYNTHETIC Flower Park',category:'attraction',status:'APPROVED',city:'Đà Lạt',province:'Lâm Đồng',priceFrom:70000,rating:4.2,reviewCount:1,amenities:[],latitude:11.96,longitude:108.46,summary:'SYNTHETIC'}
];
const checks:{id:string;metric:string;pass:boolean;observed:string}[]=[];
const score=(id:string,metric:string,pass:boolean,observed:unknown)=>checks.push({id,metric,pass,observed:String(observed).slice(0,150)});
async function run(messages:string[],evaluate:(r:any[])=>void){
 let meta:any;const owner:any={id:randomUUID(),roles:['CUSTOMER']},svc=new AgentCoreService({now:()=>clock,store:new LocalVerifiedHistoryStore(()=>clock),limits:new AgentLimits(100,1),catalog:new RegisteredCatalogService(async()=>structuredClone(rows),new Set(rows.map(r=>r.id))),knowledge:{approved:async()=>[]} as any,provider:{configured:false,generate:async()=>{throw Error('MODEL_FORBIDDEN');}} as any}),answers:any[]=[];
 try{for(const message of messages){const response:any=await svc.chat(owner,{message,intentVersion:'NATURAL_CHAT_V3',consentVersion:CORE_CONSENT,conversation:{...(meta?{action:'continue',id:meta.id,revision:meta.revision}:{action:'start'}),requestId:randomUUID(),consentVersion:CORE_CONSENT}});meta=response.conversation;answers.push(response);}evaluate(answers);}finally{svc.dispose();}
}
async function main(){
 await run(['Tìm chỗ ở Đà Lạt','Cái thứ hai có hồ bơi chứ?'],r=>{const expected=r[0].result?.items?.[1];score('I01','intent',r[0].tool==='search_registered_hotels',r[0].tool);score('I01','referent',!!expected&&r[1].result?.listing?.id===expected.id,`${expected?.id}/${r[1].result?.listing?.id}`);score('I01','grounding',!!expected&&r[1].result?.listing?.id===expected.id&&JSON.stringify(r[1].result?.listing?.amenities)===JSON.stringify(expected.amenities),r[1].reply);});
 await run(['Kiếm khách sạn ở Đà Lạt','Nhận xét khách sạn thứ hai ra sao?'],r=>{const expected=r[0].result?.items?.[1];score('I02','referent',!!expected&&r[1].result?.listing?.id===expected.id,`${expected?.id}/${r[1].result?.listing?.id}`);score('I02','grounding',r[1].model?.invoked===false&&!/chắc chắn/i.test(r[1].reply||''),r[1].reply);});
 await run(['Đi Đà Lạt từ Sài Gòn, 2 người lớn và 1 bé','Ngân sách cả nhóm 5 triệu'],r=>{score('I03','context',r[1].verifiedTravel?.adults===2&&r[1].verifiedTravel?.children===1,JSON.stringify(r[1].verifiedTravel));score('I03','completion',r[1].verifiedTravel?.totalBudget===5000000,JSON.stringify(r[1].verifiedTravel));});
 await run(['Tìm khách sạn Đà Lạt','Giờ tìm nhà hàng ở cùng thành phố'],r=>{score('I04','intent',r[1].tool==='search_registered_restaurants',r[1].tool);score('I04','completion',r[1].result?.items?.some((p:any)=>p.id===rows[2].id)===true,r[1].status);});
 await run(['Tìm nhà hàng Đà Lạt','Tìm điểm tham quan ở đó luôn'],r=>{score('I05','multiservice',r[0].tool==='search_registered_restaurants'&&r[1].tool==='search_places',`${r[0].tool}/${r[1].tool}`);score('I05','completion',r[1].result?.items?.some((p:any)=>p.id===rows[3].id)===true,r[1].status);});
 await run(['Tìm khách sạn Đà Lạt','Khách sạn rẻ hơn có bãi xe không?'],r=>{score('I06','clarification',r[1].status==='needs_input'||r[1].result?.listing?.id===rows[0].id,r[1].status);score('I06','grounding',!r[1].model?.invoked,r[1].model?.invoked);});
 const summary=Object.fromEntries([...new Set(checks.map(c=>c.metric))].map(metric=>[metric,{passed:checks.filter(c=>c.metric===metric&&c.pass).length,total:checks.filter(c=>c.metric===metric).length}]));
 console.log(JSON.stringify({tier:'OFFLINE_SYNTHETIC_CORE_MODEL_OFF',mode,scenarios:6,turns:12,summary,checks},null,2));
 if(checks.some(c=>!c.pass))process.exitCode=1;
}
main().catch(e=>{console.error(e.stack);process.exitCode=1;});
