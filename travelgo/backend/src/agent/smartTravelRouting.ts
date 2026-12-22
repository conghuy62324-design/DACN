import {normalizeVietnamese} from './vietnameseNormalizer.js';
import type {ReadTool} from './boundedTravelOrchestration.js';

export type TravelProcessingMode='SIMPLE'|'ADVICE'|'PLAN'|'EDIT';
export type ProcessingBudget={
 maxTools:1|2|3;
 maxFacts:number;
 maxFactChars:number;
 skipSynthesis:boolean;
 planDeadlineMs:number;
 synthesisDeadlineMs:number;
};

const BUDGETS:Record<TravelProcessingMode,ProcessingBudget>={
 SIMPLE:{maxTools:2,maxFacts:3,maxFactChars:340,skipSynthesis:true,planDeadlineMs:8000,synthesisDeadlineMs:0},
 ADVICE:{maxTools:3,maxFacts:5,maxFactChars:380,skipSynthesis:false,planDeadlineMs:11000,synthesisDeadlineMs:9500},
 PLAN:{maxTools:3,maxFacts:4,maxFactChars:420,skipSynthesis:false,planDeadlineMs:12000,synthesisDeadlineMs:10000},
 EDIT:{maxTools:2,maxFacts:4,maxFactChars:400,skipSynthesis:false,planDeadlineMs:10000,synthesisDeadlineMs:8500},
};

export const processingBudgetFor=(mode:TravelProcessingMode):ProcessingBudget=>{
 const base=BUDGETS[mode];
 if(process.env.NODE_ENV==='development'&&!process.env.TRAVELGO_DEPLOYMENT_MODE&&process.env.LLM_PROVIDER==='ollama'){
  return {...base,planDeadlineMs:Math.max(base.planDeadlineMs,15000),synthesisDeadlineMs:base.skipSynthesis?0:Math.max(base.synthesisDeadlineMs,12000)};
 }
 return base;
};

const has=(s:string,re:RegExp)=>re.test(s);
const EDIT_VERB=/\b(?:sua|doi(?! chieu)|thay|them|bo|bot|giam|tang|rut ngan|keo dai|chinh|chuyen sang)\b/;
const EDIT_TARGET=/\b(?:lich trinh|chuyen di|ke hoach|ngay|diem|dia diem|khach san|ks|nha hang|ngan sach|phuong tien|so nguoi|nguoi lon)\b/;
const PLAN_CUE=/\b(?:lich trinh|len lich|lap lich|tao lich|ke hoach chuyen di|len ke hoach)\b/;
const ADVISORY_CUE=/\b(?:so sanh|doi chieu|nen chon|nen di|nen o|tu van|vi sao|tai sao|ngan sach|so thich|phu hop|giai thich|uu tien|gia re|tot hon|uu nhuoc|danh gia|review|khen|che|gia su|neu)\b/;
const SIMPLE_LOOKUP_CUE=/\b(?:tim|kiem|danh sach|liet ke|cho xem|xem|co nhung|co tour|co ve|co khach san|co nha hang|o dau)\b/;

export function classifyTravelRequest(message:string,hasActivePlan=false):TravelProcessingMode{
 const s=normalizeVietnamese(message).normalized;
 if(hasActivePlan&&has(s,EDIT_VERB)&&has(s,EDIT_TARGET)&&!has(s,/\b(?:neu|gia su)\b/))return 'EDIT';
 if(has(s,PLAN_CUE))return 'PLAN';
 const categories=[
  /\b(?:khach san|hotel|resort|nha nghi|homestay|luu tru)\b/,
  /\b(?:nha hang|quan an|am thuc)\b/,
  /\b(?:tour|chuyen tour)\b/,
  /\b(?:ve|ticket|cap treo)\b/,
  /\b(?:blog|bai viet|cam nang)\b/,
  /\b(?:dia diem|tham quan|diem vui choi)\b/,
 ].filter(re=>re.test(s)).length;
 if(categories===1&&has(s,SIMPLE_LOOKUP_CUE)&&!has(s,ADVISORY_CUE))return 'SIMPLE';
 return 'ADVICE';
}

const PRIMARY_TOOL:Record<'hotel'|'restaurant'|'place'|'tour'|'ticket'|'blog',ReadTool>={
 hotel:'catalog_hotels',
 restaurant:'catalog_restaurants',
 place:'catalog_places',
 tour:'catalog_tours',
 ticket:'catalog_tickets',
 blog:'travel_blogs',
};

