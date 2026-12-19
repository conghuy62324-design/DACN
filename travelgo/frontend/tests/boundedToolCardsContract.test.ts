// MOCK_ONLY: Focused contract tests for Core bounded_tool_cards and backward-compatible Core results.
import assert from 'node:assert/strict';
import { readCoreResponse } from '../src/services/agentCoreClient.ts';
import { parseBoundedToolCards } from '../src/utils/boundedToolCards.ts';

const tests: Array<[string, () => void]> = [];
const test = (name: string, fn: () => void) => tests.push([name, fn]);

const convId = '11111111-1111-4111-8111-111111111111';
const hotelId = '22222222-2222-4222-8222-222222222222';
const hotelId2 = '33333333-3333-4333-8333-333333333333';
const req = { action: 'start' };
const baseData = (extra: Record<string, unknown>) => ({
  success: true,
  data: {
    status: 'completed',
    reply: 'Gợi ý khách sạn phù hợp từ TravelGo.',
    conversation: {
      id: convId,
      revision: 1,
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
      mode: 'CORE_VERIFIED',
      persisted: false,
    },
    ...extra,
  },
});

const sampleCatalogListing = (id = hotelId, name = 'Khách sạn Biển Xanh', priceFrom: number | null = 1_200_000) => ({
  id,
  name,
  source: 'TRAVELGO_REGISTERED_CATALOG',
  category: 'hotel',
  city: 'Vũng Tàu',
  province: 'Bà Rịa - Vũng Tàu',
  address: '12 Đường Thùy Vân',
  priceFrom,
  priceUnit: 'CATALOG_FROM_PRICE_UNIT_UNVERIFIED',
  availability: 'NOT_VERIFIED',
  rating: 4.5,
  reviewCount: 12,
  heroImage: '/uploads/hotel.jpg',
  href: `/places/${id}`,
  amenities: ['Wi-Fi', 'Hồ bơi'],
  reasons: ['Đúng khu vực Vũng Tàu'],
  isDemo: false,
});

const sampleNativeHotel = (nearby: boolean, overrides: Record<string, unknown> = {}) => ({
  placeId: hotelId,
  name: 'Khách sạn Thùy Vân',
  address: '88 Đường Thùy Vân, Vũng Tàu',
  propertyAmenities: ['Wi-Fi', 'Bãi đậu xe'],
  availability: 'UNKNOWN',
  priceBasis: 'UNDATED_PER_ROOM_NIGHT_REFERENCE',
  asOf: '2026-12-02T02:00:00Z',
  validUntil: '2026-12-02T03:00:00Z',
  sourceVersion: 'v1:20261202',
  isDemo: false,
  selected: {
    room: { name: 'Phòng Deluxe', amenities: ['Ban công'] },
    quote: null,
    referenceVnd: 950_000,
  },
  ...(nearby
    ? {
        distanceMeters: 240,
        distanceBasis: 'AERIAL_GEO_METERS',
        coordinateStatus: 'VERIFIED',
      }
    : {}),
  ...overrides,
});

test('0. Reproduces original mismatch: registered_options rejects native placeId/name cards', () => {
  assert.throws(
    () =>
      readCoreResponse(
        baseData({
          result: {
            type: 'registered_options',
            items: [{ placeId: hotelId, name: 'Khách sạn Thùy Vân' }],
          },
        }),
        req
      ),
    /Catalog response invalid/
  );
});

test('1. Existing registered hotel result (registered_options and catalog_hotels) remains valid', () => {
  const legacy = readCoreResponse(baseData({ result: { type: 'registered_options', items: [sampleCatalogListing()] } }), req);
  assert.equal(legacy.result.type, 'registered_options');
  assert.equal(legacy.result.items[0].id, hotelId);

  const bounded = readCoreResponse(
    baseData({ result: { type: 'bounded_tool_cards', items: [{ tool: 'catalog_hotels', card: sampleCatalogListing() }] } }),
    req
  );
  assert.equal(bounded.result.type, 'bounded_tool_cards');
  assert.equal(bounded.result.items[0].card.id, hotelId);
});

test('2. Nearby hotel result validates and preserves distance, address, amenities and provenance', () => {
  const res = readCoreResponse(
    baseData({ result: { type: 'bounded_tool_cards', items: [{ tool: 'nearby_hotels', card: sampleNativeHotel(true) }] } }),
    req
  );
  const card = res.result.items[0].card;
  assert.equal(card.placeId, hotelId);
  assert.equal(card.distanceMeters, 240);
  assert.equal(card.distanceBasis, 'AERIAL_GEO_METERS');
  assert.equal(card.coordinateStatus, 'VERIFIED');
  assert.equal(card.room.referenceVnd, 950_000);
});

