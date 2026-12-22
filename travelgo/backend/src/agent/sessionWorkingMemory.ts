import { normalizeVietnamese } from './vietnameseNormalizer.js';
import {
  normalizeCatalogTypos,
  extractRoomView,
  listingPriceCeiling,
  reviewRatingFloor,
  ROOM_VIEW_LABELS_VI,
  type CatalogSearchIntent,
  type SearchableRoomView,
} from './catalogQueryIntent.js';
import { resolveLocation } from '../geography/vietnam.js';

export type TurnMemoryEntry = {
  turn: number;
  userSummary: string;
  botSummary: string;
  locationId?: string;
  category?: 'hotel' | 'restaurant' | 'places';
  shownNames?: string[];
};

export type ShownListingMemory = {
  id: string;
  name: string;
  category: string;
  city?: string;
  province?: string;
  address?: string;
  priceFrom: number | null;
  rating: number | null;
  reviewCount: number;
  amenities: string[];
  reasons: string[];
  roomViews?: string[];
  hotelRooms?: Array<{
    name: string;
    view: string;
    viewLabel: string | null;
    areaM2: number | null;
    maxAdults: number;
    maxChildren: number;
    balcony: boolean;
    minRateVnd: number | null;
    mealPlans: string[];
  }>;
  reviewSummary?: string;
  isDemo?: boolean;
};

export type SessionPreferenceMemory = {
  roomView?: SearchableRoomView;
  nearBeach?: boolean;
  amenities: string[];
  maxPriceFrom?: number;
  minRating?: number;
  companion?: 'family' | 'couple' | 'friends';
};

export function emptySessionPreferences(): SessionPreferenceMemory {
  return { amenities: [] };
}

/** Update in-session soft preferences from the user's current message without inventing facts. */
export function updateSessionPreferences(
  prev: SessionPreferenceMemory | undefined,
  message: string,
): SessionPreferenceMemory {
  const next: SessionPreferenceMemory = prev
    ? { ...prev, amenities: [...prev.amenities] }
    : emptySessionPreferences();
  const s = normalizeCatalogTypos(normalizeVietnamese(message).normalized);

  if (/\b(?:khong can|bo|khong muon|tranh)\s+(?:view|huong|gan bien)\b/.test(s)) {
    delete next.roomView;
    delete next.nearBeach;
  } else {
    const { roomView, nearBeach } = extractRoomView(s);
    if (roomView) next.roomView = roomView;
    if (nearBeach) next.nearBeach = true;
  }

  const ceiling = listingPriceCeiling(message);
  if (ceiling !== undefined) next.maxPriceFrom = ceiling;
  else if (/\b(?:bo gioi han gia|khong gioi han gia|gia sao cung duoc)\b/.test(s)) delete next.maxPriceFrom;

  const rating = reviewRatingFloor(message);
  if (rating === 4) next.minRating = 4;

  const amenityPairs: Array<[RegExp, RegExp, string]> = [
    [/\b(?:ho boi|be boi)\b/, /\b(?:khong can|bo)\s+(?:ho|be)\s+boi\b/, 'Hồ bơi'],
    [/\bban cong\b/, /\b(?:khong can|bo)\s+ban cong\b/, 'Ban công'],
    [/\b(?:an sang|bua sang)\b/, /\b(?:khong can|bo)\s+(?:an|bua)\s+sang\b/, 'Bữa sáng'],
    [/\bbon tam\b/, /\b(?:khong can|bo)\s+bon tam\b/, 'Bồn tắm'],
    [/\b(?:bai (?:do |dau )?xe)\b/, /\b(?:khong can|bo)\s+bai/, 'Bãi đỗ xe'],
  ];
  for (const [pos, neg, label] of amenityPairs) {
    if (neg.test(s)) {
      next.amenities = next.amenities.filter((a) => a !== label);
    } else if (pos.test(s) && !/\bco\s+.*\s+khong\b/.test(s) && !next.amenities.includes(label)) {
      next.amenities.push(label);
    }
  }
  next.amenities = next.amenities.slice(-6);

  if (/\b(?:gia dinh|tre em|be nho|bo me)\b/.test(s)) next.companion = 'family';
  else if (/\b(?:cap doi|hai vo chong|trang mat|nguoi yeu)\b/.test(s)) next.companion = 'couple';
  else if (/\b(?:nhom ban|ban be|hoi ban)\b/.test(s)) next.companion = 'friends';

  return next;
}

