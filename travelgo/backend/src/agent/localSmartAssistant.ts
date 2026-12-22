import { operatorIn } from '../data/coachOperators.js';
import { QueryTypes } from 'sequelize';
import { sequelize } from '../config/database.js';
import { resolveLocation, matchesLocation } from '../geography/vietnam.js';
import { normalizeVietnamese, moneyMentions, travelLocations } from './vietnameseNormalizer.js';
import { vietnamToday } from './vietnameseConversation.js';
import { projectModelMessage } from './modelPrivacy.js';
import { geminiGenerateContentUrl } from './geminiFunctionProvider.js';
import type { PlannerInput } from '../services/tourPlannerService.js';
import type { IntercityMode } from '../services/tripCostService.js';
import { intercityMode, statedBudget } from './tripCostAssistant.js';
import { weatherAdviceReply } from './weatherAdvice.js';
import { routeDistanceReply } from './routeDistanceAdvice.js';
import { isInfoQuestion, localTravelAdvice, offTopicReply, generalHelpReply, isPlannableCity, outsideCatalogReply } from './travelAdvice.js';
import { readAdaptivePlanEdit } from './adaptivePlanEdit.js';
import type { GeneratedItinerary } from '../services/tourPlannerService.js';

import { reviewSignals, reviewQuality, topicShare, praiseText, starsText } from '../services/reviewSignals.js';

/** Nhu cầu trong câu hỏi → chủ đề khách hay nhắc trong bình luận. */
const NEED_TOPICS: [RegExp, string][] = [
  [/\b(?:gia dinh|tre em|tre nho|con nho|em be|cho be)\b/, 'family'], [/\b(?:yen tinh|thu gian|chill)\b/, 'quiet'],
  [/\b(?:gan bien|view bien|sat bien|ra bien)\b/, 'beach'], [/\bview\b/, 'view'], [/\bsach\b/, 'clean'],
  [/\b(?:ngon|dam da)\b/, 'tasty'], [/\b(?:re|hop ly|binh dan|dang tien)\b/, 'value'], [/\b(?:ho boi|be boi)\b/, 'pool'],
  [/\b(?:an sang|buffet sang)\b/, 'breakfast'], [/\b(?:trung tam|di bo|tien di lai)\b/, 'central'],
  [/\b(?:chup anh|check in|song ao)\b/, 'photo'], [/\b(?:hoang hon|binh minh|san may)\b/, 'sunset'],
  [/\b(?:nhiet tinh|than thien|phuc vu tot)\b/, 'staff'], [/\b(?:lich su|van hoa)\b/, 'history'],
];

/** Địa danh quen thuộc → thành phố có dữ liệu, để "khách sạn gần Hồ Gươm" tìm ở Hà Nội. */
const LANDMARK_CITY: [RegExp, string][] = [
  [/\b(?:ho guom|ho hoan kiem|hoan kiem|pho co ha noi|trang tien|ho tay|van mieu|lang bac|noi bai)\b/, 'Hà Nội'],
  [/\b(?:ben thanh|quan 1|nguyen hue|bui vien|tan son nhat|landmark 81|dinh doc lap|cu chi)\b/, 'Thành phố Hồ Chí Minh'],
  [/\b(?:my khe|son tra|ba na|cau rong|ngu hanh son|han market|cho han)\b/, 'Đà Nẵng'],
  [/\b(?:chua cau|an bang|bay mau|cu lao cham|song hoai)\b/, 'Hội An'],
  [/\b(?:dai noi|thien mu|truong tien|song huong|lang khai dinh)\b/, 'Huế'],
  [/\b(?:ho xuan huong|cau dat|langbiang|tuyen lam|datanla|lien khuong)\b/, 'Đà Lạt'],
  [/\b(?:fansipan|cat cat|ta van|o quy ho)\b/, 'Sa Pa'],
  [/\b(?:bai chay|tuan chau|ti top|sung sot)\b/, 'Hạ Long'],
  [/\b(?:ky co|eo gio|ghenh rang)\b/, 'Quy Nhơn'],
  [/\b(?:hon chong|ponagar|vinwonders nha trang|tran phu nha trang)\b/, 'Nha Trang'],
  [/\b(?:bai sao|duong dong|ganh dau|hon thom|an thoi|bai truong)\b/, 'Phú Quốc'],
  [/\b(?:bai sau|bai truoc|nghinh phong|bach dinh)\b/, 'Vũng Tàu'],
];

const fold = (v: string) =>
  normalizeVietnamese(v || '').normalized.replace(/[^a-z0-9\s]+/g, ' ').replace(/\s+/g, ' ').trim();

const addDays = (iso: string, n: number) =>
  new Date(Date.parse(iso + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);

const fmtViDate = (iso: string) => iso.split('-').reverse().join('/');
const fmtVnd = (n: number) => `${Math.round(n).toLocaleString('vi-VN')} ₫`;

export function isLocalSmartAssistantEnabled(): boolean {
  return process.env.NODE_ENV === 'development' && !process.env.TRAVELGO_DEPLOYMENT_MODE;
}

async function callGeminiText(
  system: string,
  userPayload: string,
  signal?: AbortSignal,
  options?: { temperature?: number; maxOutputTokens?: number }
): Promise<string | null> {
  const key = process.env.GEMINI_API_KEY?.trim();
  const primaryModel = process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';
  const temperature = options?.temperature ?? 0.65;
  const maxOutputTokens = options?.maxOutputTokens ?? 1200;
  if (process.env.LLM_PROVIDER === 'gemini' && key) {
    // Mẫu nhanh đi trước: mẫu lớn thường quá 8,5 giây, làm khách chờ gấp ba rồi vẫn phải quay về mẫu này.
    const candidateModels = [...new Set(['gemini-3.5-flash-lite', primaryModel, 'gemini-3.8-flash'])];
    for (const model of candidateModels) {
      try {
        const r = await fetch(geminiGenerateContentUrl(model), {
          method: 'POST',
          signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(8500)]) : AbortSignal.timeout(8500),
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents: [{ role: 'user', parts: [{ text: userPayload }] }],
            generationConfig: {
              temperature,
              maxOutputTokens,
              ...(model.includes('3.5-flash-lite') ? { thinkingConfig: { thinkingLevel: 'MINIMAL' } } : {}),
            },
          }),
        });
        if (!r.ok) {
          const errText = (await r.text()).slice(0, 220);
          console.warn(`[HuGo AI] Gemini (${model}) non-OK:`, r.status, errText);
          if ([404, 429, 500, 502, 503, 504].includes(r.status)) continue;
          return null;
        }
        const json: any = await r.json();
        const parts: any[] = json?.candidates?.[0]?.content?.parts || [];
        const text = parts.filter((p) => !p.thought && typeof p.text === 'string').map((p) => p.text).join('').trim();
        if (text.length >= 15) return text;
        console.warn(`[HuGo AI] Gemini (${model}) short/empty reply`);
      } catch (err: any) {
        if (signal?.aborted) return null;
        console.warn(`[HuGo AI] Gemini (${model}) call failed:`, err?.message || err);
      }
    }
  }
  // Fallback to local Ollama if Gemini is not configured
  const base = (process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/$/, '');
  const ollamaModel = process.env.OLLAMA_MODEL?.trim() || 'hugotravel-ai:v1';
  try {
    const r = await fetch(`${base}/api/chat`, {
      method: 'POST',
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: ollamaModel,
        stream: false,
        options: { temperature, num_ctx: 4096, num_predict: 640 },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: userPayload },
        ],
      }),
    });
    if (!r.ok) return null;
    const json: any = await r.json();
    const text = json?.message?.content;
    return typeof text === 'string' && text.trim() ? text.trim() : null;
  } catch {
    return null;
  }
}

/** Bộ viết lời tư vấn thời tiết: dùng cùng mô hình với trợ lý (Gemini, dự phòng Ollama), nhiệt độ thấp cho chắc số liệu. */
export const weatherWriter = (system: string, payload: string, signal?: AbortSignal) =>
  callGeminiText(system, payload, signal, { temperature: 0.35, maxOutputTokens: 900 });

export interface EntityMatchResult {
  reply: string;
  matchedPlace?: any;
}

const DEICTIC_FOLLOWUP_RE = /\b(?:quan nay|nha hang nay|khach san nay|ks nay|resort nay|villa nay|homestay nay|cho nay|noi nay|diem nay|dia diem nay|tour nay|cai nay|o day|do an o day|mon gi ngon|co gi ngon|co mon gi|menu|thuc don|gia sao|gia bao nhieu|may gio mo cua|gio mo cua|dia chi o dau|o dau vay|review the nao|danh gia sao|co ho boi khong|co an sang khong|co bai do xe khong|phong nao dep|hang phong|co gi choi|co gi hay|co dep khong|so 1|so 2|so 3|thu 1|thu 2|thu 3|dau tien|thu hai|thu ba)\b/;

function pickDeicticIndex(norm: string): number {
  if (/\b(?:so 2|thu 2|thu hai)\b/.test(norm)) return 1;
  if (/\b(?:so 3|thu 3|thu ba)\b/.test(norm)) return 2;
  if (/\b(?:so 4|thu 4|thu tu)\b/.test(norm)) return 3;
  return 0;
}

async function loadFullPlaceRecord(placeId: string) {
  const [place] = await sequelize.query<any>(
    `SELECT p.*, hp.star_rating, hp.check_in_time, hp.check_out_time, hp.services AS hotel_services, hp.policies AS hotel_policies
     FROM places p
     LEFT JOIN hotel_profiles hp ON hp.place_id = p.id
     WHERE p.id = $1 AND p.status = 'APPROVED'`,
    { bind: [placeId], type: QueryTypes.SELECT }
  );
  if (!place) return null;

  const reviews = await sequelize.query<any>(
    `SELECT user_name, rating, comment, created_at
     FROM reviews
     WHERE target_type IN ('place', 'hotel', 'restaurant') AND target_id = $1 AND moderation_status = 'PUBLISHED'
     ORDER BY created_at DESC LIMIT 8`,
    { bind: [placeId], type: QueryTypes.SELECT }
  );

  let rooms: any[] = [];
  if (place.category === 'hotel') {
    rooms = await sequelize.query<any>(
      `SELECT rt.name, rt.description, rt.area_m2, rt.max_adults, rt.max_children, rt.view, rt.amenities,
              COALESCE(
                (SELECT json_agg(json_build_object('name', rp.name, 'baseAmountVnd', rp.base_amount_vnd, 'mealPlan', rp.meal_plan, 'cancellation', rp.cancellation))
                 FROM hotel_rate_plans rp WHERE rp.room_type_id = rt.id AND rp.status = 'ACTIVE'),
                '[]'::json
              ) AS rates
       FROM hotel_room_types rt
       WHERE rt.place_id = $1 AND rt.status = 'ACTIVE'
       ORDER BY rt.name LIMIT 6`,
      { bind: [placeId], type: QueryTypes.SELECT }
    );
  }

  return { place, reviews, rooms };
}

