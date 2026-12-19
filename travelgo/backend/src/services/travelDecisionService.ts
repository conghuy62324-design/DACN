import {matchesLocation} from '../geography/vietnam.js';
import type {PlaceData} from './placeService.js';
import {RecommendationService} from './recommendationService.js';
import type {GeneratedItinerary,PlannerInput} from './tourPlannerService.js';

export type TravelOptionMode='ECONOMY'|'BALANCED'|'EXPERIENCE';
export type TravelOption={mode:TravelOptionMode;rank:number;score:number;estimatedVnd:number;
  budgetVnd:number;overBudgetVnd:number;daysCount:number;sightseeingCount:number;
  routeKm:number|null;feasibility:string;hotel:{id:string;name:string}|null;
  strengths:string[];limitations:string[];assumptions:string[]};
export type ListingDecision={score:number;rank:number;strengths:string[];limitations:string[]};
export type ItineraryDecisionSignal={code:'OVER_BUDGET'|'SCHEDULE_CONFLICT'|'LONG_AERIAL_ROUTE'|'PRICE_DATA_GAP';
  detail:string;suggestion:string};

const unique=(values:string[])=>[...new Set(values)].slice(0,4);
const eligible=(place:PlaceData,city:string)=>place.status==='APPROVED'&&
  (!place.businessId||place.business?.status==='ACTIVE')&&matchesLocation(place,city);
const underBudget=(plan:GeneratedItinerary)=>plan.totalEstimatedCostVND<=plan.totalBudgetUserVND;

export function itineraryDecisionSignals(plan:GeneratedItinerary):ItineraryDecisionSignal[]{
  const signals:ItineraryDecisionSignal[]=[];
  if(plan.overBudgetVND>0)signals.push({code:'OVER_BUDGET',
    detail:`Dự toán vượt ngân sách nhóm ${plan.overBudgetVND.toLocaleString('vi-VN')} VND.`,
    suggestion:'Có thể so sánh phương án tiết kiệm hoặc giảm hoạt động; ngân sách bạn nhập vẫn giữ nguyên.'});
  if(plan.planning?.feasibility==='INFEASIBLE'||plan.planning?.feasibility==='PARTIALLY_FEASIBLE')
    signals.push({code:'SCHEDULE_CONFLICT',
      detail:`Planner ghi ${(plan.constraintViolations||[]).length} ràng buộc chưa đáp ứng và trạng thái ${plan.planning.feasibility}.`,
      suggestion:'Có thể giảm số điểm tham quan hoặc tăng thời gian nếu bạn đồng ý.'});
  const route=plan.planning?.route.afterKm;
  if(typeof route==='number'&&route/Math.max(1,plan.daysCount)>80)
    signals.push({code:'LONG_AERIAL_ROUTE',
      detail:`Quãng đường chim bay giữa các điểm bình quân ${(route/plan.daysCount).toFixed(1)} km/ngày; đường bộ có thể dài hơn.`,
      suggestion:'Có thể chọn ít điểm hơn hoặc nhóm các điểm gần nhau để Planner tính lại.'});
  if((plan.costAssumptions||[]).some(value=>/thiếu giá catalog|giả định planner/i.test(value)))
    signals.push({code:'PRICE_DATA_GAP',
      detail:'Một số hạng mục dùng giả định Planner vì catalog thiếu giá đủ điều kiện.',
      suggestion:'Cần xác nhận giá với dịch vụ trước khi quyết định hoặc đặt chỗ.'});
  return signals.slice(0,4);
}