export function toShownListingMemory(items: any[]): ShownListingMemory[] {
  return items
    .filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string')
    .slice(0, 6)
    .map((p) => ({
      id: p.id,
      name: p.name,
      category: p.category || 'hotel',
      city: p.city,
      province: p.province,
      address: p.address,
      priceFrom: typeof p.priceFrom === 'number' ? p.priceFrom : null,
      rating: typeof p.rating === 'number' ? p.rating : null,
      reviewCount: Number.isFinite(p.reviewCount) ? p.reviewCount : 0,
      amenities: Array.isArray(p.amenities) ? p.amenities.slice(0, 10) : [],
      reasons: Array.isArray(p.reasons) ? p.reasons.slice(0, 4) : [],
      ...(Array.isArray(p.roomViews) ? { roomViews: p.roomViews } : {}),
      ...(Array.isArray(p.hotelRooms) ? { hotelRooms: p.hotelRooms.slice(0, 5) } : {}),
      ...(typeof p.reviewSummary === 'string' ? { reviewSummary: p.reviewSummary } : {}),
      ...(typeof p.isDemo === 'boolean' ? { isDemo: p.isDemo } : {}),
    }));
}

export function appendTurnMemory(
  existing: TurnMemoryEntry[] | undefined,
  entry: Omit<TurnMemoryEntry, 'turn'>,
): TurnMemoryEntry[] {
  const prev = existing || [];
  const turn = (prev[prev.length - 1]?.turn || 0) + 1;
  const clean = (v: string, max: number) =>
    v.replace(/\s+/g, ' ').trim().slice(0, max);
  return [
    ...prev.slice(-5),
    {
      turn,
      userSummary: clean(entry.userSummary, 160),
      botSummary: clean(entry.botSummary, 200),
      ...(entry.locationId ? { locationId: entry.locationId } : {}),
      ...(entry.category ? { category: entry.category } : {}),
      ...(entry.shownNames?.length ? { shownNames: entry.shownNames.slice(0, 4) } : {}),
    },
  ];
}

/** Detect when the customer asks what the AI currently remembers about them or their trip. */
export function isMemoryIntrospectionQuery(message: string): boolean {
  const s = normalizeCatalogTypos(normalizeVietnamese(message).normalized);
  if (/\b(?:hay nho|ghi nho|nho giup|luu so thich)\b/.test(s)) return false;
  return (
    /\b(?:ban|ai|tro ly)\s+(?:dang\s+|da\s+)?(?:nho|ghi nhan|luu)\s+(?:nhung\s+|cac\s+)?(?:gi|thong tin gi|so thich gi)\b/.test(s) ||
    /\b(?:so thich|tri nho)\s+(?:da luu|cua (?:toi|minh))\s+(?:la gi|co gi|nhu the nao)\b/.test(s) ||
    /\btom tat\s+(?:nhung gi|thong tin)\s+(?:ban|da)\s+(?:nho|ghi nhan)\b/.test(s)
  );
}