async function findEntityByNameInDb(message: string): Promise<{ kind: 'place' | 'tour'; id: string; score: number } | null> {
  const normMsg = fold(message);
  if (normMsg.length < 4) return null;
  const msgWords = new Set(normMsg.split(' '));
  const msgLocs = travelLocations(normMsg, 'destination');
  const hintedCity = msgLocs[0]?.geo.catalogName ? fold(msgLocs[0].geo.catalogName) : null;

  const [places, tours] = await Promise.all([
    sequelize.query<{ id: string; name: string; city: string; category: string }>(
      `SELECT id, name, city, category FROM places WHERE status = 'APPROVED'`,
      { type: QueryTypes.SELECT }
    ),
    sequelize.query<{ id: string; title: string; destination_city: string }>(
      `SELECT id, title, destination_city FROM tours WHERE status = 'APPROVED'`,
      { type: QueryTypes.SELECT }
    ),
  ]);

  let best: { kind: 'place' | 'tour'; id: string; score: number } | null = null;

  const stopWords = new Set([
    'khach', 'san', 'nha', 'hang', 'quan', 'an', 'diem', 'tham', 'resort', 'hotel', 'villa', 'homestay',
    'tour', 'du', 'lich', 'tai', 'o', 'va', 'cua', 'cho', 'minh', 'toi', 'hoi', 've', 'co', 'gi', 'ngon', 'khong',
    'dau', 'gia', 'bao', 'nhieu', 'review', 'danh', 'spa', 'beach', 'da', 'lat', 'phu', 'quoc', 'nha', 'trang',
    'quy', 'nhon', 'sai', 'gon', 'saigon', 'minh', 'nang', 'hoi', 'hue', 'ha', 'long', 'noi', 'sa', 'pa', 'vung', 'tau', 'hcm', 'tp', 'ho', 'chi',
    'ban', 'nao', 'nhung', 'hien', 'web', 'trang', 'doi', 'sang', 'ngay', 'nguoi', 'bang', 'xe', 'may',
    'cong', 'dong', 'tinh', 'nang', 'nam', 'map', 'travel', 'my', 'kenh', 'tac', 'admin', 'cam', 'blog',
  ]);

  const paddedMsg = ` ${normMsg} `;
  // Từ thường gặp trong câu hỏi, không đủ để coi là đang gọi tên một nơi ("5 triệu" ≠ "Nhà Khách Triệu Đô").
  const commonWords = new Set([
    'trieu', 'nghin', 'tram', 'ngan', 'sach', 'thang', 'mien', 'nam', 'bac', 'trung', 'dong', 'tay', 'son', 'thanh', 'binh',
    'duong', 'hoa', 'lo', 'tau', 'bay', 'di', 'den', 'tu', 'mua', 'bao', 'lau', 'xa', 'gan', 'trong', 'tam', 'nhat', 'an',
    'tan', 'hai', 'ba', 'bon', 'chup', 'anh', 'thich', 'lich', 'su', 'dia', 'dao', 'khu', 'di', 'tich', 'lang', 'cho', 'pho',
    'bien', 'nui', 'ho', 'song', 'cau', 'cua', 'vuon', 'doi', 'thac', 'chua', 'nha', 'tho', 'cong', 'vien', 'ben', 'dem',
  ]);
  // Hai từ liền nhau trong tên phải xuất hiện liền nhau trong câu, và không phải toàn từ thường gặp.
  const sharesPhrase = (tokens: string[]) => {
    for (let i = 0; i + 1 < tokens.length; i++) {
      const pair = `${tokens[i]} ${tokens[i + 1]}`;
      if (paddedMsg.includes(` ${pair} `) && !(commonWords.has(tokens[i]) && commonWords.has(tokens[i + 1]))) return true;
    }
    return false;
  };

  for (const p of places) {
    const fullName = fold(p.name);
    const coreName = fold(p.name.split(/[–-]/)[0] || p.name);
    const sameCityBonus = hintedCity && fold(p.city) === hintedCity ? 60 : 0;
    const wrongCityPenalty = hintedCity && fold(p.city) !== hintedCity ? -40 : 0;

    if (coreName.length >= 8 && coreName.includes(' ') && paddedMsg.includes(` ${coreName} `)) {
      const score = 120 + coreName.length + sameCityBonus + wrongCityPenalty;
      if (!best || score > best.score) best = { kind: 'place', id: p.id, score };
      continue;
    }
    if (fullName.length >= 6 && paddedMsg.includes(` ${fullName} `)) {
      const score = 140 + fullName.length + sameCityBonus + wrongCityPenalty;
      if (!best || score > best.score) best = { kind: 'place', id: p.id, score };
      continue;
    }
    // Whole-word distinctive token overlap
    const coreTokens = [...new Set(coreName.split(' ').filter((w) => w.length >= 2 && !stopWords.has(w)))];
    if (coreTokens.length >= 2) {
      const matched = coreTokens.filter((w) => msgWords.has(w));
      const ratio = matched.length / coreTokens.length;
      const distinctive = matched.filter((w) => !commonWords.has(w)).length;
      if (matched.length >= 2 && distinctive >= 1 && sharesPhrase(coreName.split(' ')) &&
        (ratio >= 0.6 || (sameCityBonus > 0 && ratio >= 0.5))) {
        const score = 60 + matched.length * 15 + Math.round(ratio * 20) + sameCityBonus + wrongCityPenalty;
        if (score >= 70 && (!best || score > best.score)) best = { kind: 'place', id: p.id, score };
      }
    }
  }

  for (const t of tours) {
    const tName = fold(t.title);
    if (tName.length >= 8 && paddedMsg.includes(` ${tName} `)) {
      const score = 110 + tName.length;
      if (!best || score > best.score) best = { kind: 'tour', id: t.id, score };
    }
  }

  return best;
}

/**
 * Answers follow-up questions about the place just shown ("quán này có gì ngon?", "khách sạn này giá sao?")
 * OR direct questions naming ANY hotel, restaurant, attraction, or tour on the website.
 */
export async function tryAnswerWebsiteEntityQuestion(params: {
  message: string;
  recentShownListings?: Array<{ id: string; name: string; category: string; city?: string }>;
  selectedIds?: string[];
  recentTurns?: Array<{ user: string; assistant: string }>;
  signal?: AbortSignal;
}): Promise<EntityMatchResult | null> {
  const norm = fold(params.message);
  // Don't hijack explicit itinerary creation, website feature questions, or category-wide search requests
  const isItineraryIntent = /\b(?:lap|len|tao|goi y)\s+(?:giup\s+(?:minh|toi)\s+)?(?:lich trinh|ke hoach)\b/.test(norm);
  const isSiteFeatureQuestion = /\b(?:my travel map|ban do du lich|cong dong du lich|tinh nang|kenh doi tac|trang quan tri|trang ca nhan|cai dat tai khoan|tro thanh doi tac|nam o dau tren web|su dung web|chuc nang cua web)\b/.test(norm);
  if (isItineraryIntent || isSiteFeatureQuestion) return null;

  let targetKind: 'place' | 'tour' | null = null;
  let targetId: string | null = null;
  let attachCard = false;

  // 1. Direct name match across entire PostgreSQL database (places + tours)
  const named = await findEntityByNameInDb(params.message);
  if (named) {
    targetKind = named.kind;
    targetId = named.id;
    // Attach card if not already the first item in recentShownListings
    attachCard = params.recentShownListings?.[0]?.id !== named.id;
  } else if (DEICTIC_FOLLOWUP_RE.test(norm)) {
    // 2. Follow-up referring to recently shown listing(s) or selectedIds
    const idx = pickDeicticIndex(norm);
    const candidateId =
      params.recentShownListings?.[idx]?.id ||
      params.recentShownListings?.[0]?.id ||
      params.selectedIds?.[0];
    if (candidateId) {
      targetKind = 'place';
      targetId = candidateId;
      attachCard = false;
    }
  }

  if (!targetId || !targetKind) return null;

  if (targetKind === 'place') {
    const full = await loadFullPlaceRecord(targetId);
    if (!full) return null;
    const { place, reviews, rooms } = full;

    const facts = {
      name: place.name,
      category: place.category === 'hotel' ? 'Khách sạn / Lưu trú' : place.category === 'restaurant' ? 'Nhà hàng / Quán ăn' : 'Điểm tham quan',
      city: place.city,
      province: place.province,
      address: place.address,
      rating: Number(place.rating || 0),
      reviewCount: Number(place.review_count || 0),
      summary: place.summary,
      description: place.description,
      highlights: place.highlights || [],
      amenities: place.amenities || [],
      openingHours: place.opening_hours || {},
      contactInfo: place.contact_info || {},
      ...(place.category === 'hotel'
        ? {
            starRating: place.star_rating,
            priceFromVnd: Number(place.price_from || 0),
            checkInTime: place.check_in_time,
            checkOutTime: place.check_out_time,
            hotelServices: place.hotel_services,
            hotelPolicies: place.hotel_policies,
            rooms: rooms.map((r) => ({
              name: r.name,
              areaM2: r.area_m2,
              maxAdults: r.max_adults,
              maxChildren: r.max_children,
              view: r.view,
              amenities: r.amenities,
              rates: r.rates,
            })),
          }
        : {}),
      customerReviews: reviews.map((rv) => ({
        author: rv.user_name,
        rating: rv.rating,
        comment: rv.comment,
      })),
    };

    const system = `Bạn là HuGo Travel AI — trợ lý du lịch thông minh của website HuGo Travel.
Người dùng đang hỏi về một địa điểm/nhà hàng/khách sạn CÓ THẬT trong cơ sở dữ liệu HuGo Travel (được cung cấp trong dữ liệu bên dưới).
Yêu cầu:
- Trả lời tự nhiên, thân thiện, trực tiếp vào đúng câu hỏi của người dùng bằng tiếng Việt.
- HIỂU VIẾT TẮT & LỖI CHÍNH TẢ: Người dùng thường gõ nhanh nên hay viết tắt, dùng teencode, thiếu dấu hoặc sai chính tả (ví dụ: "ks", "nh", "ko", "đc", "bnhiu", "ntn", "khahc san", "nha hnag", "phog gan bein", gõ lặp chữ hoặc dính dấu Telex...). Hãy chủ động tư duy, suy luận từ ngữ cảnh để hiểu đúng ý khách hàng và trả lời trực tiếp, tự nhiên mà KHÔNG bắt bẻ lỗi chính tả hay trả lời "không hiểu".
- Khai thác đầy đủ thông tin từ summary, description, highlights, amenities, openingHours, address, rooms/rates (nếu là khách sạn) và customerReviews (đánh giá của khách hàng).
- Nếu người dùng hỏi "có gì ngon" / "món gì nổi bật" về một quán ăn: nêu rõ các món đặc trưng có trong mô tả, điểm nổi bật và nhận xét của khách (không bịa món ngoài dữ liệu). Không báo giá tiền cho nhà hàng/điểm tham quan vì mục đó là thông tin tham khảo miễn phí.
- Nếu là khách sạn: có thể nêu hạng sao, địa chỉ, tiện nghi, các hạng phòng & giá tham khảo mỗi đêm, và nhắc chọn ngày nhận – trả phòng trên trang chi tiết để xem giá chính xác.
- Độ dài gọn gàng (3–6 câu hoặc gạch đầu dòng dễ đọc), không nhắc tới từ "JSON" hay "database".`;

    const normalizedQuestion = normalizeVietnamese(params.message).normalized;
    const payload = JSON.stringify({
      userQuestion: projectModelMessage(params.message).text,
      ...(normalizedQuestion && normalizedQuestion !== params.message.toLowerCase() ? { normalizedQuestion } : {}),
      recentConversation: (params.recentTurns || []).slice(-3),
      websiteData: facts,
    });

    const aiReply = await callGeminiText(system, payload, params.signal);
    const fallbackReply =
      `**${place.name}** (${place.address || place.city})\n` +
      `${place.description || place.summary}\n` +
      (Array.isArray(place.highlights) && place.highlights.length ? `• Điểm nổi bật: ${place.highlights.join(', ')}\n` : '') +
      (reviews.length ? `• Khách hàng nhận xét (${Number(place.rating).toFixed(1)}/5): "${reviews[0].comment}"` : '');

    return {
      reply: aiReply || fallbackReply,
      matchedPlace: attachCard ? place : undefined,
    };
  }

  // Tour entity
  const [tour] = await sequelize.query<any>(
    `SELECT * FROM tours WHERE id = $1 AND status = 'APPROVED'`,
    { bind: [targetId], type: QueryTypes.SELECT }
  );
  if (!tour) return null;

  const tourReviews = await sequelize.query<any>(
    `SELECT user_name, rating, comment FROM reviews WHERE target_type = 'tour' AND target_id = $1 AND moderation_status = 'PUBLISHED' ORDER BY created_at DESC LIMIT 5`,
    { bind: [targetId], type: QueryTypes.SELECT }
  );

  const system = `Bạn là HuGo Travel AI. Trả lời tự nhiên, chi tiết và súc tích bằng tiếng Việt về tour du lịch này dựa trên dữ liệu HuGo Travel được cung cấp. Nêu lịch trình nổi bật, thời lượng, giá tham khảo, điểm bao gồm và đánh giá khách hàng nếu có. Nếu khách hàng viết tắt, dùng teencode, thiếu dấu hoặc gõ sai chính tả, hãy chủ động suy luận đúng ý từ ngữ cảnh và trả lời tự nhiên mà không bắt bẻ lỗi chính tả.`;
  const aiReply = await callGeminiText(
    system,
    JSON.stringify({ userQuestion: projectModelMessage(params.message).text, tour: { ...tour, reviews: tourReviews } }),
    params.signal
  );

  return {
    reply:
      aiReply ||
      `**${tour.title}** (${tour.duration_days} ngày ${tour.duration_nights} đêm tại ${tour.destination_city}) – Giá tham khảo ${fmtVnd(Number(tour.price_vnd || 0))}.\n${tour.summary}`,
  };
}

