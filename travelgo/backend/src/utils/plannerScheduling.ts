import {createHash} from 'node:crypto';
import {GeoService} from '../services/geoService.js';
import {HttpError} from './httpError.js';
import type {ItineraryActivity,PlannerInput,ItineraryDay} from '../services/tourPlannerService.js';
import type {RoadTimes} from '../services/roadNetworkService.js';
import {visitTraits,sunTimes,reachable} from './placeTraits.js';
import {trafficSeconds} from './trafficModel.js';
export const TIME_AWARE_V2='TIME_AWARE_V2' as const;
export type TravelPace='relaxed'|'balanced'|'packed';
export type PlannerScheduling={requestedPace:TravelPace;effectivePace:TravelPace;feasibility:'FEASIBLE_UNDER_ASSUMPTIONS'|'PARTIALLY_FEASIBLE'|'INFEASIBLE'|'DATA_INSUFFICIENT';warnings:string[];route:{beforeKm:number|null;afterKm:number|null;basis:'HAVERSINE_SAME_CANDIDATES'};catalogFingerprint:string;mandatoryIds:string[];replanning?:{changedDays:number[];unchangedDays:number[]}};
export const timeMinute=(s:string)=>/^\d\d:\d\d$/.test(s)&&+s.slice(0,2)<24&&+s.slice(3)<60?+s.slice(0,2)*60 + +s.slice(3):NaN;
export const minuteText=(n:number)=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
export const validCoordinate=(p:any)=>typeof p?.latitude==='number'&&Number.isFinite(p.latitude)&&Math.abs(p.latitude)<=90&&typeof p?.longitude==='number'&&Number.isFinite(p.longitude)&&Math.abs(p.longitude)<=180;
export function pacePolicy(pace:TravelPace){const start=pace==='relaxed'?480:450,end=pace==='relaxed'?1300:1320,rest=pace==='relaxed'?30:pace==='balanced'?20:15,buffer=pace==='relaxed'?12:10;const maxSightseeing=pace==='relaxed'?4:pace==='balanced'?5:6;return{start,end,rest,buffer,maxSightseeing};}
export function catalogFingerprint(rows:any[],ids:string[]){return createHash('sha256').update(JSON.stringify([...new Set(ids)].sort().map(id=>{const p=rows.find(r=>r.id===id);return p?{id:p.id,name:p.name,category:p.category,status:p.status,businessStatus:p.business?.status,price:p.priceFrom,available:p.catalogPriceAvailable,latitude:p.latitude,longitude:p.longitude,duration:p.duration,hours:p.openingHours,highlights:p.highlights,metadata:p.catalogMetadata}:null;}))).digest('hex');}
export function routeDistance(rows:any[],anchor?:any){let sum=0,previous=validCoordinate(anchor)?anchor:undefined;for(const row of rows){if(previous&&validCoordinate(row))sum+=GeoService.calculateHaversineDistance(previous,row);previous=validCoordinate(row)?row:undefined;}return Number(sum.toFixed(2));}
/** Bounded nearest-neighbor and 2-opt; retain the original sequence if it is shorter. */
export function improveRoute<T extends {id:string}>(rows:T[],anchor?:any):T[]{
 if(rows.length<2||rows.some(p=>!validCoordinate(p)))return [...rows];
 const optimized=GeoService.optimizeDayRoute(rows as any,anchor) as unknown as T[];
 return routeDistance(optimized,anchor)<=routeDistance(rows,anchor)?optimized:[...rows];
}
function opening(place:any,date:string):{windows:[number,number][];known:boolean}{
 const h=place?.openingHours,weekday=['sun','mon','tue','wed','thu','fri','sat'][new Date(date+'T00:00:00Z').getUTCDay()];const raw=h?.[date]??h?.[weekday]??h?.daily;
 if(typeof raw!=='string')return{windows:[],known:false};if(/^(?:closed|đóng cửa|dong cua)$/i.test(raw.trim()))return{windows:[],known:true};
 const windows:[number,number][]=[];for(const part of raw.split(/[;,]/)){const m=/^\s*(\d\d:\d\d)\s*[-–]\s*(\d\d:\d\d)\s*$/.exec(part);if(!m)return{windows:[],known:false};const a=timeMinute(m[1]),b=timeMinute(m[2]);if(!Number.isFinite(a)||!Number.isFinite(b)||a>=b)return{windows:[],known:false};windows.push([a,b]);}return{windows,known:windows.length>0};
}
const LONG_VISIT=240,SHORT_LONG_VISIT=150;
/** Dữ liệu mẫu ghi "2 giờ" cho cả cây cầu lẫn vườn thú: lệch hẳn so với loại địa điểm thì tính theo loại. Dữ liệu đối tác giữ nguyên. */
function unlikelySampleDuration(place:any,minutes:number,date:string){if(!/^OSM_/.test(String(place?.catalogMetadata?.coordinateBasis||'')))return false;const traits=visitTraits(place,date);return traits.typed&&(minutes<traits.minutes*.6||minutes>traits.minutes*1.5);}
function visitDuration(place:any,date:string){const s=String(place?.duration||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase(),m=/^\s*(\d+(?:[.,]\d+)?)\s*(phut|minutes?|gio|hours?)\s*$/.exec(s);if(m){const n=Number(m[1].replace(',','.'))*(/gio|hour/.test(m[2])?60:1);if(Number.isFinite(n)&&n>=15&&n<=720&&!unlikelySampleDuration(place,n,date))return{minutes:Math.ceil(n),assumed:false,typed:false};}const traits=visitTraits(place,date);return{minutes:traits.minutes,assumed:true,typed:traits.typed};}
/** Phút cần có tại một điểm (danh mục hoặc suy theo loại), dùng để chia điểm giữa các ngày. */
export const visitMinutes=(place:any,date:string)=>visitDuration(place,date).minutes;
const ROAD_ORDER_LIMIT=6,ROAD_ORDERS_TRIED=24;
function permutations<T>(rows:T[]):T[][]{if(rows.length<2)return[[...rows]];return rows.flatMap((row,i)=>permutations([...rows.slice(0,i),...rows.slice(i+1)]).map(rest=>[row,...rest]));}
/**
 * Các thứ tự tham quan có tổng thời gian đi ngắn nhất cho CẢ NGÀY: từ nơi lưu trú, ghé quán trưa ở chỗ chèn tốt nhất,
 * quán tối trước các điểm chỉ đẹp buổi tối, rồi về nơi lưu trú. Không tính quán ăn thì thứ tự "ngắn" giữa các điểm
 * tham quan vẫn có thể bắt chạy ngược ra quán rồi quay lại (đường cắt chéo trên bản đồ).
 */
function roadOrders(sights:any[],legSeconds:(from:any,to:any)=>number,date:string,hotel?:any,lunch?:any,dinner?:any):any[][]{
 if(sights.length<2||sights.length>ROAD_ORDER_LIMIT||!sights.every(validCoordinate))return[];
 const night=new Set(sights.filter(p=>visitTraits(p,date).night)),seen=new Set<string>(),start=validCoordinate(hotel)?hotel:undefined;
 const noon=validCoordinate(lunch)?lunch:undefined,evening=validCoordinate(dinner)?dinner:undefined;
 const memo=new Map<string,number>(),leg=(a:any,b:any)=>{if(!a||!b)return 0;const k=a.id+'>'+b.id;let v=memo.get(k);if(v===undefined){v=legSeconds(a,b);memo.set(k,v);}return v;};
 const path=(stops:any[])=>{let cost=0,previous=start;for(const p of stops){if(previous)cost+=leg(previous,p);previous=p;}return cost+(start&&previous?leg(previous,start)*.9:0);};
 const rows:{order:any[];cost:number}[]=[];
 for(const raw of permutations(sights)){
  const day=raw.filter(p=>!night.has(p)),late=raw.filter(p=>night.has(p)),order=[...day,...late],key=order.map(p=>p.id).join();
  if(seen.has(key))continue;seen.add(key);
  let cost=Infinity;
  for(let split=0;split<=day.length;split++){
   const stops=[...day.slice(0,split),...(noon?[noon]:[]),...day.slice(split),...(evening?[evening]:[]),...late];
   cost=Math.min(cost,path(stops));
   if(!noon)break;
  }
  rows.push({order,cost});
 }
 return rows.sort((a,b)=>a.cost-b.cost).slice(0,ROAD_ORDERS_TRIED).map(x=>x.order);
}
/**
 * Số cặp đoạn đường tự cắt nhau (nơi lưu trú → các điểm theo giờ → nơi lưu trú). Đường cắt chéo trên bản đồ là dấu hiệu
 * đi về rồi quay lại cùng hướng; phút xe chạy thêm có khi ít nhưng khách nhìn thấy rõ là đi vòng.
 */
const CROSSING_FEE=15;
export function crossings(activities:ItineraryActivity[],hotel?:any){
 const stops=[...activities].filter(validCoordinate).sort((a,b)=>(a.startMinute??0)-(b.startMinute??0));
 const pts:any[]=[...(validCoordinate(hotel)?[hotel]:[]),...stops,...(validCoordinate(hotel)?[hotel]:[])].filter((p,i,all)=>!i||p.latitude!==all[i-1].latitude||p.longitude!==all[i-1].longitude);
 const side=(a:any,b:any,c:any)=>Math.sign((b.longitude-a.longitude)*(c.latitude-a.latitude)-(b.latitude-a.latitude)*(c.longitude-a.longitude));
 let n=0;
 for(let i=0;i<pts.length-1;i++)for(let j=i+2;j<pts.length-1;j++){const [p,q,r,s]=[pts[i],pts[i+1],pts[j],pts[j+1]];if(side(p,q,r)*side(p,q,s)<0&&side(r,s,p)*side(r,s,q)<0)n++;}
 return n;
}
/** Cách xếp giờ đem ra so: theo giờ đẹp, số điểm đi trước bữa trưa, ăn gần điểm đang đứng thay vì chạy tới quán. */
type DayStyle={prefs?:boolean;split?:number;lunchNear?:boolean;dinnerNear?:boolean};
const aerialMinutes=(from:any,to:any,mode:PlannerInput['transportation'])=>{const way=reachable(from,to);return GeoService.estimateTravelTimeMinutes(GeoService.calculateHaversineDistance(way.from,way.to),mode)+way.extraMinutes;};
/**
 * Thử nhiều thứ tự và cách xếp giờ, rồi giữ lịch không vướng giờ bữa ăn và có tổng "phí" thấp nhất.
 * Phí tính bằng phút: bỏ một điểm (180), ngồi xe (kể cả về nơi lưu trú), đến sai giờ đẹp, đi điểm ban ngày khi trời tối, phơi nắng trưa,
 * để trống cả buổi, và bỏ quán trong danh mục.
 */
export function schedulePlannerDay(activities:ItineraryActivity[],rows:any[],input:PlannerInput,dayIndex:number,daysCount:number,mandatory:Set<string>,hotel?:any,keepOrder=false,roads?:RoadTimes){
 const date=new Date(Date.parse(input.startDate+'T00:00:00Z')+dayIndex*86400000).toISOString().slice(0,10);
 const build=(order:any[]|undefined,style:DayStyle)=>scheduleDayInOrder(activities,rows,input,dayIndex,daysCount,mandatory,hotel,keepOrder,roads,order,style);
 const byId=new Map(rows.map(p=>[p.id,p])),sights=activities.filter(a=>a.category==='sightseeing').map(a=>byId.get(a.placeId)).filter(Boolean);
 const minutes=(from:any,to:any)=>{const road=roads?.leg(from,to);return road?trafficSeconds(road.seconds,road.meters,input.destinationCity,input.transportation==='motorbike'?'motorbike':'car',undefined,date)/60:aerialMinutes(from,to,input.transportation);};
 const traits=new Map(sights.map(p=>[p.id,visitTraits(p,date)]));
 const meal=(slot:string)=>activities.find(a=>a.timeSlot===slot&&a.category==='food');
 const droppable=(slot:string)=>{const a=meal(slot);return !keepOrder&&!!a?.placeId&&!mandatory.has(a.placeId);};
 const score=(day:ReturnType<typeof scheduleDayInOrder>)=>{
  const visits=day.activities.filter(a=>a.category==='sightseeing');let fee=day.omitted.length*180+day.shortened*30;
  // Đường về cuối ngày tính nhẹ hơn một chút so với ngồi xe giữa các điểm.
  for(const a of day.activities)fee+=(a.transitBeforeMinutes||0)*(a.schedulingSource===RETURN_TO_LODGING?.9:1);
  const last=[...day.activities].reverse().find(validCoordinate);if(last&&validCoordinate(hotel))fee+=minutes(last,hotel)*.9;
  fee+=crossings(day.activities,hotel)*CROSSING_FEE;
  for(const slot of ['lunch','dinner']){const before=meal(slot),after=day.activities.find(a=>a.timeSlot===slot&&a.category==='food');if(before?.placeId&&after&&!after.placeId)fee+=25;}
  for(const a of visits){
   const t=traits.get(a.placeId!)!,place=byId.get(a.placeId),from=a.startMinute!,to=a.endMinute!,dark=sunTimes(place.latitude??16,place.longitude??107,date).set+20;
   if(t.best){const off=Math.max(0,t.best.from-from)+Math.max(0,to-t.best.to);fee+=t.night?(off>10?Math.min(240,60+off*1.5):0):Math.min(90,off*.6);}
   if(!t.night&&to>dark&&!(t.best&&t.best.to>dark))fee+=40+(to-dark)*.5;
   if(t.avoidNoon&&Math.min(to,900)-Math.max(from,630)>30)fee+=30;
  }
  // Một điểm trong ngày: đi buổi sáng, chiều để nghỉ.
  if(visits.length===1&&day.window.start<600&&visits[0].startMinute!>=720&&!traits.get(visits[0].placeId!)!.night)fee+=8;
  if(visits.length>1){
   const busy=(from:number,to:number)=>day.activities.some(a=>(a.category==='sightseeing'||a.schedulingSource===CONTINUED_VISIT)&&a.startMinute!<to&&a.endMinute!>from);
   if(day.window.start<600&&!busy(day.window.start,720))fee+=20;
   if(day.window.end>1000&&!busy(800,1080))fee+=20;
  }
  return[day.warnings.filter(w=>/CONFLICT|CANNOT_FIT/.test(w)&&w!=='OPTIONAL_ACTIVITY_TIME_CONFLICT').length,fee,Math.max(0,...day.activities.map(a=>a.endMinute||0))];
 };
 const better=(a:number[],b:number[])=>{for(let i=0;i<a.length;i++)if(Math.abs(a[i]-b[i])>1e-9)return a[i]<b[i];return false;};
 type Option={day:ReturnType<typeof scheduleDayInOrder>;score:number[];order?:any[];style:DayStyle};
 const options:Option[]=[];let failure:unknown;
 const attempt=(order:any[]|undefined,style:DayStyle)=>{
  try{const day=build(order,style);options.push({day,score:score(day),order,style});}
  catch(error){if(!(error instanceof HttpError))throw error;failure??=error;}
 };
 const longStay=sights.some(p=>visitDuration(p,date).minutes>=LONG_VISIT),lunchNear=longStay&&droppable('lunch');
 const daytime=sights.filter(p=>!traits.get(p.id)!.night).length;
 const mealPlace=(slot:string)=>{const id=meal(slot)?.placeId;return id?byId.get(id):undefined;};
 const orders=[undefined,...(keepOrder?[]:roadOrders(sights,minutes,date,hotel,mealPlace('lunch'),mealPlace('dinner')))];
 attempt(undefined,{});
 for(const order of orders)for(let split=0;split<=daytime;split++)attempt(order,{prefs:true,split,lunchNear});
 // Quán trưa nằm xa cụm điểm buổi sáng thì "ăn gần chỗ đang đứng" mới tránh được cảnh chạy về rồi quay lại cùng hướng.
 if(!lunchNear&&droppable('lunch'))for(const order of orders.slice(1))for(let split=1;split<daytime;split++)attempt(order,{prefs:true,split,lunchNear:true});
 // Chỉ những cách xếp tốt nhất mới đáng thử thêm việc đổi chỗ ăn.
 options.sort((a,b)=>better(a.score,b.score)?-1:better(b.score,a.score)?1:0);
 for(const option of options.slice(0,8))for(const lunch of [false,true])for(const dinner of [false,true]){
  if(lunch&&!droppable('lunch')||dinner&&!droppable('dinner')||lunch===!!option.style.lunchNear&&!dinner)continue;
  attempt(option.order,{...option.style,lunchNear:lunch,dinnerNear:dinner});
 }
 if(!options.length)throw failure;
 return options.reduce((best,next)=>better(next.score,best.score)?next:best).day;
}
export const CONTINUED_VISIT='CONTINUED_VISIT';
/** Về nơi lưu trú nghỉ giữa buổi chiều và bữa tối; có tọa độ để bản đồ vẽ đường về. */
export const RETURN_TO_LODGING='RETURN_TO_LODGING';
const BEST_TIME=/ Xếp lúc này vì .*$/;
/** Extend existing Activity objects, without a second itinerary schema or any pricing formula. */
function scheduleDayInOrder(activities:ItineraryActivity[],rows:any[],input:PlannerInput,dayIndex:number,daysCount:number,mandatory:Set<string>,hotel?:any,keepOrder=false,roads?:RoadTimes,roadOrder?:any[],style:DayStyle={}){
 const policy=pacePolicy(input.pacing);let start=dayIndex===0&&input.arrivalTime?Math.max(policy.start,timeMinute(input.arrivalTime)):policy.start,end=dayIndex===daysCount-1&&input.departureTime?Math.min(policy.end,timeMinute(input.departureTime)):policy.end;
 if(dayIndex===0&&input.arrivalTime&&start>=policy.end)end=1439;
 if(dayIndex===daysCount-1&&input.departureTime&&end<=policy.start)start=0;
 if(start>=end)throw new HttpError(422,'Không còn quỹ thời gian trong ngày.','PLANNER_TIME_WINDOW_CONFLICT');
 const partial=start!==policy.start||end!==policy.end;
 const warnings:string[]=partial?['PARTIAL_DAY_TIME_WINDOW']:[],byId=new Map(rows.map(p=>[p.id,p])),date=new Date(Date.parse(input.startDate+'T00:00:00Z')+dayIndex*86400000).toISOString().slice(0,10);
 const roadSeconds=(road:{seconds:number;meters:number},leave?:number)=>trafficSeconds(road.seconds,road.meters,input.destinationCity,input.transportation==='motorbike'?'motorbike':'car',leave,date);
  const sights=activities.filter(a=>a.category==='sightseeing'),source=sights.map(a=>byId.get(a.placeId)).filter(Boolean);
  const closesEarly=(p:any)=>{const h=opening(p,date);return h.known&&h.windows.length>0&&h.windows.every(([,close])=>close<=1140);};
  const routed=improveRoute(source,hotel);
  const order=roadOrder?roadOrder:keepOrder?source:[...routed.filter(closesEarly),...routed.filter(p=>!closesEarly(p))];
  const lookup=new Map(sights.map(a=>[a.placeId,a]));
  const prepare=(a:ItineraryActivity,at:number,duration:number,source:string):ItineraryActivity=>{const place=byId.get(a.placeId);return{...a,latitude:validCoordinate(place)?place.latitude:null,longitude:validCoordinate(place)?place.longitude:null,startMinute:at,endMinute:at+duration,expectedStart:minuteText(at),expectedEnd:minuteText(at+duration),durationMinutes:duration,schedulingSource:source,...(!place?{imageUrl:undefined,recommendationReason:'Khoảng thời gian theo chính sách lập kế hoạch, chưa chọn dịch vụ.',description:'Khung thời gian theo giả định lập kế hoạch; chưa xác minh địa điểm hoặc giờ hoạt động.'}:{})};};
  const scheduled:ItineraryActivity[]=[],omitted:string[]=[];
  for(const [slot,nominal,duration]of [['lunch',720,75],['dinner',1110,75]] as const){
  const meal=activities.find(a=>a.timeSlot===slot);if(!meal)continue;const at=Math.max(start,nominal),stop=Math.min(end,nominal+duration),required=!!meal.placeId&&mandatory.has(meal.placeId);
  if(required&&(at!==nominal||stop!==nominal+duration))throw new HttpError(422,'Nhà hàng bắt buộc nằm ngoài khung bữa ăn đủ thời lượng.','MANDATORY_TIME_CONFLICT');
  if(stop-at<15){warnings.push(slot.toUpperCase()+'_OUTSIDE_TRAVEL_WINDOW_COST_NOT_INCLUDED');continue;}
  if(stop-at<duration)warnings.push('PARTIAL_DAY_MEAL_DURATION_REDUCED_REFERENCE_PRICE_RETAINED');
  const item=prepare(!required&&(slot==='lunch'?style.lunchNear:style.dinnerNear)?{...meal,placeId:undefined}:meal,at,stop-at,'PLANNER_MEAL_ASSUMPTION'),hours=opening(byId.get(meal.placeId),date);
  if(item.placeId&&hours.known&&!hours.windows.some(([x,y])=>at>=x&&stop<=y)){if(required)throw new HttpError(422,'Nhà hàng bắt buộc không mở trong khung bữa ăn.','MANDATORY_TIME_CONFLICT');item.placeId=undefined;item.latitude=null;item.longitude=null;item.imageUrl=undefined;item.description='Cần chọn dịch vụ phù hợp giờ hoạt động.';warnings.push('MEAL_OPENING_CONFLICT');}
  else if(!hours.known)warnings.push('MEAL_OPENING_HOURS_UNVERIFIED');
  if(!item.placeId){item.title=slot==='dinner'?'Dùng bữa tối (chưa chọn dịch vụ)':'Dùng bữa trưa (chưa chọn dịch vụ)';item.recommendationReason='Khung bữa ăn theo giả định, chưa xác nhận dịch vụ.';}
  scheduled.push(item);
 }
 const marker=activities.find(a=>a.category==='hotel');if(marker){if(end-start<15)throw new HttpError(422,'Không đủ khung giờ cho mốc lưu trú bắt buộc.','MANDATORY_TIME_CONFLICT');scheduled.push(prepare({...marker,title:'Nơi lưu trú đã chọn (mốc tham khảo)'},start,15,'HOTEL_REFERENCE_NOT_VERIFIED_CHECKIN'));}
 // Short travel days reserve a bounded fraction of the full-day rest policy, never a fabricated visit.
 const wantedRest=partial?Math.min(policy.rest,Math.floor((end-start)*policy.rest/(policy.end-policy.start))):policy.rest;
 const ordered=[...scheduled].sort((a,b)=>a.startMinute!-b.startMinute!),gaps:Array<{start:number;end:number}>=[];let edge=start;
 for(const a of ordered){if(a.startMinute!>edge)gaps.push({start:edge,end:a.startMinute!});edge=Math.max(edge,a.endMinute!);}if(edge<end)gaps.push({start:edge,end});
 const restGap=gaps.filter(g=>g.end>g.start).sort((a,b)=>{const near=(g:{start:number;end:number})=>g.start<=840&&g.end>840?0:g.start>=840?g.start-840:840-g.end;return near(a)-near(b)||b.end-b.start-(a.end-a.start);}).find(g=>partial||g.end-g.start>=wantedRest);
 const lunch=scheduled.find(a=>a.timeSlot==='lunch'),longStay=order.some(p=>visitDuration(p,date).minutes>=LONG_VISIT);
 const restDuration=restGap?Math.min(wantedRest,restGap.end-restGap.start):0;
 if(restDuration>0){const restStart=Math.max(restGap!.start,Math.min(lunch?lunch.endMinute!:840,restGap!.end-restDuration));scheduled.push(prepare({id:'act-'+(dayIndex+1)+'-rest',timeSlot:'afternoon',title:'Nghỉ ngơi và dự phòng thời gian',description:'Khoảng nghỉ theo quỹ thời gian thực có.',category:'leisure',durationMinutes:restDuration,estimatedCostVND:0,costSource:'Khoảng nghỉ không có dịch vụ được định giá.',latitude:null,longitude:null},restStart,restDuration,partial?'PARTIAL_DAY_REST_ASSUMPTION':'PLANNER_REST_POLICY'));}
 if(restDuration<policy.rest){if(!partial)throw new HttpError(422,'Không đủ quỹ nghỉ cho ngày đầy đủ.','PLANNER_TIME_WINDOW_CONFLICT');warnings.push('PARTIAL_DAY_REST_REDUCED_OR_OMITTED');}
 // `leave`: giờ khởi hành (phút trong ngày) để tính giờ cao điểm; không biết thì tính giờ thường.
 const transit=(from:any,to:any,leave?:number):{minutes:number;basis:string;meters?:number}=>{
  const road=roads?.leg(from,to);
  if(road)return{minutes:road.meters<50?0:Math.max(1,Math.ceil(roadSeconds(road,leave)/60)),meters:road.meters,basis:'ROAD_NETWORK_ETA'};
  return aerialTransit(from,to);
 };
 const aerialTransit=(from:any,to:any)=>validCoordinate(from)&&validCoordinate(to)?{minutes:aerialMinutes(from,to,input.transportation),basis:'HAVERSINE_ETA_ASSUMPTION'}:{minutes:30,basis:'UNKNOWN_COORDINATES_BUFFER_30_MIN'};
 let cursor=start,shortened=0;
 const needsTravel=(a:ItineraryActivity)=>a.category!=='leisure'&&!(a.category==='food'&&!a.placeId);
 let returned=false;
 const returnToLodging=()=>{
  if(returned||partial&&end<1110||!validCoordinate(hotel))return;returned=true;
  const dinner=scheduled.find(a=>a.timeSlot==='dinner');if(!dinner)return;
  const before=scheduled.filter(a=>a.endMinute!<=dinner.startMinute!).sort((a,b)=>a.startMinute!-b.startMinute!),last=before[before.length-1],place=[...before].reverse().find(validCoordinate);
  if(!last||!place)return;
  const at=last.endMinute!+transit(place,hotel,last.endMinute!).minutes+policy.buffer,until=dinner.startMinute!-(dinner.placeId?transit(hotel,dinner,dinner.startMinute!-30).minutes+policy.buffer:0);
  if(until-at<(dinner.placeId?120:30))return;
  scheduled.push({...prepare({id:'act-'+(dayIndex+1)+'-return',placeId:hotel.id,timeSlot:'afternoon',title:'Về nơi lưu trú nghỉ ngơi',description:'Nghỉ trước bữa tối.',category:'leisure',durationMinutes:until-at,estimatedCostVND:0,costSource:'Phí lưu trú nằm ở mục riêng của ngày.',latitude:null,longitude:null},at,until-at,RETURN_TO_LODGING),latitude:hotel.latitude,longitude:hotel.longitude});
 };
 const fit=(place:any,from:number,minutes:number,hours:ReturnType<typeof opening>)=>{
  let at=from;
  for(let tries=0;tries<50&&at+minutes<=end;tries++){
   scheduled.sort((a,b)=>a.startMinute!-b.startMinute!);const previous=[...scheduled].reverse().find(a=>a.endMinute!<=at),previousGeo=[...scheduled].reverse().find(a=>a.endMinute!<=at&&validCoordinate(a)),previousLocation=previousGeo||hotel;
   const incoming=transit(previousLocation,place,previous?.endMinute??start),earliest=(previous?.endMinute??start)+incoming.minutes+policy.buffer;
   if(at<earliest){at=earliest;continue;}
   const collision=scheduled.find(a=>at<a.endMinute!&&at+minutes>a.startMinute!);if(collision){at=collision.endMinute!;continue;}
   const next=scheduled.find(a=>a.startMinute!>=at+minutes),outgoing=next&&needsTravel(next)?transit(place,next,at+minutes).minutes:0;
   if(next&&at+minutes+outgoing+(needsTravel(next)?policy.buffer:0)>next.startMinute!){at=next.endMinute!;continue;}
   if(hours.known){const window=hours.windows.find(([x,y])=>Math.max(at,x)+minutes<=y);if(!window)return undefined;if(at<window[0]){at=window[0];continue;}}
   return at;
  }
  return undefined;
 };
 for(const [index,place] of order.entries()){const item=lookup.get(place.id)!;const duration=visitDuration(place,date),hours=opening(place,date),traits=visitTraits(place,date);if(duration.assumed)warnings.push(duration.typed?'VISIT_DURATION_ASSUMED_BY_TYPE':'VISIT_DURATION_ASSUMED_90_MIN');if(!hours.known)warnings.push('OPENING_HOURS_UNVERIFIED');if(!validCoordinate(place))warnings.push('COORDINATES_UNVERIFIED');
  if(traits.night)returnToLodging();
  // Điểm ngoài trời không xếp vào lúc trời đã tối, trừ khi khách bắt buộc hoặc tự kéo.
  const latest=!keepOrder&&!mandatory.has(place.id)&&!traits.night&&traits.best?Math.max(traits.best.to,sunTimes(place.latitude??16,place.longitude??107,date).set)+20:Infinity;
  const wanted=Math.max(cursor,style.split!==undefined&&index>=style.split&&lunch?lunch.endMinute!:0,style.prefs&&traits.best?traits.best.from:0);
  const starts=wanted>cursor?[wanted,cursor]:[cursor];let found:number|undefined,minutes=duration.minutes,rest=0;
  // Khu tham quan gần trọn ngày: đi từ sáng, ăn trưa bên trong rồi đi tiếp.
  if(duration.minutes>=LONG_VISIT&&lunch&&!lunch.placeId){
   const at=fit(place,cursor,90,hours),after=Math.max(lunch.endMinute!,...scheduled.filter(a=>a.category==='leisure').map(a=>a.endMinute!));
   if(at!==undefined&&at+90<=lunch.startMinute!&&at+duration.minutes>lunch.startMinute!){
    const close=hours.known?hours.windows.find(([x,y])=>at>=x&&at<y)![1]:end,left=duration.minutes-(lunch.startMinute!-at);
    const dinner=scheduled.find(a=>a.timeSlot==='dinner'),back=dinner&&dinner.placeId?dinner.startMinute!-transit(place,dinner,dinner.startMinute!-30).minutes-policy.buffer:dinner?.startMinute??end;
    rest=Math.min(left,Math.min(close,back,end)-after);if(rest<30)rest=0;
    if(rest||left<30){found=at;minutes=lunch.startMinute!-at;}
   }
  }
  for(const length of duration.minutes>=LONG_VISIT&&duration.assumed?[duration.minutes,SHORT_LONG_VISIT]:[duration.minutes]){
   if(found!==undefined)break;
   for(const at of starts)if((found=fit(place,at,length,hours))!==undefined&&found+length>latest)found=undefined;else if(found!==undefined){minutes=length;if(length<duration.minutes)shortened++;break;}
  }
  if(found===undefined){if(mandatory.has(place.id))throw new HttpError(422,'Địa điểm bắt buộc xung đột giờ mở cửa hoặc quỹ thời gian. Chưa tự bỏ lựa chọn.','MANDATORY_TIME_CONFLICT');omitted.push(place.id);warnings.push('OPTIONAL_ACTIVITY_TIME_CONFLICT');continue;}
  const activity=prepare(item,found,minutes,duration.assumed?'ASSUMED_VISIT_DURATION':'PUBLIC_CATALOG_DURATION');
  activity.timeSlot=found<720?'morning':found<1080?'afternoon':'evening';
  const reason=(activity.recommendationReason||'').replace(BEST_TIME,''),best=traits.best;
  // Điểm bắt buộc giữ nguyên câu lý do: giao diện dựa vào đúng câu đó để khóa nút xóa.
  activity.recommendationReason=best&&!mandatory.has(place.id)&&found>=best.from-5&&found+minutes<=best.to+15?(reason+' Xếp lúc này vì '+best.why+'.').trim():reason;
  activity.openingHoursStatus=hours.known?'PUBLISHED_WINDOW_CHECKED':'UNVERIFIED';scheduled.push(activity);cursor=activity.endMinute!;
  if(rest){
   const at=Math.max(lunch!.endMinute!,...scheduled.filter(a=>a.category==='leisure').map(a=>a.endMinute!));
   scheduled.push({...prepare({id:'act-'+(dayIndex+1)+'-continue',timeSlot:'afternoon',title:'Tiếp tục tham quan '+place.name,description:'Đi tiếp các khu còn lại sau bữa trưa.',category:'leisure',durationMinutes:rest,estimatedCostVND:0,costSource:'Nằm trong lượt tham quan buổi sáng, không tính thêm.',latitude:null,longitude:null},at,rest,CONTINUED_VISIT),description:'Đi tiếp các khu còn lại sau bữa trưa.'});
   cursor=at+rest;
  }
 }
 if(!scheduled.some(a=>a.timeSlot==='evening'&&a.category==='sightseeing'))returnToLodging();
 scheduled.sort((a,b)=>a.startMinute!-b.startMinute!);
 for(let i=0;i<scheduled.length;i++){
  const a=scheduled[i],previous=i?scheduled[i-1]:undefined;
  if(previous&&a.startMinute!<previous.endMinute!)throw new HttpError(422,'Xung đột thời gian trong ngày.','PLANNER_TIME_WINDOW_CONFLICT');
  if(a.category==='leisure'&&a.schedulingSource!==RETURN_TO_LODGING||a.category==='hotel')continue;
  const prevGeo=scheduled.slice(0,i).reverse().find(validCoordinate);
  if(a.category==='food'&&!a.placeId&&(prevGeo||validCoordinate(hotel))){
   // Chưa có quán: ăn gần nơi đang đứng, không cộng đường đi giả.
   const lodging=!prevGeo||prevGeo.schedulingSource===RETURN_TO_LODGING,near=lodging?'nơi lưu trú':byId.get(prevGeo!.placeId)?.name;
   const inside=a.timeSlot==='lunch'&&prevGeo?.category==='sightseeing'&&visitDuration(byId.get(prevGeo.placeId),date).minutes>=LONG_VISIT&&prevGeo.endMinute===a.startMinute;
   if(near){a.title=(a.timeSlot==='dinner'?'Ăn tối':'Ăn trưa')+(inside?' trong khu ':' gần ')+near+' (tự chọn quán)';a.description='Danh mục chưa có quán tiện đường cho bữa này. Chọn quán quanh đây để không phải chạy xe vòng lại.';}
   for(const key of ['transitBeforeMinutes','transitBeforeMeters','transitBasis','bufferBeforeMinutes'] as const)delete a[key];
   continue;
  }
  const t=transit(prevGeo||hotel,a,previous?.endMinute??start);a.transitBeforeMinutes=t.minutes;a.transitBasis=t.basis;if(t.meters!==undefined)a.transitBeforeMeters=t.meters;else delete a.transitBeforeMeters;a.bufferBeforeMinutes=policy.buffer;
  if(t.basis.startsWith('UNKNOWN'))warnings.push('TRANSIT_COORDINATES_UNVERIFIED');
  if(a.startMinute!-(previous?.endMinute??start)<t.minutes+policy.buffer){
   if(a.placeId&&mandatory.has(a.placeId))throw new HttpError(422,'Chưa đủ thời gian di chuyển tới dịch vụ bắt buộc.','MANDATORY_TIME_CONFLICT');
   if(partial&&a.category==='food'){const at=(previous?.endMinute??start)+t.minutes+policy.buffer;if(a.endMinute!-at>=15){a.startMinute=at;a.expectedStart=minuteText(at);a.durationMinutes=a.endMinute!-at;warnings.push('PARTIAL_DAY_MEAL_TRIMMED_FOR_TRANSIT_REFERENCE_PRICE_RETAINED');}else{scheduled.splice(i--,1);warnings.push('PARTIAL_DAY_OPTIONAL_MEAL_CANNOT_FIT_COST_NOT_INCLUDED');}}
   else warnings.push('FIXED_MEAL_TRANSIT_CONFLICT');
  }
 }
  const beforeKm=source.every(validCoordinate)?routeDistance(source,hotel):null;
  const rawAfterKm=source.every(validCoordinate)?routeDistance(order,hotel):null;
  // If opening hours override optimization, no like-for-like distance comparison is available.
  const comparable = !omitted.length && beforeKm !== null && rawAfterKm !== null && rawAfterKm <= beforeKm;
  return{activities:scheduled,warnings:[...new Set(warnings)],omitted,shortened,route:{beforeKm:comparable ? beforeKm : null,afterKm:comparable ? rawAfterKm : null,basis:'HAVERSINE_SAME_CANDIDATES' as const},window:{start,end}};
}