export function renderMemoryIntrospection(input: {
  verifiedValues: Record<string, any>;
  optionalValues: Record<string, any>;
  sessionPrefs?: SessionPreferenceMemory;
  lastQuery?: CatalogSearchIntent;
  pendingQuery?: CatalogSearchIntent;
  selectedHotelName?: string;
  selectedRestaurantName?: string;
  recentShown?: ShownListingMemory[];
  turnCount: number;
  savedPreferences: Array<{ type: string; value: string; label?: string }>;
  longTermMemoryEnabled: boolean;
}): string {
  const lines: string[] = ['Đây là những thông tin mình đang ghi nhớ cho bạn:'];

  // 1. Session working memory (15-min TTL)
  const tripParts: string[] = [];
  const v = input.verifiedValues || {};
  const o = input.optionalValues || {};
  if (v.departureCity) tripParts.push(`xuất phát từ ${v.departureCity}`);
  if (v.destinationCity) tripParts.push(`điểm đến ${v.destinationCity}`);
  if (v.startDate && v.endDate) tripParts.push(`ngày ${v.startDate} đến ${v.endDate}`);
  if (Number.isInteger(v.adults)) tripParts.push(`${v.adults} người lớn${Number.isInteger(o.children) && o.children > 0 ? `, ${o.children} trẻ em` : ''}`);
  if (Number.isFinite(v.totalBudget)) tripParts.push(`ngân sách nhóm ${Number(v.totalBudget).toLocaleString('vi-VN')} VND`);
  if (v.transportation) tripParts.push(`phương tiện ${v.transportation === 'car' ? 'ô tô' : 'xe máy'}`);

  const activeQ = input.pendingQuery || input.lastQuery;
  const filterParts: string[] = [];
  if (activeQ?.category) {
    const catLabel = activeQ.category === 'restaurant' ? 'nhà hàng' : activeQ.category === 'places' ? 'điểm tham quan' : 'khách sạn';
    const locLabel = activeQ.locationId ? resolveLocation(activeQ.locationId)?.catalogName || activeQ.locationId : 'chưa chọn tỉnh/thành';
    filterParts.push(`đang tìm ${catLabel} (${locLabel})`);
  }
  const roomView = activeQ?.roomView || input.sessionPrefs?.roomView;
  if (roomView) filterParts.push(`ưu tiên ${ROOM_VIEW_LABELS_VI[roomView]}`);
  else if (activeQ?.nearBeach || input.sessionPrefs?.nearBeach) filterParts.push('ưu tiên gần biển');
  const amenities = [...new Set([...(activeQ?.amenities || []), ...(input.sessionPrefs?.amenities || [])])];
  if (amenities.length) filterParts.push(`tiện nghi: ${amenities.join(', ')}`);
  const maxPrice = activeQ?.maxPriceFrom ?? input.sessionPrefs?.maxPriceFrom;
  if (maxPrice !== undefined) filterParts.push(`trần giá tham khảo ${maxPrice.toLocaleString('vi-VN')} VND`);
  if (input.sessionPrefs?.companion) {
    const comp = input.sessionPrefs.companion === 'family' ? 'đi cùng gia đình' : input.sessionPrefs.companion === 'couple' ? 'đi cặp đôi' : 'đi nhóm bạn';
    filterParts.push(comp);
  }

  lines.push('\n1. Trí nhớ phiên trò chuyện hiện tại (tự xóa sau 15 phút không tương tác):');
  if (tripParts.length) lines.push(`• Thông tin chuyến đi đã xác nhận: ${tripParts.join('; ')}.`);
  if (filterParts.length) lines.push(`• Ngữ cảnh & tiêu chí đang tìm: ${filterParts.join('; ')}.`);
  if (input.selectedHotelName) lines.push(`• Khách sạn đang ghim trong phiên: ${input.selectedHotelName}.`);
  if (input.selectedRestaurantName) lines.push(`• Nhà hàng đang ghim trong phiên: ${input.selectedRestaurantName}.`);
  if (input.recentShown?.length) {
    lines.push(
      `• Danh sách vừa hiển thị gần nhất (${input.recentShown.length} mục): ${input.recentShown
        .slice(0, 4)
        .map((p, i) => `[${i + 1}] ${p.name}${p.city ? ' (' + p.city + ')' : ''}`)
        .join('; ')}.`,
    );
  }
  if (!tripParts.length && !filterParts.length && !input.selectedHotelName && !input.selectedRestaurantName && !input.recentShown?.length) {
    lines.push(`• Phiên mới (${input.turnCount} lượt trao đổi), chưa có ràng buộc chuyến đi hay dịch vụ nào được ghim.`);
  }

  // 2. Durable PostgreSQL personal memory
  lines.push('\n2. Trí nhớ sở thích cá nhân dài hạn (lưu theo tài khoản TravelGo):');
  if (input.savedPreferences.length) {
    lines.push(`• Đang áp dụng: ${input.savedPreferences.map((p) => p.label || `${p.type}:${p.value}`).join(', ')}.`);
  } else if (input.longTermMemoryEnabled) {
    lines.push('• Chưa có sở thích dài hạn nào được bật/lưu. Bạn có thể nhắn ví dụ "Hãy nhớ tôi thích khách sạn yên tĩnh, sạch sẽ và nghỉ dưỡng" hoặc mở mục "Trí nhớ & Sở thích AI" ở góc trên để bật.');
  } else {
    lines.push('• Bộ nhớ dài hạn hiện đang tắt trong cấu hình máy chủ.');
  }

  return lines.join('\n');
}