/** Intent-driven tool routing: narrows explicit intents to minimal required tool subsets while preserving full authorized fallback for ambiguous inputs. */
export function routeTravelTools(message:string,available:ReadonlySet<ReadTool>,context:any):Set<ReadTool>{
 const s=normalizeVietnamese(message).normalized;
 const hasActivePlan=!!context?.activePlan;
 const mode=context?.processingMode||classifyTravelRequest(message,hasActivePlan);
 const found:(keyof typeof PRIMARY_TOOL)[]=[];
 if(has(s,/\b(?:khach san|hotel|cho o|luu tru|resort|nha nghi|homestay)\b/))found.push('hotel');
 if(has(s,/\b(?:nha hang|quan an|an uong|am thuc|mon an)\b/))found.push('restaurant');
 if(has(s,/\b(?:dia diem|tham quan|diem den|kham pha|vui choi|thang canh)\b/))found.push('place');
 if(has(s,/\b(?:tour|chuyen tour)\b/))found.push('tour');
 if(has(s,/\b(?:ve|ticket|cap treo)\b/))found.push('ticket');
 if(has(s,/\b(?:blog|bai viet|cam nang|kinh nghiem du lich)\b/))found.push('blog');

 const spatial=has(s,/\b(?:gan|quanh|xung quanh|cach|ban kinh|duong|pho|so nha|moc)\b/);
 const planning=mode==='PLAN'||has(s,PLAN_CUE);
 const editing=mode==='EDIT'||(hasActivePlan&&has(s,/\b(?:doi ngay|chinh ngay|sua ngay|them diem|bo diem|bot diem|doi nhip)\b/));
 const compare=has(s,/\b(?:so sanh|doi chieu|nen chon|cai nao tot hon|cho nao tot hon|phuong an nao)\b/);
 const review=has(s,/\b(?:danh gia|review|binh luan|nhan xet|khen|che|chat luong|yen tinh|sach se)\b/);
 const cost=has(s,/\b(?:chi phi|ngan sach|bao nhieu tien|ton bao nhieu|du toan|muc gia|tiet kiem|gia)\b/);
 const booking=has(s,/\b(?:booking|dat phong|dat ban|dat cho|du tinh dat|gia dat|tre em)\b/);
 const knowledge=has(s,/\b(?:van hoa|lich su|kinh nghiem|quy dinh|gio mo cua|can chuan bi|luu y|mua nao|thoi tiet)\b/);
 const discovery=has(s,/\b(?:chua biet di dau|nen di dau|goi y diem den|di dau hop|thich thien nhien|nghi duong o dau)\b/);
 const personal=!!context?.personalContextAvailable&&has(s,/\b(?:cua toi|da luu|truoc day|lich su|so thich cu|chuyen di cu|dat dich vu truoc)\b/);

 const selected=new Set<ReadTool>();
 if(found.length>=3){
  selected.add('travel_bundle');
  if(planning||editing)selected.add('plan_itinerary');
  if(cost||planning)selected.add('cost_advice');
 }else if(found.length>0){
  for(const kind of found){
   selected.add(PRIMARY_TOOL[kind]);
   if(kind==='hotel'&&spatial){selected.add('resolve_location');selected.add('nearby_hotels');}
   if(mode!=='SIMPLE'){
    if(kind==='place'){selected.add('approved_knowledge');selected.add('destination_discovery');}
    if(kind==='blog')selected.add('approved_knowledge');
    if((kind==='hotel'||kind==='restaurant')&&!compare&&!review&&!cost&&!booking){
     selected.add('review_insights');selected.add('compare_listings');
    }
   }
  }
 }

 if(spatial&&!selected.has('nearby_hotels')&&(found.includes('hotel')||!found.length)){
  selected.add('resolve_location');selected.add('nearby_hotels');selected.add('catalog_hotels');
 }
 if(editing){
  selected.add('replan_itinerary');selected.add('plan_itinerary');selected.add('cost_advice');
 }else if(planning){
  selected.add('plan_itinerary');selected.add('cost_advice');
  if(!found.length){selected.add('catalog_hotels');selected.add('catalog_restaurants');selected.add('catalog_places');}
  if(hasActivePlan)selected.add('replan_itinerary');
 }
 if(compare){
  if(hasActivePlan&&has(s,/\b(?:phuong an|lich trinh|tiet kiem|can bang|trai nghiem)\b/))selected.add('compare_itineraries');
  else{selected.add('compare_listings');selected.add('review_insights');}
 }
 if(review)selected.add('review_insights');
 if(cost)selected.add('cost_advice');
 if(booking)selected.add('booking_preview');
 if(knowledge){selected.add('approved_knowledge');if(!found.length)selected.add('destination_discovery');}
 if(discovery){selected.add('destination_discovery');selected.add('approved_knowledge');}
 if(personal)selected.add('personal_context');
 // Hỏi thời tiết, mưa nắng, gió, bão hoặc "mai ra đảo được không": đọc dự báo thật.
 if(has(s,/\b(?:thoi tiet|du bao|co mua|mua khong|troi mua|nang khong|lanh khong|nong khong|nhiet do|co bao|gio manh|song lon|bien dong|suong mu)\b/))selected.add('weather_forecast');

 if(!selected.size)return new Set(available);
 const routed=new Set([...selected].filter(name=>available.has(name)));
 return routed.size?routed:new Set(available);
}

