import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { listingPriceCeiling, reviewRatingFloor, extractCatalogSearchIntent, resolveMultiTurnCatalogIntent } from '../agent/catalogQueryIntent.js';
import { memoryCandidates } from '../agent/customerPersonalization.js';
import { enrichPlaceWithPartnerHotelData } from '../config/aiCatalogDatabase.js';
import { RegisteredCatalogService } from '../services/registeredCatalogService.js';
import { AgentCoreService, CORE_CONSENT } from '../services/agentCoreService.js';
import { AgentLimits } from '../agent/limits.js';
import { LocalVerifiedHistoryStore } from '../agent/verifiedHistory.js';
import { NATURAL_CHAT_V3 } from '../agent/vietnameseConversation.js';
import { resolveShownReference, resolveIncrementalFilterRefinement } from '../agent/sessionWorkingMemory.js';

test('a listing ceiling is distinct from a whole-trip budget', () => {
  assert.equal(listingPriceCeiling('Ở Đà Nẵng có khách sạn nào giá dưới 600000 đồng?'), 600000);
  assert.equal(listingPriceCeiling('Khách sạn tối đa 800k ở Đà Lạt'), 800000);
  assert.equal(listingPriceCeiling('Lập lịch trình với ngân sách 3000000 đồng'), undefined);
});

test('review questions require observed ratings and explicit high-rating language requires four stars', () => {
  assert.equal(reviewRatingFloor('Gợi ý khách sạn dựa trên đánh giá khen chê'), 0.01);
  assert.equal(reviewRatingFloor('Khách sạn nào được đánh giá tốt?'), 4);
  assert.equal(reviewRatingFloor('Tìm khách sạn gần trung tâm'), undefined);
});

test('hotel class is distinct from customer review score and follow-up comparisons use shown hotels', () => {
  const search = extractCatalogSearchIntent('Tìm khách sạn 5 sao view biển ở Vũng Tàu');
  assert.equal(search.intent.category, 'hotel');
  assert.equal(search.intent.hotelStarRating, 5);
  assert.equal(search.intent.roomView, 'SEA');
  assert.equal(search.intent.minRating, undefined);
  assert.equal(extractCatalogSearchIntent('khách sạn được đánh giá tốt ở Vũng Tàu').intent.hotelStarRating, undefined);
  const refined = resolveIncrementalFilterRefinement('4 sao thôi', {category:'hotel',locationId:'destination:vung-tau',hotelStarRating:5});
  assert.equal(refined?.hotelStarRating, 4);
  const shown = [1,2,3].map(n => ({id:`00000000-0000-4000-8000-00000000000${n}`,name:`Khách sạn ${n}`,category:'hotel',priceFrom:100000*n,rating:4,reviewCount:20,amenities:[],reasons:[]}));
  for (const question of ['nên chọn cái nào?', 'tại sao lại gợi ý những khách sạn này?', 'khách sạn nào tốt hơn?']) {
    const answer = resolveShownReference(question, shown);
    assert.equal(answer.kind, 'COMPARE');
    if (answer.kind === 'COMPARE') assert.equal(answer.ids.length, 3);
  }
});

test('an explicit memory request offers both stated preferences', () => {
  assert.deepEqual(memoryCandidates('Hãy nhớ tôi thích khách sạn yên tĩnh và sạch sẽ.').map(x => x.value), ['quiet', 'clean']);
});

test('a repeated hotel category keeps the active city and sea-view constraint', () => {
  const first = resolveMultiTurnCatalogIntent('tôi muốn tìm khách sạn gần view biển');
  assert.equal(first.action, 'ASK_LOCATION');
  const city = resolveMultiTurnCatalogIntent('vũng tàu', first.merged);
  assert.equal(city.action, 'EXECUTE');
  const repeated = resolveMultiTurnCatalogIntent('khách sanj', undefined, city.merged);
  assert.equal(repeated.action, 'EXECUTE');
  assert.deepEqual(repeated.merged, city.merged);
});