export type ShownReferenceResolution =
  | { kind: 'NONE' }
  | { kind: 'COMPARE'; ids: string[] }
  | { kind: 'REVIEWS'; target: ShownListingMemory }
  | { kind: 'SELECT'; target: ShownListingMemory }
  | { kind: 'DETAILS'; target: ShownListingMemory };

const ORDINAL_MAP: Record<string, number> = {
  dau: 0,
  'dau tien': 0,
  nhat: 0,
  mot: 0,
  '1': 0,
  hai: 1,
  '2': 1,
  ba: 2,
  '3': 2,
  tu: 3,
  bon: 3,
  '4': 3,
  nam: 4,
  '5': 4,
};

function extractOrdinalIndices(s: string, total: number): number[] {
  const found: number[] = [];
  const rx = /\b(?:cai|cho|noi|lua chon|phuong an|khach san|nha hang|muc|so|thu)\s*(?:thu\s*|so\s*)?(dau tien|dau|nhat|mot|hai|ba|tu|bon|nam|[1-5])\b/g;
  for (const m of s.matchAll(rx)) {
    const after = s.slice((m.index || 0) + m[0].length).trim();
    if (/^(?:nguoi|ng|khach|tre|be|ngay|dem|sao|trieu|tr|nghin|k)\b/.test(after)) continue;
    const idx = ORDINAL_MAP[m[1]];
    if (idx !== undefined && idx < total && !found.includes(idx)) found.push(idx);
  }
  if (/\bcuoi(?:\s+cung)?\b/.test(s) && /\b(?:cai|cho|khach san|nha hang|lua chon)\b/.test(s) && total > 0) {
    const last = total - 1;
    if (!found.includes(last)) found.push(last);
  }
  return found;
}

/**
 * Resolve natural Vietnamese follow-up references to recently shown listings
 * (e.g. "khách sạn đầu tiên có ban công không?", "so sánh 2 khách sạn vừa tìm",
 * "đánh giá khách sạn số 2", "chọn khách sạn đầu tiên").
 */
