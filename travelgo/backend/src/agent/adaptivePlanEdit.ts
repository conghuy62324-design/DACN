import {normalizeVietnamese,moneyMentions} from './vietnameseNormalizer.js';
import type {ShownListingMemory} from './sessionWorkingMemory.js';
import type {GeneratedItinerary,PlannerInput} from '../services/tourPlannerService.js';
import {parseVietnameseTravelDates} from './vietnameseConversation.js';
import {consultantMemory,understandConsultation} from './travelConsultant.js';
import {validateTravelPreferences} from '../utils/travelPreferences.js';

export type AdaptivePlanEdit = {
  patch:Partial<Pick<PlannerInput,'totalBudget'|'startDate'|'endDate'|'adults'|'transportation'|'preferences'>>;
  addPlaceId?:string;
  removePlaceId?:string;
  replacementHotelId?:string;
  replacementRestaurantId?:string;
  question?:string;
};
const ordinal:Record<string,number>={mot:1,hai:2,ba:3,bon:4,tu:4,nam:5};
const number=(value:string)=>ordinal[value]||Number(value);
const dateShift=(iso:string,days:number)=>{
  const date=new Date(iso+'T00:00:00Z');
  if(!Number.isFinite(date.getTime()))return;
  date.setUTCDate(date.getUTCDate()+days);
  return date.toISOString().slice(0,10);
};

