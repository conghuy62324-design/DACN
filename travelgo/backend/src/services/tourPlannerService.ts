import {TIME_AWARE_V2,minuteText,pacePolicy,schedulePlannerDay,catalogFingerprint,validCoordinate,routeDistance,type PlannerScheduling,type TravelPace} from '../utils/plannerScheduling.js';
import {prepareTripSnapshot} from '../utils/tripSnapshot.js';
import { PlaceData } from './placeService.js';
import { RecommendationRepository } from '../repositories/recommendationRepository.js';
import { RecommendationService } from './recommendationService.js';
import { GeoService } from './geoService.js';
import type { TravelPreference } from '../utils/travelPreferences.js';
import { HttpError } from '../utils/httpError.js';
import { calculatePlannerDays, validatePlannerInput } from '../utils/plannerValidation.js';
import { assessPlannerBudget } from '../utils/plannerFeasibility.js';
import {matchesLocation,resolveLocation} from '../geography/vietnam.js';

export interface PlannerInput {
  departureCity: string;
  destinationCity: string;
  startDate: string;
  endDate: string;
  adults: number;
  children: number;
  totalBudget: number; // VNĐ
  transportation: 'car' | 'motorbike' | 'flight';
  preferences: TravelPreference[];
  pacing: TravelPace;
  planningVersion?:typeof TIME_AWARE_V2;
  arrivalTime?:string;departureTime?:string;excludedPlaceIds?:string[];
  mandatoryPlaceIds?: string[];
  variationSeed?: number;
  previousPlaceIds?: string[];
}

export interface ItineraryActivity {
  id: string;
  placeId?: string;
  timeSlot: 'morning' | 'lunch' | 'afternoon' | 'dinner' | 'evening';
  title: string;
  description: string;
  category: 'sightseeing' | 'food' | 'hotel' | 'leisure';
  durationMinutes: number;
  estimatedCostVND: number;
  costSource?: string;
  latitude: number | null;
  longitude: number | null;
  startMinute?:number;endMinute?:number;expectedStart?:string;expectedEnd?:string;
  schedulingSource?:string;transitBeforeMinutes?:number;transitBasis?:string;bufferBeforeMinutes?:number;openingHoursStatus?:string;
  imageUrl?: string;
  recommendationReason?: string;
  aerialDistanceToNextKm?: number;
  estimatedTransitMinutes?: number;
  transportKind?: 'car' | 'motorbike' | 'flight';
  transitOrigin?: { name: string; latitude: number; longitude: number };
  transitDestination?: { name: string; latitude: number; longitude: number };
}

export interface ItineraryDay {
  dayNumber: number;
  date: string;
  themeTitle: string;
  activities: ItineraryActivity[];
  dayEstimatedCostVND: number;
  lodgingNights: number;
  lodgingEstimatedCostVND: number; // Whole-group estimate, separate from activities.
  lodgingCostSource?: string;
  centroid: { latitude: number | null; longitude: number | null };
  travelWindow?:{start:number;end:number};
}

export interface GeneratedItinerary {
  id: string;
  title: string;
  departureCity: string;
  destinationCity: string;
  startDate: string;
  endDate: string;
  daysCount: number;
  nightsCount: number;
  costBasis: 'GROUP_VND_V1';
  costAssumptions: string[];
  transportation: PlannerInput['transportation'];
  adults: number;
  children: number;
  pacing: 'relaxed' | 'balanced' | 'packed';
  preferences: TravelPreference[];
  totalBudgetUserVND: number;
  totalEstimatedCostVND: number;
  costDifferenceVND: number;
  budgetStatus: 'within_budget' | 'over_budget';
  overBudgetVND: number;
  constraintViolations: string[];
  budgetAdvice: string;
  days: ItineraryDay[];
  summary: string;
  hotelSuggestion?: PlaceData;
  selectedPlaceIds: string[];
  createdAt: string;
  planningVersion?:typeof TIME_AWARE_V2;
  planning?:PlannerScheduling;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** Internal retrieval hint only; never expands the canonical, destination-filtered Planner catalog. */
export function prioritizePlannerCandidates<T extends {id:string}>(ranked:T[],candidateIds?:string[]):T[]{
  if(!candidateIds?.length)return ranked;
  if(candidateIds.length>20||candidateIds.some(id=>!UUID_PATTERN.test(id)))
    throw new HttpError(400,'Danh sách ứng viên Planner không hợp lệ.','PLANNER_CANDIDATES_INVALID');
  const wanted=new Set(candidateIds);
  return [...ranked.filter(p=>wanted.has(p.id)),...ranked.filter(p=>!wanted.has(p.id))];
}
const MAX_MANDATORY_PLACES = 10;
const normalizedText = (value: unknown) => String(value ?? '').normalize('NFC').trim().toLocaleLowerCase('vi-VN');

function isPubliclyEligible(place: PlaceData): boolean {
  const candidate = place as PlaceData & {
    status?: string;
    businessId?: string | null;
    business?: { status?: string } | null;
  };
  if (candidate.status && candidate.status !== 'APPROVED') return false;
  if (!candidate.businessId) return true;
  return candidate.business?.status === 'ACTIVE';
}

function matchesDestination(place: PlaceData, destinationCity: string): boolean {
  if(resolveLocation(destinationCity))return matchesLocation(place,destinationCity);
  const destination = normalizedText(destinationCity);
  return [place.city, place.province].some((value) => {
    const location = normalizedText(value);
    return Boolean(location && destination) && location === destination;
  });
}

export class TourPlannerService {
  /** Internal, read-only edit of one server-held plan. Other days remain byte-identical. */
  public static async replanItinerary(rawInput:PlannerInput,baseline:GeneratedItinerary,edit:{dayNumber:number;pace?:TravelPace;removePlaceId?:string;removeActivityId?:string;replacementRestaurantId?:string;departureTime?:string},options:{catalog:PlaceData[]}):Promise<GeneratedItinerary>{
    const input=validatePlannerInput(rawInput),rows=options.catalog;
    if(input.planningVersion!==TIME_AWARE_V2||baseline.planningVersion!==TIME_AWARE_V2||!baseline.planning||baseline.costBasis!=='GROUP_VND_V1')throw new HttpError(409,'Cần bản lập lịch có giờ còn hiệu lực.','PLANNER_BASELINE_UNSUPPORTED');
    const sameLocation=(a:string,b:string)=>(resolveLocation(a)?.id||normalizedText(a))===(resolveLocation(b)?.id||normalizedText(b));
    if(!sameLocation(input.destinationCity,baseline.destinationCity)||!sameLocation(input.departureCity,baseline.departureCity)||input.startDate!==baseline.startDate||input.endDate!==baseline.endDate||input.adults!==baseline.adults||input.children!==baseline.children||input.totalBudget!==baseline.totalBudgetUserVND||input.transportation!==baseline.transportation)throw new HttpError(409,'Thông tin chuyến đã thay đổi; cần tạo lại trước khi sửa cục bộ.','PLANNER_BASELINE_STALE');
    const verifiedSnapshot=prepareTripSnapshot(baseline);if(Number(verifiedSnapshot.estimatedCostVND)!==baseline.totalEstimatedCostVND)throw new HttpError(409,'Chi phí snapshot không còn nhất quán.','PLANNER_BASELINE_STALE');
    const sourceIds=[...baseline.selectedPlaceIds,...(baseline.hotelSuggestion?[baseline.hotelSuggestion.id]:[])];
    if(catalogFingerprint(rows,sourceIds)!==baseline.planning.catalogFingerprint)throw new HttpError(409,'Catalog của lịch trình đã thay đổi.','PLANNER_BASELINE_STALE');
    if(!Number.isSafeInteger(edit.dayNumber)||edit.dayNumber<1||edit.dayNumber>baseline.daysCount)throw new HttpError(400,'Ngày cần sửa chưa hợp lệ.','INVALID_REPLAN_DAY');
    const oldDay=baseline.days[edit.dayNumber-1],mandatory=baseline.planning.mandatoryIds;
    if(edit.removePlaceId&&(!oldDay.activities.some(a=>a.placeId===edit.removePlaceId)||mandatory.includes(edit.removePlaceId)))throw new HttpError(422,'Không thể bỏ địa điểm bắt buộc hoặc ngoài ngày được chọn.','REPLAN_SELECTION_CONFLICT');
    const removedActivity=edit.removeActivityId?oldDay.activities.find(a=>a.id===edit.removeActivityId):undefined;
    if(edit.removeActivityId&&(!removedActivity||removedActivity.placeId&&mandatory.includes(removedActivity.placeId)||removedActivity.category==='hotel'||removedActivity.category==='leisure'))throw new HttpError(422,'Hoạt động cần giữ theo lựa chọn hoặc chính sách; chưa thể bỏ.','REPLAN_SELECTION_CONFLICT');
    if(removedActivity?.category==='sightseeing')edit={...edit,removePlaceId:removedActivity.placeId};
    const excluded=[...new Set([...(input.excludedPlaceIds||[]),...baseline.days.filter(d=>d.dayNumber!==edit.dayNumber).flatMap(d=>d.activities.filter(a=>a.category==='sightseeing').map(a=>a.placeId!)),...(edit.removePlaceId?[edit.removePlaceId]:[]),...(edit.replacementRestaurantId?oldDay.activities.filter(a=>a.category==='food'&&a.placeId!==edit.replacementRestaurantId).map(a=>a.placeId!).filter(Boolean):[])])];
    const pinned=mandatory.filter(id=>oldDay.activities.some(a=>a.placeId===id));
    if(edit.replacementRestaurantId){const restaurant=rows.find(p=>p.id===edit.replacementRestaurantId);if(!restaurant||restaurant.category!=='restaurant'||mandatory.some(id=>oldDay.activities.some(a=>a.placeId===id&&a.category==='food')&&id!==restaurant.id))throw new HttpError(422,'Nhà hàng thay thế chưa hợp lệ hoặc xung đột lựa chọn bắt buộc.','REPLAN_SELECTION_CONFLICT');pinned.push(restaurant.id);}
    if(baseline.hotelSuggestion)pinned.push(baseline.hotelSuggestion.id);
    const retainTarget=!!(edit.removePlaceId||edit.replacementRestaurantId||edit.departureTime||edit.pace==='relaxed'||edit.removeActivityId);
    const targetSights=oldDay.activities.filter(a=>a.category==='sightseeing'&&a.placeId!==edit.removePlaceId).map(a=>a.placeId!);
    const targetCatalog=retainTarget?rows.filter(p=>!['attraction','tour'].includes(p.category)||targetSights.includes(p.id)):rows;
    const updated=await this.generatePersonalizedItinerary({...input,startDate:oldDay.date,endDate:oldDay.date,pacing:edit.pace||input.pacing,mandatoryPlaceIds:[...new Set(pinned)],excludedPlaceIds:excluded,arrivalTime:edit.dayNumber===1?input.arrivalTime:undefined,departureTime:edit.departureTime||(edit.dayNumber===baseline.daysCount?input.departureTime:undefined)},{catalog:targetCatalog,allowEmptySightseeing:true,omittedSlots:removedActivity?.category==='food'?[removedActivity.timeSlot]:undefined});
    const day=structuredClone(updated.days[0]);if(!oldDay.activities.some(a=>a.category==='hotel'))day.activities=day.activities.filter(a=>a.category!=='hotel');day.dayNumber=oldDay.dayNumber;day.date=oldDay.date;day.themeTitle=oldDay.themeTitle;
    for(const activity of day.activities)activity.id=activity.id.replace(/^act-1-/,`act-${edit.dayNumber}-`);
    day.lodgingNights=oldDay.lodgingNights;day.lodgingEstimatedCostVND=oldDay.lodgingEstimatedCostVND;day.lodgingCostSource=oldDay.lodgingCostSource;day.dayEstimatedCostVND=day.activities.reduce((n,a)=>n+a.estimatedCostVND,0)+day.lodgingEstimatedCostVND;
    const result=structuredClone(baseline);result.days[edit.dayNumber-1]=day;result.totalEstimatedCostVND=result.days.reduce((n,d)=>n+d.dayEstimatedCostVND,0);Object.assign(result,assessPlannerBudget(result.totalBudgetUserVND,result.totalEstimatedCostVND));
    result.selectedPlaceIds=[...new Set(result.days.flatMap(d=>d.activities.map(a=>a.placeId).filter((id):id is string=>!!id)))];
    if(mandatory.some(id=>!result.selectedPlaceIds.includes(id)))throw new HttpError(422,'Chưa giữ đủ địa điểm bắt buộc.','MANDATORY_PLACE_SCHEDULING_FAILED');
    const retainedCoordinatesKnown=result.days.filter(d=>d.dayNumber!==edit.dayNumber).flatMap(d=>d.activities.filter(a=>a.category==='sightseeing')).every(validCoordinate);
    const retainedDistance=result.days.filter(d=>d.dayNumber!==edit.dayNumber).reduce((n,d)=>n+routeDistance(d.activities.filter(a=>a.category==='sightseeing').map(a=>rows.find(p=>p.id===a.placeId)),rows.find(p=>p.id===result.hotelSuggestion?.id)),0);
    result.planning={...result.planning!,feasibility:result.overBudgetVND?'PARTIALLY_FEASIBLE':updated.planning!.feasibility,warnings:[...new Set([...result.planning!.warnings,...updated.planning!.warnings,'LOCAL_REPLAN_OTHER_DAYS_RETAINED'])],route:{beforeKm:retainedCoordinatesKnown&&updated.planning!.route.beforeKm!==null?Number((retainedDistance+updated.planning!.route.beforeKm).toFixed(2)):null,afterKm:retainedCoordinatesKnown&&updated.planning!.route.afterKm!==null?Number((retainedDistance+updated.planning!.route.afterKm).toFixed(2)):null,basis:'HAVERSINE_SAME_CANDIDATES'},catalogFingerprint:catalogFingerprint(rows,[...result.selectedPlaceIds,...(result.hotelSuggestion?[result.hotelSuggestion.id]:[])]),replanning:{changedDays:[edit.dayNumber],unchangedDays:result.days.filter(d=>d.dayNumber!==edit.dayNumber).map(d=>d.dayNumber)}};
    if(result.planning!.warnings.some(w=>/CONFLICT|OUTSIDE|PARTIAL_DAY/.test(w)))result.planning!.feasibility='PARTIALLY_FEASIBLE';
    result.summary=`Đã lập lại ngày ${edit.dayNumber}; các ngày còn lại được giữ nguyên. Chưa lưu hoặc thay đổi Trip.`;
    return result;
  }
  /**
   * Tính số ngày từ ngày bắt đầu đến ngày kết thúc
   */
  public static calculateDaysBetween(startDateStr: string, endDateStr: string): number {
    return calculatePlannerDays(startDateStr, endDateStr);
  }