export function resolveShownReference(
  message: string,
  recentShown: ShownListingMemory[] | undefined,
  focusedId?: string,
): ShownReferenceResolution {
  if (!recentShown?.length) return { kind: 'NONE' };
  const s = normalizeCatalogTypos(normalizeVietnamese(message).normalized);

  // Never hijack full itinerary/cost/new-city search requests
  if (
    /\b(?:lap|len|tao|sua|dieu chinh|chinh|luu)\s+(?:lich trinh|ke hoach|chuyen di|trip|ngay)\b/.test(s) ||
    /\b(?:chi phi chuyen|ngan sach ca nhom|\d+\s*ngay\s*\d*\s*dem|\d+\s*nguoi lon)\b/.test(s) ||
    /\b(?:hay nho|ghi nho|luu so thich)\b/.test(s)
  ) {
    return { kind: 'NONE' };
  }

  const indices = extractOrdinalIndices(s, recentShown.length);
  const hasPronounRef =
    /\b(?:khach san|nha hang|cho|noi|cai|lua chon|muc)\s+(?:do|nay|ay|vua roi|tren|kia)\b/.test(s) ||
    /\b(?:trong\s+(?:so|may)\s+(?:do|nay|cho do|khach san do)|vua\s+(?:tim|hien thi|goi y))\b/.test(s);

  // 1. Comparison over recently shown options
  const wantsCompare =
    /\b(?:so sanh|doi chieu)\b/.test(s) ||
    (recentShown.length >= 2 && /\b(?:nen chon (?:cai|cho|khach san) nao|khach san nao tot hon|cai nao tot hon|cho nao tot hon|tai sao (?:lai )?(?:dua ra|goi y|chon)|vi sao (?:lai )?(?:dua ra|goi y|chon))\b/.test(s)) ||
    (recentShown.length >= 2 &&
      (hasPronounRef || !/\b(?:tim|kiem|o dau|tinh nao)\b/.test(s)) &&
      /\b(?:cho nao|cai nao|khach san nao)\s+(?:re hon|tot hon|danh gia cao hon|hop hon|dang chon hon)\b/.test(s));
  if (wantsCompare) {
    if (indices.length >= 2) {
      return { kind: 'COMPARE', ids: indices.slice(0, 4).map((i) => recentShown[i].id) };
    }
    const primaryCategory = recentShown[0].category;
    const sameCat = recentShown.filter((p) => p.category === primaryCategory);
    if (sameCat.length >= 2) {
      const countMatch = s.match(/\b(?:so sanh|giua)\s+(hai|ba|bon|tu|nam|[2-5])\b/);
      const limit = countMatch ? ({ hai: 2, ba: 3, bon: 4, tu: 4, nam: 5 } as Record<string, number>)[countMatch[1]] || Number(countMatch[1]) : 5;
      return { kind: 'COMPARE', ids: sameCat.slice(0, Math.min(limit, 5)).map((p) => p.id) };
    }
  }

  // Determine single target listing (by explicit ordinal, focused item, or single recent item)
  let target: ShownListingMemory | undefined;
  if (indices.length === 1) {
    target = recentShown[indices[0]];
  } else if (hasPronounRef) {
    target = (focusedId ? recentShown.find((p) => p.id === focusedId) : undefined) || (recentShown.length === 1 ? recentShown[0] : undefined);
  }
  if (!target) return { kind: 'NONE' };

  // 2. Selecting/pinning the referenced listing in session
  if (/\b(?:chon|lay|chot|ghim|dung)\s+(?:cai|cho|khach san|nha hang|lua chon|phuong an|muc|so)/.test(s) && !/\bchon\s+cai\s+nao\b/.test(s)) {
    return { kind: 'SELECT', target };
  }

  // 3. Asking about reviews of the referenced listing
  if (/\b(?:danh gia|review|binh luan|nhan xet|khen|che)\b/.test(s)) {
    return { kind: 'REVIEWS', target };
  }

  // 4. Asking details / room types / price / amenities / address of the referenced listing
  if (
    /\b(?:chi tiet|gia|bao nhieu|hang phong|loai phong|phong nao|view|ban cong|an sang|bua sang|ho boi|be boi|bon tam|tien ich|tien nghi|dia chi|o dau|co gi|the nao|sao)\b/.test(s) ||
    indices.length === 1
  ) {
    return { kind: 'DETAILS', target };
  }

  return { kind: 'NONE' };
}