test('Partner hotel room views, rates and Vietnamese typos are understood across multi-turn chat', async () => {
  // Verify typo normalization ("khách snaj" -> hotel, "gần view biển" -> SEA)
  assert.equal(extractCatalogSearchIntent('khách snaj').intent.category, 'hotel');
  assert.equal(extractCatalogSearchIntent('tôi muốn tìm khách sạn gần view biển').intent.roomView, 'SEA');

  const pDaNangSea = enrichPlaceWithPartnerHotelData(
    {
      id: '62853339-fc6a-481e-b3ac-cf0c79a40366',
      name: 'HuGo Oceanfront Đà Nẵng',
      slug: 'hugo-oceanfront-da-nang',
      category: 'hotel',
      city: 'Đà Nẵng',
      province: 'Đà Nẵng',
      address: 'Đà Nẵng',
      summary: 'Khách sạn ven biển Đà Nẵng',
      description: 'Khách sạn đối tác',
      amenities: ['Wi-Fi miễn phí', 'Hồ bơi vô cực'],
      rating: 4.7,
      reviewCount: 18,
      bayesianRating: 4.5,
      latitude: 16.06,
      longitude: 108.24,
      heroImage: '/h1.jpg',
      status: 'APPROVED',
      businessId: '30000000-0000-4000-8000-000000000099',
      business: { status: 'ACTIVE' },
      priceFrom: 0,
      catalogPriceAvailable: false,
    },
    [{ id: '40000000-0000-4000-8000-000000000001', name: 'Deluxe Hướng Biển Ban Công', description: 'Phòng view biển', view: 'SEA', balcony: true, amenities: ['WIFI', 'BALCONY', 'AIR_CONDITIONING'], max_adults: 2, max_children: 1, bedrooms: 1, status: 'ACTIVE' }],
    [{ id: '50000000-0000-4000-8000-000000000001', room_type_id: '40000000-0000-4000-8000-000000000001', base_amount_vnd: 1150000, meal_plan: 'BREAKFAST_INCLUDED', status: 'ACTIVE' }],
    { full_address: '120 Võ Nguyên Giáp, Đà Nẵng' },
  );
  const pDaNangCity = {
    id: '99649a63-f62a-433e-a9d1-482ee734db43',
    name: 'HuGo Cầu Rồng City',
    slug: 'hugo-cau-rong-city',
    category: 'hotel',
    city: 'Đà Nẵng',
    province: 'Đà Nẵng',
    address: 'Đà Nẵng',
    summary: 'Khách sạn trung tâm thành phố',
    description: 'Trong phố',
    amenities: ['Wi-Fi'],
    rating: 4.3,
    reviewCount: 10,
    bayesianRating: 4.2,
    latitude: 16.06,
    longitude: 108.22,
    heroImage: '/h2.jpg',
    status: 'APPROVED',
    businessId: '30000000-0000-4000-8000-000000000098',
    business: { status: 'ACTIVE' },
    priceFrom: 720000,
    catalogPriceAvailable: true,
  };

  assert.equal(pDaNangSea.priceFrom, 1150000);
  assert.equal(pDaNangSea.catalogPriceAvailable, true);
  assert.ok(pDaNangSea.amenities.includes('View biển'));

  const user: any = { id: '77777777-2222-4222-8222-777777777777', fullName: 'Test Customer', roles: ['CUSTOMER'] };
  const svc = new AgentCoreService({
    catalog: new RegisteredCatalogService(async () => structuredClone([pDaNangSea, pDaNangCity])),
    limits: new AgentLimits(100, 1),
    store: new LocalVerifiedHistoryStore(),
  });

  try {
    let conv: any;
    const chat = async (message: string) => {
      const r: any = await svc.chat(user, {
        message,
        intentVersion: NATURAL_CHAT_V3,
        consentVersion: CORE_CONSENT,
        conversation: conv
          ? { action: 'continue', id: conv.id, revision: conv.revision, requestId: randomUUID(), consentVersion: CORE_CONSENT }
          : { action: 'start', requestId: randomUUID(), consentVersion: CORE_CONSENT },
      });
      conv = r.conversation;
      return r;
    };

    // Turn 1: "bạn là ai"
    const t1 = await chat('bạn là ai');
    assert.equal(t1.status, 'completed');
    assert.match(t1.reply, /HuGo Assistant/);
    assert.doesNotMatch(t1.reply, /chưa sẵn sàng/);

    const unclear = await chat('hio');
    assert.equal(unclear.status, 'needs_input');
    assert.match(unclear.reply, /Xin lỗi, tôi chưa hiểu ý của anh\/chị/);
    assert.doesNotMatch(unclear.reply, /Gemini/);

    // Turn 2: "tôi muốn tìm khách sạn gần view biển" -> remembers hotel + SEA view, hints Đà Nẵng
    const t2 = await chat('tôi muốn tìm khách sạn gần view biển');
    assert.equal(t2.status, 'needs_input');
    assert.match(t2.reply, /view biển/);
    assert.match(t2.reply, /Đà Nẵng/);

    // Turn 3: "vũng tàu" -> does NOT ask "khách sạn, nhà hàng hay điểm tham quan?", explains Vũng Tàu has none and suggests Đà Nẵng
    const t3 = await chat('vũng tàu');
    assert.equal(t3.status, 'no_results');
    assert.doesNotMatch(t3.reply, /nhà hàng hay điểm tham quan/);
    assert.match(t3.reply, /HuGo Oceanfront Đà Nẵng/);

    // Turn 4: "đà nẵng" -> immediately finds HuGo Oceanfront Đà Nẵng (Deluxe Hướng Biển Ban Công, 1.150.000 VND) and excludes city-only hotel
    const t4 = await chat('đà nẵng');
    assert.equal(t4.status, 'completed');
    assert.equal(t4.result.items.length, 1);
    assert.equal(t4.result.items[0].name, 'HuGo Oceanfront Đà Nẵng');
    assert.equal(t4.result.items[0].priceFrom, 1150000);
    assert.match(t4.reply, /Deluxe Hướng Biển Ban Công/);

    // Turn 5: Referential follow-up on recently shown hotel without checkboxes ("khách sạn đầu tiên có ban công hay ăn sáng không?")
    const t5 = await chat('khách sạn đầu tiên có ban công hay ăn sáng không?');
    assert.equal(t5.status, 'completed');
    assert.match(t5.reply, /HuGo Oceanfront Đà Nẵng/);
    assert.match(t5.reply, /Có hạng phòng được Đối tác gắn ban công/);
    assert.match(t5.reply, /Có ghi nhận bữa sáng/);

    // Turn 6: Select the hotel by natural reference ("chọn khách sạn đầu tiên")
    const t6 = await chat('chọn khách sạn đầu tiên');
    assert.equal(t6.status, 'completed');
    assert.match(t6.reply, /ghim HuGo Oceanfront Đà Nẵng/);

    // Turn 7: Memory introspection ("bạn đang nhớ gì về chuyến đi của tôi?")
    const t7 = await chat('bạn đang nhớ gì về chuyến đi của tôi?');
    assert.equal(t7.status, 'completed');
    assert.match(t7.reply, /Trí nhớ phiên trò chuyện hiện tại/);
    assert.match(t7.reply, /HuGo Oceanfront Đà Nẵng/);
    assert.match(t7.reply, /view biển/);
  } finally {
    svc.dispose();
  }
});

test('expanded natural memory extraction recognizes diverse travel preferences without false positives on negation', () => {
  const found = memoryCandidates('Nhớ giúp mình thích nghỉ dưỡng view biển, ăn hải sản ngon, không thích ồn ào mà thích yên tĩnh, đi bằng ô tô.');
  const values = found.map(x => `${x.type}:${x.value}`);
  assert.ok(values.includes('quality:quiet'));
  assert.ok(values.includes('interest:food'));
  assert.ok(values.includes('interest:relax'));
  assert.ok(values.includes('transportation:car'));
});