test('3. Strict location/distance provenance rejects non-nearby distance or invalid coordinateStatus', () => {
  assert.throws(
    () => parseBoundedToolCards({ type: 'bounded_tool_cards', items: [{ tool: 'catalog_hotels', card: sampleNativeHotel(true) }] }),
    /Dữ liệu công cụ AI không hợp lệ/
  );
  assert.throws(
    () =>
      parseBoundedToolCards({
        type: 'bounded_tool_cards',
        items: [{ tool: 'nearby_hotels', card: sampleNativeHotel(true, { coordinateStatus: 'GUESSED' }) }],
      }),
    /Dữ liệu công cụ AI không hợp lệ/
  );
});

test('4. Hotel comparison result works in both bounded_tool_cards and legacy comparison', () => {
  const bounded = readCoreResponse(
    baseData({
      result: {
        type: 'bounded_tool_cards',
        items: [
          { tool: 'compare_listings', card: sampleCatalogListing(hotelId, 'KS A', 900_000) },
          { tool: 'compare_listings', card: sampleCatalogListing(hotelId2, 'KS B', 1_200_000) },
        ],
      },
    }),
    req
  );
  assert.equal(bounded.result.items.length, 2);

  const legacy = readCoreResponse(
    baseData({
      result: {
        type: 'comparison',
        items: [sampleCatalogListing(hotelId), sampleCatalogListing(hotelId2)],
        warning: 'So sánh giá tham khảo',
      },
    }),
    req
  );
  assert.equal(legacy.result.type, 'comparison');
});

test('5. Review insight result validates READY and INSUFFICIENT states', () => {
  const res = readCoreResponse(
    baseData({
      result: {
        type: 'bounded_tool_cards',
        items: [{ tool: 'review_insights', card: { placeId: hotelId, status: 'INSUFFICIENT', analyzedReviewCount: 1, sourceRevision: null } }],
      },
    }),
    req
  );
  assert.equal(res.result.items[0].card.status, 'INSUFFICIENT');
  assert.equal(res.result.items[0].card.sourceRevision, null);
});

test('6. Accommodation cost result validates COST_ESTIMATE with external reference basis', () => {
  const res = readCoreResponse(
    baseData({
      result: {
        type: 'bounded_tool_cards',
        items: [
          {
            tool: 'cost_advice',
            card: {
              type: 'COST_ESTIMATE',
              priceBasis: 'EXTERNAL_HISTORICAL_REFERENCE_ONLY',
              missing: ['vé tham quan'],
              budgetComparison: { status: 'WITHIN_HISTORICAL_RANGE', groupMin: 2_000_000, groupMax: 3_500_000 },
              sourceCount: 2,
              allocations: [{ category: 'Lưu trú', min: 1_200_000, max: 2_000_000 }],
            },
          },
        ],
      },
    }),
    req
  );
  assert.equal(res.result.items[0].card.priceBasis, 'EXTERNAL_HISTORICAL_REFERENCE_ONLY');
  assert.equal(res.result.items[0].card.allocations[0].category, 'Lưu trú');
});

test('7. Destination knowledge result (approved_knowledge & destination_discovery) validates provenance', () => {
  const res = readCoreResponse(
    baseData({
      result: {
        type: 'bounded_tool_cards',
        items: [
          {
            tool: 'approved_knowledge',
            card: { id: 'know-da-lat-1', title: 'Tổng quan Đà Lạt', sourceType: 'OFFICIAL', reviewedAt: '2026-11-30T00:00:00Z', version: 2 },
          },
          {
            tool: 'destination_discovery',
            card: {
              locationId: 'da-lat',
              title: 'Nghỉ dưỡng Đà Lạt',
              sourceType: 'OFFICIAL',
              reviewedAt: '2026-11-30T00:00:00Z',
              version: 1,
              highlights: [{ id: hotelId, name: 'Khách sạn Thông Xanh', category: 'hotel' }],
            },
          },
        ],
      },
    }),
    req
  );
  assert.equal(res.result.items[0].card.id, 'know-da-lat-1');
  assert.equal(res.result.items[1].card.highlights[0].id, hotelId);
});

test('8. Booking preview result validates BOOKING_PREVIEW without creating booking', () => {
  const res = readCoreResponse(
    baseData({
      result: {
        type: 'bounded_tool_cards',
        items: [
          {
            tool: 'booking_preview',
            card: {
              type: 'BOOKING_PREVIEW',
              listing: sampleCatalogListing(),
              bookable: true,
              availability: 'NOT_VERIFIED',
              bookingCreated: false,
              pricing: { unitPrice: 1_200_000, quantity: 2, discountAmount: 0, totalAmount: 2_400_000 },
            },
          },
        ],
      },
    }),
    req
  );
  assert.equal(res.result.items[0].card.availability, 'NOT_VERIFIED');
  assert.equal(res.result.items[0].card.pricing.totalAmount, 2_400_000);
});