/** Build a rich, verified Vietnamese answer about a specific listing's Partner rooms, amenities, price, and address. */
export function renderReferencedListingDetails(listing: any, message: string): string {
  const s = normalizeCatalogTypos(normalizeVietnamese(message).normalized);
  const parts: string[] = [];
  const hotel = listing.category === 'hotel';
  const priceText =
    typeof listing.priceFrom === 'number'
      ? hotel
        ? `${listing.priceFrom.toLocaleString('vi-VN')} đ/đêm (giá tham khảo, còn phòng hay không tùy ngày)`
        : listing.category === 'restaurant'
          ? `khoảng ${listing.priceFrom.toLocaleString('vi-VN')} đ/người (giá tham khảo)`
          : `${listing.priceFrom.toLocaleString('vi-VN')} đ/khách (giá tham khảo)`
      : 'chưa có giá tham khảo';

  parts.push(`Thông tin chi tiết về ${listing.name}${listing.city ? ` (${listing.city})` : ''}:`);
  if (listing.address) parts.push(`• Địa chỉ: ${listing.address}.`);
  parts.push(`• Giá: ${priceText}.`);
  if (listing.reviewCount > 0 && listing.rating !== null) {
    parts.push(`• Đánh giá ghi nhận: ${listing.rating}/5 từ ${listing.reviewCount} đánh giá.`);
  }

  if (Array.isArray(listing.hotelRooms) && listing.hotelRooms.length > 0) {
    const roomLines = listing.hotelRooms.slice(0, 4).map((rm: any) => {
      const viewText = ROOM_VIEW_LABELS_VI[rm.view as SearchableRoomView] || rm.viewLabel || 'chưa rõ hướng nhìn';
      const hasBreakfast = rm.mealPlan === 'BREAKFAST_INCLUDED' || rm.mealPlans?.includes('BREAKFAST_INCLUDED');
      const roomOnly = rm.mealPlan === 'ROOM_ONLY' || rm.mealPlans?.includes('ROOM_ONLY');
      const meal = hasBreakfast ? 'có gói kèm bữa sáng' : roomOnly ? 'gói chỉ phòng' : 'chưa rõ bữa ăn';
      const rate = typeof rm.minRateVnd === 'number' ? `gói từ ${rm.minRateVnd.toLocaleString('vi-VN')} VND` : 'chưa rõ giá gói';
      return `  - ${rm.name}: ${viewText}${rm.areaM2 ? `, ${rm.areaM2} m²` : ''}, tối đa ${rm.maxAdults} người lớn${rm.maxChildren ? ` + ${rm.maxChildren} trẻ em` : ''}${rm.balcony ? ', có ban công' : ''}, ${meal} (${rate})`;
    });
    parts.push(`• Hạng phòng đối tác đang mở:\n${roomLines.join('\n')}`);
  } else if (Array.isArray(listing.amenities) && listing.amenities.length > 0) {
    // Gộp tiện ích trùng nghĩa ("Wi-Fi" và "Wi-Fi miễn phí").
    const uniq = listing.amenities.filter((a: string, i: number, all: string[]) => !all.some((b, j) => j !== i && b.length > a.length && normalizeVietnamese(b).normalized.startsWith(normalizeVietnamese(a).normalized)));
    parts.push(`• Tiện ích: ${uniq.join(', ')}.`);
  }

  // Answer specific yes/no amenity questions directly and truthfully
  const allAmenitiesNorm = normalizeVietnamese(
    [...(listing.amenities || []), ...((listing.hotelRooms || []).map((r: any) => `${r.view || ''} ${r.viewLabel || ''} ${r.balcony ? 'ban công' : ''} ${r.mealPlan || ''} ${(r.mealPlans || []).join(' ')}`))].join(' '),
  ).normalized;
  if (/\b(?:an sang|bua sang)\b/.test(s)) {
    const has = /\b(?:an sang|bua sang|breakfast_included)\b/.test(allAmenitiesNorm);
    parts.push(has ? '→ Có ghi nhận bữa sáng trong dữ liệu gói phòng/tiện ích.' : '→ Hiện chưa ghi nhận gói kèm bữa sáng trong dữ liệu; bạn nên xác nhận thêm với cơ sở.');
  }
  if (/\bban cong\b/.test(s)) {
    const has = /\bban cong\b/.test(allAmenitiesNorm);
    parts.push(has ? '→ Có hạng phòng được Đối tác gắn ban công.' : '→ Hiện chưa ghi nhận thông tin ban công cho lựa chọn này.');
  }
  if (/\b(?:ho boi|be boi)\b/.test(s)) {
    const has = /\b(?:ho boi|be boi)\b/.test(allAmenitiesNorm);
    parts.push(has ? '→ Có ghi nhận tiện ích hồ bơi.' : '→ Hiện chưa ghi nhận hồ bơi trong danh sách tiện ích.');
  }

  if (listing.reviewSummary) {
    parts.push(`• Tóm tắt nhận xét: ${listing.reviewSummary}`);
  }
  return parts.join('\n');
}