  public static async generateSmartItinerary(
    input: PlannerInput
  ): Promise<GeneratedItinerary> {
    return this.generatePersonalizedItinerary(input);
  }

  /**
   * Tạo lịch trình cá nhân hóa thông minh
   */
  public static async generatePersonalizedItinerary(
    rawInput: PlannerInput,
    options?: { catalog: PlaceData[];allowEmptySightseeing?:boolean;omittedSlots?:ItineraryActivity['timeSlot'][];hybridCandidateIds?:string[] }
  ): Promise<GeneratedItinerary> {
    const input = validatePlannerInput(rawInput);
    const timeAware=input.planningVersion===TIME_AWARE_V2,policy=pacePolicy(input.pacing),dayCapacity=timeAware?policy.maxSightseeing:5;
    const scheduleWarnings:string[]=[],route:{beforeKm:number|null;afterKm:number|null}={beforeKm:0,afterKm:0};
    const daysCount = this.calculateDaysBetween(input.startDate, input.endDate);
    const nightsCount = Math.max(daysCount - 1, 0);
    const totalPassengers = input.adults + input.children * 0.7;
    const dailyBudgetPerPerson = input.totalBudget / totalPassengers / daysCount;
    const groupCost = (perAdultEquivalent: number): number => {
      const amount = Math.round(perAdultEquivalent * totalPassengers);
      if (!Number.isSafeInteger(amount) || amount < 0) {
        throw new HttpError(400, 'Chi phí ước tính vượt giới hạn tính toán an toàn.', 'PLANNER_COST_LIMIT_EXCEEDED');
      }
      return amount;
    };
    // Preserve genuine zero. Missing values stay missing even if a public serializer
    // normalizes them to zero; the repository carries availability separately.
    const priceEstimate = (place: PlaceData | null | undefined, fallback: number, unit: string) => {
      const price = place?.priceFrom;
      const available = place?.catalogPriceAvailable !== false &&
        typeof price === 'number' && Number.isFinite(price) && price >= 0;
      return {
        amount: available ? price : fallback,
        source: available
          ? `Catalog priceFrom (${place!.name}): ${price} VND; giả định ${unit}, chưa xác minh đơn vị/giá dịch vụ.`
          : `Giả định planner T11-B: ${fallback} VND/${unit}; ${place?.name ?? 'chưa chọn dịch vụ'} thiếu giá catalog hợp lệ, chưa xác minh.`,
      };
    };

    // 1. Lấy tất cả dữ liệu địa điểm, nhà hàng và khách sạn
    // Internal service seam for request-scoped catalog constraints. HTTP never supplies catalog rows.
    const catalog = options?.catalog ?? await RecommendationRepository.getApprovedPlaces();
    const allPlaces = catalog.filter(isPubliclyEligible).filter(p=>!timeAware||!input.excludedPlaceIds?.includes(p.id));
    const rawMandatoryIds = input.mandatoryPlaceIds ?? [];
    if (!Array.isArray(rawMandatoryIds)) {
      throw new HttpError(400, 'mandatoryPlaceIds phải là một danh sách Place ID.', 'INVALID_MANDATORY_PLACE_IDS');
    }
    if (rawMandatoryIds.length > MAX_MANDATORY_PLACES) {
      throw new HttpError(400, `Chỉ được chọn tối đa ${MAX_MANDATORY_PLACES} địa điểm bắt buộc.`, 'MANDATORY_PLACE_LIMIT_EXCEEDED');
    }
    if (rawMandatoryIds.some((id) => typeof id !== 'string' || !UUID_PATTERN.test(id))) {
      throw new HttpError(400, 'Một hoặc nhiều Place ID không đúng định dạng UUID.', 'INVALID_MANDATORY_PLACE_ID');
    }
    const mandatoryIds = [...new Set(rawMandatoryIds)];
    const mandatoryPlaces = mandatoryIds.map((id) => {
      const place = allPlaces.find((candidate) => candidate.id === id);
      if (!place) {
        throw new HttpError(422, 'Địa điểm bắt buộc không tồn tại hoặc không còn đủ điều kiện hiển thị.', 'MANDATORY_PLACE_UNAVAILABLE');
      }
      if (!matchesDestination(place, input.destinationCity)) {
        throw new HttpError(422, `Địa điểm "${place.name}" không thuộc điểm đến ${input.destinationCity}.`, 'MANDATORY_PLACE_DESTINATION_MISMATCH');
      }
      return place;
    });

    const mandatoryAttractions = mandatoryPlaces.filter((place) => place.category === 'tour' || place.category === 'attraction');
    const mandatoryRestaurants = mandatoryPlaces.filter((place) => place.category === 'restaurant');
    const mandatoryHotels = mandatoryPlaces.filter((place) => place.category === 'hotel');
    if (
      mandatoryAttractions.length > daysCount * dayCapacity ||
      mandatoryRestaurants.length > daysCount ||
      mandatoryHotels.length > 1
    ) {
      throw new HttpError(
        422,
        `Lịch trình ${daysCount} ngày không đủ chỗ cho các địa điểm bắt buộc đã chọn.`,
        'MANDATORY_PLACE_CAPACITY_EXCEEDED',
      );
    }

    // Tách riêng danh mục
    const destinationPlaces = allPlaces.filter((place) => matchesDestination(place, input.destinationCity));
    const attractionCandidates = destinationPlaces.filter(
      (p) => p.category === 'tour' || p.category === 'attraction'
    );
    if (!attractionCandidates.length&&!options?.allowEmptySightseeing) {
      throw new HttpError(422,
        `Chưa đủ dữ liệu để tạo lịch trình tham quan tại ${input.destinationCity}: không có điểm tham quan hợp lệ. Hãy sửa yêu cầu hoặc chọn điểm đến khác rồi tạo lại.`,
        'NO_SIGHTSEEING_FOR_DESTINATION');
    }
    const restaurantCandidates = destinationPlaces.filter((p) => p.category === 'restaurant');
    const hotelCandidates = destinationPlaces.filter((p) => p.category === 'hotel');

    // 2. Chạy thuật toán Recommendation cho điểm tham quan
    const recommendedAttractions = RecommendationService.recommendPlaces(
      attractionCandidates,
      {
        destinationCity: input.destinationCity,
        preferences: input.preferences,
        dailyBudgetPerPerson,
      }
    );

    // 3. Khách sạn lưu trú phù hợp (chọn trước để làm điểm neo tối ưu lộ trình từng ngày)
    const mandatorySet = new Set(mandatoryIds);
    const recommendedHotels = RecommendationService.recommendPlaces(
      hotelCandidates,
      {
        destinationCity: input.destinationCity,
        preferences: ['Nghỉ dưỡng', ...input.preferences],
        dailyBudgetPerPerson: dailyBudgetPerPerson * 0.8,
      }
    );
    const initialHotel = mandatoryHotels[0] || recommendedHotels.find((result) => !mandatorySet.has(result.place.id))?.place;

    // 4. Phân cụm các điểm tham quan theo hướng/cụm địa lý (Angular Corridor + 2-opt TSP)
    let ranked=prioritizePlannerCandidates(recommendedAttractions.map(r=>r.place),options?.hybridCandidateIds);
    // Source classifications support preferences, never listing names.
    if(timeAware&&input.preferences.some(p=>p==='thien-nhien'||p==='van-hoa')){
      const supports=(p:PlaceData)=>input.preferences.some(pref=>pref==='thien-nhien'?(p.highlights||[]).some(h=>/thiên nhiên|nature/i.test(h)):pref==='van-hoa'?(p.highlights||[]).some(h=>/văn hóa|lịch sử|culture|history/i.test(h)):false);
      ranked=[...ranked.filter(supports),...ranked.filter(p=>!supports(p))];
    }

    // Loại bỏ các địa điểm trùng tên/cùng danh thắng (giữ bản đánh giá cao hơn),
    // ưu tiên địa danh thật nổi tiếng (isCuratedReal) trong cụm trung tâm điểm đến (<= 22 km),
    // hạn chế nhảy xa > 45 km sang tỉnh/khu vực cũ sáp nhập trừ khi người dùng chọn bắt buộc.
    const cityNorm = normalizedText(input.destinationCity);
    const landmarkKey = (name: string): string => {
      let s = normalizedText(name)
        .replace(/\([^)]*\)/g, ' ')
        .replace(/[–—-]/g, ' ')
        .replace(/po\s+nagar/g, 'ponagar')
        .replace(new RegExp(cityNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), ' ')
        .replace(/\b(?:khu du lịch|khu bảo tồn biển|tượng phật trắng|cát trắng hoang sơ|tắm bùn trên đảo|con đường giữa biển|đảo|bãi biển|biển trung tâm|vịnh|thành phố|gần|khánh hòa|đà nẵng|quảng nam|lâm đồng|kiên giang|an giang|quảng ninh|lào cai|bình định|gia lai|thừa thiên huế|di sản unesco|di tích lịch sử|kiến trúc cổ|cổ kính)\b/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const tokens = s.split(' ').filter((w) => w.length > 1);
      return tokens.slice(0, 3).join(' ') || normalizedText(name);
    };

    const isCuratedRealPlace = (p: PlaceData): boolean => {
      const meta = (p as any)?.catalogMetadata;
      return Boolean(meta && meta.isCuratedReal === true);
    };

    const validCityCoords = ranked.filter((p) => validCoordinate(p));
    const canonicalCityCoord = GeoService.getCityCoordinates(input.destinationCity);
    const hubCenter = canonicalCityCoord && validCityCoords.some((p) => GeoService.calculateHaversineDistance(canonicalCityCoord, p) <= 55)
      ? canonicalCityCoord
      : validCoordinate(initialHotel)
        ? { latitude: initialHotel!.latitude, longitude: initialHotel!.longitude }
        : validCityCoords.length
          ? GeoService.calculateCentroid(validCityCoords)
          : null;

    // Seeded variation helper khi người dùng tạo lại lịch trình (giữ nguyên xác định trong unit test khi không có variationSeed)
    const variationSeed = typeof rawInput?.variationSeed === 'number' && Number.isFinite(rawInput.variationSeed)
      ? rawInput.variationSeed
      : undefined;
    const previousPlaceSet = new Set<string>(
      Array.isArray(rawInput?.previousPlaceIds) ? rawInput.previousPlaceIds.map(String) : []
    );
    const hasVariation = variationSeed !== undefined || previousPlaceSet.size > 0;
    const seededHash01 = (id: string, salt = 0): number => {
      if (!hasVariation) return 0;
      const seed = ((variationSeed ?? 1337) ^ salt) >>> 0;
      let h = (2166136261 ^ seed) >>> 0;
      for (let i = 0; i < id.length; i++) {
        h ^= id.charCodeAt(i);
        h = Math.imul(h, 16777619) >>> 0;
      }
      return (h >>> 0) / 4294967296;
    };

    // Chỉ áp dụng ưu tiên curated khi catalog thực tế có gắn nhãn isCuratedReal (không ảnh hưởng mock unit tests)
    const hasCuratedMetadata = ranked.some((p) => isCuratedRealPlace(p));
    if (hasCuratedMetadata && !options?.hybridCandidateIds?.length) {
      const tierOf = (p: PlaceData): number => {
        const real = isCuratedRealPlace(p);
        const dist = hubCenter && validCoordinate(p)
          ? GeoService.calculateHaversineDistance(hubCenter, p)
          : 0;
        if (real && dist <= 25) return 0; // Địa danh thật ngay nội đô / cụm gần trung tâm
        if (real && dist <= 95) return 1; // Danh thắng thật nổi tiếng trong tỉnh (Thác Bản Giốc, Pác Bó, Na Hang, Tân Trào...)
        if (real) return 2; // Địa danh thật xa hơn trong tỉnh (chỉ lấy trước điểm sinh tự động)
        if (!real && dist <= 18) return 3; // Điểm bổ sung nội đô (chỉ dùng khi đã dùng hết điểm thật)
        return 4;
      };
      ranked = [...ranked].sort((a, b) => {
        const ta = tierOf(a);
        const tb = tierOf(b);
        if (ta !== tb) return ta - tb;
        if (hasVariation) {
          // Trong cùng bậc địa điểm thật: ưu tiên các điểm chưa xuất hiện ở lịch trình trước + xáo trộn có kiểm soát
          const prevA = previousPlaceSet.has(a.id) ? 1 : 0;
          const prevB = previousPlaceSet.has(b.id) ? 1 : 0;
          if (prevA !== prevB) return prevA - prevB;
          return seededHash01(b.id, 11) - seededHash01(a.id, 11);
        }
        return 0;
      });
    } else if (hasVariation && !options?.hybridCandidateIds?.length) {
      ranked = [...ranked].sort((a, b) => {
        const prevA = previousPlaceSet.has(a.id) ? 1 : 0;
        const prevB = previousPlaceSet.has(b.id) ? 1 : 0;
        if (prevA !== prevB) return prevA - prevB;
        return seededHash01(b.id, 17) - seededHash01(a.id, 17);
      });
    }

    const seenLandmarkKeys = new Set<string>(mandatoryAttractions.map((p) => landmarkKey(p.name)));
    const acceptedCoords: Array<{ latitude: number; longitude: number; key: string }> = mandatoryAttractions
      .filter((p) => validCoordinate(p))
      .map((p) => ({ latitude: p.latitude, longitude: p.longitude, key: landmarkKey(p.name) }));

    const dedupedRanked: PlaceData[] = [];
    for (const place of ranked) {
      if (mandatorySet.has(place.id)) continue;
      const key = landmarkKey(place.name);
      if (seenLandmarkKeys.has(key)) continue;
      if (validCoordinate(place)) {
        const keyWords = new Set(key.split(' ').filter((w) => w.length >= 2));
        const tooCloseDup = acceptedCoords.some((prev) => {
          const d = GeoService.calculateHaversineDistance(prev, place);
          if (d >= 0.15) return false;
          const prevWords = prev.key.split(' ').filter((w) => w.length >= 2);
          return prevWords.some((w) => keyWords.has(w));
        });
        if (tooCloseDup) continue;
        acceptedCoords.push({ latitude: place.latitude, longitude: place.longitude, key });
      }
      seenLandmarkKeys.add(key);
      dedupedRanked.push(place);
    }

    const neededSpots = daysCount * dayCapacity;
    const prioritizedPool = hasCuratedMetadata && !options?.hybridCandidateIds?.length
      ? dedupedRanked
      : (() => {
          const nearbyDeduped = hubCenter
            ? dedupedRanked.filter((p) => !validCoordinate(p) || GeoService.calculateHaversineDistance(hubCenter, p) <= 45)
            : dedupedRanked;
          const farDeduped = hubCenter
            ? dedupedRanked.filter((p) => validCoordinate(p) && GeoService.calculateHaversineDistance(hubCenter, p) > 45)
            : [];
          return nearbyDeduped.length + mandatoryAttractions.length >= neededSpots
            ? [...nearbyDeduped, ...farDeduped]
            : dedupedRanked;
        })();

    const spotsToSchedule = [
      ...mandatoryAttractions,
      ...prioritizedPool,
    ].slice(0, neededSpots);

    // 4b. AI chọn khách sạn thuận tiện nhất theo trọng tâm tuyến tham quan thực tế của lịch trình!
    const validScheduledSpots = spotsToSchedule.filter((p) => validCoordinate(p));
    let selectedHotel: PlaceData | undefined = initialHotel;
    let selectedHotelAvgDistKm: number | null = null;
    if (!mandatoryHotels[0] && validScheduledSpots.length > 0 && recommendedHotels.length > 0) {
      const routeCentroid = GeoService.calculateCentroid(validScheduledSpots);
      const hotelPool = recommendedHotels
        .map((r) => r.place)
        .filter((h) => !mandatorySet.has(h.id) && validCoordinate(h));

      if (hotelPool.length > 0) {
        let bestHotel = hotelPool[0];
        let bestScore = -Infinity;
        let bestAvgDist = 0;

        for (let idx = 0; idx < hotelPool.length; idx++) {
          const h = hotelPool[idx];
          const avgDist =
            validScheduledSpots.reduce((sum, s) => sum + GeoService.calculateHaversineDistance(h, s), 0) /
            validScheduledSpots.length;
          const centroidDist = GeoService.calculateHaversineDistance(h, routeCentroid);
          const effectiveDist = 0.65 * avgDist + 0.35 * centroidDist;

          // Điểm thuận tiện đường đi: ưu tiên khách sạn gần cụm điểm chơi (<= 3 km đạt điểm cao nhất)
          const proximityScore = 1 / (1 + Math.max(0, effectiveDist - 1.2) / 3.2);
          const ratingNorm = Math.min(1, Math.max(0, ((h.rating ?? 4.2) - 3.2) / 1.8));
          const reviewBoost = Math.min(1, Math.log10((h.reviewCount ?? 15) + 1) / 3);
          const rankNorm = 1 - idx / Math.max(hotelPool.length, 1);
          const curatedHotelBonus = isCuratedRealPlace(h) ? 0.45 : 0;
          const hotelPrevPenalty = hasVariation && previousPlaceSet.has(h.id) ? -0.18 : 0;
          const hotelVarJitter = hasVariation ? (seededHash01(h.id, 31) - 0.5) * 0.14 : 0;
          const qualityScore = 0.5 * ratingNorm + 0.2 * reviewBoost + 0.3 * rankNorm + curatedHotelBonus;

          const score = 0.62 * proximityScore + 0.38 * qualityScore + hotelPrevPenalty + hotelVarJitter;
          if (score > bestScore) {
            bestScore = score;
            bestHotel = h;
            bestAvgDist = avgDist;
          }
        }
        selectedHotel = bestHotel;
        selectedHotelAvgDistKm = Number(bestAvgDist.toFixed(1));
      }
    } else if (selectedHotel && validCoordinate(selectedHotel) && validScheduledSpots.length > 0) {
      const avgDist =
        validScheduledSpots.reduce((sum, s) => sum + GeoService.calculateHaversineDistance(selectedHotel!, s), 0) /
        validScheduledSpots.length;
      selectedHotelAvgDistKm = Number(avgDist.toFixed(1));
    }

    const dailyClusters = GeoService.clusterPlacesIntoDays(spotsToSchedule, daysCount, selectedHotel);

    // 5. Gợi ý nhà hàng "ăn ngon + tiện đường" cho từng bữa ăn
    const recommendedRestaurants = RecommendationService.recommendPlaces(
      restaurantCandidates,
      {
        destinationCity: input.destinationCity,
        preferences: ['am-thuc', ...input.preferences],
        dailyBudgetPerPerson: dailyBudgetPerPerson * 0.35,
      }
    ).map((result) => result.place);
    const restaurantsToSchedule = [
      ...mandatoryRestaurants,
      ...recommendedRestaurants.filter((place) => !mandatorySet.has(place.id)),
    ];

    // Gán trước các nhà hàng bắt buộc vào ngày có cụm tham quan gần nhất
    const mandatoryLunchByDay = new Map<number, PlaceData>();
    const usedRestaurantIds = new Set<string>();
    const dayCentroids = dailyClusters.map((cluster) => {
      const valid = cluster.filter((p) => validCoordinate(p));
      if (valid.length > 0) return GeoService.calculateCentroid(valid);
      if (validCoordinate(selectedHotel)) return { latitude: selectedHotel!.latitude, longitude: selectedHotel!.longitude };
      return null;
    });
    for (const mRest of mandatoryRestaurants) {
      let bestDay = 0;
      let bestDist = Infinity;
      for (let d = 0; d < daysCount; d++) {
        if (mandatoryLunchByDay.has(d)) continue;
        const c = dayCentroids[d];
        const dist = c && validCoordinate(mRest)
          ? GeoService.calculateHaversineDistance(c, mRest)
          : d;
        if (dist < bestDist) {
          bestDist = dist;
          bestDay = d;
        }
      }
      mandatoryLunchByDay.set(bestDay, mRest);
      usedRestaurantIds.add(mRest.id);
    }

    const computeAnchor = (points: Array<PlaceData | null | undefined>) => {
      const valid = points.filter((p): p is PlaceData => Boolean(p && validCoordinate(p)));
      return valid.length ? GeoService.calculateCentroid(valid) : null;
    };

    const detectCuisineTag = (name: string): string => {
      const n = normalizedText(name);
      if (/hải sản|ốc|tôm|cua|ghẹ/.test(n)) return 'seafood';
      if (/nem nướng/.test(n)) return 'nem_nuong';
      if (/bún cá|bún sứa|bánh canh/.test(n)) return 'noodle_soup';
      if (/cơm gà|cơm niêu|cơm/.test(n)) return 'rice';
      if (/bánh xèo|bánh căn/.test(n)) return 'banh_xeo';
      if (/bò nướng|nướng|lẩu|bbq/.test(n)) return 'grill';
      if (/gỏi cá/.test(n)) return 'goi_ca';
      if (/cà phê|ca phe|coffee|trà/.test(n)) return 'cafe';
      return 'other';
    };

    const pickSmartRestaurant = (
      prevStop: PlaceData | null | undefined,
      nextStop: PlaceData | null | undefined,
      fallbackIndex: number,
      avoidCuisineTags: Set<string> = new Set()
    ): { place: PlaceData | null; distanceKm: number | null; detourKm: number | null } => {
      if (!restaurantsToSchedule.length) return { place: null, distanceKm: null, detourKm: null };
      const unused = restaurantsToSchedule.filter((r) => !usedRestaurantIds.has(r.id));
      const pool = unused.length ? unused : restaurantsToSchedule;

      const anchor = computeAnchor([prevStop, nextStop]);
      const hasPrev = Boolean(prevStop && validCoordinate(prevStop));
      const hasNext = Boolean(nextStop && validCoordinate(nextStop));
      const directDist = hasPrev && hasNext ? GeoService.calculateHaversineDistance(prevStop!, nextStop!) : 0;

      if (!anchor) {
        const chosen = pool[fallbackIndex % pool.length];
        usedRestaurantIds.add(chosen.id);
        return { place: chosen, distanceKm: null, detourKm: null };
      }

      const rankLookup = new Map(restaurantsToSchedule.map((r, idx) => [r.id, idx]));
      let best = pool[0];
      let bestScore = -Infinity;
      let bestDist: number | null = null;
      let bestDetour: number | null = null;

      for (const candidate of pool) {
        const hasCand = validCoordinate(candidate);
        const dist = hasCand ? GeoService.calculateHaversineDistance(anchor, candidate) : 12;
        const detour = hasCand && hasPrev && hasNext
          ? Math.max(0, GeoService.calculateHaversineDistance(prevStop!, candidate) + GeoService.calculateHaversineDistance(candidate, nextStop!) - directDist)
          : dist;
        const effectiveDist = hasPrev && hasNext ? 0.55 * detour + 0.45 * dist : dist;

        // Điểm tiện đường: ưu tiên quán nằm ngay trên tuyến đi (lệch <= 2 km), phạt mạnh nếu vòng xa > 7 km
        let proximityScore: number;
        if (effectiveDist <= 1.8) proximityScore = 1.0;
        else if (effectiveDist <= 4.5) proximityScore = 1.0 - ((effectiveDist - 1.8) / 2.7) * 0.28;
        else if (effectiveDist <= 9) proximityScore = 0.72 - ((effectiveDist - 4.5) / 4.5) * 0.45;
        else proximityScore = 0.27 / (1 + (effectiveDist - 9) / 5);

        // Điểm "ăn ngon": kết hợp rating cao, độ phổ biến, thứ hạng recommendation và đa dạng món trong ngày
        const ratingVal = candidate.rating ?? 4.2;
        const ratingNorm = Math.min(1, Math.max(0, (ratingVal - 3.2) / 1.8));
        const topRatedBoost = ratingVal >= 4.65 ? 0.12 : 0;
        const reviewBoost = Math.min(1, Math.log10((candidate.reviewCount ?? 20) + 1) / 3);
        const rankIdx = rankLookup.get(candidate.id) ?? pool.length;
        const rankNorm = 1 - rankIdx / Math.max(restaurantsToSchedule.length, 1);
        const nameLower = normalizedText(candidate.name);
        const isCafeOnly = /(?:^|\s)(?:cà phê|ca phe|cafe|coffee|trà sữa|tra sua|bakery|tiệm bánh)(?:\s|$)/i.test(nameLower)
          && !/(?:nhà hàng|nha hang|cơm|phở|bún|mì|lẩu|nướng|hải sản|quán ăn|bếp)/i.test(nameLower);
        const cuisineTag = detectCuisineTag(candidate.name);
        const varietyPenalty = cuisineTag !== 'other' && avoidCuisineTags.has(cuisineTag) ? -0.22 : 0;
        const mealFitPenalty = isCafeOnly ? -0.35 : 0;
        const curatedRestBonus = isCuratedRealPlace(candidate) ? 0.45 : 0;
        const restPrevPenalty = hasVariation && previousPlaceSet.has(candidate.id) ? -0.22 : 0;
        const restVarJitter = hasVariation ? (seededHash01(candidate.id, 53) - 0.5) * 0.16 : 0;
        const qualityScore = 0.52 * ratingNorm + 0.2 * reviewBoost + 0.28 * rankNorm + topRatedBoost + curatedRestBonus;

        const score = 0.58 * proximityScore + 0.42 * qualityScore + mealFitPenalty + varietyPenalty + restPrevPenalty + restVarJitter;
        if (score > bestScore) {
          bestScore = score;
          best = candidate;
          bestDist = hasCand ? dist : null;
          bestDetour = hasCand ? detour : null;
        }
      }

      usedRestaurantIds.add(best.id);
      return { place: best, distanceKm: bestDist, detourKm: bestDetour };
    };

    // 5. Xây dựng chi tiết từng ngày (Morning, Lunch, Afternoon, Dinner)
    const days: ItineraryDay[] = [];
    let grandTotalCost = 0;

    const startDateObj = new Date(input.startDate);

    for (let dayIdx = 0; dayIdx < daysCount; dayIdx++) {
      const currentDate = new Date(startDateObj);
      currentDate.setUTCDate(startDateObj.getUTCDate() + dayIdx);
      const dateStr = currentDate.toISOString().split('T')[0];

      const dayNumber = dayIdx + 1;
      const daySpots = dailyClusters[dayIdx] || [];
      let activities: ItineraryActivity[] = [];
      let travelWindow:{start:number;end:number}|undefined;
      let dayCost = 0;

      // Buổi sáng 1: Điểm tham quan 1 (07:30 – 09:00)
      const morningSpot = daySpots[0];
      if (morningSpot) {
        const estimate = priceEstimate(morningSpot, 300000, 'người lớn quy đổi/lượt tham quan');
        const morningCost = groupCost(estimate.amount);
        activities.push({
          id: `act-${dayNumber}-morning`,
          placeId: morningSpot.id,
          timeSlot: 'morning',
          title: `Khám phá ${morningSpot.name}`,
          description: morningSpot.summary || 'Tham quan và trải nghiệm văn hóa cảnh quan đặc sắc.',
          category: 'sightseeing',
          durationMinutes: 90,
          estimatedCostVND: morningCost,
          costSource: estimate.source,
          latitude: morningSpot.latitude,
          longitude: morningSpot.longitude,
          imageUrl: morningSpot.heroImage,
          recommendationReason: mandatorySet.has(morningSpot.id)
            ? 'Địa điểm bắt buộc do bạn chọn từ trang chi tiết.'
            : 'Điểm tham quan được xếp hạng theo sở thích và tiêu chí hành trình của bạn.',
        });
        dayCost += morningCost;
      }

      // Buổi sáng 2: Điểm tham quan 2 (09:30 – 11:00)
      const lateMorningSpot = daySpots[1];
      if (lateMorningSpot) {
        const estimate = priceEstimate(lateMorningSpot, 300000, 'người lớn quy đổi/lượt tham quan');
        const lateMorningCost = groupCost(estimate.amount);
        activities.push({
          id: `act-${dayNumber}-morning2`,
          placeId: lateMorningSpot.id,
          timeSlot: 'morning',
          title: `Tham quan ${lateMorningSpot.name}`,
          description: lateMorningSpot.summary || 'Khám phá thêm điểm nhấn nổi bật vào buổi sáng.',
          category: 'sightseeing',
          durationMinutes: 90,
          estimatedCostVND: lateMorningCost,
          costSource: estimate.source,
          latitude: lateMorningSpot.latitude,
          longitude: lateMorningSpot.longitude,
          imageUrl: lateMorningSpot.heroImage,
          recommendationReason: mandatorySet.has(lateMorningSpot.id)
            ? 'Địa điểm bắt buộc do bạn chọn từ trang chi tiết.'
            : 'Điểm dừng buổi sáng gần cụm tham quan trong ngày.',
        });
        dayCost += lateMorningCost;
      }

      // Buổi trưa: Ăn trưa tại nhà hàng / quán ăn ngon thuận đường giữa điểm sáng & chiều (12:00 – 13:15)
      const dayCuisineTags = new Set<string>();
      const lunchAnchor = computeAnchor([lateMorningSpot || morningSpot, daySpots[2] || lateMorningSpot || morningSpot]);
      const pinnedLunch = mandatoryLunchByDay.get(dayIdx) || null;
      const lunchPick = pinnedLunch
        ? {
            place: pinnedLunch,
            distanceKm:
              lunchAnchor && validCoordinate(pinnedLunch)
                ? GeoService.calculateHaversineDistance(lunchAnchor, pinnedLunch)
                : null,
            detourKm: null,
          }
        : pickSmartRestaurant(lateMorningSpot || morningSpot, daySpots[2] || lateMorningSpot || morningSpot, dayIdx * 2, dayCuisineTags);
      const lunchRestaurant = lunchPick.place;
      if (lunchRestaurant) dayCuisineTags.add(detectCuisineTag(lunchRestaurant.name));
      const lunchEstimate = priceEstimate(lunchRestaurant, 150000, 'người lớn quy đổi/bữa trưa');
      const lunchCost = groupCost(lunchEstimate.amount);
      activities.push({
        id: `act-${dayNumber}-lunch`,
        placeId: lunchRestaurant?.id,
        timeSlot: 'lunch',
        title: lunchRestaurant ? `Ăn trưa – ${lunchRestaurant.name}` : 'Nghỉ ngơi và dùng bữa trưa đặc sản địa phương',
        description: lunchRestaurant?.summary || 'Thưởng thức các món ngon truyền thống nổi tiếng chuẩn vị bản địa.',
        category: 'food',
        durationMinutes: 75,
        estimatedCostVND: lunchCost,
        costSource: lunchEstimate.source,
        latitude: lunchRestaurant ? lunchRestaurant.latitude : (morningSpot?.latitude || 16.0544) + 0.005,
        longitude: lunchRestaurant ? lunchRestaurant.longitude : (morningSpot?.longitude || 108.2022) + 0.005,
        imageUrl: lunchRestaurant?.heroImage || 'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=600&q=80',
        recommendationReason: lunchRestaurant && mandatorySet.has(lunchRestaurant.id)
          ? 'Nhà hàng bắt buộc do bạn chọn từ trang chi tiết.'
          : lunchRestaurant && lunchPick.distanceKm !== null
            ? `Quán ngon được đánh giá cao${lunchRestaurant.rating ? ` (${Number(lunchRestaurant.rating).toFixed(1)}★)` : ''}, thuận đường chỉ cách cụm tham quan ~${lunchPick.distanceKm.toFixed(1)} km.`
            : 'Địa điểm ăn uống nổi tiếng có thật tại điểm đến.',
      });
      dayCost += lunchCost;

      // Buổi chiều 1: Điểm tham quan 3 (13:50 – 15:20)
      const afternoonSpot = daySpots[2];
      if (afternoonSpot) {
        const estimate = priceEstimate(afternoonSpot, 300000, 'người lớn quy đổi/lượt tham quan');
        const afternoonCost = groupCost(estimate.amount);
        activities.push({
          id: `act-${dayNumber}-afternoon`,
          placeId: afternoonSpot.id,
          timeSlot: 'afternoon',
          title: `Check-in ${afternoonSpot.name}`,
          description: afternoonSpot.summary || 'Trải nghiệm buổi chiều thư giãn, chụp ảnh lưu niệm.',
          category: 'sightseeing',
          durationMinutes: 90,
          estimatedCostVND: afternoonCost,
          costSource: estimate.source,
          latitude: afternoonSpot.latitude,
          longitude: afternoonSpot.longitude,
          imageUrl: afternoonSpot.heroImage,
          recommendationReason: mandatorySet.has(afternoonSpot.id)
            ? 'Địa điểm bắt buộc do bạn chọn từ trang chi tiết.'
            : 'Gợi ý check-in phù hợp với điểm đến và cụm địa lý của ngày.',
        });
        dayCost += afternoonCost;
      }

      // Buổi chiều 2: Điểm tham quan 4 / Hoàng hôn (15:45 – 17:15)
      const lateAfternoonSpot = daySpots[3];
      if (lateAfternoonSpot) {
        const estimate = priceEstimate(lateAfternoonSpot, 300000, 'người lớn quy đổi/lượt tham quan');
        const lateAfternoonCost = groupCost(estimate.amount);
        activities.push({
          id: `act-${dayNumber}-afternoon2`,
          placeId: lateAfternoonSpot.id,
          timeSlot: 'afternoon',
          title: `Thư giãn & ngắm cảnh ${lateAfternoonSpot.name}`,
          description: lateAfternoonSpot.summary || 'Đón hoàng hôn dịu mát và tận hưởng không khí buổi chiều.',
          category: 'sightseeing',
          durationMinutes: 90,
          estimatedCostVND: lateAfternoonCost,
          costSource: estimate.source,
          latitude: lateAfternoonSpot.latitude,
          longitude: lateAfternoonSpot.longitude,
          imageUrl: lateAfternoonSpot.heroImage,
          recommendationReason: mandatorySet.has(lateAfternoonSpot.id)
            ? 'Địa điểm bắt buộc do bạn chọn từ trang chi tiết.'
            : 'Điểm ngắm cảnh chiều muộn phù hợp lộ trình trong ngày.',
        });
        dayCost += lateAfternoonCost;
      }

      // Buổi tối: Ăn tối tại nhà hàng / quán ăn ngon thuận đường gần điểm chiều/tối hoặc khách sạn (18:30 – 19:45)
      const dinnerPick = pickSmartRestaurant(lateAfternoonSpot || afternoonSpot || morningSpot, daySpots[4] || selectedHotel, dayIdx * 2 + 1, dayCuisineTags);
      const dinnerRestaurant = dinnerPick.place;
      const dinnerEstimate = priceEstimate(dinnerRestaurant, 200000, 'người lớn quy đổi/bữa tối');
      const dinnerCost = groupCost(dinnerEstimate.amount);
      activities.push({
        id: `act-${dayNumber}-dinner`,
        placeId: dinnerRestaurant?.id,
        timeSlot: 'dinner',
        title: dinnerRestaurant ? `Ăn tối – ${dinnerRestaurant.name}` : 'Ăn tối, dạo chợ đêm & Thưởng ngoạn phố lên đèn',
        description: dinnerRestaurant?.summary || 'Tận hưởng không khí đêm náo nhiệt, thưởng thức đồ ăn vặt và mua sắm đặc sản.',
        category: 'food',
        durationMinutes: 75,
        estimatedCostVND: dinnerCost,
        costSource: dinnerEstimate.source,
        latitude: dinnerRestaurant ? dinnerRestaurant.latitude : (afternoonSpot?.latitude || 16.0544) - 0.004,
        longitude: dinnerRestaurant ? dinnerRestaurant.longitude : (afternoonSpot?.longitude || 108.2022) + 0.003,
        imageUrl: dinnerRestaurant?.heroImage || 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=600&q=80',
        recommendationReason: dinnerRestaurant && dinnerPick.distanceKm !== null
          ? `Quán ăn tối nổi bật${dinnerRestaurant.rating ? ` (${Number(dinnerRestaurant.rating).toFixed(1)}★)` : ''}, tiện đường gần điểm chiều tối (~${dinnerPick.distanceKm.toFixed(1)} km).`
          : 'Địa điểm ăn tối đặc sản nổi tiếng có thật tại điểm đến.',
      });
      dayCost += dinnerCost;

      // Điểm tham quan 5 (buổi tối muộn / dạo tối đến 22:00)
      const eveningSpot = daySpots[4];
      if (eveningSpot) {
        const estimate = priceEstimate(eveningSpot, 250000, 'người lớn quy đổi/lượt tham quan');
        const eveningCost = groupCost(estimate.amount);
        activities.push({
          id: `act-${dayNumber}-evening`,
          placeId: eveningSpot.id,
          timeSlot: 'evening',
          title: `Khám phá ${eveningSpot.name}`,
          description: eveningSpot.summary || 'Trải nghiệm không gian đặc sắc và check-in lưu niệm tại điểm đến.',
          category: 'sightseeing',
          durationMinutes: 90,
          estimatedCostVND: eveningCost,
          costSource: estimate.source,
          latitude: eveningSpot.latitude,
          longitude: eveningSpot.longitude,
          imageUrl: eveningSpot.heroImage,
          recommendationReason: mandatorySet.has(eveningSpot.id)
            ? 'Địa điểm bắt buộc do bạn chọn từ trang chi tiết.'
            : 'Điểm vui chơi bổ sung giúp lịch trình trọn vẹn từ sáng đến 22:00.',
        });
        dayCost += eveningCost;
      }

      if (timeAware) {
        for (const spot of daySpots.slice(5, dayCapacity)) {
          const estimate = priceEstimate(spot, 300000, 'người lớn quy đổi/lượt tham quan');
          activities.push({
            id: 'act-' + dayNumber + '-visit-' + spot.id,
            placeId: spot.id,
            timeSlot: 'afternoon',
            title: spot.name,
            description: spot.summary || 'Điểm trong catalog TravelGo.',
            category: 'sightseeing',
            durationMinutes: 90,
            estimatedCostVND: groupCost(estimate.amount),
            costSource: estimate.source,
            latitude: spot.latitude,
            longitude: spot.longitude,
            imageUrl: spot.heroImage,
            recommendationReason: 'Địa điểm trong tập ứng viên; lịch được kiểm quỹ thời gian.',
          });
        }
      }

      if (dayIdx === 0 && mandatoryHotels[0]) {
        activities.push({
          id: `act-${dayNumber}-hotel`,
          placeId: mandatoryHotels[0].id,
          timeSlot: 'evening',
          title: nightsCount > 0 ? `Khách sạn dự kiến: ${mandatoryHotels[0].name}` : `Khách sạn tham khảo: ${mandatoryHotels[0].name}`,
          description: mandatoryHotels[0].summary || 'Khách sạn do bạn chủ động chọn cho hành trình.',
          category: 'hotel',
          durationMinutes: 60,
          estimatedCostVND: 0,
          costSource: 'Mốc khách sạn 0đ; chi phí lưu trú tách riêng, không tính trùng.',
          latitude: mandatoryHotels[0].latitude,
          longitude: mandatoryHotels[0].longitude,
          imageUrl: mandatoryHotels[0].heroImage,
          recommendationReason: 'Khách sạn do bạn chọn. Phí lưu trú ước tính nằm ở mục riêng của ngày; không phải xác nhận đặt phòng.',
        });
      }

      if(timeAware){
        activities=activities.filter(a=>!options?.omittedSlots?.includes(a.timeSlot));
        const scheduled=schedulePlannerDay(activities,allPlaces,input,dayIdx,daysCount,mandatorySet,selectedHotel);activities=scheduled.activities;for(const activity of activities)if(activity.imageUrl==null)delete activity.imageUrl;travelWindow=scheduled.window;scheduleWarnings.push(...scheduled.warnings);route.beforeKm=route.beforeKm===null||scheduled.route.beforeKm===null?null:route.beforeKm+scheduled.route.beforeKm;route.afterKm=route.afterKm===null||scheduled.route.afterKm===null?null:route.afterKm+scheduled.route.afterKm;
        for(const a of activities)if(a.category==='sightseeing'||a.category==='food'){
          const place=allPlaces.find(p=>p.id===a.placeId),fallback=a.category==='sightseeing'?300000:a.timeSlot==='dinner'?200000:150000;
          const estimate=priceEstimate(place,fallback,a.category==='sightseeing'?'người lớn quy đổi/lượt tham quan':'người lớn quy đổi/bữa ăn');a.estimatedCostVND=groupCost(estimate.amount);a.costSource=estimate.source;
        }

        // Bổ sung mốc Đi xe / Bay liên tỉnh theo QUÃNG ĐƯỜNG & THỜI GIAN THỰC TẾ, Nhận phòng (Check-in ngày 1), Nghỉ trưa khách sạn & Trả phòng (Check-out ngày cuối)
        // Bảo toàn 100% hợp đồng TIME_AWARE_V2 (không chồng chéo giờ, nằm gọn trong travelWindow, không cộng trùng tiền phòng).
        const isFlight = input.transportation === 'flight';
        const xeLabel = isFlight ? 'máy bay' : input.transportation === 'motorbike' ? 'xe máy' : 'ô tô';
        const depCityLabel = resolveLocation(input.departureCity)?.name || input.departureCity;
        const destCityLabel = resolveLocation(input.destinationCity)?.name || input.destinationCity;
        const interTravel = GeoService.estimateInterProvinceTravel(depCityLabel, destCityLabel, input.transportation);
        const hasHotelCoords = Boolean(selectedHotel && validCoordinate(selectedHotel));
        const hotelConvenienceNote = selectedHotel
          ? selectedHotelAvgDistKm != null
            ? `Khách sạn AI đề xuất thuận tiện tuyến đường — cách cụm điểm tham quan trung bình ~${selectedHotelAvgDistKm} km (~${GeoService.estimateTravelTimeMinutes(selectedHotelAvgDistKm, input.transportation)} phút đi xe).`
            : 'Khách sạn AI đề xuất nằm gần trung tâm tuyến tham quan trong ngày.'
          : '';
        const firstAct = activities[0];
        const lastAct = activities[activities.length - 1];

        // 1) Ngày 1: Đi xe / Bay từ điểm xuất phát đến điểm đến với tên sân bay & chặng trung chuyển rõ ràng
        const depAirport = isFlight && !interTravel.sameCity ? GeoService.getAirportForCity(depCityLabel) : null;
        const destAirport = isFlight && !interTravel.sameCity ? GeoService.getAirportForCity(destCityLabel) : null;
        const depCityCoord = GeoService.getCityCoordinates(depCityLabel);
        const destCityCoord = GeoService.getCityCoordinates(destCityLabel);
        const arrivalPoint = hasHotelCoords
          ? { name: selectedHotel!.name, latitude: selectedHotel!.latitude!, longitude: selectedHotel!.longitude! }
          : firstAct && validCoordinate(firstAct)
            ? { name: destCityLabel, latitude: firstAct.latitude!, longitude: firstAct.longitude! }
            : destCityCoord
              ? { name: destCityLabel, latitude: destCityCoord.latitude, longitude: destCityCoord.longitude }
              : null;
        const useThreeLegFlight = Boolean(
          isFlight &&
            depAirport &&
            destAirport &&
            depAirport.code !== destAirport.code &&
            depAirport.driveMinutes + destAirport.driveMinutes <= 420
        );

        if (dayIdx === 0 && travelWindow && firstAct && firstAct.startMinute != null && firstAct.startMinute >= 45) {
          if (useThreeLegFlight && depAirport && destAirport) {
            const flightKm = Math.max(
              150,
              Math.round(
                GeoService.calculateHaversineDistance(
                  { latitude: depAirport.latitude, longitude: depAirport.longitude },
                  { latitude: destAirport.latitude, longitude: destAirport.longitude }
                )
              )
            );
            const flightMins = Math.max(50, Math.round((flightKm / 660) * 60 + 20));
            const flightDurText = `${Math.floor(flightMins / 60)} giờ ${flightMins % 60 ? `${flightMins % 60} phút` : ''}`.trim();

            const leg1Start = 300; // 05:00
            const leg1End = leg1Start + depAirport.driveMinutes;
            const leg2Start = leg1End + 90; // 90 phút làm thủ tục sân bay
            const leg2End = leg2Start + flightMins;
            const leg3Start = leg2End + 30; // 30 phút lấy hành lý & ra cửa đón xe
            const leg3End = leg3Start + destAirport.driveMinutes;

            // Sắp xếp lại phần sáng Ngày 1 sau khi từ sân bay về tới thành phố: giữ 1 điểm tham quan sáng gọn trước bữa trưa
            // và đảm bảo TUYỆT ĐỐI không chồng chéo giờ, không tràn 23:45 (1425), giữ đúng durationMinutes = endMinute - startMinute.
            const desiredFirstStart = leg3End + 20;
            const lunchIdx = activities.findIndex((a) => a.timeSlot === 'lunch');
            if (lunchIdx > 1) {
              for (let k = lunchIdx - 1; k >= 1; k--) {
                if (!activities[k].placeId || !mandatorySet.has(activities[k].placeId!)) {
                  activities.splice(k, 1);
                }
              }
            }
            let prevEnd = desiredFirstStart;
            const fittedActivities: ItineraryActivity[] = [];
            for (let i = 0; i < activities.length; i++) {
              const act = activities[i];
              if (act.startMinute == null || act.endMinute == null) {
                fittedActivities.push(act);
                continue;
              }
              const dur = Math.max(20, act.durationMinutes || act.endMinute - act.startMinute);
              const minStart = i === 0 ? desiredFirstStart : prevEnd + 15;
              const nextStart = Math.max(act.startMinute, minStart);
              const nextEnd = nextStart + dur;
              if (nextEnd > 1425) {
                if (act.placeId && mandatorySet.has(act.placeId) && nextStart <= 1405) {
                  act.startMinute = nextStart;
                  act.endMinute = 1425;
                  act.durationMinutes = act.endMinute - act.startMinute;
                  act.expectedStart = minuteText(act.startMinute);
                  act.expectedEnd = minuteText(act.endMinute);
                  fittedActivities.push(act);
                  prevEnd = act.endMinute;
                }
                continue;
              }
              act.startMinute = nextStart;
              act.endMinute = nextEnd;
              act.durationMinutes = nextEnd - nextStart;
              act.expectedStart = minuteText(nextStart);
              act.expectedEnd = minuteText(nextEnd);
              fittedActivities.push(act);
              prevEnd = nextEnd;
            }
            activities = fittedActivities;
            travelWindow = {
              start: Math.min(travelWindow.start, leg1Start),
              end: Math.max(travelWindow.end, leg3End, activities[activities.length - 1]?.endMinute ?? travelWindow.end),
            };

            const leg1: ItineraryActivity = {
              id: `act-${dayNumber}-depart-to-airport`,
              timeSlot: 'morning',
              title: `Di chuyển ${depCityLabel} → ${depAirport.name} bằng ô tô`,
              description: `Khoảng ${depAirport.roadKm} km, dự kiến ${depAirport.driveMinutes} phút. Ăn sáng trước khi khởi hành và có mặt tại ${depAirport.name} (${depAirport.code}) trước giờ bay ~90 phút để làm thủ tục.`,
              category: 'leisure',
              transportKind: 'car',
              ...(depCityCoord ? { transitOrigin: { name: depCityLabel, latitude: depCityCoord.latitude, longitude: depCityCoord.longitude } } : {}),
              transitDestination: { name: depAirport.name, latitude: depAirport.latitude, longitude: depAirport.longitude },
              durationMinutes: depAirport.driveMinutes,
              estimatedCostVND: 0,
              costSource: 'Mốc trung chuyển ra sân bay 0đ (chi phí xe/taxi tính riêng).',
              latitude: null,
              longitude: null,
              startMinute: leg1Start,
              endMinute: leg1End,
              expectedStart: minuteText(leg1Start),
              expectedEnd: minuteText(leg1End),
              schedulingSource: 'PLANNER_TRANSIT_MILESTONE',
              recommendationReason: `Di chuyển từ trung tâm ${depCityLabel} ra ${depAirport.name} (${depAirport.code}) khoảng ${depAirport.roadKm} km.`,
            };

            const leg2: ItineraryActivity = {
              id: `act-${dayNumber}-depart-flight`,
              timeSlot: 'morning',
              title: `Di chuyển ${depCityLabel} (${depAirport.code}) → ${destCityLabel} (${destAirport.code}) bằng máy bay`,
              description: `Khoảng ${flightKm.toLocaleString('vi-VN')} km, dự kiến ${flightDurText}. Khởi hành từ ${depAirport.name} (${depAirport.code}), hạ cánh tại ${destAirport.name} (${destAirport.code}). Nên đặt vé sớm để có giá tốt.`,
              category: 'leisure',
              transportKind: 'flight',
              transitOrigin: { name: `${depAirport.name} (${depAirport.code})`, latitude: depAirport.latitude, longitude: depAirport.longitude },
              transitDestination: { name: `${destAirport.name} (${destAirport.code})`, latitude: destAirport.latitude, longitude: destAirport.longitude },
              durationMinutes: flightMins,
              estimatedCostVND: 0,
              costSource: 'Mốc chuyến bay đi 0đ (giá vé máy bay thay đổi theo thời điểm đặt).',
              latitude: null,
              longitude: null,
              startMinute: leg2Start,
              endMinute: leg2End,
              expectedStart: minuteText(leg2Start),
              expectedEnd: minuteText(leg2End),
              schedulingSource: 'PLANNER_TRANSIT_MILESTONE',
              recommendationReason: `Chặng bay thẳng ${depAirport.code} → ${destAirport.code} (~${flightKm.toLocaleString('vi-VN')} km, ${flightDurText}).`,
            };

            const leg3: ItineraryActivity = {
              id: `act-${dayNumber}-airport-to-dest`,
              timeSlot: 'morning',
              title: `Di chuyển ${destAirport.name} → ${destCityLabel} bằng ô tô`,
              description: `Khoảng ${destAirport.roadKm} km, dự kiến ${destAirport.driveMinutes} phút di chuyển từ ${destAirport.name} (${destAirport.code}) về trung tâm ${destCityLabel}${selectedHotel ? ` / ${selectedHotel.name}` : ''}.`,
              category: 'leisure',
              transportKind: 'car',
              transitOrigin: { name: destAirport.name, latitude: destAirport.latitude, longitude: destAirport.longitude },
              ...(arrivalPoint ? { transitDestination: arrivalPoint } : {}),
              durationMinutes: destAirport.driveMinutes,
              estimatedCostVND: 0,
              costSource: 'Mốc trung chuyển sân bay về thành phố 0đ (chi phí xe/taxi tính riêng).',
              latitude: arrivalPoint ? arrivalPoint.latitude : null,
              longitude: arrivalPoint ? arrivalPoint.longitude : null,
              startMinute: leg3Start,
              endMinute: leg3End,
              expectedStart: minuteText(leg3Start),
              expectedEnd: minuteText(leg3End),
              schedulingSource: 'PLANNER_TRANSIT_MILESTONE',
              recommendationReason: `Xe đón tại ${destAirport.name} (${destAirport.code}) về ${selectedHotel?.name || destCityLabel} (~${destAirport.roadKm} km).`,
            };

            activities.unshift(leg1, leg2, leg3);
          } else {
            const maxPreSlot = Math.max(30, firstAct.startMinute - 300); // sớm nhất 05:00 trên lịch ngày 1
            const isOvernightRoad = !isFlight && interTravel.totalMinutes > 360;
            const depDuration = isOvernightRoad
              ? Math.min(120, maxPreSlot)
              : Math.min(interTravel.totalMinutes, maxPreSlot);
            const depEnd = firstAct.startMinute;
            const depStart = depEnd - depDuration;
            travelWindow = { start: Math.min(travelWindow.start, depStart), end: travelWindow.end };

            const depTitle = interTravel.sameCity
              ? `Khởi hành trong ${destCityLabel} (~${interTravel.displayDuration})`
              : isOvernightRoad
                ? `Di chuyển ${depCityLabel} → ${destCityLabel} bằng ${xeLabel} (~${interTravel.roadDistanceKm.toLocaleString('vi-VN')} km · ~${interTravel.displayDuration}, tới sáng Ngày 1)`
                : `Di chuyển ${depCityLabel} → ${destCityLabel} bằng ${xeLabel} (~${interTravel.roadDistanceKm.toLocaleString('vi-VN')} km · ~${interTravel.displayDuration})`;

            const depDesc = interTravel.sameCity
              ? `Di chuyển trong nội thành ${destCityLabel} đến điểm dừng đầu tiên (~${interTravel.displayDuration}).`
              : isOvernightRoad
                ? `Khoảng ${interTravel.roadDistanceKm.toLocaleString('vi-VN')} km bằng ${xeLabel} (tổng ~${interTravel.displayDuration}, xuất phát từ đêm hôm trước để tới ${destCityLabel} buổi sáng Ngày 1). ${interTravel.suggestFlightNote || ''}`.trim()
                : `Khoảng ${interTravel.roadDistanceKm.toLocaleString('vi-VN')} km, dự kiến ${interTravel.displayDuration} từ ${depCityLabel} đến trung tâm ${destCityLabel}. ${interTravel.suggestFlightNote || ''}`.trim();

            activities.unshift({
              id: `act-${dayNumber}-depart-transit`,
              timeSlot: 'morning',
              title: depTitle.slice(0, 250),
              description: depDesc,
              category: 'leisure',
              transportKind: input.transportation,
              ...(depCityCoord && !interTravel.sameCity ? { transitOrigin: { name: depCityLabel, latitude: depCityCoord.latitude, longitude: depCityCoord.longitude } } : {}),
              ...(arrivalPoint ? { transitDestination: arrivalPoint } : {}),
              durationMinutes: depDuration,
              estimatedCostVND: 0,
              costSource: 'Mốc di chuyển đầu chuyến 0đ (chi phí phương tiện tính riêng).',
              latitude: hasHotelCoords ? selectedHotel!.latitude : firstAct.latitude,
              longitude: hasHotelCoords ? selectedHotel!.longitude : firstAct.longitude,
              startMinute: depStart,
              endMinute: depEnd,
              expectedStart: minuteText(depStart),
              expectedEnd: minuteText(depEnd),
              schedulingSource: 'PLANNER_TRANSIT_MILESTONE',
              recommendationReason: interTravel.suggestFlightNote || `Chặng đi ${xeLabel} ~${interTravel.roadDistanceKm.toLocaleString('vi-VN')} km (~${interTravel.displayDuration}).`,
            });
          }
        }

        // 2) Ngày 1 (chuyến >= 2 ngày): Nhận phòng khách sạn (Check-in); các ngày giữa: Nghỉ trưa tại khách sạn có tọa độ thực!
        if (selectedHotel && nightsCount > 0) {
          const restIdx = activities.findIndex((a) => a.id === `act-${dayNumber}-rest`);
          if (dayIdx === 0 && restIdx >= 0) {
            const rest = activities[restIdx];
            activities[restIdx] = {
              ...rest,
              id: `act-${dayNumber}-hotel-checkin`,
              placeId: selectedHotel.id,
              title: `Tới khách sạn & Nhận phòng (Check-in) – ${selectedHotel.name}`,
              description: `Làm thủ tục nhận phòng, cất hành lý & nghỉ ngơi tại ${selectedHotel.address || selectedHotel.name}. ${hotelConvenienceNote}`,
              category: 'hotel',
              latitude: hasHotelCoords ? selectedHotel.latitude : null,
              longitude: hasHotelCoords ? selectedHotel.longitude : null,
              ...(selectedHotel.heroImage ? { imageUrl: selectedHotel.heroImage } : {}),
              estimatedCostVND: 0,
              costSource: 'Mốc nhận phòng 0đ (chi phí lưu trú đã tính ở mục riêng của ngày).',
              schedulingSource: 'PLANNER_HOTEL_CHECKIN',
              recommendationReason: hotelConvenienceNote || 'Nhận phòng khách sạn đúng khung giờ chiều, nghỉ ngơi trước khi tiếp tục vui chơi.',
            };
          } else if (dayIdx > 0 && dayIdx < daysCount - 1 && restIdx >= 0 && hasHotelCoords) {
            const rest = activities[restIdx];
            activities[restIdx] = {
              ...rest,
              placeId: selectedHotel.id,
              title: `Nghỉ trưa tại khách sạn – ${selectedHotel.name}`,
              description: `Quay về khách sạn ${selectedHotel.name} (${selectedHotel.address || destCityLabel}) nghỉ ngơi tránh nắng trước khi khám phá buổi chiều.`,
              category: 'hotel',
              latitude: selectedHotel.latitude,
              longitude: selectedHotel.longitude,
              ...(selectedHotel.heroImage ? { imageUrl: selectedHotel.heroImage } : {}),
              estimatedCostVND: 0,
              costSource: 'Mốc nghỉ trưa tại khách sạn 0đ.',
              schedulingSource: 'PLANNER_HOTEL_REST',
              recommendationReason: hotelConvenienceNote,
            };
          }
        }

        // 3) Ngày cuối (chuyến >= 2 ngày): Trả phòng khách sạn (Check-out) vào khe trống trước bữa trưa (hoặc khe nghỉ)
        if (dayIdx === daysCount - 1 && selectedHotel && nightsCount > 0) {
          const lunchIdx = activities.findIndex((a) => a.timeSlot === 'lunch');
          let placedCheckOut = false;
          if (lunchIdx > 0) {
            const prevEnd = activities[lunchIdx - 1].endMinute ?? 0;
            const lunchStart = activities[lunchIdx].startMinute ?? 0;
            if (lunchStart - prevEnd >= 20) {
              const coDur = Math.min(30, lunchStart - prevEnd);
              const coStart = lunchStart - coDur;
              const coEnd = lunchStart;
              activities.splice(lunchIdx, 0, {
                id: `act-${dayNumber}-hotel-checkout`,
                placeId: selectedHotel.id,
                timeSlot: 'morning',
                title: `Về khách sạn & Trả phòng (Check-out) – ${selectedHotel.name}`,
                description: `Thu dọn hành lý và làm thủ tục trả phòng trước 12:00 tại ${selectedHotel.address || selectedHotel.name}.`,
                category: 'hotel',
                durationMinutes: coDur,
                estimatedCostVND: 0,
                costSource: 'Mốc trả phòng 0đ (không phát sinh chi phí phụ).',
                latitude: hasHotelCoords ? selectedHotel.latitude : null,
                longitude: hasHotelCoords ? selectedHotel.longitude : null,
                ...(selectedHotel.heroImage ? { imageUrl: selectedHotel.heroImage } : {}),
                startMinute: coStart,
                endMinute: coEnd,
                expectedStart: minuteText(coStart),
                expectedEnd: minuteText(coEnd),
                schedulingSource: 'PLANNER_HOTEL_CHECKOUT',
                recommendationReason: 'Hoàn tất thủ tục trả phòng trước giờ quy định 12:00 trưa.',
              });
              placedCheckOut = true;
            }
          }
          if (!placedCheckOut) {
            const restIdx = activities.findIndex((a) => a.id === `act-${dayNumber}-rest`);
            if (restIdx >= 0) {
              const rest = activities[restIdx];
              activities[restIdx] = {
                ...rest,
                id: `act-${dayNumber}-hotel-checkout`,
                placeId: selectedHotel.id,
                title: `Về khách sạn & Trả phòng (Check-out) – ${selectedHotel.name}`,
                description: `Thu dọn hành lý và làm thủ tục trả phòng tại ${selectedHotel.address || selectedHotel.name}.`,
                category: 'hotel',
                latitude: hasHotelCoords ? selectedHotel.latitude : null,
                longitude: hasHotelCoords ? selectedHotel.longitude : null,
                ...(selectedHotel.heroImage ? { imageUrl: selectedHotel.heroImage } : {}),
                estimatedCostVND: 0,
                costSource: 'Mốc trả phòng 0đ (không phát sinh chi phí phụ).',
                schedulingSource: 'PLANNER_HOTEL_CHECKOUT',
                recommendationReason: 'Hoàn tất thủ tục trả phòng trước khi kết thúc hành trình.',
              };
            }
          } else {
            // Nếu đã đặt Check-out trước bữa trưa, gắn tọa độ khách sạn cho khe nghỉ chiều (nếu còn) để không bị "Chưa có vị trí"
            const restIdx = activities.findIndex((a) => a.id === `act-${dayNumber}-rest`);
            if (restIdx >= 0 && hasHotelCoords) {
              activities[restIdx] = {
                ...activities[restIdx],
                placeId: selectedHotel.id,
                title: `Thư giãn & gửi hành lý tại sảnh – ${selectedHotel.name}`,
                description: `Nghỉ chân, thưởng trà và kiểm tra hành lý tại ${selectedHotel.name} trước chặng tham quan buổi chiều.`,
                category: 'hotel',
                latitude: selectedHotel.latitude,
                longitude: selectedHotel.longitude,
                ...(selectedHotel.heroImage ? { imageUrl: selectedHotel.heroImage } : {}),
                estimatedCostVND: 0,
                costSource: 'Mốc nghỉ chân tại khách sạn 0đ.',
                schedulingSource: 'PLANNER_HOTEL_REST',
                recommendationReason: hotelConvenienceNote,
              };
            }
          }
        }

        // 4) Ngày cuối: Lên xe / Ra sân bay trở về điểm xuất phát với 3 chặng rõ ràng (Sân bay đi → Máy bay → Sân bay về)
        if (dayIdx === daysCount - 1 && travelWindow) {
          if (useThreeLegFlight && depAirport && destAirport) {
            const flightKm = Math.max(
              150,
              Math.round(
                GeoService.calculateHaversineDistance(
                  { latitude: destAirport.latitude, longitude: destAirport.longitude },
                  { latitude: depAirport.latitude, longitude: depAirport.longitude }
                )
              )
            );
            const flightMins = Math.max(50, Math.round((flightKm / 660) * 60 + 20));
            const flightDurText = `${Math.floor(flightMins / 60)} giờ ${flightMins % 60 ? `${flightMins % 60} phút` : ''}`.trim();
            const totalReturnSpan = destAirport.driveMinutes + 90 + flightMins + 30 + depAirport.driveMinutes;
            // Đảm bảo giờ đáp & về tới nhà không quá 23:50 (1430) và không bao giờ chồng chéo giờ
            const latestReturnStart = Math.max(780, 1420 - totalReturnSpan);
            while (
              activities.length > 2 &&
              activities[activities.length - 1].schedulingSource !== 'PLANNER_HOTEL_CHECKOUT' &&
              (!activities[activities.length - 1].placeId || !mandatorySet.has(activities[activities.length - 1].placeId!)) &&
              (activities[activities.length - 1].endMinute ?? 0) + 15 > latestReturnStart
            ) {
              activities.pop();
            }
            const effectiveLast = activities[activities.length - 1];
            const minStartAfterLast = (effectiveLast?.endMinute ?? 870) + 15;
            const ret1Start = Math.max(minStartAfterLast, Math.min(latestReturnStart, 990));
            const ret1End = ret1Start + destAirport.driveMinutes;
            const ret2Start = ret1End + 90; // 90 phút làm thủ tục tại sân bay về
            const ret2End = ret2Start + flightMins;
            const ret3Start = ret2End + 30; // 30 phút lấy hành lý
            const ret3End = ret3Start + depAirport.driveMinutes;
            if (ret3End <= 1435 && ret1End > ret1Start && ret2End > ret2Start && ret3End > ret3Start) {
            travelWindow = { start: travelWindow.start, end: Math.max(travelWindow.end, ret3End) };

            const retLeg1: ItineraryActivity = {
              id: `act-${dayNumber}-dest-to-airport`,
              timeSlot: ret1Start < 1080 ? 'afternoon' : 'evening',
              title: `Di chuyển ${destCityLabel} → ${destAirport.name} bằng ô tô`,
              description: `Khoảng ${destAirport.roadKm} km, dự kiến ${destAirport.driveMinutes} phút từ trung tâm ${destCityLabel}${selectedHotel ? ` / ${selectedHotel.name}` : ''} ra ${destAirport.name} (${destAirport.code}).`,
              category: 'leisure',
              transportKind: 'car',
              ...(arrivalPoint ? { transitOrigin: arrivalPoint } : {}),
              transitDestination: { name: destAirport.name, latitude: destAirport.latitude, longitude: destAirport.longitude },
              durationMinutes: destAirport.driveMinutes,
              estimatedCostVND: 0,
              costSource: 'Mốc trung chuyển ra sân bay về 0đ (chi phí xe/taxi tính riêng).',
              latitude: destAirport.latitude,
              longitude: destAirport.longitude,
              startMinute: ret1Start,
              endMinute: ret1End,
              expectedStart: minuteText(ret1Start),
              expectedEnd: minuteText(ret1End),
              schedulingSource: 'PLANNER_TRANSIT_MILESTONE',
              recommendationReason: `Di chuyển ra ${destAirport.name} (${destAirport.code}) trước giờ bay ~90 phút.`,
            };

            const retLeg2: ItineraryActivity = {
              id: `act-${dayNumber}-return-flight`,
              timeSlot: ret2Start < 1080 ? 'afternoon' : 'evening',
              title: `Di chuyển ${destCityLabel} (${destAirport.code}) → ${depCityLabel} (${depAirport.code}) bằng máy bay`,
              description: `Khoảng ${flightKm.toLocaleString('vi-VN')} km, dự kiến ${flightDurText}. Khởi hành từ ${destAirport.name} (${destAirport.code}), hạ cánh tại ${depAirport.name} (${depAirport.code}). Nên đặt vé sớm để có giá tốt.`,
              category: 'leisure',
              transportKind: 'flight',
              transitOrigin: { name: `${destAirport.name} (${destAirport.code})`, latitude: destAirport.latitude, longitude: destAirport.longitude },
              transitDestination: { name: `${depAirport.name} (${depAirport.code})`, latitude: depAirport.latitude, longitude: depAirport.longitude },
              durationMinutes: flightMins,
              estimatedCostVND: 0,
              costSource: 'Mốc chuyến bay về 0đ (giá vé máy bay thay đổi theo thời điểm đặt).',
              latitude: null,
              longitude: null,
              startMinute: ret2Start,
              endMinute: ret2End,
              expectedStart: minuteText(ret2Start),
              expectedEnd: minuteText(ret2End),
              schedulingSource: 'PLANNER_TRANSIT_MILESTONE',
              recommendationReason: `Chặng bay về ${destAirport.code} → ${depAirport.code} (~${flightKm.toLocaleString('vi-VN')} km, ${flightDurText}).`,
            };

            const retLeg3: ItineraryActivity = {
              id: `act-${dayNumber}-airport-to-home`,
              timeSlot: 'evening',
              title: `Di chuyển ${depAirport.name} → ${depCityLabel} bằng ô tô`,
              description: `Khoảng ${depAirport.roadKm} km, dự kiến ${depAirport.driveMinutes} phút từ ${depAirport.name} (${depAirport.code}) về trung tâm ${depCityLabel}. Kết thúc hành trình!`,
              category: 'leisure',
              transportKind: 'car',
              transitOrigin: { name: depAirport.name, latitude: depAirport.latitude, longitude: depAirport.longitude },
              ...(depCityCoord ? { transitDestination: { name: depCityLabel, latitude: depCityCoord.latitude, longitude: depCityCoord.longitude } } : {}),
              durationMinutes: ret3End - ret3Start,
              estimatedCostVND: 0,
              costSource: 'Mốc trung chuyển về nhà 0đ (chi phí xe/taxi tính riêng).',
              latitude: null,
              longitude: null,
              startMinute: ret3Start,
              endMinute: ret3End,
              expectedStart: minuteText(ret3Start),
              expectedEnd: minuteText(ret3End),
              schedulingSource: 'PLANNER_TRANSIT_MILESTONE',
              recommendationReason: `Xe đón tại ${depAirport.name} về lại trung tâm ${depCityLabel} (~${depAirport.roadKm} km).`,
            };

            activities.push(retLeg1, retLeg2, retLeg3);
            }
          } else if (lastAct && lastAct.endMinute != null && lastAct.endMinute <= 1390) {
            const remainingUntilMidnight = 1435 - lastAct.endMinute;
            const isOvernightRoad = !isFlight && interTravel.totalMinutes > 360;
            const retDuration = isOvernightRoad
              ? Math.min(90, remainingUntilMidnight)
              : Math.min(interTravel.totalMinutes, remainingUntilMidnight);
            if (retDuration >= 15) {
              const retStart = lastAct.endMinute;
              const retEnd = retStart + retDuration;
              travelWindow = { start: travelWindow.start, end: Math.max(travelWindow.end, retEnd) };
              const retTitle = interTravel.sameCity
                ? `Di chuyển kết thúc hành trình tại ${destCityLabel} (~${interTravel.displayDuration})`
                : `Di chuyển ${destCityLabel} → ${depCityLabel} bằng ${xeLabel} (~${interTravel.roadDistanceKm.toLocaleString('vi-VN')} km · ~${interTravel.displayDuration})`;
              const retDesc = interTravel.sameCity
                ? `Thu dọn hành lý và di chuyển về điểm xuất phát tại ${destCityLabel}.`
                : `Khoảng ${interTravel.roadDistanceKm.toLocaleString('vi-VN')} km, dự kiến ${interTravel.displayDuration} từ ${destCityLabel} trở về ${depCityLabel}. ${interTravel.suggestFlightNote || ''}`.trim();
              activities.push({
                id: `act-${dayNumber}-return-transit`,
                timeSlot: retStart < 1080 ? 'afternoon' : 'evening',
                title: retTitle.slice(0, 250),
                description: retDesc,
                category: 'leisure',
                transportKind: input.transportation,
                ...(arrivalPoint ? { transitOrigin: arrivalPoint } : {}),
                ...(depCityCoord && !interTravel.sameCity ? { transitDestination: { name: depCityLabel, latitude: depCityCoord.latitude, longitude: depCityCoord.longitude } } : {}),
                durationMinutes: retDuration,
                estimatedCostVND: 0,
                costSource: 'Mốc di chuyển kết thúc chuyến 0đ (chi phí phương tiện tính riêng).',
                latitude: hasHotelCoords ? selectedHotel!.latitude : lastAct.latitude,
                longitude: hasHotelCoords ? selectedHotel!.longitude : lastAct.longitude,
                startMinute: retStart,
                endMinute: retEnd,
                expectedStart: minuteText(retStart),
                expectedEnd: minuteText(retEnd),
                schedulingSource: 'PLANNER_TRANSIT_MILESTONE',
                recommendationReason: `Chặng đi ${xeLabel} ~${interTravel.roadDistanceKm.toLocaleString('vi-VN')} km (~${interTravel.displayDuration}) trở về ${depCityLabel}.`,
              });
            }
          }
        }

        dayCost=activities.reduce((sum,a)=>sum+a.estimatedCostVND,0);
      }
      // One estimated room for the group; only the first N-1 days have a night.
      // priceFrom has no reliable room/night unit yet; disclose the assumption.
      const lodgingNights = dayIdx < nightsCount ? 1 : 0;
      const lodgingEstimate = priceEstimate(selectedHotel, 400000, 'nhóm/đêm (1 phòng giả định)');
      const lodgingEstimatedCostVND = lodgingNights
        ? Math.round(lodgingEstimate.amount)
        : 0;
      if (!Number.isSafeInteger(lodgingEstimatedCostVND)) {
        throw new HttpError(400, 'Chi phí lưu trú vượt giới hạn tính toán an toàn.', 'PLANNER_COST_LIMIT_EXCEEDED');
      }
      dayCost += lodgingEstimatedCostVND;

      // Tính khoảng cách cự ly giữa các hoạt động trong ngày
      for (let i = 0; !timeAware && i < activities.length - 1; i++) {
        const dist = GeoService.calculateHaversineDistance(
          { latitude: activities[i].latitude!, longitude: activities[i].longitude! },
          { latitude: activities[i + 1].latitude!, longitude: activities[i + 1].longitude! }
        );
        activities[i].aerialDistanceToNextKm = dist;
        activities[i].estimatedTransitMinutes = GeoService.estimateTravelTimeMinutes(dist, input.transportation);
      }

      const points=activities.filter(a=>!timeAware||validCoordinate(a)).map(a=>({latitude:a.latitude!,longitude:a.longitude!}));
      const centroid=points.length?GeoService.calculateCentroid(points):{latitude:null,longitude:null};

      days.push({
        dayNumber,
        date: dateStr,
        themeTitle: `Ngày ${dayNumber}: Khám phá văn hóa & danh thắng ${timeAware?(resolveLocation(input.destinationCity)?.catalogName||input.destinationCity):input.destinationCity}`,
        activities,
        dayEstimatedCostVND: dayCost,
        lodgingNights,
        lodgingEstimatedCostVND,
        lodgingCostSource: lodgingNights ? lodgingEstimate.source : '0 đêm: không tính phí lưu trú.',
        centroid,
        ...(timeAware?{travelWindow}:{}),
      });

      grandTotalCost += dayCost;
    }

    // Activity/day amounts already refer to the whole group; do not multiply twice.
    const totalTripEstimatedCost = grandTotalCost;
    if (!Number.isSafeInteger(totalTripEstimatedCost)) {
      throw new HttpError(400, 'Tổng chi phí vượt giới hạn tính toán an toàn.', 'PLANNER_COST_LIMIT_EXCEEDED');
    }
    const costDiff = input.totalBudget - totalTripEstimatedCost;
    const isWithinBudget = costDiff >= 0;

    let budgetAdvice = '';
    if (isWithinBudget) {
      budgetAdvice = `Tổng chi phí ước tính nằm trong ngân sách đã nhập. Bạn còn khoảng ${new Intl.NumberFormat('vi-VN').format(costDiff)}đ cho chi tiêu phát sinh hoặc mua sắm quà lưu niệm.`;
    } else {
      budgetAdvice = `Chi phí dự kiến vượt ngân sách khoảng ${new Intl.NumberFormat('vi-VN').format(Math.abs(costDiff))}đ. Gợi ý: Có thể cân nhắc phòng khách sạn tiêu chuẩn hoặc lựa chọn các quán ăn địa phương bình dân hơn để tiết kiệm.`;
    }

    const selectedPlaceIds = [...new Set(days.flatMap((day) =>
      day.activities.map((activity) => activity.placeId).filter((id): id is string => Boolean(id))
    ))];
    const missingMandatory = mandatoryIds.filter((id) => !selectedPlaceIds.includes(id));
    if (missingMandatory.length) {
      throw new HttpError(422, 'Không thể xếp địa điểm bắt buộc vào lịch trình hiện tại.', 'MANDATORY_PLACE_SCHEDULING_FAILED');
    }

    const warnings=[...new Set(scheduleWarnings)];
    if(timeAware&&!input.arrivalTime)warnings.push('ARRIVAL_TIME_ASSUMED');if(timeAware&&!input.departureTime)warnings.push('DEPARTURE_TIME_ASSUMED');
    return {
      ...(timeAware?{planningVersion:TIME_AWARE_V2,planning:{requestedPace:input.pacing,effectivePace:input.pacing,feasibility:(costDiff<0||warnings.some(w=>/CONFLICT|OUTSIDE|PARTIAL_DAY/.test(w))?'PARTIALLY_FEASIBLE':warnings.some(w=>/UNVERIFIED|UNKNOWN/.test(w))?'DATA_INSUFFICIENT':'FEASIBLE_UNDER_ASSUMPTIONS') as PlannerScheduling['feasibility'],warnings,route:{beforeKm:route.beforeKm===null?null:Number(route.beforeKm.toFixed(2)),afterKm:route.afterKm===null?null:Number(route.afterKm.toFixed(2)),basis:'HAVERSINE_SAME_CANDIDATES' as const},catalogFingerprint:catalogFingerprint(allPlaces,[...selectedPlaceIds,...(selectedHotel?[selectedHotel.id]:[])]),mandatoryIds}}:{}),
      id: `itinerary-${Date.now()}`,
      title: `Hành trình ${daysCount}N${nightsCount}Đ khám phá ${resolveLocation(input.destinationCity)?.catalogName||input.destinationCity}`,
      departureCity: resolveLocation(input.departureCity)?.catalogName||input.departureCity||'Toàn quốc',
      destinationCity: resolveLocation(input.destinationCity)?.catalogName||input.destinationCity,
      startDate: input.startDate,
      endDate: input.endDate,
      daysCount,
      nightsCount,
      costBasis: 'GROUP_VND_V1',
      transportation: input.transportation,
      costAssumptions: [
        'Mọi khoản activity, tổng ngày và tổng chuyến là VND cho cả nhóm, làm tròn từng khoản đến 1 VND; ngân sách cũng cho cả nhóm.',
        'Ước tính hoạt động/ăn uống quy đổi mỗi người lớn = 1, trẻ em = 0,7; đây là giả định lập kế hoạch, không phải chính sách giá của nhà cung cấp.',
        'priceFrom chưa có đơn vị và sức chứa đáng tin cậy. Tạm ước tính một phòng cho cả nhóm mỗi đêm; không bảo đảm đủ chỗ hoặc đúng giá phòng/đêm.',
        'Lưu trú dùng priceFrom khách sạn, thiếu giá dùng 400.000đ/nhóm/đêm; chỉ tính N−1 đêm. Phí này tách khỏi activity khách sạn có giá 0đ.',
        'Tham quan dùng priceFrom, thiếu giá tạm tính 300.000đ/người lớn quy đổi/lượt. Bữa trưa dùng priceFrom nhà hàng, thiếu giá tạm tính 150.000đ; bữa tối tạm tính 200.000đ/người lớn quy đổi. Nguồn giả định: định mức planner T11-B trong source, chưa khảo sát giá thị trường; xem nhãn từng khoản. Giá 0 được giữ nguyên; không cắt giá theo ngân sách.',
        'Chưa bao gồm vé máy bay/tàu, chi phí chặng khởi hành hoặc giá vận chuyển thực tế; tổng này không phải giá trọn gói hay bảo đảm đủ ngân sách.',
      ],
      adults: input.adults,
      children: input.children,
      pacing: input.pacing,
      preferences: [...input.preferences],
      totalBudgetUserVND: input.totalBudget,
      totalEstimatedCostVND: totalTripEstimatedCost,
      ...assessPlannerBudget(input.totalBudget, totalTripEstimatedCost),
      budgetAdvice,
      days,
      summary: timeAware?`Nhịp ${input.pacing==='relaxed'?'nghỉ dưỡng':input.pacing==='packed'?'khám phá nhiều':'cân bằng'}; thời gian và di chuyển chỉ là ước tính. Chưa xác minh đường bộ, thời tiết, còn chỗ hoặc chi phí liên tỉnh.`:`Hành trình ${daysCount} ngày theo tiêu chí đã chọn. Nhịp cân bằng: tối đa 2 điểm tham quan/ngày, không tính bữa ăn. ETA giữa các điểm bằng ${input.transportation === 'motorbike' ? 'xe máy' : 'ô tô'} là ước lượng từ khoảng cách Haversine, không phải tuyến đường bộ hoặc thời gian thực; chưa tính chặng và chi phí liên tỉnh.`,
      hotelSuggestion: selectedHotel
        ? ({
            ...selectedHotel,
            ...(selectedHotelAvgDistKm != null
              ? {
                  avgDistanceToStopsKm: selectedHotelAvgDistKm,
                  convenienceNote: `Thuận tiện nhất cho lịch trình — cách cụm điểm tham quan trung bình chỉ ${selectedHotelAvgDistKm} km (~${GeoService.estimateTravelTimeMinutes(selectedHotelAvgDistKm, input.transportation)} phút di chuyển).`,
                }
              : {}),
          } as PlaceData)
        : undefined,
      selectedPlaceIds,
      createdAt: new Date().toISOString(),
    };
  }
}