/** Compare one public category in one destination; no inferred distance or price unit. */
export function rankTravelListings(places:PlaceData[],input:{destinationCity:string;preferences:string[];
  focus?:'PRICE'|'QUALITY'|'PREFERENCES'|'DISTANCE'|'PACE'|null}):Map<string,ListingDecision>{
  const scoped=places.filter(place=>eligible(place,input.destinationCity));
  if(scoped.length<2||new Set(scoped.map(place=>place.category)).size!==1)return new Map();
  const quality=input.focus==='QUALITY'?0.75:input.focus==='PREFERENCES'?0.35:0.55;
  const priced=scoped.filter(place=>place.catalogPriceAvailable!==false&&
    typeof place.priceFrom==='number'&&Number.isFinite(place.priceFrom)&&place.priceFrom>=0);
  const comparablePrices=priced.length===scoped.length&&priced.length>1;
  const low=comparablePrices?Math.min(...priced.map(place=>place.priceFrom!)):0;
  const high=comparablePrices?Math.max(...priced.map(place=>place.priceFrom!)):0;
  const priceWeight=input.focus==='PRICE'?0.25:0.05;
  const ranked=RecommendationService.recommendPlaces(scoped,{destinationCity:input.destinationCity,
    preferences:input.preferences,dailyBudgetPerPerson:0,
    weights:{quality,preference:1-quality,budget:0,distance:0}});
  const sorted=ranked.map(item=>({item,score:Math.round(100*(
    item.score*(comparablePrices?1-priceWeight:1)+
    (comparablePrices?priceWeight*(high===low?1:(high-item.place.priceFrom!)/(high-low)):0)))}))
    .sort((a,b)=>b.score-a.score||a.item.place.id.localeCompare(b.item.place.id));
  return new Map(sorted.map(({item,score},index)=>{
    const place=item.place;
    const strengths:string[]=[];
    if(item.matchedPreferences.length)strengths.push(`Khớp sở thích: ${item.matchedPreferences.slice(0,3).join(', ')}.`);
    if(place.reviewCount>=5&&typeof place.rating==='number')
      strengths.push(`Catalog ghi ${place.rating}/5 từ ${place.reviewCount} đánh giá; ý kiến khách không phải bảo đảm chất lượng.`);
    if(place.amenities?.length)strengths.push(`Tiện ích đã ghi trong catalog: ${place.amenities.slice(0,3).join(', ')}.`);
    if(comparablePrices&&place.priceFrom===low)
      strengths.push('Mức giá tham khảo catalog thấp nhất trong nhóm cùng loại; chưa xác minh đơn vị giá.');
    if(!strengths.length)strengths.push('Dịch vụ đủ điều kiện công bố tại điểm đến đã chọn.');
    const limitations:string[]=[];
    if(place.reviewCount<5)limitations.push(`Chỉ có ${place.reviewCount||0} đánh giá trong catalog; chưa đủ căn cứ kết luận chất lượng.`);
    if(place.catalogPriceAvailable===false||typeof place.priceFrom!=='number')limitations.push('Chưa có giá catalog hợp lệ để so sánh.');
    else limitations.push('Giá catalog là mức tham khảo; đơn vị giá và tổng tiền thực tế cần xác nhận.');
    limitations.push('Chưa xác minh còn chỗ và khoảng cách đường bộ theo ngày đi.');
    return [place.id,{score,rank:index+1,strengths:unique(strengths),limitations:unique(limitations)}];
  }));
}

