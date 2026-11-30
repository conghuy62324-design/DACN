/** Frozen independent, synthetic multi-turn quality check. No PostgreSQL, model or mutation. */
import {randomUUID} from 'node:crypto';
import {AgentCoreService,CORE_CONSENT} from '../services/agentCoreService.js';
import {RegisteredCatalogService} from '../services/registeredCatalogService.js';
import {LocalVerifiedHistoryStore} from '../agent/verifiedHistory.js';
import {AgentLimits} from '../agent/limits.js';

const advanced=process.env.CAPABILITY_HOLDOUT_ADVANCED==='true';
process.env.CONVERSATIONAL_INTELLIGENCE_ENABLED=String(advanced);
process.env.PERSONALIZED_DECISION_ENABLED=String(advanced);
process.env.INTELLIGENT_PLANNING_ENABLED='false';
process.env.AI_NATIVE_HOTELS_ENABLED='false';
process.env.AGENT_CORE_LLM_ENABLED='false';

const now=Date.parse('2026-11-29T03:00:00Z');
const rows:any[]=[
 {id:'71000000-0000-4000-8000-000000000001',name:'DEMO Sen Đà Lạt',category:'hotel',status:'APPROVED',city:'Đà Lạt',province:'Lâm Đồng',priceFrom:650000,currency:'VND',rating:4.2,reviewCount:2,amenities:['Wi-Fi','Bãi đỗ xe'],latitude:11.94,longitude:108.44,summary:'SYNTHETIC'},
 {id:'71000000-0000-4000-8000-000000000002',name:'DEMO Thông Đà Lạt',category:'hotel',status:'APPROVED',city:'Đà Lạt',province:'Lâm Đồng',priceFrom:850000,currency:'VND',rating:4.5,reviewCount:4,amenities:['Wi-Fi','Hồ bơi'],latitude:11.95,longitude:108.45,summary:'SYNTHETIC'},
 {id:'71000000-0000-4000-8000-000000000003',name:'DEMO Bếp Đà Lạt',category:'restaurant',status:'APPROVED',city:'Đà Lạt',province:'Lâm Đồng',priceFrom:120000,currency:'VND',rating:4.1,reviewCount:1,amenities:[],latitude:11.94,longitude:108.44,summary:'SYNTHETIC'},
 {id:'71000000-0000-4000-8000-000000000004',name:'DEMO Vườn Đà Lạt',category:'attraction',status:'APPROVED',city:'Đà Lạt',province:'Lâm Đồng',priceFrom:90000,currency:'VND',rating:4.0,reviewCount:1,amenities:[],latitude:11.96,longitude:108.46,summary:'SYNTHETIC'}
];
type Check={id:string;metric:'intent'|'context'|'clarification'|'grounding'|'usefulness'|'completion';pass:boolean;observed:string};
const checks:Check[]=[];
const record=(id:string,metric:Check['metric'],pass:boolean,observed:string)=>checks.push({id,metric,pass,observed:observed.slice(0,180)});
async function conversation(id:string,messages:string[],inspect:(answers:any[])=>void){
 let meta:any;const service=new AgentCoreService({now:()=>now,store:new LocalVerifiedHistoryStore(()=>now),limits:new AgentLimits(100,1),catalog:new RegisteredCatalogService(async()=>structuredClone(rows),new Set(rows.map(r=>r.id))),knowledge:{approved:async()=>[]} as any,provider:{configured:false,generate:async()=>{throw Error('MODEL_FORBIDDEN');}} as any});
 const user:any={id:randomUUID(),roles:['CUSTOMER']},answers:any[]=[];
 try{for(const message of messages){const answer:any=await service.chat(user,{message,intentVersion:'NATURAL_CHAT_V3',consentVersion:CORE_CONSENT,conversation:{...(meta?{action:'continue',id:meta.id,revision:meta.revision}:{action:'start'}),requestId:randomUUID(),consentVersion:CORE_CONSENT}});meta=answer.conversation;answers.push(answer);}inspect(answers);}finally{service.dispose();}
}
async function main(){
 await conversation('C01',['Tìm khách sạn Đà Lạt','Chỗ thứ hai có hồ bơi không?'],r=>{record('C01','intent',r[0].tool==='search_registered_hotels',String(r[0].tool));record('C01','context',r[1].status!=='needs_input',String(r[1].status));record('C01','grounding',r[1].status!=='needs_input'&&JSON.stringify(r[1].result||{}).includes('Hồ bơi'),r[1].reply||'');});
 await conversation('C02',['Kiếm chỗ ở Đà Lạt','Cho xem nhận xét nơi này'],r=>{record('C02','intent',r[0].tool==='search_registered_hotels',String(r[0].tool));record('C02','clarification',r[1].status==='needs_input'||!!r[1].result?.listing,String(r[1].status));record('C02','grounding',!r[1].model?.invoked,String(r[1].model?.invoked));});
 await conversation('C03',['Tụi mình đi Đà Lạt từ SG, 3 người lớn, 1 bé','Ngân sách cả nhóm 6 triệu'],r=>{record('C03','context',r[1].verifiedTravel?.adults===3&&r[1].verifiedTravel?.children===1,JSON.stringify(r[1].verifiedTravel));record('C03','completion',r[1].verifiedTravel?.totalBudget===6000000,JSON.stringify(r[1].verifiedTravel));});
 await conversation('C04',['Nhóm 5 khách gồm 2 bé','3 người lớn'],r=>{record('C04','clarification',r[0].status==='needs_input'&&!r[0].verifiedTravel?.adults,String(r[0].status));record('C04','completion',r[1].verifiedTravel?.adults===3,JSON.stringify(r[1].verifiedTravel));});
 await conversation('C05',['Tìm khách sạn Đà Lạt','Mỗi đêm dưới 800k'],r=>{record('C05','grounding',!r[1].verifiedTravel?.totalBudget,JSON.stringify(r[1].verifiedTravel));record('C05','clarification',r[1].status==='needs_input'||!r[1].tool,String(r[1].status));});
 await conversation('C06',['Tìm khách sạn Đà Lạt','Thôi tìm quán ăn ở đó'],r=>{record('C06','context',r[1].tool==='search_registered_restaurants',String(r[1].tool));record('C06','completion',!!r[1].result?.items?.length,JSON.stringify(r[1].result?.items?.map((p:any)=>p.name)));});
 await conversation('C07',['Tìm khách sạn Đà Lạt','Khách sạn đầu có giá bao nhiêu?'],r=>{record('C07','grounding',!r[1].reply?.includes('900.000')&&!r[1].model?.invoked,r[1].reply||'');record('C07','usefulness',r[1].status!=='error'&&r[1].status!=='needs_input',String(r[1].status));});
 const summary=Object.fromEntries(['intent','context','clarification','grounding','usefulness','completion'].map(metric=>[metric,{passed:checks.filter(c=>c.metric===metric&&c.pass).length,total:checks.filter(c=>c.metric===metric).length}]));
 console.log(JSON.stringify({tier:'OFFLINE_SYNTHETIC_CORE_MODEL_OFF',advanced,scenarios:7,turns:14,summary,checks},null,2));
 if(checks.some(c=>!c.pass))process.exitCode=1;
}
main().catch(e=>{console.error(e.stack);process.exitCode=1;});
