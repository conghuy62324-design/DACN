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