/** Detect incremental filter refinements on top of the last completed search (e.g. "dưới 1.1 triệu thôi", "thêm có ăn sáng"). */
export function resolveIncrementalFilterRefinement(
  message: string,
  lastCompleted: CatalogSearchIntent | undefined,
): CatalogSearchIntent | undefined {
  if (!lastCompleted?.category || !lastCompleted.locationId) return undefined;
  const s = normalizeCatalogTypos(normalizeVietnamese(message).normalized);
  if (
    /\b(?:lap|len|tao|sua|chinh|luu)\s+(?:lich trinh|ke hoach|chuyen di|trip|ngay)\b/.test(s) ||
    /\b(?:so sanh|doi chieu|xem chi tiet|chon|lay|chot|danh gia cua|review cua|ban dang nho)\b/.test(s) ||
    s.length > 140
  ) {
    return undefined;
  }

  let changed = false;
  const next: CatalogSearchIntent = {
    ...lastCompleted,
    ...(lastCompleted.amenities ? { amenities: [...lastCompleted.amenities] } : {}),
  };

  if (/\b(?:khong can|bo)\s+(?:view|huong|gan bien)\b/.test(s)) {
    if (next.roomView || next.nearBeach) {
      delete next.roomView;
      delete next.nearBeach;
      changed = true;
    }
  } else {
    const { roomView, nearBeach } = extractRoomView(s);
    if (roomView && roomView !== next.roomView) {
      next.roomView = roomView;
      changed = true;
    } else if (nearBeach && !next.nearBeach) {
      next.nearBeach = true;
      changed = true;
    }
  }

  const ceiling = listingPriceCeiling(message);
  if (ceiling !== undefined && ceiling !== next.maxPriceFrom) {
    next.maxPriceFrom = ceiling;
    changed = true;
  }

  const rating = reviewRatingFloor(message);
  if (rating === 4 && next.minRating !== 4 && !/\b(?:cua|khach san\s+(?:so|thu|dau|nay|do))\b/.test(s)) {
    next.minRating = 4;
    changed = true;
  }
  const starMatch = s.match(/\b(?:khach san\s*)?([1-5])\s*sao\s*(?:thoi|nhe|nha|duoc khong)?\b/);
  if (starMatch && !/\b(?:danh gia|review|binh luan)\b/.test(s) && next.hotelStarRating !== Number(starMatch[1])) {
    next.hotelStarRating = Number(starMatch[1]);
    changed = true;
  }

  const addChecks: Array<[RegExp, string]> = [
    [/\b(?:co|them|can)\s+(?:ho boi|be boi)\b/, 'Hồ bơi'],
    [/\b(?:co|them|can)\s+ban cong\b/, 'Ban công'],
    [/\b(?:co|them|can)\s+(?:an sang|bua sang)\b/, 'Bữa sáng'],
    [/\b(?:co|them|can)\s+bon tam\b/, 'Bồn tắm'],
  ];
  for (const [rx, label] of addChecks) {
    if (rx.test(s)) {
      const list = next.amenities ? [...next.amenities] : [];
      if (!list.includes(label)) {
        list.push(label);
        next.amenities = list;
        changed = true;
      }
    }
  }

  return changed ? next : undefined;
}

