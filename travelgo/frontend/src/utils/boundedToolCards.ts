// The model never supplies these cards. Each card is produced by a named server read tool.
// Project only checked fields into the UI; unknown tools and malformed evidence fail closed.
const fail = (): never => { throw Error('Dữ liệu công cụ AI không hợp lệ.'); };
const obj = (v: any): v is Record<string, any> => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = (v: any, max = 500): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
const nullable = (v: any, max = 500): v is string | null => v === null || str(v, max);
const uuid = (v: any): v is string => str(v, 36) && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
const money = (v: any): v is number => Number.isSafeInteger(v) && v >= 0;
const count = (v: any): v is number => Number.isSafeInteger(v) && v >= 0;
const date = (v: any): v is string => str(v, 40) && Number.isFinite(Date.parse(v));
const strings = (v: any, n = 20, max = 120): v is string[] => Array.isArray(v) && v.length <= n && v.every((s: any) => str(s, max));
const optionalMoney = (v: any): v is number | null | undefined => v === undefined || v === null || money(v);
const safeImage = (v: any): v is string => str(v, 500) && ((v.startsWith('/') && !v.startsWith('//')) || /^https:\/\//.test(v));
export const KG_EVIDENCE_LABELS = [
  'Tiện ích trong dữ liệu TravelGo đã công bố','Nội dung tương đồng với yêu cầu','Mô tả khớp từ khóa bạn nêu',
] as const;

export type CatalogCard = {
  id: string;
  name: string;
  source: string;
  category: 'hotel' | 'restaurant' | 'attraction' | 'tour';
  city: string | null;
  province: string | null;
  address: string | null;
  priceFrom: number | null;
  priceUnit: string | null;
  availability: string | null;
  rating: number | null;
  reviewCount: number | null;
  reviewSummary: string | null;
  heroImage: string | null;
  href: string;
  amenities: string[];
  reasons: string[];
  retrievalEvidence: string[];
  decision: {score:number;rank:number;strengths:string[];limitations:string[]}|null;
  isDemo: boolean;
};
export type PublishedTravelCard={kind:'tour'|'ticket'|'blog';id:string;title:string;href:string;
  location:string;summary:string;priceVnd:number|null;rating:number|null;reviewCount:number|null;
  durationDays:number|null;updatedAt:string|null};

export type NativeHotelCard = {
  placeId: string;
  name: string;
  address: string | null;
  propertyAmenities: string[];
  availability: 'UNKNOWN' | 'VERIFIED_SNAPSHOT';
  priceBasis: 'STAY_TOTAL' | 'UNDATED_PER_ROOM_NIGHT_REFERENCE';
  asOf: string;
  validUntil: string;
  sourceVersion: string;
  isDemo: boolean;
  distanceMeters: number | null;
  distanceBasis: 'AERIAL_GEO_METERS' | null;
  coordinateStatus: 'VERIFIED' | 'PARTNER_PROVIDED' | null;
  room: { name: string; amenities: string[]; totalVnd: number | null; referenceVnd: number | null } | null;
};

export type ItineraryPreviewDetails = {
  days: Array<{date:string;dayNumber:number;dayCostVnd:number|null;lodgingVnd:number|null;
    activities:Array<{title:string;placeId:string|null;costVnd:number|null;reason:string|null}>}>;
  cost:{estimatedVnd:number;budgetVnd:number;overBudgetVnd:number;
    lodgingVnd:number|null;foodVnd:number|null;sightseeingVnd:number|null};
  hotel:{id:string;name:string;priceFrom:number|null}|null;
  routeKm:number|null;
  feasibility:string|null;
  signals:Array<{code:'OVER_BUDGET'|'SCHEDULE_CONFLICT'|'LONG_AERIAL_ROUTE'|'PRICE_DATA_GAP';detail:string;suggestion:string}>;
};
export type ItineraryOptionCard={mode:'ECONOMY'|'BALANCED'|'EXPERIENCE';rank:number;score:number;
  estimatedVnd:number;budgetVnd:number;overBudgetVnd:number;daysCount:number;
  sightseeingCount:number;routeKm:number|null;feasibility:string;
  hotel:{id:string;name:string}|null;strengths:string[];limitations:string[];assumptions:string[]};

export type BoundedToolCardItem =
  | { tool: 'catalog_hotels'; card: CatalogCard | NativeHotelCard }
  | { tool: 'catalog_tours' | 'catalog_tickets' | 'travel_blogs'; card: PublishedTravelCard }
  | { tool: 'travel_bundle'; card: PublishedTravelCard | CatalogCard | NativeHotelCard }
  | { tool: 'catalog_restaurants' | 'catalog_places' | 'compare_listings'; card: CatalogCard }
  | { tool: 'nearby_hotels'; card: NativeHotelCard }
  | { tool: 'approved_knowledge'; card: { id: string; title: string; sourceType: string; reviewedAt: string; version: number } }
  | { tool: 'destination_discovery'; card: { locationId: string; title: string; sourceType: string; reviewedAt: string; version: number; highlights: Array<{ id: string; name: string; category: string }> } }
  | { tool: 'review_insights'; card: { placeId: string; status: 'READY' | 'INSUFFICIENT'; analyzedReviewCount: number; sourceRevision: string | null } }
  | { tool: 'cost_advice'; card: { priceBasis: 'EXTERNAL_HISTORICAL_REFERENCE_ONLY'; missing: string[]; budgetComparison: { status: string; groupMin: number | null; groupMax: number | null }; sourceCount: number; allocations: Array<{ category: string; min: number; max: number }> } }
  | { tool: 'booking_preview'; card: { listing: CatalogCard; bookable: boolean; availability: 'NOT_VERIFIED'; pricing: { unitPrice: number; quantity: number; discountAmount: number; totalAmount: number } | null } }
  | { tool: 'plan_itinerary'; card: { source: 'TourPlannerService'; saved: false } & ItineraryPreviewDetails }
  | { tool: 'replan_itinerary'; card: { saved: false; changedDay: number; unchangedDays: number[]; estimatedVnd: number; details:ItineraryPreviewDetails|null } }
  | { tool: 'compare_itineraries'; card: {source:'TourPlannerService';saved:false;budgetVnd:number;options:ItineraryOptionCard[]} };

export type BoundedToolCardsResult = {
  type: 'bounded_tool_cards';
  items: BoundedToolCardItem[];
};

const catalog = (p: any): CatalogCard => {
  if (!obj(p) || !uuid(p.id) || !str(p.name, 160) ||
      !(p.source === 'TRAVELGO_REGISTERED_CATALOG' || (p.source === 'DEMO' && p.isDemo === true && p.bookingEligible === false && p.catalogMetadata?.source === 'DEMO')) ||
      !(p.priceFrom === null || money(p.priceFrom)) || !['hotel', 'restaurant', 'attraction', 'tour'].includes(p.category) ||
      (p.amenities !== undefined && !strings(p.amenities, 30, 100)) ||
      (p.reasons !== undefined && !strings(p.reasons, 10, 200)) ||
      (p.retrievalEvidence !== undefined && (!strings(p.retrievalEvidence, 3, 100) ||
        p.retrievalEvidence.some((value:string)=>!(KG_EVIDENCE_LABELS as readonly string[]).includes(value)))) ||
      (p.decision !== undefined && (!obj(p.decision)||!count(p.decision.score)||p.decision.score>100||
        !count(p.decision.rank)||p.decision.rank<1||p.decision.rank>5||
        !strings(p.decision.strengths,4,240)||!strings(p.decision.limitations,4,240))) ||
      (p.address !== undefined && p.address !== null && !str(p.address, 400)) ||
      (p.rating !== undefined && p.rating !== null && (typeof p.rating !== 'number' || !Number.isFinite(p.rating) || p.rating < 0 || p.rating > 5)) ||
      (p.reviewCount !== undefined && p.reviewCount !== null && !count(p.reviewCount)) ||
      (p.reviewSummary !== undefined && p.reviewSummary !== null && !str(p.reviewSummary, 400)) ||
      (p.heroImage !== undefined && p.heroImage !== null && !safeImage(p.heroImage)) ||
      (p.href !== undefined && p.href !== `/places/${p.id}`) ||
      (p.priceUnit !== undefined && p.priceUnit !== null && !str(p.priceUnit, 80)) ||
      (p.availability !== undefined && p.availability !== null && !str(p.availability, 60))) fail();
  return {
    id: p.id, name: p.name, source: p.source, category: p.category,
    city: str(p.city, 100) ? p.city : null, province: str(p.province, 100) ? p.province : null,
    address: p.address ?? null, priceFrom: p.priceFrom,
    priceUnit: p.priceUnit ?? null, availability: p.availability ?? null,
    rating: p.rating ?? null, reviewCount: p.reviewCount ?? null,
    reviewSummary:p.reviewSummary??null,
    heroImage: p.heroImage ?? null, href: p.href ?? `/places/${p.id}`,
    amenities: p.amenities ?? [], reasons: p.reasons ?? [],
    retrievalEvidence: p.retrievalEvidence ?? [],
    decision:p.decision?{score:p.decision.score,rank:p.decision.rank,
      strengths:p.decision.strengths,limitations:p.decision.limitations}:null,
    isDemo: p.isDemo === true
  };
};

function nativeHotel(p: any, nearby: boolean): NativeHotelCard {
  if (!obj(p) || !uuid(p.placeId) || !str(p.name, 160) || !nullable(p.address, 400) ||
      !strings(p.propertyAmenities, 40, 100) || !['UNKNOWN', 'VERIFIED_SNAPSHOT'].includes(p.availability) ||
      !['STAY_TOTAL', 'UNDATED_PER_ROOM_NIGHT_REFERENCE'].includes(p.priceBasis) ||
      !date(p.asOf) || !date(p.validUntil) || !str(p.sourceVersion, 160) || typeof p.isDemo !== 'boolean') fail();
  const hasDist = p.distanceMeters !== undefined && p.distanceMeters !== null;
  if (hasDist && (!nearby || typeof p.distanceMeters !== 'number' || !Number.isFinite(p.distanceMeters) || p.distanceMeters < 0 ||
      p.distanceBasis !== 'AERIAL_GEO_METERS' || !['VERIFIED', 'PARTNER_PROVIDED'].includes(p.coordinateStatus))) fail();
  if (nearby && !hasDist && p.distanceBasis !== null) fail();
  if (p.selected !== null && p.selected !== undefined) {
    if (!obj(p.selected) || !obj(p.selected.room) || !str(p.selected.room.name, 160) ||
        !strings(p.selected.room.amenities, 40, 100)) fail();
    if (p.selected.quote !== undefined && p.selected.quote !== null && (!obj(p.selected.quote) || !money(p.selected.quote.totalVnd))) fail();
    if (p.selected.referenceVnd !== undefined && p.selected.referenceVnd !== null && !money(p.selected.referenceVnd)) fail();
  }
  return {
    placeId: p.placeId, name: p.name, address: p.address, propertyAmenities: p.propertyAmenities,
    availability: p.availability, priceBasis: p.priceBasis, asOf: p.asOf, validUntil: p.validUntil,
    sourceVersion: p.sourceVersion, isDemo: p.isDemo,
    distanceMeters: hasDist ? p.distanceMeters : null,
    distanceBasis: hasDist ? p.distanceBasis : null,
    coordinateStatus: hasDist ? p.coordinateStatus : null,
    room: p.selected ? {
      name: p.selected.room.name,
      amenities: p.selected.room.amenities,
      totalVnd: p.selected.quote?.totalVnd ?? null,
      referenceVnd: p.selected.referenceVnd ?? null
    } : null
  };
}

function itineraryDetails(p:any):ItineraryPreviewDetails {
  if(!Array.isArray(p.days)||p.days.length>10||p.days.some((day:any)=>
    !obj(day)||!str(day.date,20)||!count(day.dayNumber)||!optionalMoney(day.dayCostVnd)||
    !optionalMoney(day.lodgingVnd)||!Array.isArray(day.activities)||day.activities.length>8||
    day.activities.some((activity:any)=>!obj(activity)||!str(activity.title,160)||
      (activity.placeId!==undefined&&activity.placeId!==null&&!uuid(activity.placeId))||
      !optionalMoney(activity.costVnd)||(activity.reason!==undefined&&!str(activity.reason,180))))||
    !obj(p.cost)||!money(p.cost.estimatedVnd)||!money(p.cost.budgetVnd)||
    !optionalMoney(p.cost.overBudgetVnd)||!optionalMoney(p.cost.lodgingVnd)||
    !optionalMoney(p.cost.foodVnd)||!optionalMoney(p.cost.sightseeingVnd)||
    (p.hotel!==undefined&&(!obj(p.hotel)||!uuid(p.hotel.id)||!str(p.hotel.name,160)||!optionalMoney(p.hotel.priceFrom)))||
    (p.routeKm!==undefined&&p.routeKm!==null&&(typeof p.routeKm!=='number'||!Number.isFinite(p.routeKm)||p.routeKm<0||p.routeKm>100000))||
    (p.feasibility!==undefined&&!['FEASIBLE_UNDER_ASSUMPTIONS','PARTIALLY_FEASIBLE','DATA_INSUFFICIENT','INFEASIBLE'].includes(p.feasibility))||
    (p.signals!==undefined&&(!Array.isArray(p.signals)||p.signals.length>4||
      p.signals.some((signal:any)=>!obj(signal)||
        !['OVER_BUDGET','SCHEDULE_CONFLICT','LONG_AERIAL_ROUTE','PRICE_DATA_GAP'].includes(signal.code)||
        !str(signal.detail,240)||!str(signal.suggestion,240)))))fail();
  return {days:p.days.map((day:any)=>({date:day.date,dayNumber:day.dayNumber,
      dayCostVnd:day.dayCostVnd??null,lodgingVnd:day.lodgingVnd??null,
      activities:day.activities.map((activity:any)=>({title:activity.title,placeId:activity.placeId??null,
        costVnd:activity.costVnd??null,reason:activity.reason??null}))})),
    cost:{estimatedVnd:p.cost.estimatedVnd,budgetVnd:p.cost.budgetVnd,
      overBudgetVnd:p.cost.overBudgetVnd??0,lodgingVnd:p.cost.lodgingVnd??null,
      foodVnd:p.cost.foodVnd??null,sightseeingVnd:p.cost.sightseeingVnd??null},
    hotel:p.hotel?{id:p.hotel.id,name:p.hotel.name,priceFrom:p.hotel.priceFrom??null}:null,
    routeKm:p.routeKm??null,feasibility:p.feasibility??null,
    signals:(p.signals||[]).map((signal:any)=>({code:signal.code,detail:signal.detail,
      suggestion:signal.suggestion}))};
}

function published(p:any):PublishedTravelCard{
  if(!obj(p)||!['tour','ticket','blog'].includes(p.kind)||!uuid(p.id)||!str(p.title,160)||
    !str(p.location,100)||!str(p.summary,240)||p.href!==`/${p.kind==='blog'?'blog':p.kind==='tour'?'tours':'tickets'}/${p.id}`||
    !(p.priceVnd===null||money(p.priceVnd))||
    !(p.rating===null||typeof p.rating==='number'&&Number.isFinite(p.rating)&&p.rating>=0&&p.rating<=5)||
    !(p.reviewCount===null||count(p.reviewCount))||!(p.durationDays===null||count(p.durationDays))||
    !(p.updatedAt===null||date(p.updatedAt)))fail();
  return {kind:p.kind,id:p.id,title:p.title,href:p.href,location:p.location,summary:p.summary,
    priceVnd:p.priceVnd,rating:p.rating,reviewCount:p.reviewCount,durationDays:p.durationDays,updatedAt:p.updatedAt};
}

function checkedCard(tool: string, p: any): BoundedToolCardItem {
  switch (tool) {
    case 'catalog_hotels': return { tool, card: p?.placeId ? nativeHotel(p, false) : catalog(p) };
    case 'catalog_tours': case 'catalog_tickets': case 'travel_blogs':
      return {tool,card:published(p)};
    case 'travel_bundle':return {tool,card:p?.kind?published(p):p?.placeId?nativeHotel(p,false):catalog(p)};
    case 'catalog_restaurants': case 'catalog_places': case 'compare_listings':
      return { tool, card: catalog(p) };
    case 'nearby_hotels': return { tool, card: nativeHotel(p, true) };
    case 'approved_knowledge':
      if (!obj(p) || !str(p.id, 120) || !str(p.title, 180) || !str(p.sourceType, 60) || !date(p.reviewedAt) || !count(p.version)) fail();
      return { tool, card: { id: p.id, title: p.title, sourceType: p.sourceType, reviewedAt: p.reviewedAt, version: p.version } };
    case 'destination_discovery':
      if (!obj(p) || !str(p.locationId, 120) || !str(p.title, 180) || !str(p.sourceType, 60) || !date(p.reviewedAt) || !count(p.version) ||
          !Array.isArray(p.highlights) || p.highlights.length > 2 || p.highlights.some((h: any) => !obj(h) || !uuid(h.id) || !str(h.name, 160) || !str(h.category, 40))) fail();
      return { tool, card: { locationId: p.locationId, title: p.title, sourceType: p.sourceType, reviewedAt: p.reviewedAt,
        version: p.version, highlights: p.highlights.map((h: any) => ({ id: h.id, name: h.name, category: h.category })) } };
    case 'review_insights':
      if (!obj(p) || !uuid(p.placeId) || !['READY', 'INSUFFICIENT'].includes(p.status) || !count(p.analyzedReviewCount) ||
          !(p.sourceRevision === null || str(p.sourceRevision, 100))) fail();
      return { tool, card: { placeId: p.placeId, status: p.status, analyzedReviewCount: p.analyzedReviewCount, sourceRevision: p.sourceRevision } };
    case 'cost_advice':
      if (!obj(p) || p.type !== 'COST_ESTIMATE' || p.priceBasis !== 'EXTERNAL_HISTORICAL_REFERENCE_ONLY' ||
          !strings(p.missing, 10, 120) || !obj(p.budgetComparison) ||
          !['INSUFFICIENT_DATA', 'BELOW_HISTORICAL_RANGE', 'WITHIN_HISTORICAL_RANGE', 'ABOVE_HISTORICAL_RANGE'].includes(p.budgetComparison.status) ||
          !optionalMoney(p.budgetComparison.groupMin) || !optionalMoney(p.budgetComparison.groupMax) || !count(p.sourceCount) ||
          !Array.isArray(p.allocations) || p.allocations.length > 20 || p.allocations.some((a: any) => !obj(a) || !str(a.category, 80) || !money(a.min) || !money(a.max) || a.max < a.min)) fail();
      return { tool, card: { priceBasis: p.priceBasis, missing: p.missing, budgetComparison: { status: p.budgetComparison.status,
        groupMin: p.budgetComparison.groupMin ?? null, groupMax: p.budgetComparison.groupMax ?? null }, sourceCount: p.sourceCount,
        allocations: p.allocations.map((a: any) => ({ category: a.category, min: a.min, max: a.max })) } };
    case 'booking_preview':
      if (!obj(p) || p.type !== 'BOOKING_PREVIEW' || !obj(p.listing) || p.bookingCreated === true ||
          p.availability !== 'NOT_VERIFIED' || typeof p.bookable !== 'boolean' ||
          (p.pricing !== undefined && (!obj(p.pricing) || !money(p.pricing.unitPrice) || !count(p.pricing.quantity) || !money(p.pricing.discountAmount) || !money(p.pricing.totalAmount)))) fail();
      return { tool, card: { listing: catalog(p.listing), bookable: p.bookable, availability: p.availability,
        pricing: p.pricing ? { unitPrice: p.pricing.unitPrice, quantity: p.pricing.quantity, discountAmount: p.pricing.discountAmount, totalAmount: p.pricing.totalAmount } : null } };
    case 'plan_itinerary':
      if (!obj(p) || p.type !== 'ITINERARY_PREVIEW' || p.source !== 'TourPlannerService' || p.saved !== false) fail();
      return {tool,card:{source:p.source,saved:false,...itineraryDetails(p)}};
    case 'replan_itinerary':
      if (!obj(p) || p.type !== 'ITINERARY_REPLAN_PREVIEW' || p.saved !== false || !count(p.changedDay) ||
          !Array.isArray(p.unchangedDays) || p.unchangedDays.length > 10 || !p.unchangedDays.every(count) || !money(p.estimatedVnd)) fail();
      return { tool, card: { saved: false, changedDay: p.changedDay, unchangedDays: p.unchangedDays,
        estimatedVnd: p.estimatedVnd,details:p.days===undefined?null:itineraryDetails(p) } };
    case 'compare_itineraries':
      if(!obj(p)||p.type!=='ITINERARY_OPTIONS'||p.source!=='TourPlannerService'||p.saved!==false||
        !money(p.budgetVnd)||!Array.isArray(p.options)||p.options.length!==3||
        new Set(p.options.map((option:any)=>option.mode)).size!==3||
        new Set(p.options.map((option:any)=>option.rank)).size!==3||
        p.options.some((option:any)=>!obj(option)||
          !['ECONOMY','BALANCED','EXPERIENCE'].includes(option.mode)||
          !count(option.rank)||option.rank<1||option.rank>3||!count(option.score)||option.score>100||
          !money(option.estimatedVnd)||option.budgetVnd!==p.budgetVnd||
          !money(option.overBudgetVnd)||option.overBudgetVnd!==Math.max(0,option.estimatedVnd-p.budgetVnd)||
          !count(option.daysCount)||option.daysCount<1||option.daysCount>10||!count(option.sightseeingCount)||
          (option.routeKm!==null&&(typeof option.routeKm!=='number'||!Number.isFinite(option.routeKm)||option.routeKm<0||option.routeKm>100000))||
          !['FEASIBLE_UNDER_ASSUMPTIONS','PARTIALLY_FEASIBLE','DATA_INSUFFICIENT','INFEASIBLE'].includes(option.feasibility)||
          (option.hotel!==null&&(!obj(option.hotel)||!uuid(option.hotel.id)||!str(option.hotel.name,160)))||
          !strings(option.strengths,4,240)||!strings(option.limitations,4,240)||!strings(option.assumptions,4,180)))fail();
      return {tool,card:{source:'TourPlannerService',saved:false,budgetVnd:p.budgetVnd,
        options:p.options.map((option:any)=>({mode:option.mode,rank:option.rank,score:option.score,
          estimatedVnd:option.estimatedVnd,budgetVnd:option.budgetVnd,
          overBudgetVnd:option.overBudgetVnd,daysCount:option.daysCount,
          sightseeingCount:option.sightseeingCount,routeKm:option.routeKm,
          feasibility:option.feasibility,hotel:option.hotel?{id:option.hotel.id,name:option.hotel.name}:null,
          strengths:option.strengths,limitations:option.limitations,assumptions:option.assumptions}))}};
    default: return fail();
  }
}

export function parseBoundedToolCards(result: any): BoundedToolCardsResult {
  if (!obj(result) || result.type !== 'bounded_tool_cards' || !Array.isArray(result.items) ||
      result.items.length < 1 || result.items.length > 15) fail();
  return { type: 'bounded_tool_cards', items: result.items.map((item: any) => {
    if (!obj(item) || !str(item.tool, 40) || !obj(item.card)) fail();
    return checkedCard(item.tool, item.card);
  }) };
}
