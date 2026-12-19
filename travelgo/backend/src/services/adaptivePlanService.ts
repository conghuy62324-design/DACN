import type {AdaptivePlanEdit} from '../agent/adaptivePlanEdit.js';
import {matchesLocation} from '../geography/vietnam.js';
import {validatePlannerInput} from '../utils/plannerValidation.js';
import {HttpError} from '../utils/httpError.js';
import type {PlaceData} from './placeService.js';
import type {GeneratedItinerary,PlannerInput} from './tourPlannerService.js';

const unavailable=()=>new HttpError(422,'Lựa chọn không còn công bố hoặc không thuộc điểm đến; lịch hiện tại được giữ nguyên.','ADAPTIVE_PLAN_SELECTION_UNAVAILABLE');
export function adaptivePlanAdvice(plan:GeneratedItinerary):string {
  const messages:string[]=[];
  if(plan.overBudgetVND>0)messages.push(`Dự toán vượt ngân sách ${plan.overBudgetVND.toLocaleString('vi-VN')} VND. Để giữ nguyên lịch này, ngân sách nhóm cần ít nhất ${plan.totalEstimatedCostVND.toLocaleString('vi-VN')} VND theo giá tham khảo; bạn cũng có thể yêu cầu giảm hoạt động hoặc chọn dịch vụ rẻ hơn.`);
  if(plan.planning?.feasibility==='INFEASIBLE'||plan.planning?.feasibility==='PARTIALLY_FEASIBLE'){
    const details=plan.constraintViolations.slice(0,3).join('; ');
    messages.push(`Một phần lịch chưa khả thi${details?': '+details:''}. Bạn có thể chọn ít địa điểm hơn hoặc thêm thời gian; mình chưa tự thay đổi yêu cầu của bạn.`);
  }
  if(plan.planning?.feasibility==='DATA_INSUFFICIENT')messages.push('Chưa đủ dữ liệu giờ mở cửa hoặc di chuyển để khẳng định lịch khả thi; cần xác nhận với cơ sở trước khi đi.');
  return messages.join(' ');
}

/** Recalculate from a canonical catalog and keep all unchanged input fields. */
export async function recalculateAdaptivePlan(input:PlannerInput,baseline:GeneratedItinerary,edit:AdaptivePlanEdit,
  catalog:PlaceData[],planner:(input:PlannerInput,options:{catalog:PlaceData[];hybridCandidateIds?:string[]})=>Promise<GeneratedItinerary>,
  selected:{hotelId?:string;restaurantId?:string;hybridCandidateIds?:string[]}={}){
  const byId=new Map(catalog.map(place=>[place.id,place]));
  for(const [id,category] of [[edit.addPlaceId,'attraction'],[edit.replacementHotelId,'hotel'],[edit.replacementRestaurantId,'restaurant']] as const){
    if(!id)continue;
    const place=byId.get(id);
    if(!place||!matchesLocation(place,input.destinationCity)||
      (category==='attraction'?!['attraction','tour'].includes(place.category):place.category!==category))
      throw unavailable();
  }
  if(edit.removePlaceId&&!baseline.selectedPlaceIds.includes(edit.removePlaceId))throw unavailable();
  const mandatory=new Set(input.mandatoryPlaceIds||[]);
  const excluded=new Set(input.excludedPlaceIds||[]);
  if(edit.replacementHotelId){
    if(selected.hotelId){mandatory.delete(selected.hotelId);excluded.add(selected.hotelId);}
    mandatory.add(edit.replacementHotelId);
    excluded.delete(edit.replacementHotelId);
  }
  if(edit.replacementRestaurantId){
    if(selected.restaurantId){mandatory.delete(selected.restaurantId);excluded.add(selected.restaurantId);}
    mandatory.add(edit.replacementRestaurantId);
    excluded.delete(edit.replacementRestaurantId);
  }
  if(edit.addPlaceId){mandatory.add(edit.addPlaceId);excluded.delete(edit.addPlaceId);}
  if(edit.removePlaceId){mandatory.delete(edit.removePlaceId);excluded.add(edit.removePlaceId);}
  const nextInput=validatePlannerInput({...input,...edit.patch,
    mandatoryPlaceIds:[...mandatory],excludedPlaceIds:[...excluded]});
  const allowedIds=new Set(catalog.filter(place=>['attraction','tour'].includes(place.category)).map(place=>place.id));
  const hybridCandidateIds=selected.hybridCandidateIds?.filter(id=>allowedIds.has(id)).slice(0,30);
  const plan=await planner(nextInput,{catalog,...(hybridCandidateIds?.length?{hybridCandidateIds}:{})});
  if(edit.addPlaceId&&!plan.selectedPlaceIds.includes(edit.addPlaceId)||
    edit.removePlaceId&&plan.selectedPlaceIds.includes(edit.removePlaceId)||
    edit.replacementHotelId&&plan.hotelSuggestion?.id!==edit.replacementHotelId||
    edit.replacementRestaurantId&&!plan.selectedPlaceIds.includes(edit.replacementRestaurantId))
    throw new HttpError(422,'Planner chưa xếp được lựa chọn bạn yêu cầu; lịch hiện tại được giữ nguyên. Hãy chọn phương án khác hoặc nới thời gian/ngân sách.','ADAPTIVE_PLAN_UNSATISFIED');
  return {input:nextInput,plan,advice:adaptivePlanAdvice(plan)};
}