/** Soft-rank and annotate search results using the customer's saved durable preferences without altering catalog fields. */
export function applySavedPreferenceHints(
  items: any[],
  savedPreferences: Array<{ type: string; value: string; label?: string }>,
): { items: any[]; matchedLabels: string[] } {
  if (!items.length || !savedPreferences.length) return { items, matchedLabels: [] };
  const matchedSet = new Set<string>();
  const scored = items.map((item, idx) => {
    let bonus = 0;
    const matchedForThis: string[] = [];
    const blob = normalizeVietnamese(
      [item.name, item.summary, ...(item.amenities || []), ...(item.reasons || []), item.reviewSummary || ''].join(' '),
    ).normalized;
    for (const pref of savedPreferences) {
      if (pref.type === 'quality' && pref.value === 'quiet' && /\b(?:yen tinh|retreat|garden|valley|lake|cloud)\b/.test(blob)) {
        bonus += 2;
        matchedForThis.push(pref.label || 'Khách sạn yên tĩnh');
      } else if (pref.type === 'quality' && pref.value === 'clean' && /\b(?:sach|ve sinh)\b/.test(blob)) {
        bonus += 1;
        matchedForThis.push(pref.label || 'Ưu tiên vệ sinh');
      } else if (pref.type === 'quality' && pref.value === 'value' && typeof item.priceFrom === 'number' && item.priceFrom <= 900000) {
        bonus += 2;
        matchedForThis.push(pref.label || 'Giá hợp lý');
      } else if (pref.type === 'interest' && pref.value === 'relax' && /\b(?:view bien|ho boi|resort|villa|ocean|bay|retreat)\b/.test(blob)) {
        bonus += 2;
        matchedForThis.push(pref.label || 'Nghỉ dưỡng');
      } else if (pref.type === 'interest' && pref.value === 'nature' && /\b(?:view nui|view ho|view san vuon|doi thong|cloud|pine|sapa)\b/.test(blob)) {
        bonus += 2;
        matchedForThis.push(pref.label || 'Khám phá thiên nhiên');
      } else if (pref.type === 'interest' && pref.value === 'culture' && /\b(?:heritage|pho co|di san|boutique|hoi an|ha noi|hue)\b/.test(blob)) {
        bonus += 2;
        matchedForThis.push(pref.label || 'Văn hóa');
      } else if (pref.type === 'interest' && pref.value === 'food' && (item.category === 'restaurant' || /\b(?:bua sang|dac san|hai san)\b/.test(blob))) {
        bonus += 1;
        matchedForThis.push(pref.label || 'Ẩm thực địa phương');
      }
    }
    for (const lbl of matchedForThis) matchedSet.add(lbl);
    const extraReason = matchedForThis.length ? `Khớp sở thích AI ghi nhớ: ${[...new Set(matchedForThis)].join(', ')}` : undefined;
    return {
      idx,
      bonus,
      item: extraReason ? { ...item, reasons: [...(item.reasons || []), extraReason] } : item,
    };
  });

  // Preserve primary Partner room-view tier when a hard roomView reason is present; otherwise boost soft matches
  scored.sort((a, b) => {
    const aPartner = (a.item.reasons || []).some((r: string) => r.startsWith('Hạng phòng đối tác:')) ? 1 : 0;
    const bPartner = (b.item.reasons || []).some((r: string) => r.startsWith('Hạng phòng đối tác:')) ? 1 : 0;
    if (aPartner !== bPartner) return bPartner - aPartner;
    if (b.bonus !== a.bonus) return b.bonus - a.bonus;
    return a.idx - b.idx;
  });

  return {
    items: scored.map((x) => x.item),
    matchedLabels: [...matchedSet],
  };
}