test('9. Mixed tool results in one turn validate cleanly', () => {
  const res = readCoreResponse(
    baseData({
      result: {
        type: 'bounded_tool_cards',
        items: [
          { tool: 'nearby_hotels', card: sampleNativeHotel(true) },
          { tool: 'review_insights', card: { placeId: hotelId, status: 'READY', analyzedReviewCount: 15, sourceRevision: 'rev-1' } },
          {
            tool: 'cost_advice',
            card: {
              type: 'COST_ESTIMATE',
              priceBasis: 'EXTERNAL_HISTORICAL_REFERENCE_ONLY',
              missing: [],
              budgetComparison: { status: 'INSUFFICIENT_DATA', groupMin: null, groupMax: null },
              sourceCount: 1,
              allocations: [],
            },
          },
        ],
      },
    }),
    req
  );
  assert.equal(res.result.items.length, 3);
});

test('10. Natural model-generated advisory reply is retained alongside cards', () => {
  const modelReply = 'Bạn có thể cân nhắc Khách sạn Thùy Vân vì gần mốc bạn hỏi; giá và tình trạng phòng cần kiểm theo ngày.';
  const res = readCoreResponse(
    baseData({
      reply: modelReply,
      result: { type: 'bounded_tool_cards', items: [{ tool: 'nearby_hotels', card: sampleNativeHotel(true) }] },
    }),
    req
  );
  assert.equal(res.reply, modelReply);
  assert.equal(res.result.type, 'bounded_tool_cards');
});

test('11. Unknown tool or malformed card fails closed', () => {
  assert.throws(
    () => parseBoundedToolCards({ type: 'bounded_tool_cards', items: [{ tool: 'raw_sql_tool', card: { sql: 'SELECT 1' } }] }),
    /Dữ liệu công cụ AI không hợp lệ/
  );
  assert.throws(
    () =>
      parseBoundedToolCards({
        type: 'bounded_tool_cards',
        items: [
          {
            tool: 'booking_preview',
            card: { type: 'BOOKING_PREVIEW', listing: sampleCatalogListing(), bookable: true, availability: 'NOT_VERIFIED', bookingCreated: true },
          },
        ],
      }),
    /Dữ liệu công cụ AI không hợp lệ/
  );
});

test('12. Missing price and unknown availability are preserved without fabrication', () => {
  const res = readCoreResponse(
    baseData({
      result: {
        type: 'bounded_tool_cards',
        items: [
          { tool: 'catalog_hotels', card: sampleCatalogListing(hotelId, 'KS Chưa Có Giá', null) },
          { tool: 'nearby_hotels', card: sampleNativeHotel(true, { selected: null, availability: 'UNKNOWN' }) },
        ],
      },
    }),
    req
  );
  assert.equal(res.result.items[0].card.priceFrom, null);
  assert.equal(res.result.items[1].card.availability, 'UNKNOWN');
  assert.equal(res.result.items[1].card.room, null);
});

test('13. No fabricated UUID required for knowledge, cost or planner cards', () => {
  const res = parseBoundedToolCards({
    type: 'bounded_tool_cards',
    items: [
      { tool: 'approved_knowledge', card: { id: 'non-uuid-slug', title: 'Ẩm thực Huế', sourceType: 'OFFICIAL', reviewedAt: '2026-11-30T00:00:00Z', version: 1 } },
      {
        tool: 'replan_itinerary',
        card: { type: 'ITINERARY_REPLAN_PREVIEW', saved: false, changedDay: 2, unchangedDays: [1], estimatedVnd: 2_500_000 },
      },
    ],
  });
  assert.equal(res.items[0].card.id, 'non-uuid-slug');
  assert.equal(res.items[1].card.changedDay, 2);
});

test('14. Feature-off backward compatibility retains legacy Core result types', () => {
  const details = readCoreResponse(baseData({ result: { type: 'listing_details', listing: sampleCatalogListing() } }), req);
  assert.equal(details.result.type, 'listing_details');

  const booking = readCoreResponse(
    baseData({
      result: {
        type: 'booking_preview',
        listing: sampleCatalogListing(),
        pricing: { unitPrice: 1_200_000, quantity: 1, discountAmount: 0, totalAmount: 1_200_000 },
      },
    }),
    req
  );
  assert.equal(booking.result.type, 'booking_preview');
});

test('15. Existing Planner (plan_itinerary & replan_itinerary) contracts validate with saved=false', () => {
  const res = readCoreResponse(
    baseData({
      result: {
        type: 'bounded_tool_cards',
        items: [
          {
            tool: 'plan_itinerary',
            card: {
              type: 'ITINERARY_PREVIEW',
              source: 'TourPlannerService',
              saved: false,
              days: [{ date: '2036-04-22', dayNumber: 1, activities: [{ title: 'Check-in khách sạn' }] }],
              cost: { estimatedVnd: 1_200_000, budgetVnd: 6_400_000, overBudgetVnd: 0 },
            },
          },
        ],
      },
    }),
    req
  );
  assert.equal(res.result.items[0].card.saved, false);
  assert.equal(res.result.items[0].card.cost.estimatedVnd, 1_200_000);
});

let failed = 0;
for (const [name, fn] of tests) {
  try {
    fn();
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed++;
    console.error(`FAIL: ${name}`, err);
  }
}
console.log(`\nSummary: ${tests.length - failed}/${tests.length} passed`);
if (failed > 0) process.exit(1);