const FOOTER_NOISE=/(?:\s*Bạn có thể hỏi tiếp kiểu[\s\S]*$|\s*Chưa có dịch vụ nào được đặt\.?$)/u;
const cleanSummary=(value:unknown,max:number)=>String(value||'').replace(FOOTER_NOISE,'').replace(/\s+/g,' ').trim().slice(0,max);
const cleanObject=(obj:unknown)=>{
 if(!obj||typeof obj!=='object'||Array.isArray(obj))return {};
 return Object.fromEntries(Object.entries(obj as Record<string,unknown>).filter(([,v])=>v!==undefined&&v!==null&&v!==''&&(!Array.isArray(v)||v.length>0)));
};

/** Summarize conversational context: preserve 100% of verified trip conditions, preferences and confirmed selections while removing redundant chatter. */
export function compactTravelContext(raw:any){
 const c=raw&&typeof raw==='object'?raw:{};
 const verified=cleanObject(c.verified);
 const optional=cleanObject(c.optional);
 const selections=cleanObject(c.confirmedSelections);
 const sessionPrefs=cleanObject(c.sessionPreferences);
 const turns:Array<{user:string;assistant:string}>=[];
 if(Array.isArray(c.recentTurns)){
  for(const t of c.recentTurns.slice(-4)){
   const u=cleanSummary(t?.user,90),a=cleanSummary(t?.assistant,90);
   if(!u&&!a)continue;
   const prev=turns[turns.length-1];
   if(prev&&prev.user===u)prev.assistant=a;
   else turns.push({user:u,assistant:a});
  }
 }
 return {
  verified,
  optional,
  ...(c.activePlan?{activePlan:cleanObject(c.activePlan)}:{}),
  ...(Object.keys(selections).length?{confirmedSelections:selections}:{}),
  ...(c.locationId?{locationId:c.locationId}:{}),
  ...(Array.isArray(c.selectedIds)&&c.selectedIds.length?{selectedIds:c.selectedIds.slice(0,5)}:{}),
  ...(Array.isArray(c.savedPreferences)&&c.savedPreferences.length?{savedPreferences:[...new Set(c.savedPreferences.map(String))].slice(0,6)}:{}),
  ...(Object.keys(sessionPrefs).length?{sessionPreferences:sessionPrefs}:{}),
  ...(Array.isArray(c.goal)&&c.goal.length?{goal:[...new Set(c.goal.map(String))].slice(0,3)}:(typeof c.goal==='string'&&c.goal.trim()?{goal:[c.goal.trim().slice(0,60)]}:{})),
  ...(c.personalContextAvailable?{personalContextAvailable:true}:{}),
  ...(c.activeSearch?{activeSearch:Object.fromEntries(['category','locationId','city','roomView','nearBeach','maxPriceFrom','minRating','hotelStarRating','preferences'].filter(k=>c.activeSearch[k]!==undefined&&c.activeSearch[k]!==null).map(k=>[k,c.activeSearch[k]]))}:{}),
  ...(Array.isArray(c.recentShown)&&c.recentShown.length?{recentShown:c.recentShown.slice(0,3).map((x:any)=>({index:x.index,name:cleanSummary(x.name,70),category:x.category,...(x.city?{city:x.city}:{}),...(x.priceFrom!==undefined?{priceFrom:x.priceFrom}:{}),...(Array.isArray(x.roomViews)&&x.roomViews.length?{roomViews:x.roomViews.slice(0,3)}:{})}))}:{}),
  ...(turns.length?{recentTurns:turns.slice(-2)}:{}),
 };
}

/** Minimal context for grounded synthesis: retains user question, verified conditions, preferences and selections while omitting turn/card history already resolved by tools. */
export function compactSynthesisContext(message:string,compact:ReturnType<typeof compactTravelContext>&{processingMode?:TravelProcessingMode}){
 return {
  question:cleanSummary(message,220),
  ...(Object.keys(compact.verified).length?{verified:compact.verified}:{}),
  ...(Object.keys(compact.optional).length?{optional:compact.optional}:{}),
  ...(compact.activePlan?{activePlan:compact.activePlan}:{}),
  ...(compact.confirmedSelections?{confirmedSelections:compact.confirmedSelections}:{}),
  ...(compact.savedPreferences?{savedPreferences:compact.savedPreferences}:{}),
  ...(compact.sessionPreferences?{sessionPreferences:compact.sessionPreferences}:{}),
  ...(compact.goal?{goal:compact.goal}:{}),
  ...(compact.processingMode?{processingMode:compact.processingMode}:{}),
 };
}
