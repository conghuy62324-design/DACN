import {matchesLocation} from '../geography/vietnam.js';
import {safeToolFact} from './boundedTravelOrchestration.js';

export type PublishedKind='tour'|'ticket'|'blog';
export type PublishedCard={kind:PublishedKind;id:string;title:string;href:string;location:string;summary:string;
  priceVnd:number|null;rating:number|null;reviewCount:number|null;durationDays:number|null;updatedAt:string|null};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const text=(v:unknown,max:number)=>typeof v==='string'?v.normalize('NFC').trim().slice(0,max):'';
const amount=(v:unknown)=>v===null||v===undefined?null:Number.isSafeInteger(Number(v))&&Number(v)>=0?Number(v):null;
const validText=(v:string)=>!!v&&safeToolFact(v);

/** Public catalog rows only. Never pass raw partner/blog text or private fields to Gemini. */
export function publishedTravelCards(kind:PublishedKind,rows:readonly any[],locationId:string,
  allowedPlaceIds?:ReadonlySet<string>,approvedTourIds?:ReadonlySet<string>):PublishedCard[]{
  const cards:PublishedCard[]=[];
  for(const row of rows){
    if(!row||!uuid.test(row.id))continue;
    if(kind==='tour'&&row.status!=='APPROVED'||kind==='ticket'&&(row.status!=='ACTIVE'||!(row.availableSeats>0))||kind==='blog'&&row.status!=='APPROVED')continue;
    const location=kind==='tour'?text(row.destinationCity,100):kind==='ticket'?text(row.arrivalCity,100):text(row.destinationName,100);
    if(!matchesLocation({city:location,province:location},locationId))continue;
    if(kind==='ticket'&&row.placeId&&!allowedPlaceIds?.has(row.placeId))continue;
    if(kind==='ticket'&&row.tourId&&!approvedTourIds?.has(row.tourId))continue;
    if(kind==='ticket'&&row.type==='sightseeing'&&row.validUntil&&Date.parse(row.validUntil)<Date.now())continue;
    const title=text(row.title,160),summary=text(kind==='blog'?row.excerpt:kind==='tour'?row.summary:row.operator,240);
    if(!validText(title)||!validText(summary)||!validText(location))continue;
    const rating=kind==='tour'&&Number(row.reviewCount)>0&&Number.isFinite(Number(row.rating))?Math.max(0,Math.min(5,Number(row.rating))):null;
    cards.push({kind,id:row.id,title,href:kind==='tour'?`/tours/${row.id}`:kind==='blog'?`/blog/${row.id}`:`/tickets/${row.id}`,
      location,summary,priceVnd:kind==='blog'?null:amount(kind==='tour'?row.priceVND:row.price),
      rating,reviewCount:kind==='tour'?amount(row.reviewCount):null,durationDays:kind==='tour'?amount(row.durationDays):null,
      updatedAt:row.updatedAt?new Date(row.updatedAt).toISOString():null});
    if(cards.length>=5)break;
  }
  return cards;
}
export function publishedTravelFacts(cards:readonly PublishedCard[],prefix:string){
  return Object.fromEntries(cards.slice(0,3).map((card,i)=>[`${prefix}.${i}`,
    `${card.title} (${card.kind}, ${card.location}): ${card.summary.slice(0,160)} Giá catalog: ${card.priceVnd===null?'chưa công bố':card.priceVnd+' VND'}; ${card.durationDays===null?'':card.durationDays+' ngày; '}đánh giá: ${card.rating===null?'chưa đủ dữ liệu':card.rating+'/5 ('+card.reviewCount+' lượt)'}; link ${card.href}; chưa xác nhận chỗ/giá ngày đi.`.slice(0,420)]));
}
