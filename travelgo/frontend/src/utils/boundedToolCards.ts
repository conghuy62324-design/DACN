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
  heroImage: string | null;
  href: string;
  amenities: string[];
  reasons: string[];
  isDemo: boolean;
};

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

export type BoundedToolCardItem =
  | { tool: 'catalog_hotels'; card: CatalogCard | NativeHotelCard }
  | { tool: 'catalog_restaurants' | 'catalog_places' | 'compare_listings'; card: CatalogCard }
  | { tool: 'nearby_hotels'; card: NativeHotelCard }
  | { tool: 'approved_knowledge'; card: { id: string; title: string; sourceType: string; reviewedAt: string; version: number } }
  | { tool: 'destination_discovery'; card: { locationId: string; title: string; sourceType: string; reviewedAt: string; version: number; highlights: Array<{ id: string; name: string; category: string }> } }
  | { tool: 'review_insights'; card: { placeId: string; status: 'READY' | 'INSUFFICIENT'; analyzedReviewCount: number; sourceRevision: string | null } }
  | { tool: 'cost_advice'; card: { priceBasis: 'EXTERNAL_HISTORICAL_REFERENCE_ONLY'; missing: string[]; budgetComparison: { status: string; groupMin: number | null; groupMax: number | null }; sourceCount: number; allocations: Array<{ category: string; min: number; max: number }> } }
  | { tool: 'booking_preview'; card: { listing: CatalogCard; bookable: boolean; availability: 'NOT_VERIFIED'; pricing: { unitPrice: number; quantity: number; discountAmount: number; totalAmount: number } | null } }
  | { tool: 'plan_itinerary'; card: { source: 'TourPlannerService'; saved: false; days: Array<{ date: string; dayNumber: number; activities: Array<{ title: string }> }>; cost: { estimatedVnd: number; budgetVnd: number; overBudgetVnd: number } } }
  | { tool: 'replan_itinerary'; card: { saved: false; changedDay: number; unchangedDays: number[]; estimatedVnd: number } };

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
      (p.address !== undefined && p.address !== null && !str(p.address, 400)) ||
      (p.rating !== undefined && p.rating !== null && (typeof p.rating !== 'number' || !Number.isFinite(p.rating) || p.rating < 0 || p.rating > 5)) ||
      (p.reviewCount !== undefined && p.reviewCount !== null && !count(p.reviewCount)) ||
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
    heroImage: p.heroImage ?? null, href: p.href ?? `/places/${p.id}`,
    amenities: p.amenities ?? [], reasons: p.reasons ?? [], isDemo: p.isDemo === true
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

function checkedCard(tool: string, p: any): BoundedToolCardItem {
  switch (tool) {
    case 'catalog_hotels': return { tool, card: p?.placeId ? nativeHotel(p, false) : catalog(p) };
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
      if (!obj(p) || p.type !== 'ITINERARY_PREVIEW' || p.source !== 'TourPlannerService' || p.saved !== false ||
          !Array.isArray(p.days) || p.days.length > 10 || p.days.some((d: any) => !obj(d) || !str(d.date, 20) || !count(d.dayNumber) ||
          !Array.isArray(d.activities) || d.activities.length > 8 || d.activities.some((a: any) => !obj(a) || !str(a.title, 160))) ||
          !obj(p.cost) || !money(p.cost.estimatedVnd) || !money(p.cost.budgetVnd) ||
          (p.cost.overBudgetVnd !== undefined && !money(p.cost.overBudgetVnd))) fail();
      return { tool, card: { source: p.source, saved: false, days: p.days.map((d: any) => ({ date: d.date, dayNumber: d.dayNumber,
        activities: d.activities.map((a: any) => ({ title: a.title })) })), cost: { estimatedVnd: p.cost.estimatedVnd, budgetVnd: p.cost.budgetVnd, overBudgetVnd: p.cost.overBudgetVnd ?? 0 } } };
    case 'replan_itinerary':
      if (!obj(p) || p.type !== 'ITINERARY_REPLAN_PREVIEW' || p.saved !== false || !count(p.changedDay) ||
          !Array.isArray(p.unchangedDays) || p.unchangedDays.length > 10 || !p.unchangedDays.every(count) || !money(p.estimatedVnd)) fail();
      return { tool, card: { saved: false, changedDay: p.changedDay, unchangedDays: p.unchangedDays, estimatedVnd: p.estimatedVnd } };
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