/** Three read-only Planner runs over the same canonical catalog and unchanged group budget. */
export async function compareTravelOptions(input:PlannerInput,catalog:PlaceData[],
  planner:(input:PlannerInput,options:{catalog:PlaceData[];hybridCandidateIds?:string[]})=>Promise<GeneratedItinerary>,
  hybridCandidateIds:string[]=[]):Promise<TravelOption[]>{
  const scoped=catalog.filter(place=>eligible(place,input.destinationCity));
  const pinnedHotel=(input.mandatoryPlaceIds||[]).some(id=>scoped.some(place=>place.id===id&&place.category==='hotel'));
  const pricedHotels=scoped.filter(place=>place.category==='hotel'&&place.catalogPriceAvailable!==false&&
    typeof place.priceFrom==='number'&&Number.isFinite(place.priceFrom)&&place.priceFrom>=0)
    .sort((a,b)=>a.priceFrom!-b.priceFrom!||a.id.localeCompare(b.id));
  const economicalHotel=!pinnedHotel?pricedHotels[0]:undefined;
  const candidateSet=new Set(scoped.filter(place=>['attraction','tour'].includes(place.category)).map(place=>place.id));
  const hints=[...new Set(hybridCandidateIds.filter(id=>candidateSet.has(id)))].slice(0,20);
  const specs:Array<{mode:TravelOptionMode;pace:PlannerInput['pacing'];hotel?:PlaceData}>=[
    {mode:'ECONOMY',pace:'relaxed',hotel:economicalHotel},
    {mode:'BALANCED',pace:'balanced'},
    {mode:'EXPERIENCE',pace:'packed'},
  ];
  const generated=await Promise.all(specs.map(async spec=>{
    const next:PlannerInput={...input,pacing:spec.pace,totalBudget:input.totalBudget,
      mandatoryPlaceIds:[...new Set([...(input.mandatoryPlaceIds||[]),...(spec.hotel?[spec.hotel.id]:[])])],
      excludedPlaceIds:[...(input.excludedPlaceIds||[])]};
    const plan=await planner(next,{catalog:scoped,...(hints.length?{hybridCandidateIds:hints}:{})});
    const sightseeing=plan.days.flatMap(day=>day.activities.filter(activity=>activity.category==='sightseeing'));
    const routeKm=plan.planning?.route.afterKm??null;
    const selected=scoped.filter(place=>plan.selectedPlaceIds.includes(place.id));
    const matched=RecommendationService.recommendPlaces(selected.filter(place=>['attraction','tour'].includes(place.category)),
      {destinationCity:input.destinationCity,preferences:input.preferences||[],
        dailyBudgetPerPerson:input.totalBudget/Math.max(1,input.adults+input.children*.7)/Math.max(1,plan.daysCount)});
    const preferenceScore=matched.length?matched.reduce((sum,item)=>sum+item.breakdown.preferenceScore,0)/matched.length:0;
    const rated=RecommendationService.recommendPlaces(scoped.filter(place=>
      plan.selectedPlaceIds.includes(place.id)||place.id===plan.hotelSuggestion?.id),
      {destinationCity:input.destinationCity,preferences:input.preferences||[],dailyBudgetPerPerson:0});
    const qualityScore=rated.length?rated.reduce((sum,item)=>sum+item.breakdown.qualityScore,0)/rated.length:0;
    const feasibility=plan.planning?.feasibility||'DATA_INSUFFICIENT';
    const routePerDay=routeKm===null?null:routeKm/Math.max(1,plan.daysCount);
    const score=Math.max(0,Math.min(100,Math.round(
      45+preferenceScore*15+qualityScore*10+(spec.pace===input.pacing?5:0)+
      (underBudget(plan)?Math.min(10,(input.totalBudget-plan.totalEstimatedCostVND)/Math.max(1,input.totalBudget)*20):-35)-
      (feasibility==='INFEASIBLE'?30:feasibility==='PARTIALLY_FEASIBLE'?15:feasibility==='DATA_INSUFFICIENT'?5:0)-
      (routePerDay===null?0:Math.min(20,Math.max(0,routePerDay-40)/4)))));
    const strengths:string[]=[];
    if(underBudget(plan))strengths.push(`Dự toán trong ngân sách nhóm ${input.totalBudget.toLocaleString('vi-VN')} VND.`);
    if(spec.hotel&&plan.hotelSuggestion?.id===spec.hotel.id)
      strengths.push(`Khách sạn có giá tham khảo catalog thấp nhất trong các khách sạn đủ điều kiện tại điểm đến.`);
    if(preferenceScore>0)strengths.push(`Điểm tham quan có bằng chứng khớp sở thích đã nêu trong dữ liệu TravelGo.`);
    if(rated.some(item=>item.place.reviewCount>0))strengths.push('Điểm chất lượng có tham chiếu đánh giá trong catalog; không phải bảo đảm trải nghiệm.');
    if(spec.pace===input.pacing)strengths.push(`Nhịp lịch trùng nhịp bạn đã chọn.`);
    if(!strengths.length)strengths.push(`Planner đã sắp xếp ${sightseeing.length} lượt tham quan từ catalog đủ điều kiện.`);
    const limitations:string[]=[];
    if(plan.overBudgetVND>0)limitations.push(`Vượt ngân sách ${plan.overBudgetVND.toLocaleString('vi-VN')} VND; chưa tự nâng ngân sách.`);
    if(feasibility!=='FEASIBLE_UNDER_ASSUMPTIONS')limitations.push(`Tính khả thi: ${feasibility}; cần kiểm tra các ràng buộc Planner.`);
    if(routePerDay!==null&&routePerDay>80)limitations.push(`Quãng đường chim bay bình quân ${routePerDay.toFixed(1)} km/ngày; đường thực tế có thể dài hơn.`);
    if(scoped.some(place=>plan.selectedPlaceIds.includes(place.id)&&place.catalogPriceAvailable===false)||
      plan.hotelSuggestion?.catalogPriceAvailable===false)limitations.push('Một số dịch vụ thiếu giá catalog; Planner dùng giả định có ghi nguồn.');
    if(rated.some(item=>item.place.reviewCount>0&&item.place.reviewCount<5))
      limitations.push('Một số điểm có rất ít đánh giá; chưa đủ để kết luận chất lượng ổn định.');
    if(!limitations.length)limitations.push('Giá, giờ mở cửa, tuyến đường và còn chỗ cần xác nhận trước khi đặt.');
    return {mode:spec.mode,rank:0,score,estimatedVnd:plan.totalEstimatedCostVND,
      budgetVnd:input.totalBudget,overBudgetVnd:plan.overBudgetVND,daysCount:plan.daysCount,
      sightseeingCount:sightseeing.length,routeKm,
      feasibility,hotel:plan.hotelSuggestion?{id:plan.hotelSuggestion.id,name:plan.hotelSuggestion.name}:null,
      strengths:unique(strengths),limitations:unique(limitations),
      assumptions:unique(plan.costAssumptions||[])} satisfies TravelOption;
  }));
  const ranked=[...generated].sort((a,b)=>b.score-a.score||a.estimatedVnd-b.estimatedVnd||a.mode.localeCompare(b.mode));
  ranked.forEach((option,index)=>option.rank=index+1);
  return ranked;
}