export interface PendingPlanDraft {
  active: boolean;
  departureCity?: string;
  destinationCity?: string;
  startDate?: string;
  endDate?: string;
  durationDays?: number;
  adults?: number;
  children?: number;
  transportation?: 'car' | 'motorbike';
  totalBudget?: number;
  /** Khách có nói ngân sách; không thì totalBudget chỉ là mức mặc định, đừng nhắc tới. */
  budgetStated?: boolean;
  /** Khách vừa xin bản rẻ hơn: mức tự đặt để nhắm tới, không phải ngân sách khách nói. */
  cheaperTarget?: number;
  /** Điểm khách đã yêu cầu bỏ khỏi lịch. */
  excludedPlaceIds?: string[];
  /** Phương tiện giữa hai nơi, khác với phương tiện tại điểm đến. */
  intercity?: IntercityMode;
  preferences?: string[];
  pacing?: 'balanced' | 'relaxed' | 'packed';
}

export type GuidedPlannerOutcome =
  | { kind: 'ask'; draft: PendingPlanDraft; reply: string }
  | { kind: 'ready'; input: PlannerInput; draft: PendingPlanDraft }
  | { kind: 'cancelled'; reply: string }
  | { kind: 'info'; reply: string };

/**
 * Guided itinerary collector matching the manual TourPlannerPage fields:
 * 1. Điểm xuất phát (departureCity)
 * 2. Điểm đến (destinationCity)
 * 3. Ngày khởi hành & Ngày kết thúc (startDate, endDate — or startDate + số ngày)
 * 4. Số người lớn (& trẻ em nếu có)
 * 5. Phương tiện di chuyển (ô tô hoặc xe máy)
 * (+ tuỳ chọn: sở thích, nhịp độ, ngân sách)
 *
 * Never guesses missing required fields; collects them cleanly across 1 or more turns,
 * then builds the complete PlannerInput as soon as all 5 required fields are provided!
 */