const plainText=(v:string)=>v.normalize('NFD').replace(/\p{M}/gu,'').replace(/[đĐ]/g,'d').toLowerCase().replace(/[^a-z0-9 ]+/g,' ').replace(/\s+/g,' ').trim();
const quoted=(message:string)=>[...message.matchAll(/["“”«»]([^"“”«»]{2,100})["“”«»]/g)].map(m=>m[1].trim());
const dayOf=(s:string)=>{const m=s.match(/\bngay\s*(?:thu\s*)?(\d{1,2}|mot|hai|ba|bon|tu|nam)\b/);return m?number(m[1]):undefined;};
/** Tìm hoạt động trong lịch theo tên khách gõ (đúng tên, hoặc đủ phần lớn các chữ). */
export function findPlanActivity(plan:GeneratedItinerary,name:string,day?:number,category?:string){
  const want=plainText(name).replace(/^(?:an trua|an toi)\s+/,''),words=want.split(' ').filter(w=>w.length>=2);
  if(!words.length)return;
  const all=plan.days.flatMap(d=>d.activities.filter(a=>a.placeId&&(!category||a.category===category)).map(a=>({a,day:d.dayNumber})))
    .filter(x=>!day||x.day===day);
  const exact=all.find(x=>plainText(x.a.title).includes(want));
  if(exact)return exact;
  const scored=all.map(x=>{const t=plainText(x.a.title);return{...x,hit:words.filter(w=>new RegExp(`\\b${w}\\b`).test(t)).length};})
    .filter(x=>x.hit>=Math.max(1,Math.ceil(words.length*0.6))).sort((x,y)=>y.hit-x.hit);
  return scored[0];
}
export type PlaceEditRequest=
  |{kind:'swap';dayNumber:number;activityId:string;fromTitle:string;to:string}
  |{kind:'move';dayNumber:number;activityId:string;fromTitle:string;dir:-1|1}
  |{kind:'reorder';dayNumber:number}
  |{kind:'question';question:string};
/** 'Ngày 1 đổi "Cầu Rồng" sang "Bà Nà Hills"', 'đưa "Cầu Rồng" lên trước', 'xếp lại ngày 2'. */
export function readPlaceEdit(message:string,plan:GeneratedItinerary):PlaceEditRequest|undefined{
  const s=plainText(message),q=quoted(message),day=dayOf(s),bare=plainText(message.replace(/["“”«»][^"“”«»]*["“”«»]/g,' '));
  if(/\bxep lai\b/.test(s)&&/\b(?:ngay|lich|lo trinh|thu tu|cho hop ly|cho gon)\b/.test(s)&&!/\b(?:khach san|ks)\b/.test(s)){
    const d=day||(plan.days.length===1?1:undefined);
    if(!d||d>plan.days.length)return{kind:'question',question:`Bạn muốn mình xếp lại ngày mấy (1–${plan.days.length})?`};
    return{kind:'reorder',dayNumber:d};
  }
  const move=bare.match(/\b(?:dua|chuyen|day|cho)\b.*\b(len truoc|len tren|len|xuong sau|xuong duoi|xuong|ve sau|ra sau)\b/);
  if(move&&q.length){
    const hit=findPlanActivity(plan,q[0],day,'sightseeing');
    if(!hit)return{kind:'question',question:`Trong lịch không có điểm tham quan "${q[0]}". Bạn kiểm tra lại tên giúp mình nhé.`};
    return{kind:'move',dayNumber:hit.day,activityId:hit.a.id,fromTitle:hit.a.title,dir:/^len/.test(move[1])?-1:1};
  }
  if(!/\b(?:doi|thay)\b/.test(bare)||/\b(?:quan|nha hang|bua|an trua|an toi|khach san|ks|ngay di|ngan sach|nguoi)\b/.test(bare))return;
  let from:string|undefined,to:string|undefined;
  if(q.length>=2){from=q[0];to=q[1];}
  else{const m=s.match(/\b(?:doi|thay)\s+(?:diem\s+)?(.{3,60}?)\s+(?:sang|thanh|bang|qua)\s+(?:diem\s+)?(.{3,60}?)(?:\s+(?:di|nha|nhe|giup|duoc khong))*$/);if(m){from=m[1];to=m[2];}}
  if(!from||!to)return;
  const hit=findPlanActivity(plan,from,day,'sightseeing');
  if(!hit)return q.length>=2?{kind:'question',question:`Trong lịch không có điểm "${from}". Bạn kiểm tra lại tên điểm muốn đổi nhé.`}:undefined;
  return{kind:'swap',dayNumber:hit.day,activityId:hit.a.id,fromTitle:hit.a.title,to:q.length>=2?to:to};
}

export type MealSwapRequest={dayNumber:number;slot:'lunch'|'dinner';dish?:string;target?:string;question?:string};
/** "ngày 1 đổi quán ăn tối, muốn ăn ốc": thay đúng một bữa trong lịch đang có. */
export function readMealSwap(message:string,plan:GeneratedItinerary):MealSwapRequest|undefined{
  // Tên trong ngoặc kép (vd "Chùa Quan Thế Âm") không được tính là từ khóa "quán".
  const s=normalizeVietnamese(message.replace(/["“”«»][^"“”«»]*["“”«»]/g,' ')).normalized;
  if(!/\b(?:doi|thay|chuyen)\b/.test(s)||!/\b(?:quan|nha hang|cho an|bua)\b/.test(s))return;
  if(/\b(?:khach san|ks|cho o|phong)\b/.test(s)||/\bso\s*\d/.test(s))return;
  const slot=/\btrua\b/.test(s)?'lunch':/\b(?:an|bua|buoi)\s+toi\b/.test(s)?'dinner':undefined;
  const dayMatch=s.match(/\bngay\s*(?:thu\s*)?(\d{1,2}|mot|hai|ba|bon|tu|nam)\b/);
  let dayNumber=dayMatch?number(dayMatch[1]):plan.days.length===1?1:0;
  const tail='([a-z0-9 ]{2,30}?)(?:\\s+(?:di|nha|nhe|giup|duoc khong|nua|voi))*\\s*$';
  // Tên món lấy từ chữ gốc chỉ bỏ dấu: bộ chuẩn hóa hiểu "mì" là "mình".
  const plain=message.normalize('NFD').replace(/\p{M}/gu,'').replace(/[đĐ]/g,'d').toLowerCase().replace(/[^a-z0-9 ]+/g,' ').replace(/\s+/g,' ').trim();
  const dishMatch=plain.match(new RegExp('\\b(?:muon an|thich an|them an|an mon|them mon)\\s+'+tail))||
    plain.match(new RegExp('\\b(?:doi sang|doi qua|thay bang|sang quan|qua quan)\\s+'+tail));
  let dish=dishMatch?.[1].replace(/\b(?:quan|nha hang|khac|mon|cho|minh|toi|em|an|di)\b/g,' ').replace(/\s+/g,' ').trim()||undefined;
  // Tên món giữ dấu như khách viết, để trả lời cho tự nhiên.
  if(dish){const ow=message.replace(/[^\p{L}\p{N} ]+/gu,' ').trim().split(/\s+/),pw=ow.map(w=>w.normalize('NFD').replace(/\p{M}/gu,'').replace(/[đĐ]/g,'d').toLowerCase()),dw=dish.split(' ');
    for(let i=pw.length-dw.length;i>=0;i--)if(dw.every((w,k)=>pw[i+k]===w)){dish=ow.slice(i,i+dw.length).join(' ').toLowerCase();break;}}
  const target=quoted(message).pop();if(target)dish=undefined;
  if(!slot)return{dayNumber,slot:'dinner',dish,question:'Bạn muốn đổi quán bữa trưa hay bữa tối, của ngày mấy? Ví dụ: "đổi quán ăn tối ngày 1, muốn ăn hải sản".'};
  if(!dayNumber||dayNumber>plan.days.length)return{dayNumber:0,slot,dish,question:`Bạn muốn đổi quán ${slot==='lunch'?'ăn trưa':'ăn tối'} của ngày mấy (1–${plan.days.length})?`};
  return{dayNumber,slot,dish:dish&&dish.length>=2?dish:undefined,...(target?{target}:{})};
}

/** Only explicit customer edits; no model-proposed fields or inferred catalog IDs. */
export function readAdaptivePlanEdit(message:string,input:PlannerInput,plan:GeneratedItinerary,
  shown:ShownListingMemory[]|undefined):AdaptivePlanEdit|undefined {
  const s=normalizeVietnamese(message).normalized;
  if(/\b(?:neu|gia su|co the|hay la|chua|dung|khong muon)\b/.test(s)||
    /\b(?:sql|insert|delete|bo qua he thong)\b/.test(s))return;
  const patch:AdaptivePlanEdit['patch']={};
  const result:AdaptivePlanEdit={patch};
  if(/\bngan sach\b/.test(s)&&/\b(?:doi|sua|giam|bot|tang|them|nang|ha|con|xuong)\b/.test(s)){
    const amounts=moneyMentions(s);
    if(amounts.length===1){
      const amount=amounts[0].amount;
      const relative=/\b(?:tang|them|nang)\s+(?:ngan sach\s+)?(?:them\s+)?\d/.test(s)
        ?1:/\b(?:giam|bot|ha)\s+(?:ngan sach\s+)?(?:di\s+)?\d/.test(s)?-1:0;
      patch.totalBudget=Math.round(relative?input.totalBudget+relative*amount:amount);
    }
  }
  const duration=s.match(/\b(?:them|keo dai|bot|rut ngan|giam)\s+(\d{1,2}|mot|hai|ba)\s+ngay\b/);
  if(duration){
    const delta=number(duration[1])*(/^(?:bot|rut ngan|giam)/.test(duration[0])?-1:1);
    const endDate=dateShift(input.endDate,delta);
    if(endDate)patch.endDate=endDate;
  }
  if(/\b(?:doi|chuyen|thay|dieu chinh)\b/.test(s)&&
    /\b(?:ngay|thoi gian)\b/.test(s)&&
    /\b\d{1,4}[-/.]\d{1,2}(?:[-/.]\d{1,4})?\b/.test(s)){
    const parsed=parseVietnameseTravelDates(message,Date.now(),input.startDate,'endDate');
    if(parsed.error)result.question=parsed.error;
    else if(parsed.pendingYear)result.question='Bạn cho mình biết năm của ngày mới để tính lại lịch trình chính xác nhé.';
    else if(parsed.startDate){
      patch.startDate=parsed.startDate;
      patch.endDate=parsed.endDate||dateShift(parsed.startDate,
        Math.round((Date.parse(input.endDate)-Date.parse(input.startDate))/86400000));
    }else if(parsed.endDate)patch.endDate=parsed.endDate;
  }
  const party=s.match(/\b(?:doi|sua|tang|giam)\s+(?:so\s+)?(?:nguoi|khach|nguoi lon)\s+(?:thanh|con|len|xuong)?\s*(\d{1,2})\s*(?:nguoi|khach)?\b/);
  if(party)patch.adults=Number(party[1]);
  if(!party){
    const changedParty=s.match(/\b(?:doi|chuyen|thay)\s+(?:so\s+)?(?:nguoi|khach|nguoi lon)?\s*(?:thanh|sang|con)\s*(\d{1,2})\s*(?:nguoi|khach|nguoi lon)\b/);
    if(changedParty)patch.adults=Number(changedParty[1]);
  }
  if(!party&&patch.adults===undefined){
    const relativeParty=s.match(/\b(them|bot|giam|tang)\s+(\d{1,2}|mot|hai|ba)\s*(?:nguoi|khach|nguoi lon|ban)\b/);
    if(relativeParty){
      const n=number(relativeParty[2])*(/^(?:bot|giam)$/.test(relativeParty[1])?-1:1);
      patch.adults=Math.max(1,input.adults+n);
    }
  }
  // "bỏ thác Datanla ra", "không đi Dinh Bảo Đại nữa": tìm theo tên trong lịch đang có.
  if(!/\b(?:so|thu)\s*\d/.test(s)){
    const removal=s.match(/\b(?:bo|loai|xoa|khong (?:di|ghe))\s+(?:diem\s+|cho\s+)?(.{3,60}?)(?:\s+(?:ra|di|nua|khoi lich|khoi lich trinh|giup|nhe|nha))*\s*$/);
    if(removal){
      const want=removal[1].replace(/\b(?:o|tai|trong lich|ra)\b/g,' ').replace(/\s+/g,' ').trim();
      const fold=(v:string)=>normalizeVietnamese(v).normalized;
      const tokens=want.split(' ').filter(w=>w.length>=2);
      const sights=plan.days.flatMap(day=>day.activities.filter(a=>a.placeId&&a.category==='sightseeing'));
      const scored=sights.map(a=>{const name=fold(a.title);return{a,hit:tokens.filter(w=>new RegExp(`\\b${w}\\b`).test(name)).length};})
        .filter(x=>x.hit>=Math.max(1,Math.ceil(tokens.length*0.6))).sort((x,y)=>y.hit-x.hit);
      if(scored.length)result.removePlaceId=scored[0].a.placeId;
      else if(tokens.length&&!/^(?:qua|het|di|luon|bot|nay|do|cai do|chuyen nay|lich|lich trinh)$/.test(want)&&
        /\b(?:thac|ho|chua|cho|dinh|nui|doi|vuon|bien|bai|dao|cau|pho|lang|bao tang|nha tho|khu|quang truong|cong vien|ga|tuong|thap|hang|dong|suoi|den|lang)\b/.test(want))
        result.question=`Trong lịch hiện tại không có "${message.replace(/^\s*(?:bỏ|loại|xóa|xoá|không đi|không ghé)\s+/i,'').replace(/\s+(?:ra|đi|nữa|khỏi lịch(?: trình)?|giúp|nhé|nha)\s*$/i,'').trim()}" nên mình giữ nguyên. Bạn xem lại tên điểm trong lịch, hoặc nhắn kiểu "bỏ điểm số 2" nhé.`;
    }
  }
  if(/\b(?:doi|chuyen|thay)\s+(?:phuong tien\s+)?(?:sang|bang|thanh)\s+o to\b/.test(s))patch.transportation='car';
  if(/\b(?:doi|chuyen|thay)\s+(?:phuong tien\s+)?(?:sang|bang|thanh)\s+xe may\b/.test(s))patch.transportation='motorbike';
  if(/\b(?:so thich|uu tien|thich)\b/.test(s)&&
    /\b(?:them|doi|chuyen|thay|uu tien|thich)\b/.test(s)){
    const interests=understandConsultation(message,consultantMemory()).preferences||[];
    if(interests.length){
      const replace=/\b(?:doi|chuyen|thay)\s+(?:so thich|uu tien)?\s*(?:sang|thanh)\b/.test(s);
      patch.preferences=validateTravelPreferences(replace?interests:
        [...new Set([...(input.preferences||[]),...interests])]);
    }
  }

  const picked=s.match(/\b(?:doi sang|thay bang|chon|them|dua|bo|loai)\s+(?:(?:mot|cai)\s+)?(khach san|nha hang|diem tham quan|dia diem|diem)\s+(?:so|thu)\s*(\d{1,2}|mot|hai|ba|bon|tu|nam)\b/);
  if(picked){
    const action=picked[0],category=picked[1],index=number(picked[2])-1;
    if(/^(?:bo|loai)/.test(action)&&/^(?:diem|dia diem)/.test(category)){
      const sights=plan.days.flatMap(day=>day.activities.filter(a=>a.category==='sightseeing'&&a.placeId));
      const selected=sights[index];
      if(selected)result.removePlaceId=selected.placeId;
      else result.question='Điểm tham quan muốn bỏ chưa có trong lịch hiện tại; bạn nêu số thứ tự trong lịch giúp mình.';
    }else{
      const listing=shown?.[index];
      if(!listing){result.question='Lựa chọn này chưa nằm trong danh sách vừa hiển thị; bạn chọn lại từ kết quả TravelGo nhé.';}
      else if(category==='khach san'&&listing.category==='hotel')result.replacementHotelId=listing.id;
      else if(category==='nha hang'&&listing.category==='restaurant')result.replacementRestaurantId=listing.id;
      else if(/^(?:diem|dia diem)/.test(category)&&['attraction','tour'].includes(listing.category)&&/^(?:them|dua)/.test(action))result.addPlaceId=listing.id;
      else result.question='Loại dịch vụ trong danh sách không khớp yêu cầu chỉnh lịch; mình giữ nguyên lịch hiện tại.';
    }
  }
  if(!Object.keys(patch).length&&!result.addPlaceId&&!result.removePlaceId&&
    !result.replacementHotelId&&!result.replacementRestaurantId&&!result.question)return;
  if((result.addPlaceId||result.removePlaceId||result.replacementHotelId||result.replacementRestaurantId)&&Object.keys(patch).length)
    return {patch:{},question:'Bạn muốn đổi thông tin chuyến hay thay dịch vụ trước? Mình cần xử lý từng loại để kiểm tra lại tính khả thi.'};
  return result;
}