export function evaluateGuidedPlannerTurn(params: {
  message: string;
  now: number;
  pendingDraft?: PendingPlanDraft;
  existingValues?: Record<string, any>;
  existingOptional?: Record<string, any>;
  lastPlanningInput?: Partial<PlannerInput>;
  lastTrip?: { total: number; budgetStated?: boolean; intercity?: IntercityMode };
  lastPlan?: GeneratedItinerary;
  excludedPlaceIds?: string[];
  /** Điểm đến khách vừa nói ở các câu trước ("đi Đà Nẵng nhưng…" rồi "vậy lên lịch 2 ngày"). */
  contextDestination?: string;
}): GuidedPlannerOutcome | null {
  const norm = fold(params.message);
  const inProgress = !!params.pendingDraft?.active;

  // "bỏ thác Datanla ra": lập lại lịch, loại điểm đó; nếu điểm không có trong lịch thì nói rõ.
  let removeId: string | undefined;
  if (params.lastPlan && params.lastPlanningInput && /^\s*(?:bo|loai|xoa|khong di|khong ghe)\b/.test(norm)) {
    const edit = readAdaptivePlanEdit(params.message, params.lastPlanningInput as PlannerInput, params.lastPlan, []);
    if (edit?.removePlaceId) removeId = edit.removePlaceId;
    else if (edit?.question) return { kind: 'info', reply: edit.question };
  }

  const mentionedDest = travelLocations(norm, 'destination').find((l) => l.role !== 'departureCity')?.geo.catalogName;
  // "thôi đi Nha Trang đi" / "đổi sang Đà Nẵng": đổi điểm đến của lịch đang có, không phải hủy.
  const wantsDestChange = !!mentionedDest && /\b(?:thoi di|doi sang|doi qua|chuyen sang|chuyen qua|doi diem den|thay vao do|di (?:\S+ )?thay)\b/.test(norm) &&
    (!!params.lastPlanningInput || inProgress) && mentionedDest !== (params.lastPlanningInput?.destinationCity || params.pendingDraft?.destinationCity);

  // Cancel active planning draft if user wants to stop
  if (inProgress && !wantsDestChange && /\b(?:thoi|huy|bo qua|khong tao nua|khong lap nua|dung lai)\b/.test(norm)) {
    return { kind: 'cancelled', reply: 'Mình đã hủy việc tạo lịch trình. Bạn muốn mình hỗ trợ tìm khách sạn, quán ăn hay điểm tham quan nào khác không?' };
  }

  // Câu hỏi thông tin ("Đà Lạt 3 ngày tốn bao nhiêu", "đi Sa Pa tháng 12 mặc gì") không phải yêu cầu lập lịch.
  const asksInfo = isInfoQuestion(params.message) || /\b(?:bao nhieu|co nen|nen di|co gi|o dau|the nao|ra sao|khong\s*$)\b/.test(norm);
  const tripCue = /\b(?:\d{1,2}\s*(?:ngay|n)(?:\s*\d{1,2}\s*(?:dem|d))?|cuoi tuan|trong ngay|\d{1,2}\s*(?:nguoi|khach)|ngay mai|tuan sau|thang sau|ngay \d{1,2}|\d{1,2}\s*[/-]\s*\d{1,2})\b/.test(norm);
  const travelVerb = /\b(?:di|du lich|choi|ghe|ve|ra|vao)\b/.test(norm);
  const wantsPlan =
    /\b(?:lap|len|tao|xay dung|thiet ke|viet|lam|sap xep|goi y|de xuat)\s+(?:giup\s+(?:minh|toi)\s+|cho\s+(?:minh|toi)\s+)?(?:lai\s+)?(?:lich trinh|ke hoach|chuyen di|lich|plan|tour)\b/.test(norm) ||
    (/\b(?:lich trinh|ke hoach)\s+(?:du lich\s+)?(?:di\s+)?(?:tu\s+|o\s+|tai\s+)?/.test(norm) && /\b(?:\d+\s*(?:ngay|n)|cuoi tuan|nguoi|tu\s+|toi\s+|den\s+)\b/.test(norm)) ||
    // "đi Đà Lạt 3 ngày 2 người", "cuối tuần này về Vũng Tàu"
    ((!params.lastPlanningInput || mentionedDest !== params.lastPlanningInput.destinationCity) && !asksInfo && !!mentionedDest && travelVerb && tripCue) ||
    // "muốn đi Đà Lạt", "định đi biển 3 ngày"
    (!params.lastPlanningInput && !asksInfo && /\b(?:muon di|dinh di|tinh di|du dinh di|sap di|chuan bi di|plan di)\b/.test(norm) &&
      (!!mentionedDest || tripCue || /\b(?:bien|nui|dao|nghi duong|san may)\b/.test(norm)));

  const wantsCheaper = !!params.lastPlanningInput && !!params.lastTrip && /\b(?:re hon|tiet kiem hon|it tien hon|(?:giam|bot)(?: bot)? (?:chi phi|tien))\b/.test(norm) &&
    (!/\b(?:khach san|phong|quan|nha hang|tour|bao nhieu)\b/.test(norm) || /\b(?:doi|chon|lay|o)\s+(?:khach san|ks|phong|cho o)\b/.test(norm));
  const relativePeople = norm.match(/\b(them|bot|giam|tang)\s+(\d{1,2}|mot|hai|ba)\s*(?:nguoi|khach|ban|nguoi lon)\b/);
  const wantsEditExisting = wantsCheaper || wantsDestChange || !!removeId ||
    !!params.lastPlanningInput && /\bngan sach\b/.test(norm) && moneyMentions(norm).length > 0 ||
    !!params.lastPlanningInput &&
    /\b(?:doi sang|sua thanh|chinh thanh|them|bot|tang|giam|chuyen sang)\b/.test(norm) &&
    /\b(?:ngay|dem|nguoi|tre em|be|nho|trieu|tr|xe may|o to|may bay|xe khach|nghi duong|kham pha)\b/.test(norm);

  // If user is mid-draft but clearly switched to asking about a restaurant/hotel/attraction, pause draft
  if (inProgress && !wantsPlan && /\b(?:quan nay|nha hang nay|khach san nay|cho nay|co gi ngon|co gi choi|tim khach san|tim nha hang|tim quan)\b/.test(norm)) {
    return null;
  }

  if (!wantsPlan && !wantsEditExisting && !inProgress) return null;

  const today = vietnamToday(params.now);
  const base: PendingPlanDraft = wantsEditExisting && params.lastPlanningInput
    ? {
        active: true,
        departureCity: params.lastPlanningInput.departureCity,
        destinationCity: params.lastPlanningInput.destinationCity,
        startDate: params.lastPlanningInput.startDate,
        endDate: params.lastPlanningInput.endDate,
        adults: params.lastPlanningInput.adults,
        children: params.lastPlanningInput.children,
        transportation: params.lastPlanningInput.transportation as 'car' | 'motorbike',
        totalBudget: params.lastPlanningInput.totalBudget,
        budgetStated: params.lastTrip?.budgetStated,
        intercity: params.lastTrip?.intercity,
        preferences: params.lastPlanningInput.preferences,
        pacing: params.lastPlanningInput.pacing as any,
        excludedPlaceIds: [...new Set([...(params.excludedPlaceIds || []), ...(removeId ? [removeId] : [])])],
      }
    : { ...(params.pendingDraft || {}), active: true };

  // 1. Locations (departure & destination)
  const locs = travelLocations(norm, base.destinationCity && !base.departureCity ? 'departure' : 'destination');
  const explicitDep = locs.find((l) => l.role === 'departureCity')?.geo.catalogName;
  const explicitDest = locs.find((l) => l.role === 'destinationCity')?.geo.catalogName;
  const genericLoc = locs.find((l) => l.role !== 'departureCity' && l.role !== 'destinationCity')?.geo.catalogName;

  if (explicitDep) base.departureCity = explicitDep;
  if (explicitDest) base.destinationCity = explicitDest;
  if (!explicitDep && !explicitDest && genericLoc) {
    if (!base.destinationCity) base.destinationCity = genericLoc;
    else if (!base.departureCity) base.departureCity = genericLoc;
  }
  if (wantsDestChange && mentionedDest) base.destinationCity = mentionedDest;
  if (!base.destinationCity && params.contextDestination && isPlannableCity(params.contextDestination)) base.destinationCity = params.contextDestination;
  // Điểm đến chưa có dữ liệu (Ninh Bình, Hà Giang…): nói ngay, không hỏi thêm thông tin vô ích.
  if (base.destinationCity && !isPlannableCity(base.destinationCity)) {
    const city = base.destinationCity;
    base.destinationCity = undefined;
    return { kind: 'ask', draft: base, reply: outsideCatalogReply(params.message, city) };
  }
  // Handle "từ X tới/đến/đi Y" explicitly only when X and Y contain real letters (never numeric dates like "từ 17 đến 19"!)
  const fromToMatch = norm.match(/\btu\s+([a-z][a-z\s]{1,30}?)\s+(?:toi|den|di|sang|ra|vao)\s+([a-z][a-z\s]{1,30}?)(?:\s+(?:ngay|tu|trong|cho|bang|\d)|$)/);
  if (fromToMatch) {
    const depGeo = resolveLocation(fromToMatch[1].trim());
    const dstGeo = resolveLocation(fromToMatch[2].trim());
    if (depGeo && depGeo.id !== 'all') base.departureCity = depGeo.catalogName;
    if (dstGeo && dstGeo.id !== 'all') base.destinationCity = dstGeo.catalogName;
  }

  // 2. Duration & Dates
  const ndMatch = norm.match(/\b(\d{1,2})\s*(?:ngay|n)\s*(?:\d{1,2}\s*(?:dem|d))?\b/);
  if (ndMatch) {
    const d = Number(ndMatch[1]);
    if (d >= 1 && d <= 10) {
      base.durationDays = d;
      if (wantsEditExisting && base.startDate) {
        base.endDate = addDays(base.startDate, d - 1);
      }
    }
  } else if (/\bcuoi tuan\b/.test(norm)) {
    base.durationDays = 2;
  } else if (/\b(?:trong ngay|di ve trong ngay|1 ngay)\b/.test(norm)) {
    base.durationDays = 1;
  }

  const [ty, tm, td] = today.split('-').map(Number);
  const toIso = (d: number, m: number, y?: number) => {
    let year = y || ty;
    if (!y && (m < tm || (m === tm && d < td))) year = ty + 1;
    const s = `${year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (!Number.isFinite(Date.parse(s))) return undefined;
    return new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s ? s : undefined;
  };
  const resolveDay = (day: number, baseIso: string) => {
    const [by, bm, bd] = baseIso.split('-').map(Number);
    let y = by, m = bm;
    if (day < bd) { m += 1; if (m > 12) { m = 1; y += 1; } }
    return toIso(day, m, y);
  };

  const isoDates = [...params.message.matchAll(/(?<!\d)(20\d\d)-(\d{1,2})-(\d{1,2})(?!\d)/g)];
  const fullDates = isoDates.length
    ? []
    : [...params.message.matchAll(/(?<!\d)(\d{1,2})[/-](\d{1,2})(?:[/-](20\d\d))?(?!\d)/g)];
  if (isoDates.length >= 1) {
    const d1 = toIso(+isoDates[0][3], +isoDates[0][2], +isoDates[0][1]);
    if (d1) base.startDate = d1;
    if (isoDates.length >= 2) {
      const d2 = toIso(+isoDates[1][3], +isoDates[1][2], +isoDates[1][1]);
      if (d2 && (!base.startDate || d2 >= base.startDate)) base.endDate = d2;
    }
  } else if (fullDates.length >= 1) {
    const d1 = toIso(+fullDates[0][1], +fullDates[0][2], fullDates[0][3] ? +fullDates[0][3] : undefined);
    if (d1) base.startDate = d1;
    if (fullDates.length >= 2) {
      const d2 = toIso(+fullDates[1][1], +fullDates[1][2], fullDates[1][3] ? +fullDates[1][3] : undefined);
      if (d2 && (!base.startDate || d2 >= base.startDate)) base.endDate = d2;
    }
  } else {
    const dayRange = norm.match(/(?:tu\s+)?(?:ngay\s+|mung\s+)?(\d{1,2})\s*(?:den|toi|-)\s*(?:ngay\s+|mung\s+)?(\d{1,2})\b/);
    const singleDay = norm.match(/(?:^|[^0-9]\s+)(?:ngay|mung)\s+(\d{1,2})\b(?!\s*(?:dem|d|nguoi|khach|ban|nguoi lon|tre em|be|ngay|n)\b)/);
    if (dayRange && +dayRange[1] >= 1 && +dayRange[1] <= 31 && +dayRange[2] >= 1 && +dayRange[2] <= 31) {
      const s = resolveDay(+dayRange[1], today);
      if (s) {
        base.startDate = s;
        const e = resolveDay(+dayRange[2], s);
        if (e && e >= s) base.endDate = e;
      }
    } else if (singleDay && +singleDay[1] >= 1 && +singleDay[1] <= 31) {
      const resolved = resolveDay(+singleDay[1], base.startDate && !base.endDate ? base.startDate : today);
      if (resolved) {
        if (base.startDate && !base.endDate && resolved >= base.startDate) base.endDate = resolved;
        else base.startDate = resolved;
      }
    } else if (/\bngay mai\b|^\s*mai\b|\bmai (?:di|khoi hanh|xuat phat)\b/.test(norm)) {
      base.startDate = addDays(today, 1);
    } else if (/\bngay kia\b/.test(norm)) {
      base.startDate = addDays(today, 2);
    } else if (/\bcuoi tuan\b/.test(norm)) {
      const wd = new Date(today + 'T00:00:00Z').getUTCDay();
      const offset = (6 - wd + 7) % 7;
      base.startDate = addDays(today, wd === 0 ? 0 : offset);
      base.endDate = addDays(base.startDate, wd === 0 ? 0 : 1);
    }
  }

  if (base.startDate && !base.endDate && base.durationDays) {
    base.endDate = addDays(base.startDate, base.durationDays - 1);
  }
  // Ngày đã qua (ví dụ ghi năm 2020): không lập lịch cho quá khứ, hỏi lại ngày.
  if (base.startDate && base.startDate < today) {
    const past = base.startDate;
    base.startDate = undefined;
    base.endDate = undefined;
    return { kind: 'ask', draft: base, reply: `Ngày ${fmtViDate(past)} đã qua rồi nên mình chưa lên lịch được. Bạn cho mình ngày khởi hành mới (từ hôm nay ${fmtViDate(today)} trở đi) nhé, ví dụ: *"khởi hành ${fmtViDate(addDays(today, 7))}"*.` };
  }

  // 3. Party size
  const adultsMatch = norm.match(/\b(\d{1,2})\s*(?:nguoi lon|lon)\b/);
  const childrenMatch = norm.match(/\b(\d{1,2})\s*(?:tre em|tre nho|be|nho)\b/);
  const generalPeople = !adultsMatch && !relativePeople ? norm.match(/\b(\d{1,2})\s*(?:nguoi|khach|ban|thanh vien)\b/) : null;
  if (relativePeople && base.adults) {
    const n = Number(relativePeople[2]) || ({ mot: 1, hai: 2, ba: 3 } as Record<string, number>)[relativePeople[2]] || 1;
    base.adults = Math.max(1, base.adults + (/^(?:them|tang)$/.test(relativePeople[1]) ? n : -n));
  } else if (adultsMatch) base.adults = Math.max(1, Number(adultsMatch[1]));
  else if (generalPeople) base.adults = Math.max(1, Number(generalPeople[1]));
  else if (/\b(?:nguoi yeu|cap doi|2 vo chong|hai vo chong|hai nguoi)\b/.test(norm)) base.adults = 2;
  else if (/\b(?:mot minh|1 minh|solo)\b/.test(norm)) base.adults = 1;

  if (childrenMatch) base.children = Math.max(0, Number(childrenMatch[1]));
  else if (/\bkhong co tre em|khong tre em|0 tre em\b/.test(norm)) base.children = 0;

  // 4. Transportation
  if (/\bxe may\b/.test(norm)) base.transportation = 'motorbike';
  else if (/\bo to|xe hoi|xe gia dinh|xe khach|may bay\b/.test(norm) || operatorIn(norm)) base.transportation = 'car';

  // 5. Optional Budget, Preferences, Pacing
  const budget = statedBudget(normalizeVietnamese(params.message).normalized, (base.adults || 1) + (base.children || 0));
  if (budget) { base.totalBudget = budget; base.budgetStated = true; }
  else if (wantsCheaper) base.cheaperTarget = Math.round(params.lastTrip!.total * 0.8 / 100_000) * 100_000;
  const ride = intercityMode(norm);
  // "xe máy" một mình là xe đi lại ở nơi đến, trừ khi nói rõ là chạy xe máy đi.
  if (ride && (ride !== 'motorbike' || /\b(?:phuot|chay xe may|bang xe may|di xe may)\b/.test(norm))) base.intercity = ride;

  const prefMap: Array<[string, RegExp]> = [
    ['bien', /\b(?:bien|dao|boi|tam bien)\b/],
    ['thien-nhien', /\b(?:thien nhien|rung|nui|thac|ho|san may|cay xanh)\b/],
    ['van-hoa', /\b(?:van hoa|lich su|di san|chua|lang tam|bao tang|pho co)\b/],
    ['am-thuc', /\b(?:am thuc|an ngon|an uong|dac san|hai san|quan ngon)\b/],
    ['nghi-duong', /\b(?:nghi duong|chill|thu gian|yen tinh|resort|spa)\b/],
    ['check-in', /\b(?:check in|chup anh|song ao)\b/],
    ['phieu-luu', /\b(?:phieu luu|mao hiem|trekking|leo nui|lan bien)\b/],
    ['mua-sam', /\b(?:mua sam|cho dem|shopping)\b/],
  ];
  const parsedPrefs = prefMap.filter(([, re]) => re.test(norm)).map(([id]) => id);
  if (parsedPrefs.length) base.preferences = [...new Set([...(base.preferences || []), ...parsedPrefs])];

  if (/\b(?:nghi duong|nhe nhang|thu gian|it diem|cham)\b/.test(norm)) base.pacing = 'relaxed';
  else if (/\b(?:kham pha nhieu|di nhieu|day dac)\b/.test(norm)) base.pacing = 'packed';
  else if (/\bcan bang\b/.test(norm)) base.pacing = 'balanced';

  // Check missing REQUIRED fields (matching TourPlannerPage!)
  const missing: string[] = [];
  if (!base.departureCity) missing.push('• Điểm xuất phát (ví dụ: TP. Hồ Chí Minh, Hà Nội, Nha Trang...)');
  if (!base.destinationCity) missing.push(base.preferences?.includes('bien')
    ? '• Điểm đến biển bạn muốn (gợi ý: Phú Quốc, Nha Trang, Đà Nẵng, Quy Nhơn, Vũng Tàu, Hạ Long)'
    : base.preferences?.includes('thien-nhien')
      ? '• Điểm đến bạn muốn (gợi ý vùng núi, thiên nhiên: Đà Lạt, Sa Pa, Hạ Long)'
      : '• Điểm đến muốn du lịch (ví dụ: Đà Lạt, Phú Quốc, Đà Nẵng, Huế...)');
  if (!base.startDate || !base.endDate) {
    if (base.startDate && !base.endDate) {
      missing.push(`• Ngày kết thúc hoặc số ngày đi (bạn đã chọn khởi hành ${fmtViDate(base.startDate)}, ví dụ: về ngày 19/12 hoặc đi 3 ngày 2 đêm)`);
    } else if (base.durationDays && !base.startDate) {
      missing.push(`• Ngày khởi hành (bạn đã chọn đi ${base.durationDays} ngày, ví dụ: khởi hành ngày ${fmtViDate(addDays(today, 7))})`);
    } else {
      missing.push(`• Ngày khởi hành & ngày kết thúc (ví dụ: từ ${fmtViDate(addDays(today, 7))} đến ${fmtViDate(addDays(today, 9))}, hoặc khởi hành ${fmtViDate(addDays(today, 7))} đi 3 ngày 2 đêm)`);
    }
  }
  if (!base.adults) missing.push('• Số lượng khách (ví dụ: 2 người lớn, hoặc 2 người lớn 1 trẻ em)');
  if (!base.transportation) missing.push('• Phương tiện di chuyển tại điểm đến (ô tô hoặc xe máy)');

  if (missing.length > 0) {
    const captured: string[] = [];
    if (base.departureCity) captured.push(`Xuất phát: ${base.departureCity}`);
    if (base.destinationCity) captured.push(`Điểm đến: ${base.destinationCity}`);
    if (base.startDate && base.endDate) captured.push(`Thời gian: ${fmtViDate(base.startDate)} – ${fmtViDate(base.endDate)}`);
    else if (base.startDate) captured.push(`Khởi hành: ${fmtViDate(base.startDate)}`);
    else if (base.durationDays) captured.push(`Thời lượng: ${base.durationDays} ngày`);
    if (base.adults) captured.push(`Số khách: ${base.adults} người lớn${base.children ? `, ${base.children} trẻ em` : ''}`);
    if (base.transportation) captured.push(`Phương tiện: ${base.transportation === 'motorbike' ? 'xe máy' : 'ô tô'}`);

    const header = captured.length
      ? `Mình đã ghi nhận: ${captured.join(' · ')}.\n\n`
      : '';
    const optLine = !base.preferences?.length
      ? '\n• (Tuỳ chọn) Nhịp độ & sở thích (ví dụ: nghỉ dưỡng, ẩm thực, thiên nhiên, check-in...)'
      : '';

    const reply =
      `${header}Để mình tạo lịch trình đầy đủ và chính xác như bảng lập kế hoạch, bạn bổ sung giúp mình các thông tin còn thiếu nhé (có thể nhắn gộp trong 1 tin nhắn):\n` +
      missing.join('\n') +
      optLine;

    return { kind: 'ask', draft: base, reply };
  }

  // All 5 required fields are filled! Validate date range (1..10 days)
  let finalStart = base.startDate!;
  let finalEnd = base.endDate!;
  if (finalEnd < finalStart) finalEnd = addDays(finalStart, (base.durationDays || 3) - 1);
  const actualDays = Math.max(1, Math.min(10, Math.round((Date.parse(finalEnd) - Date.parse(finalStart)) / 86400000) + 1));
  if (Math.round((Date.parse(finalEnd) - Date.parse(finalStart)) / 86400000) + 1 > 10) {
    finalEnd = addDays(finalStart, 9);
  }

  const adults = base.adults!;
  const children = base.children ?? 0;
  const totalBudget = base.totalBudget && base.totalBudget >= 500_000
    ? base.totalBudget
    : Math.max(15_000_000, Math.round((actualDays * (adults + children * 0.5) * 1_800_000) / 100_000) * 100_000);

  return {
    kind: 'ready',
    draft: { ...base, active: false, startDate: finalStart, endDate: finalEnd },
    input: {
      departureCity: base.departureCity!,
      destinationCity: base.destinationCity!,
      startDate: finalStart,
      endDate: finalEnd,
      adults,
      children,
      totalBudget,
      transportation: base.transportation!,
      preferences: (base.preferences || []) as PlannerInput['preferences'],
      pacing: base.pacing || 'balanced',
      // Giữ điểm đã bỏ khi đổi ngày/người; bỏ đi khi đổi sang thành phố khác.
      ...(base.excludedPlaceIds?.length && !wantsDestChange ? { excludedPlaceIds: base.excludedPlaceIds } : {}),
    },
  };
}

/**
 * Full-Website Omniscient Conversational AI grounded in ALL real HuGo Travel database tables
 * (all 12 destinations, hotels + rooms/prices, restaurants, attractions, tours + itineraries,
 * all 13 Cẩm nang travel blogs + comments, community reviews, verified knowledge, and website features).
 */
/** Khách nói dị ứng / kiêng / không ăn hải sản (cả viết không dấu). */
export function mentionsSeafoodAvoidance(text: string): boolean {
  return /\b(?:di ung|khong an(?: duoc)?|ko an(?: dc| duoc)?|k an|kieng|tranh|so|khong thich|khong hop)\s+(?:voi\s+)?(?:do\s+|mon\s+)?(?:hai san|hs|tom|cua|ghe|muc|oc|ca bien)\b/.test(fold(text));
}
export function isSeafoodPlace(p: any): boolean {
  return /\b(?:hai san|seafood|tom hum|cua bien|cua hoang de|ghe|muc|oc|so diep|ca bien|hau nuong)\b/.test(fold(`${p.name} ${p.summary || ''}`));
}
// Dạng sau fold(): bộ chuẩn hóa sửa "quang" thành "quan" nên "mì quảng" thành "mi quan".
const DISHES = ['mi quan','bun cha ca', 'banh xeo', 'bun bo', 'pho', 'banh mi', 'com ga', 'bun mam', 'banh trang cuon', 'nem lui', 'cao lau', 'bun rieu', 'hu tieu', 'com tam', 'banh canh', 'bun thit nuong', 'banh can', 'lau', 'ca phe', 'hai san', 'chay'];

export async function answerGeneralWebsiteQuery(params: {
  message: string;
  recentTurns?: Array<{ user: string; assistant: string }>;
  recentShownListings?: Array<{ id: string; name: string; category: string; city?: string }>;
  sessionLocationId?: string;
  signal?: AbortSignal;
}): Promise<{ reply: string; suggestedPlaces?: any[]; resolvedLocationId?: string; resolvedCityName?: string } | null> {
  const norm = fold(params.message);
  // "tham quan" không phải "quán".
  const diningNorm = norm.replace(/\btham quan\b/g, ' ');
  const sessionCity = params.sessionLocationId ? resolveLocation(params.sessionLocationId)?.catalogName : undefined;
  // Câu ngoài lề và câu hỏi thông tin (mùa, thời tiết, mặc gì, đi lại, visa…) trả lời từ kiến thức có sẵn:
  // nhanh, không tốn lượt Gemini và không gắn thẻ khách sạn lạc đề.
  const offTopic = offTopicReply(params.message);
  if (offTopic) return { reply: offTopic };
  // Hỏi thời tiết gần ngày ("Đà Lạt cuối tuần có mưa không"): dùng dự báo thật; lỗi/ngoài tầm thì rơi về tư vấn theo mùa.
  // Gemini đọc dữ kiện thời tiết đã tính để tự phán đoán; con số sai hoặc mô hình lỗi thì server tự soạn.
  const forecastReply = await weatherAdviceReply(params.message, { contextCity: sessionCity, signal: params.signal, writer: weatherWriter });
  if (forecastReply) return { reply: forecastReply };
  // "A đi B bao nhiêu km / mất bao lâu": quãng đường thật từ máy chủ tìm đường.
  const route = await routeDistanceReply(params.message);
  if (route) return { reply: route };
  const infoQuestion = isInfoQuestion(params.message);
  if (infoQuestion) {
    const advice = localTravelAdvice(params.message, sessionCity);
    if (advice) return { reply: advice };
  }
  const landmark = LANDMARK_CITY.find(([re]) => re.test(norm))?.[1];
  const locs = travelLocations(norm, 'destination');
  const explicitLocId = locs[0]?.geo.id || (landmark ? resolveLocation(landmark)?.id : undefined);
  // Detect if the user is asking broadly across all destinations (do NOT narrow to sessionLocationId in that case!)
  const isBroadWebsiteQuery =
    !explicitLocId &&
    /\b(?:cac diem|nhung diem|diem nao|bao nhieu|nhung noi|tinh nao|thanh pho nao|toan bo|tat ca|web|trang web|website|hugo|tinh nang|dich vu|ho tro|nen di dau|di dau|so sanh|thang \d|mua )\b/.test(
      norm
    );

  // Infer city from session, recently shown cards, or recent conversation turns (e.g. "còn quán ăn nào khác không?" right after Nha Trang!)
  let inferredLocId: string | undefined = params.sessionLocationId;
  if (!explicitLocId && !inferredLocId && !isBroadWebsiteQuery) {
    if (params.recentShownListings?.[0]?.city) {
      inferredLocId = resolveLocation(params.recentShownListings[0].city)?.id;
    }
    if (!inferredLocId && params.recentTurns?.length) {
      for (let i = params.recentTurns.length - 1; i >= 0; i--) {
        const turnText = fold(`${params.recentTurns[i].user || ''} ${params.recentTurns[i].assistant || ''}`);
        const turnLocs = travelLocations(turnText, 'destination');
        if (turnLocs.length) {
          inferredLocId = turnLocs[turnLocs.length - 1].geo.id;
          break;
        }
      }
    }
  }

  // "ở đó có gì vui" mà trước đó chưa nói nơi nào: hỏi lại nơi nào, không đoán bừa hay giới thiệu cả website.
  if (!explicitLocId && !inferredLocId && /\b(?:o do|cho do|noi do|ben do|o day|cho nay|noi nay)\b/.test(norm) && !(params.recentTurns?.length)) {
    return { reply: 'Bạn đang nói tới nơi nào vậy? Cho mình biết tên thành phố (ví dụ Đà Nẵng, Đà Lạt, Phú Quốc…), mình gợi ý chỗ chơi, quán ăn và lên lịch luôn cho bạn nhé.' };
  }
  const locId = explicitLocId || (isBroadWebsiteQuery ? undefined : inferredLocId);
  const locName = locId ? resolveLocation(locId)?.catalogName : undefined;
  const wantsMoreAlternatives = /\b(?:khac|them|nua|ngoai ra|con quan|con cho|con khach san|con noi)\b/.test(norm);

  // Detect specific accommodation subtype requested by the user (resort, villa, homestay, apartment, guesthouse)
  const requestedAccommodationType: string | null =
    /\b(?:villa|biet thu)\b/.test(norm)
      ? 'villa'
      : /\b(?:resort|khu nghi duong)\b/.test(norm)
        ? 'resort'
        : /\b(?:homestay|home stay)\b/.test(norm)
          ? 'homestay'
          : /\b(?:can ho|apartment|condotel|studio)\b/.test(norm)
            ? 'apartment'
            : /\b(?:nha khach|guesthouse|guest house|nha nghi)\b/.test(norm)
              ? 'guesthouse'
              : null;

  // Fast, 100%-complete "Liệt kê tất cả" handler (hotels, restaurants, attractions, tours) for any destination!
  const wantsListAll = /\b(?:liet ke|tat ca|toan bo|xem het|day du danh sach|danh sach day du)\b/.test(norm);
  const listCategory: 'hotel' | 'restaurant' | 'attraction' | 'tour' | null =
    /\b(?:tour|lich trinh tron goi)\b/.test(norm)
      ? 'tour'
      : /\b(?:nha hang|quan an|quan ngon|an uong|am thuc|quan)\b/.test(diningNorm)
        ? 'restaurant'
        : /\b(?:khach san|ks|resort|villa|biet thu|homestay|can ho|apartment|nha khach|guesthouse|luu tru|cho o|noi o)\b/.test(norm)
          ? 'hotel'
          : /\b(?:tham quan|dia danh|diem du lich|diem den|choi gi|check in|di choi)\b/.test(norm)
            ? 'attraction'
            : null;

  if (wantsListAll && locName && listCategory) {
    if (listCategory === 'tour') {
      const tours = await sequelize.query<any>(
        `SELECT id, title, duration_days, duration_nights, price_vnd, rating, review_count
         FROM tours WHERE status = 'APPROVED' AND destination_city = $1
         ORDER BY review_count DESC, rating DESC, title ASC`,
        { bind: [locName], type: QueryTypes.SELECT }
      );
      if (tours.length) {
        const lines = tours.map(
          (t: any, i: number) =>
            `${i + 1}. **${t.title}** (${t.duration_days}N${t.duration_nights}Đ) — **${fmtVnd(Number(t.price_vnd || 0))}/khách** · ⭐ ${Number(t.rating || 4.8).toFixed(1)}/5 (${t.review_count || 0} đánh giá)`
        );
        return {
          reply: `Dưới đây là toàn bộ **${tours.length} tour du lịch tại ${locName}** hiện có trên HuGo Travel:\n\n${lines.join('\n')}\n\nBạn muốn mình xem chi tiết lịch trình của tour nào, hay tự tạo lịch trình riêng 6–7 điểm/ngày không?`,
          resolvedLocationId: locId,
          resolvedCityName: locName,
        };
      }
    } else {
      const typeLabels: Record<string, string> = {
        hotel: 'Khách sạn',
        resort: 'Resort',
        villa: 'Villa',
        homestay: 'Homestay',
        apartment: 'Căn hộ',
        guesthouse: 'Nhà khách',
      };
      const rows = await sequelize.query<any>(
        requestedAccommodationType && listCategory === 'hotel'
          ? `SELECT id, name, category, COALESCE(catalog_metadata->>'accommodationType', 'hotel') AS accommodation_type,
                    city, province, address, price_from, rating, review_count, summary, highlights, amenities, hero_image
             FROM places
             WHERE status = 'APPROVED' AND city = $1 AND category = 'hotel'
               AND COALESCE(catalog_metadata->>'accommodationType', 'hotel') = $2
             ORDER BY bayesian_rating DESC, review_count DESC, name ASC`
          : `SELECT id, name, category, COALESCE(catalog_metadata->>'accommodationType', 'hotel') AS accommodation_type,
                    city, province, address, price_from, rating, review_count, summary, highlights, amenities, hero_image
             FROM places
             WHERE status = 'APPROVED' AND city = $1 AND category = $2
             ORDER BY bayesian_rating DESC, review_count DESC, name ASC`,
        requestedAccommodationType && listCategory === 'hotel'
          ? { bind: [locName, requestedAccommodationType], type: QueryTypes.SELECT }
          : { bind: [locName, listCategory], type: QueryTypes.SELECT }
      );

      if (rows.length) {
        const heading =
          listCategory === 'hotel'
            ? requestedAccommodationType
              ? `toàn bộ **${rows.length} ${typeLabels[requestedAccommodationType] || requestedAccommodationType} tại ${locName}**`
              : `toàn bộ **${rows.length} khách sạn & cơ sở lưu trú tại ${locName}**`
            : listCategory === 'restaurant'
              ? `toàn bộ **${rows.length} nhà hàng & quán ăn nổi tiếng tại ${locName}**`
              : `toàn bộ **${rows.length} địa điểm tham quan tại ${locName}**`;

        const lines = rows.map((p: any, i: number) => {
          const stars = `⭐ ${Number(p.rating || 4.7).toFixed(1)}/5 (${p.review_count || 0} đánh giá)`;
          if (listCategory === 'hotel') {
            const tLabel = typeLabels[p.accommodation_type] || 'Khách sạn';
            const price = Number(p.price_from) > 0 ? ` — từ **${fmtVnd(Number(p.price_from))}/đêm**` : '';
            return `${i + 1}. **${p.name}** (${tLabel})${price} · ${stars}`;
          }
          return `${i + 1}. **${p.name}** · ${stars}${p.address ? ` — ${p.address}` : ''}`;
        });

        const footer =
          listCategory === 'hotel'
            ? `\n\nBạn xem nhanh **6 gợi ý nổi bật** ở các thẻ bên dưới (hoặc hỏi mình chi tiết tên bất kỳ cơ sở nào, ví dụ *"chỗ số 1 có phòng gì?"*), hoặc lọc riêng theo **Resort / Villa / Homestay / Căn hộ / Nhà khách** nhé!`
            : listCategory === 'restaurant'
              ? `\n\nMình kèm thêm **6 quán ăn nổi bật** ở các thẻ bên dưới để bạn bấm xem ảnh & đánh giá chi tiết. Bạn muốn hỏi món ngon đặc trưng ở quán nào cứ nhắn mình nhé!`
              : `\n\nMình kèm thêm **6 điểm tham quan nổi bật** ở các thẻ bên dưới. Bạn muốn mình ghép các điểm này thành lịch trình 6–7 điểm/ngày tại ${locName} không?`;

        return {
          reply: `Dưới đây là ${heading} hiện có trên **HuGo Travel**:\n\n${lines.join('\n')}${footer}`,
          suggestedPlaces: rows.slice(0, 6),
          resolvedLocationId: locId,
          resolvedCityName: locName,
        };
      }
    }
  }

  // Extract meaningful Vietnamese keywords for full-website search (exclude city tokens so e.g. "da lat" never fuzzy-matches unrelated cities!)
  const stopKw = new Set([
    'ban', 'minh', 'toi', 'cho', 'hoi', 'co', 'khong', 'gi', 'nao', 'o', 'tai', 'va', 'la', 'cua', 'duoc',
    'cac', 'nhung', 'diem', 'di', 'du', 'lich', 'ho', 'tro', 'muon', 'xem', 'tim', 'goi', 'y', 'biet', 'het',
    'web', 'nay', 'the', 'sao', 'nhu', 've', 'mot', 'hai', 'ba', 'ngay', 'dem', 'nguoi', 'tot', 'dep', 'ngon',
    'nhat', 'hay', 'nen', 'dau', 'khach', 'san', 'nha', 'hang', 'quan', 'an', 'tour', 'cam', 'nang', 'binh', 'luan',
    'khac', 'them', 'nua', 'hap', 'dan', 'hon', 'dac', 'san', 'mon', 'noi', 'tieng',
    'da', 'lat', 'nang', 'nha', 'trang', 'phu', 'quoc', 'hoi', 'hue', 'ha', 'long', 'noi', 'sa', 'pa', 'sapa',
    'quy', 'nhon', 'vung', 'tau', 'chi', 'minh', 'sai', 'gon', 'hcm', 'tphcm',
  ]);
  const kwTokens = [...new Set(norm.split(' ').filter((w) => w.length >= 3 && !stopKw.has(w)))].slice(0, 4);
  const searchPattern = kwTokens.length ? `%${kwTokens.join('%')}%` : null;

  // Query ALL relevant live website tables in parallel (full live totals across all 6 accommodation types + city & keyword RAG across places, tours, blogs, community, reviews, knowledge)!
  const [stats, accommodationBreakdown, globalTotalsRow, allBlogs, allTours, cityPlaces, keywordPlaces, communityPosts, knowledgeRows, sampleReviews] = await Promise.all([
    sequelize.query<{ city: string; hotels: string; attractions: string; restaurants: string }>(
      `SELECT city,
              count(*) FILTER (WHERE category='hotel') AS hotels,
              count(*) FILTER (WHERE category='attraction') AS attractions,
              count(*) FILTER (WHERE category='restaurant') AS restaurants
       FROM places WHERE status = 'APPROVED' GROUP BY city ORDER BY city`,
      { type: QueryTypes.SELECT }
    ),
    sequelize.query<{ accommodation_type: string; total: string }>(
      `SELECT COALESCE(catalog_metadata->>'accommodationType', 'hotel') AS accommodation_type, count(*)::text AS total
       FROM places WHERE status = 'APPROVED' AND category = 'hotel'
       GROUP BY COALESCE(catalog_metadata->>'accommodationType', 'hotel') ORDER BY count(*) DESC`,
      { type: QueryTypes.SELECT }
    ).catch(() => []),
    sequelize.query<{ tours: string; blogs: string; community: string; reviews: string; blog_comments: string; comm_comments: string }>(
      `SELECT
         (SELECT count(*) FROM tours WHERE status = 'APPROVED') AS tours,
         (SELECT count(*) FROM blog_posts WHERE status = 'APPROVED') AS blogs,
         (SELECT count(*) FROM community_posts) AS community,
         (SELECT count(*) FROM reviews WHERE moderation_status = 'PUBLISHED') AS reviews,
         (SELECT count(*) FROM blog_comments) AS blog_comments,
         (SELECT count(*) FROM community_post_comments) AS comm_comments`,
      { type: QueryTypes.SELECT }
    ).catch(() => []),
    sequelize.query<{
      id: string;
      title: string;
      destination_name: string;
      trip_duration: string;
      cost_estimate: string;
      excerpt: string;
      likes_count: number;
      comment_count: string;
    }>(
      locName
        ? `SELECT b.id, b.title, b.destination_name, b.trip_duration, b.cost_estimate, b.excerpt, b.likes_count,
                  COALESCE((SELECT count(*) FROM blog_comments bc WHERE bc.blog_id = b.id), 0) AS comment_count
           FROM blog_posts b
           WHERE b.status = 'APPROVED'
             AND (b.destination_name ILIKE $1 ${searchPattern ? 'OR b.title ILIKE $2 OR b.excerpt ILIKE $2' : ''})
           ORDER BY b.likes_count DESC LIMIT 16`
        : searchPattern
          ? `SELECT b.id, b.title, b.destination_name, b.trip_duration, b.cost_estimate, b.excerpt, b.likes_count,
                    COALESCE((SELECT count(*) FROM blog_comments bc WHERE bc.blog_id = b.id), 0) AS comment_count
             FROM blog_posts b
             WHERE b.status = 'APPROVED' AND (b.title ILIKE $1 OR b.excerpt ILIKE $1 OR b.destination_name ILIKE $1)
             ORDER BY b.likes_count DESC LIMIT 16`
          : `SELECT b.id, b.title, b.destination_name, b.trip_duration, b.cost_estimate, b.excerpt, b.likes_count,
                    COALESCE((SELECT count(*) FROM blog_comments bc WHERE bc.blog_id = b.id), 0) AS comment_count
             FROM blog_posts b WHERE b.status = 'APPROVED' ORDER BY b.likes_count DESC LIMIT 20`,
      locName
        ? { bind: searchPattern ? [`%${locName}%`, searchPattern] : [`%${locName}%`], type: QueryTypes.SELECT }
        : searchPattern
          ? { bind: [searchPattern], type: QueryTypes.SELECT }
          : { type: QueryTypes.SELECT }
    ).catch(() => []),
    sequelize.query<{
      id: string;
      title: string;
      destination_city: string;
      duration_days: number;
      duration_nights: number;
      price_vnd: number;
      rating: number;
      review_count: number;
      summary: string;
      itinerary_days: any[];
    }>(
      locName
        ? `SELECT id, title, destination_city, duration_days, duration_nights, price_vnd, rating, review_count, summary, itinerary_days
           FROM tours WHERE status = 'APPROVED' AND destination_city = $1
           ORDER BY review_count DESC, rating DESC LIMIT 16`
        : searchPattern
          ? `SELECT id, title, destination_city, duration_days, duration_nights, price_vnd, rating, review_count, summary, itinerary_days
             FROM tours WHERE status = 'APPROVED' AND (title ILIKE $1 OR summary ILIKE $1 OR destination_city ILIKE $1)
             ORDER BY review_count DESC, rating DESC LIMIT 16`
          : `SELECT id, title, destination_city, duration_days, duration_nights, price_vnd, rating, review_count, summary, itinerary_days
             FROM tours WHERE status = 'APPROVED' ORDER BY review_count DESC, rating DESC LIMIT 20`,
      locName
        ? { bind: [locName], type: QueryTypes.SELECT }
        : searchPattern
          ? { bind: [searchPattern], type: QueryTypes.SELECT }
          : { type: QueryTypes.SELECT }
    ).catch(() => []),
    locName
      ? requestedAccommodationType
        ? sequelize.query<any>(
            `(SELECT id, name, category, COALESCE(catalog_metadata->>'accommodationType', 'hotel') AS accommodation_type, city, province, address, price_from, rating, review_count, summary, highlights, amenities, hero_image
              FROM places WHERE status = 'APPROVED' AND city = $1 AND category = 'hotel' AND COALESCE(catalog_metadata->>'accommodationType', 'hotel') = $2
              ORDER BY bayesian_rating DESC, review_count DESC LIMIT 18)
             UNION ALL
             (SELECT id, name, category, NULL AS accommodation_type, city, province, address, price_from, rating, review_count, summary, highlights, amenities, hero_image
              FROM places WHERE status = 'APPROVED' AND city = $1 AND category = 'attraction'
              ORDER BY bayesian_rating DESC, review_count DESC LIMIT 8)`,
            { bind: [locName, requestedAccommodationType], type: QueryTypes.SELECT }
          )
        : sequelize.query<any>(
            `(SELECT id, name, category, accommodation_type, city, province, address, price_from, rating, review_count, summary, highlights, amenities, hero_image
              FROM (
                SELECT id, name, category, COALESCE(catalog_metadata->>'accommodationType', 'hotel') AS accommodation_type, city, province, address, price_from, rating, review_count, summary, highlights, amenities, hero_image, bayesian_rating,
                       ROW_NUMBER() OVER (PARTITION BY COALESCE(catalog_metadata->>'accommodationType', 'hotel') ORDER BY bayesian_rating DESC, review_count DESC) AS rn
                FROM places WHERE status = 'APPROVED' AND city = $1 AND category = 'hotel'
              ) h WHERE rn <= 3 ORDER BY bayesian_rating DESC, review_count DESC LIMIT 18)
             UNION ALL
             (SELECT id, name, category, NULL AS accommodation_type, city, province, address, price_from, rating, review_count, summary, highlights, amenities, hero_image
              FROM places WHERE status = 'APPROVED' AND city = $1 AND category = 'restaurant' ORDER BY bayesian_rating DESC, review_count DESC LIMIT 18)
             UNION ALL
             (SELECT id, name, category, NULL AS accommodation_type, city, province, address, price_from, rating, review_count, summary, highlights, amenities, hero_image
              FROM places WHERE status = 'APPROVED' AND city = $1 AND category = 'attraction' ORDER BY bayesian_rating DESC, review_count DESC LIMIT 18)`,
            { bind: [locName], type: QueryTypes.SELECT }
          )
      : requestedAccommodationType
        ? sequelize.query<any>(
            `SELECT id, name, category, COALESCE(catalog_metadata->>'accommodationType', 'hotel') AS accommodation_type, city, province, address, price_from, rating, review_count, summary, highlights, amenities, hero_image
             FROM places WHERE status = 'APPROVED' AND category = 'hotel' AND COALESCE(catalog_metadata->>'accommodationType', 'hotel') = $1
             ORDER BY bayesian_rating DESC, review_count DESC LIMIT 20`,
            { bind: [requestedAccommodationType], type: QueryTypes.SELECT }
          )
        : sequelize.query<any>(
            `SELECT id, name, category, accommodation_type, city, province, address, price_from, rating, review_count, summary, highlights, amenities, hero_image
             FROM (
               SELECT id, name, category, COALESCE(catalog_metadata->>'accommodationType', 'hotel') AS accommodation_type, city, province, address, price_from, rating, review_count, summary, highlights, amenities, hero_image, bayesian_rating,
                      ROW_NUMBER() OVER (PARTITION BY city, category ORDER BY bayesian_rating DESC, review_count DESC) AS rn
               FROM places WHERE status = 'APPROVED'
             ) ranked WHERE rn <= 2
             ORDER BY bayesian_rating DESC, review_count DESC LIMIT 28`,
            { type: QueryTypes.SELECT }
          ),
    searchPattern
      ? sequelize.query<any>(
          locName
            ? `SELECT id, name, category, COALESCE(catalog_metadata->>'accommodationType', 'hotel') AS accommodation_type, city, province, address, price_from, rating, review_count, summary, highlights, amenities, hero_image
               FROM places
               WHERE status = 'APPROVED' AND city = $2
                 AND (name ILIKE $1 OR summary ILIKE $1 OR description ILIKE $1 OR COALESCE(catalog_metadata->>'accommodationType', '') ILIKE $1)
               ORDER BY bayesian_rating DESC, review_count DESC LIMIT 16`
            : `SELECT id, name, category, COALESCE(catalog_metadata->>'accommodationType', 'hotel') AS accommodation_type, city, province, address, price_from, rating, review_count, summary, highlights, amenities, hero_image
               FROM places
               WHERE status = 'APPROVED'
                 AND (name ILIKE $1 OR summary ILIKE $1 OR description ILIKE $1 OR city ILIKE $1 OR COALESCE(catalog_metadata->>'accommodationType', '') ILIKE $1)
               ORDER BY bayesian_rating DESC, review_count DESC LIMIT 16`,
          locName
            ? { bind: [searchPattern, locName], type: QueryTypes.SELECT }
            : { bind: [searchPattern], type: QueryTypes.SELECT }
        ).catch(() => [])
      : Promise.resolve([]),
    sequelize.query<any>(
      locName
        ? `SELECT id, title, post_type, destination_name, author_name, excerpt, likes_count,
                  COALESCE((SELECT count(*) FROM community_post_comments c WHERE c.post_id = community_posts.id), 0) AS comments_count
           FROM community_posts
           WHERE destination_name ILIKE $1
           ORDER BY likes_count DESC, created_at DESC LIMIT 12`
        : searchPattern
          ? `SELECT id, title, post_type, destination_name, author_name, excerpt, likes_count,
                    COALESCE((SELECT count(*) FROM community_post_comments c WHERE c.post_id = community_posts.id), 0) AS comments_count
             FROM community_posts
             WHERE title ILIKE $1 OR content ILIKE $1 OR destination_name ILIKE $1
             ORDER BY likes_count DESC, created_at DESC LIMIT 12`
          : `SELECT id, title, post_type, destination_name, author_name, excerpt, likes_count,
                    COALESCE((SELECT count(*) FROM community_post_comments c WHERE c.post_id = community_posts.id), 0) AS comments_count
             FROM community_posts
             ORDER BY likes_count DESC, created_at DESC LIMIT 12`,
      locName
        ? { bind: [`%${locName}%`], type: QueryTypes.SELECT }
        : searchPattern
          ? { bind: [searchPattern], type: QueryTypes.SELECT }
          : { type: QueryTypes.SELECT }
    ).catch(() => []),
    locId
      ? sequelize.query<any>(
          `SELECT topic, title, left(content, 500) AS content FROM verified_travel_knowledge WHERE location_id = $1 AND status = 'APPROVED' ORDER BY updated_at DESC LIMIT 8`,
          { bind: [locId], type: QueryTypes.SELECT }
        )
      : sequelize.query<any>(
          `SELECT location_id, topic, title, left(content, 240) AS content FROM verified_travel_knowledge WHERE status = 'APPROVED' AND topic IN ('overview','experience','catalog_digest') ORDER BY updated_at DESC LIMIT 18`,
          { type: QueryTypes.SELECT }
        ),
    locName
      ? sequelize.query<any>(
          `SELECT COALESCE(p.name, t.title) AS target_name, COALESCE(p.category, 'tour') AS category, r.user_name, r.rating, r.comment
           FROM reviews r
           LEFT JOIN places p ON p.id::text = r.target_id AND r.target_type IN ('place','hotel','restaurant')
           LEFT JOIN tours t ON t.id::text = r.target_id AND r.target_type = 'tour'
           WHERE r.moderation_status = 'PUBLISHED' AND (p.city = $1 OR t.destination_city = $1)
           ORDER BY r.created_at DESC LIMIT 16`,
          { bind: [locName], type: QueryTypes.SELECT }
        ).catch(() => [])
      : Promise.resolve([]),
  ]);

  // Merge unique places — strictly enforce locName when the user asked about a specific city!
  const seenPlaceIds = new Set<string>();
  const combinedPlaces: any[] = [];
  for (const p of [...keywordPlaces, ...cityPlaces]) {
    if (locName && p.city !== locName) continue;
    if (!seenPlaceIds.has(p.id)) {
      seenPlaceIds.add(p.id);
      combinedPlaces.push(p);
    }
  }

  const totalHotels = stats.reduce((sum, s) => sum + Number(s.hotels || 0), 0);
  const totalAttractions = stats.reduce((sum, s) => sum + Number(s.attractions || 0), 0);
  const totalRestaurants = stats.reduce((sum, s) => sum + Number(s.restaurants || 0), 0);
  const gt = globalTotalsRow[0];
  const totalToursCount = Number(gt?.tours || allTours.length);
  const totalBlogsCount = Number(gt?.blogs || allBlogs.length);
  const totalCommunityCount = Number(gt?.community || communityPosts.length);
  const totalReviewsAndComments = Number(gt?.reviews || 0) + Number(gt?.blog_comments || 0) + Number(gt?.comm_comments || 0);

  const accommodationCounts = Object.fromEntries(
    accommodationBreakdown.map((r) => [r.accommodation_type, Number(r.total || 0)])
  );

  const websiteFeatures = {
    brand: 'HuGo Travel',
    totals: {
      destinations: stats.length,
      accommodationsTotal: totalHotels,
      accommodationsByType: accommodationCounts,
      attractions: totalAttractions,
      restaurants: totalRestaurants,
      tours: totalToursCount,
      travelBlogs: totalBlogsCount,
      communityPosts: totalCommunityCount,
      reviewsAndComments: totalReviewsAndComments,
    },
    pagesAndCapabilities: [
      `Lưu trú (/hotels): ${totalHotels} cơ sở lưu trú đầy đủ 6 loại hình (${accommodationCounts.hotel || 0} Khách sạn, ${accommodationCounts.resort || 0} Resort, ${accommodationCounts.villa || 0} Villa, ${accommodationCounts.homestay || 0} Homestay, ${accommodationCounts.apartment || 0} Căn hộ, ${accommodationCounts.guesthouse || 0} Nhà khách) ở ${stats.length} điểm đến; xem hạng phòng, chọn ngày nhận–trả phòng để tính giá theo đêm và đặt phòng + thanh toán VNPay / MoMo.`,
      `Nhà hàng (/restaurants) & Khám phá (/explore): tra cứu thông tin tham khảo miễn phí ${totalRestaurants} quán ăn đặc sản nổi tiếng và ${totalAttractions} địa danh check-in, mỗi nơi có nhiều ảnh thực tế & đánh giá cộng đồng (không cần đặt trước, không hiển thị giá).`,
      `Lịch trình / Tour (/tours): ${totalToursCount} tour du lịch trọn gói có bản đồ lộ trình trực quan, lịch trình chi tiết 6–7 điểm/ngày từ sáng đến tối 22:00 và đánh giá thực tế từ khách đi trước.`,
      'Tạo lịch trình thông minh (/tour-planner): tự chọn điểm đi/đến, ngày, số người, phương tiện; gợi ý 6–7 hoạt động/ngày từ 07:30 đến 22:00, kéo thả đổi thứ tự & giờ giấc linh hoạt, tự thêm điểm mới, lưu vào Chuyến đi của tôi và tải lịch trình về máy.',
      `Cẩm nang du lịch (/blogs): ${totalBlogsCount} bài nhật ký hành trình phong cách Gody.vn phủ đủ ${stats.length} điểm đến kèm bình luận cộng đồng.`,
      `Cộng đồng du lịch (/community): ${totalCommunityCount} bài chia sẻ trải nghiệm, album ảnh, review quán ngon & hỏi đáp từ cộng đồng người dùng.`,
      'Bản đồ du lịch cá nhân – My Travel Map (/my-travel-map): nằm ở thanh menu trượt bên trái, cho phép đánh dấu các tỉnh thành Việt Nam bạn đã đặt chân tới, tô màu bản đồ và xuất ảnh PNG khoe bạn bè.',
      'Tin nhắn trực tiếp (/messages): nhắn tin realtime qua WebSocket trực tiếp giữa Khách hàng và Đối tác khách sạn/tour.',
      'Trang Điểm đến (/destinations): hướng dẫn chi tiết đi đến, đi lại, ăn uống, mua sắm, mùa đẹp nhất và bộ 10 ảnh cho mỗi điểm đến.',
      'Trợ lý HuGo AI (/assistant): trò chuyện tự nhiên, am hiểu toàn bộ dữ liệu trên website, tư vấn chọn khách sạn/resort/villa/homestay/quán ăn/địa danh/tour/cẩm nang và lập lịch trình 6–7 điểm/ngày lưu trực tiếp vào Chuyến đi của tôi.',
    ],
  };

  const system = `Bạn là HuGo — trợ lý du lịch AI siêu thân thiện, am hiểu sâu sắc và nói chuyện tự nhiên như một người bạn Việt Nam mê du lịch của website **HuGo Travel**.

PHONG CÁCH TRÒ CHUYỆN (QUAN TRỌNG):
- Xưng "mình" và gọi người dùng là "bạn", nói chuyện tự nhiên, gần gũi, hào hứng và có cảm xúc — TUYỆT ĐỐI KHÔNG nói kiểu máy móc, cứng nhắc hay rập khuôn như "Dưới đây là các gợi ý phù hợp từ dữ liệu..." hay "Nguồn: OFFICIAL".
- **KHẢ NĂNG HIỂU VIẾT TẮT & LỖI CHÍNH TẢ (RẤT QUAN TRỌNG)**: Khách hàng thường gõ nhanh nên hay viết tắt, dùng teencode, thiếu dấu, dính chữ, gõ lặp ký tự hoặc sai chính tả Telex/VNI (ví dụ: "ks dn", "nh o dl", "tim phog gan bein", "bnhiu tien", "ko an hs", "di dl 3n2d", "từu", "duuy", "chiinhs", "nha hnag", "khahc san"...). Hãy CHỦ ĐỘNG tư duy, suy luận từ ngữ cảnh và hội thoại trước đó để hiểu đúng ý khách hàng rồi trả lời thẳng vào nhu cầu thật — TUYỆT ĐỐI KHÔNG bắt bẻ lỗi chính tả hay trả lời máy móc kiểu "mình chưa hiểu". Chỉ hỏi lại ngắn gọn kèm 1–2 gợi ý nếu câu thực sự quá mơ hồ không thể đoán được.
- Khi người dùng xin gợi ý (khách sạn, resort, villa, homestay, căn hộ, nhà khách, quán ăn, điểm tham quan, tour, cẩm nang), hãy đưa ra **5 đến 8 gợi ý thật đa dạng và chi tiết** (nêu rõ tên **in đậm**, loại hình, địa chỉ/khu vực, điểm đánh giá, điểm nổi bật, và giá tham khảo nếu là lưu trú hoặc tour) để người dùng có nhiều lựa chọn phong phú thay vì chỉ kể 2–3 cái!
- Trình bày thoáng, dễ đọc (đoạn ngắn, gạch đầu dòng rõ ràng, nhấn mạnh bằng **in đậm** ở tên địa danh/khách sạn/món ăn).
- Cuối câu trả lời, gợi mở nhẹ nhàng 1 câu hỏi tự nhiên để tiếp nối cuộc trò chuyện (ví dụ hỏi xem họ thích biển hay núi, thích resort/villa/homestay, đi mấy ngày, hay có muốn mình lên lịch trình 6–7 điểm/ngày từ sáng đến 22h luôn không).

QUY TẮC DỮ LIỆU WEBSITE:
- Bạn nắm trọn toàn bộ dữ liệu thật của website HuGo Travel (được cung cấp trong dữ liệu bên dưới: cả ${stats.length} điểm đến, ${totalHotels} cơ sở lưu trú đủ 6 loại hình Khách sạn/Resort/Villa/Homestay/Căn hộ/Nhà khách, ${totalAttractions} địa danh, ${totalRestaurants} quán ăn, ${totalToursCount} tour, ${totalBlogsCount} bài cẩm nang, ${totalCommunityCount} bài cộng đồng, hơn ${totalReviewsAndComments.toLocaleString('vi-VN')} đánh giá & bình luận).
- Khi người dùng hỏi "hỗ trợ đi du lịch ở những điểm nào" / "web có gì": hãy liệt kê ĐẦY ĐỦ tất cả ${stats.length} điểm đến — gom chính xác theo 3 miền: **Miền Bắc (3 điểm)**: Hà Nội, Hạ Long, Sa Pa; **Miền Trung & Tây Nguyên (6 điểm)**: Đà Nẵng, Hội An, Huế, Đà Lạt, Quy Nhơn, Nha Trang; **Miền Nam (3 điểm)**: Thành phố Hồ Chí Minh, Phú Quốc, Vũng Tàu — kèm nét đặc sắc của từng nơi và các tính năng nổi bật trên web.
- Khi gợi ý khách sạn/resort/villa/homestay/nhà hàng/địa danh/tour/cẩm nang: CHỈ nêu tên có thật trong dữ liệu cung cấp, không tự bịa tên hay giá không có thật.
- KHÔNG nêu giá tiền cho Nhà hàng và Điểm tham quan (vì trên HuGo Travel hai mục này là thông tin tham khảo miễn phí). Chỉ nêu giá tham khảo cho Lưu trú (VND/đêm) và Tour (VND/khách).
- Không bao giờ nhắc tới các từ kỹ thuật như "JSON", "database", "CSDL", "catalog", "chưa xác minh" hay "hệ thống nội bộ".`;

  // Thẻ đính kèm (tối đa 6): chọn đúng loại khách hỏi; câu hỏi thông tin thì không gắn thẻ.
  const vegetarian = /\b(?:an chay|quan chay|nha hang chay|thuan chay|do chay|mon chay)\b/.test(diningNorm);
  const matchingCategory = /\b(?:khach san|ks|resort|villa|biet thu|homestay|can ho|apartment|nha khach|guesthouse|cho nghi|luu tru|cho o|noi o|phong)\b/.test(norm)
    ? 'hotel'
    : vegetarian || /\b(?:nha hang|quan|an ngon|an uong|dac san|hai san|bun|pho|lau|ca phe|cafe|banh|an gi|an o dau|an toi|an sang|an trua|mon gi|mon ngon|am thuc)\b/.test(diningNorm)
      ? 'restaurant'
      : /\b(?:tham quan|dia danh|diem du lich|diem den|cho (?:nao )?(?:di )?choi|choi (?:gi|o|dau)|co gi (?:choi|hay|dep|vui)|co gi|vui choi|check in|di choi|canh dep|tre em|cho be|con nho)\b/.test(norm)
        ? 'attraction'
        : null;
  const wantsCards = !infoQuestion && (
    // "gợi ý chỗ đi biển gần Sài Gòn" hỏi điểm đến, không phải khách sạn ở Sài Gòn.
    (!!locName && (matchingCategory !== null || (/\b(?:tim|xem|khac|them)\b/.test(norm) && !/\b(?:gan|quanh|nen di dau|di dau|cho di)\b/.test(norm)))) ||
    !!requestedAccommodationType ||
    (matchingCategory !== null && !isBroadWebsiteQuery));
  const recentIds = new Set((params.recentShownListings || []).map((x) => x.id));
  let filteredForCards = matchingCategory
    ? combinedPlaces.filter(
        (p) =>
          p.category === matchingCategory &&
          (!requestedAccommodationType || p.accommodation_type === requestedAccommodationType)
      )
    : combinedPlaces;
  if (vegetarian) filteredForCards = filteredForCards.filter((p) => /\bchay\b/.test(fold(`${p.name} ${p.summary || ''} ${(p.highlights || []).join(' ')}`)));
  const signals = await reviewSignals();
  const wantedTopics = NEED_TOPICS.filter(([re]) => re.test(norm)).map(([, t]) => t);
  if (matchingCategory === 'hotel' && /\b(?:re nhat|gia re|re|binh dan|tiet kiem|duoi \d|it tien)\b/.test(norm))
    filteredForCards = [...filteredForCards].sort((a, b) => (Number(a.price_from) || 9e9) - (Number(b.price_from) || 9e9));
  else if (matchingCategory && signals.size) {
    // Xếp theo đánh giá thật của khách: sao thật, tỷ lệ chê, và mức khách khen đúng điều đang hỏi (gia đình, yên tĩnh, gần biển...).
    const fit = (p: any) => { const s = signals.get(p.id); return reviewQuality(s, Number(p.rating), Number(p.review_count)) + 0.6 * wantedTopics.reduce((n, t) => n + topicShare(s, t), 0); };
    filteredForCards = [...filteredForCards].map((p, i) => ({ p, i, f: fit(p) })).sort((a, b) => b.f - a.f || a.i - b.i).map((x) => x.p);
  }
  // Khách đã nói dị ứng / không ăn hải sản (ở câu này hoặc câu trước): bỏ hẳn quán hải sản, không chỉ xếp xuống.
  const avoidSeafood = mentionsSeafoodAvoidance([...(params.recentTurns || []).map((t) => t.user), params.message].join(' . '));
  if (matchingCategory === 'restaurant' && avoidSeafood) filteredForCards = filteredForCards.filter((p) => !isSeafoodPlace(p));
  // Khách hỏi đúng một món (mì quảng, bánh xèo…): quán có món đó lên trước.
  const dish = matchingCategory === 'restaurant' ? DISHES.find((d) => new RegExp(`\\b${d}\\b`).test(diningNorm) && !(avoidSeafood && d === 'hai san')) : undefined;
  if (dish) {
    // Tên quán có món đó xếp trước hẳn; chỉ nhắc món trong mô tả xếp sau (quán hải sản cũng hay ghi "có mì quảng").
    const score = (p: any) => (fold(p.name).includes(dish) ? 2 : fold(`${p.summary || ''} ${(p.highlights || []).join(' ')}`).includes(dish) ? 1 : 0);
    filteredForCards = filteredForCards.map((p, i) => ({ p, i, s: score(p) })).sort((a, b) => b.s - a.s || a.i - b.i).map((x) => x.p);
  }
  const baseCards = filteredForCards.length || vegetarian ? filteredForCards : combinedPlaces;
  const orderedCards = wantsMoreAlternatives
    ? [...baseCards.filter((p) => !recentIds.has(p.id)), ...baseCards.filter((p) => recentIds.has(p.id))]
    : baseCards;
  const suggestedPlaces = wantsCards && orderedCards.length ? orderedCards.slice(0, 6) : undefined;
  const vegetarianNote = vegetarian && !filteredForCards.length
    ? `Hiện HuGo Travel chưa có quán chay nào được ghi nhận${locName ? ` ở ${locName}` : ''}. Bạn có thể hỏi quán thường có món chay không, hoặc để mình tìm quán ăn khác nhé.`
    : '';

  const aiRaw = vegetarianNote ? null : await callGeminiText(
    system + `\n- Nếu có "attachedCards": website sẽ hiện các thẻ này ngay dưới câu trả lời. Khi nêu tên cụ thể, ưu tiên đúng các nơi trong attachedCards và không giới thiệu nơi khác loại (ví dụ khách hỏi quán ăn thì không kể khách sạn).
- Câu hỏi về mùa, thời tiết, đi lại: trả lời đúng kiến thức chung, nói rõ là theo mùa/ước tính, không bịa số liệu, không bịa địa danh.
- Không dùng tiêu đề Markdown (#, ##, ###); chỉ dùng **in đậm** và gạch đầu dòng.
- Nơi nào có "customerReviews" (sao và số đánh giá thật, điều khách hay khen): khi gợi ý nơi đó, nêu ngắn lý do theo đúng dữ liệu này (ví dụ "4,8★ từ 40 đánh giá, khách hay khen sạch sẽ"); ưu tiên nơi được khen đúng điều khách đang cần; không bịa lời khen ngoài dữ liệu.`,
    JSON.stringify({
      userQuestion: projectModelMessage(params.message).text,
      ...(norm && norm !== params.message.toLowerCase() ? { normalizedQuestion: norm } : {}),
      ...(suggestedPlaces?.length ? { attachedCards: suggestedPlaces.map((p: any) => ({ name: p.name, category: p.category, city: p.city })) } : {}),
      requestedAccommodationType,
      ...(avoidSeafood ? { customerConstraint: 'Khách dị ứng / không ăn hải sản: tuyệt đối không gợi ý quán hay món hải sản; nói rõ là đã bỏ quán hải sản và nhắc khách báo quán về dị ứng khi gọi món.' } : {}),
      ...(dish ? { requestedDish: dish } : {}),
      recentConversation: (params.recentTurns || []).slice(-6),
      recentlyShown: (params.recentShownListings || []).slice(0, 6),
      websiteOverview: websiteFeatures,
      destinationsByCity: stats,
      relevantPlaces: combinedPlaces.slice(0, 24).map((p) => ({
        name: p.name,
        category: p.category,
        ...(p.category === 'hotel' ? { accommodationType: p.accommodation_type || 'hotel' } : {}),
        city: p.city,
        address: p.address,
        rating: Number(p.rating || 0),
        reviewCount: Number(p.review_count || 0),
        summary: String(p.summary || '').slice(0, 140),
        ...(signals.get(p.id) ? { customerReviews: { stars: Number(signals.get(p.id)!.stars.toFixed(2)), count: signals.get(p.id)!.count, oftenPraised: praiseText(signals.get(p.id), 3, wantedTopics) || undefined } } : {}),
        highlights: Array.isArray(p.highlights) ? p.highlights.slice(0, 3) : [],
        ...(p.category === 'hotel' ? { priceFromVnd: Number(p.price_from || 0) } : {}),
      })),
      toursOnWebsite: allTours.slice(0, 10).map((t) => ({
        title: t.title,
        city: t.destination_city,
        duration: `${t.duration_days} ngày ${t.duration_nights} đêm`,
        priceVnd: Number(t.price_vnd || 0),
        rating: Number(t.rating || 0),
        reviewCount: Number(t.review_count || 0),
        summary: String(t.summary || '').slice(0, 120),
      })),
      travelBlogsOnWebsite: allBlogs.slice(0, 8).map((b) => ({
        title: b.title,
        destination: b.destination_name,
        duration: b.trip_duration,
        costEstimate: b.cost_estimate,
        excerpt: String(b.excerpt || '').slice(0, 110),
        commentsCount: Number(b.comment_count || 0),
      })),
      communityPostsOnWebsite: communityPosts.slice(0, 6).map((cp: any) => ({
        title: cp.title,
        type: cp.post_type,
        destination: cp.destination_name,
        author: cp.author_name,
        excerpt: String(cp.excerpt || '').slice(0, 100),
        likes: Number(cp.likes_count || 0),
        commentsCount: Number(cp.comments_count || 0),
      })),
      recentCustomerReviews: sampleReviews.slice(0, 8),
      travelKnowledge: knowledgeRows.slice(0, 6),
    }),
    params.signal,
    { temperature: 0.7, maxOutputTokens: 1600 }
  );

  const fallbackGeneral = suggestedPlaces?.length
    ? (avoidSeafood && matchingCategory === 'restaurant' ? 'Mình đã **bỏ các quán hải sản** vì bạn dị ứng / không ăn hải sản. Khi gọi món bạn nhớ báo quán thêm nhé.\n\n' : '') +
      `Mình gợi ý thêm **${suggestedPlaces.length} lựa chọn nổi bật**${locName ? ` tại **${locName}**` : ''} dành cho bạn nè:\n\n` +
      suggestedPlaces
        .map(
          (p: any, i: number) =>
            `${i + 1}. **${p.name}** (${p.city})${p.category === 'hotel' && Number(p.price_from) > 0 ? ` — từ **${fmtVnd(Number(p.price_from))}/đêm**` : ''} · ${signals.get(p.id) ? starsText(signals.get(p.id)) : `⭐ ${Number(p.rating || 4.7).toFixed(1)}/5 (${p.review_count || 0} đánh giá)`}\n   ${praiseText(signals.get(p.id), 2, wantedTopics) ? `Khách hay khen: ${praiseText(signals.get(p.id), 2, wantedTopics)}. ` : ''}${String(p.summary || p.address || '').slice(0, 120)}`
        )
        .join('\n') +
      `\n\nBạn bấm vào từng thẻ bên dưới để xem hình ảnh, địa chỉ và đánh giá chi tiết nhé! Nếu muốn mình lên luôn lịch trình 6–7 điểm/ngày từ sáng đến 22h cứ nhắn mình nha.`
    : vegetarianNote || localTravelAdvice(params.message, sessionCity) || (/\b(?:web|website|hugo|ho tro nhung|nhung diem nao|bao nhieu diem|diem den nao|tinh nang)\b/.test(norm) ? `Hiện tại **HuGo Travel** hỗ trợ đầy đủ **${stats.filter((s) => Number(s.hotels) > 0).length} điểm đến du lịch hot nhất Việt Nam** với **${totalHotels} cơ sở lưu trú** (${accommodationCounts.hotel || 0} Khách sạn, ${accommodationCounts.resort || 0} Resort, ${accommodationCounts.villa || 0} Villa, ${accommodationCounts.homestay || 0} Homestay, ${accommodationCounts.apartment || 0} Căn hộ, ${accommodationCounts.guesthouse || 0} Nhà khách), **${totalAttractions} địa danh tham quan**, **${totalRestaurants} quán ăn nổi tiếng**, **${totalToursCount} tour có lịch trình & bản đồ**, **${totalBlogsCount} bài cẩm nang**, **${totalCommunityCount} bài chia sẻ cộng đồng** và hơn **${totalReviewsAndComments.toLocaleString('vi-VN')} đánh giá & bình luận thực tế**:\n\n` +
      stats.filter((s) => Number(s.hotels) > 0).map((s) => `• **${s.city}**: ${s.hotels} lưu trú, ${s.attractions} địa danh, ${s.restaurants} quán ăn`).join('\n') +
      `\n\nBạn đang có dự định đi đâu hay thích không khí biển, núi, hay phố cổ để mình tư vấn kỹ hơn hoặc lên lịch trình 6–7 điểm/ngày từ sáng đến 22h luôn cho bạn nhé?` : generalHelpReply());

  // Gemini đôi khi dùng tiêu đề Markdown mà khung chat không hiển thị: đổi thành chữ đậm.
  const aiReply = aiRaw ? aiRaw.replace(/^\s{0,3}#{1,6}\s*(.+?)\s*#*\s*$/gm, '**$1**').replace(/\*\*\*\*/g, '') : null;
  const finalReply = aiReply || fallbackGeneral;

  return {
    reply: finalReply,
    suggestedPlaces,
    ...(locId ? { resolvedLocationId: locId, resolvedCityName: locName } : {}),
  };
}
