import { moneyMentions, normalizeVietnamese, travelLocations } from './vietnameseNormalizer.js';
import type { RoomView } from '../hotels/contracts.js';

export type SearchableRoomView = Exclude<RoomView, 'NONE' | 'UNKNOWN'>;

export const ROOM_VIEW_LABELS_VI: Record<SearchableRoomView, string> = {
  SEA: 'view biển',
  LAKE: 'view hồ',
  MOUNTAIN: 'view núi',
  GARDEN: 'view sân vườn',
  CITY: 'view thành phố',
  POOL: 'view hồ bơi',
};

export type CatalogSearchIntent = {
  category?: 'hotel' | 'restaurant' | 'places';
  locationId?: string;
  roomView?: SearchableRoomView;
  nearBeach?: boolean;
  amenities?: string[];
  accommodationType?: string;
  maxPriceFrom?: number;
  minRating?: number;
  hotelStarRating?: number;
};

/** Normalize common Vietnamese Telex/VNI fast-typing typos without inventing facts. */
export function normalizeCatalogTypos(normalizedText: string): string {
  return normalizedText
    .replace(/\bkh(?:ach|ahc|ch)\s+(?:snaj|sanj|sna|sajn|san)\b/g, 'khach san')
    .replace(/\b(?:ksan|k\/s|ks)\b/g, 'khach san')
    .replace(/\bnha\s+(?:hnag|hag|hangj)\b/g, 'nha hang')
    .replace(/\b(?:tham\s+qan|diem\s+tham\s+qan)\b/g, 'diem tham quan')
    .replace(/\b(?:veiw|viwe)\b/g, 'view')
    .replace(/\bbein\b/g, 'bien');
}

/** A stated listing price ceiling is a hard catalog filter, never a trip budget. */
export function listingPriceCeiling(message: string): number | undefined {
  const normalized = normalizeCatalogTypos(normalizeVietnamese(message).normalized);
  const mentioned = moneyMentions(normalized).filter(m => {
    const preceding = normalized.slice(Math.max(0, m.start - 45), m.start);
    return /\b(?:duoi|toi da|khong qua|khong vuot)\b/.test(preceding) && !m.relative && m.amount >= 0 && m.amount <= 100000000;
  });
  if (mentioned.length === 1) return mentioned[0].amount;
  // "tầm 1tr/đêm", "khoảng 800k một đêm": giá quanh mức đó, cho dư 25%.
  const around = moneyMentions(normalized).filter(m => {
    const preceding = normalized.slice(Math.max(0, m.start - 20), m.start);
    const following = normalized.slice(m.end, m.end + 14);
    return /\b(?:tam|khoang|co|tam tam|budget)\s*$/.test(preceding) && /^\s*(?:\/\s*dem|mot dem|1 dem|moi dem|\/\s*phong|\/\s*ngay)/.test(following) && !m.relative && m.amount > 0 && m.amount <= 100000000;
  });
  return around.length === 1 ? Math.round(around[0].amount * 1.25) : undefined;
}

/** Review-specific requests exclude unrated listings; "rated well" means at least 4/5. */
export function reviewRatingFloor(message: string): number | undefined {
  const normalized = normalizeCatalogTypos(normalizeVietnamese(message).normalized);
  if (/\b(?:danh gia tot|review tot|danh gia cao)\b/.test(normalized)) return 4;
  // "được đánh giá trên 4 sao", "từ 4 sao trở lên" (sao do khách chấm, không phải hạng khách sạn)
  if (/\b(?:tren|tu|hon|it nhat|toi thieu)\s*4(?:[.,]\d)?\s*(?:sao|diem|\*)/.test(normalized) && /\b(?:danh gia|review|cham|khach cham|rating)\b/.test(normalized)) return 4;
  if (/\b(?:danh gia|review|binh luan|khen|che)\b/.test(normalized)) return 0.01;
  return undefined;
}

export function extractRoomView(normalized: string): { roomView?: SearchableRoomView; nearBeach?: boolean } {
  if (/\b(?:khong can|bo|khong muon|tranh)\s+(?:view|huong)\b/.test(normalized)) return {};
  const nearBeach = /\b(?:gan bien|sat bien|ven bien|bai bien|gan view bien)\b/.test(normalized);
  if (/\b(?:(?:view|huong|nhin(?:\s+ra)?)\s*(?:gan\s+)?bien|gan\s+view\s+bien|phong\s+huong\s+bien|view\s+vinh)\b/.test(normalized)) {
    return { roomView: 'SEA', ...(nearBeach ? { nearBeach: true } : {}) };
  }
  if (/\b(?:view|huong|nhin(?:\s+ra)?)\s+ho\s+boi\b/.test(normalized)) return { roomView: 'POOL' };
  if (/\b(?:view|huong|nhin(?:\s+ra)?)\s+ho\b/.test(normalized)) return { roomView: 'LAKE' };
  if (/\b(?:view|huong|nhin(?:\s+ra)?)\s+(?:nui|doi|rung\s+thong|doi\s+thong)\b/.test(normalized)) return { roomView: 'MOUNTAIN' };
  if (/\b(?:view|huong|nhin(?:\s+ra)?)\s+(?:san\s+vuon|vuon)\b/.test(normalized)) return { roomView: 'GARDEN' };
  if (/\b(?:view|huong|nhin(?:\s+ra)?)\s+(?:thanh\s+pho|pho)\b/.test(normalized)) return { roomView: 'CITY' };
  if (nearBeach) return { nearBeach: true };
  return {};
}

export function extractCatalogSearchIntent(message: string): {
  intent: CatalogSearchIntent;
  locations: string[];
  isPlanningOrMutation: boolean;
  isStandaloneLocationReply: boolean;
  isStandaloneCategoryReply: boolean;
} {
  const rawNorm = normalizeVietnamese(message).normalized;
  const s = normalizeCatalogTypos(rawNorm);
  // "đi Đà Nẵng 3 ngày 2 đêm, khách sạn gần biển có hồ bơi": số đêm chỉ là bối cảnh, khách đang hỏi khách sạn kèm tiêu chí.
  const hotelWithCriteria = /\b(?:khach san|ks|resort|homestay|villa|cho o|noi o)\b/.test(rawNorm) &&
    /\b(?:gan bien|sat bien|ho boi|be boi|view|ban cong|an sang|\/\s*dem|moi dem|mot dem)\b/.test(rawNorm) && !/\b(?:lich trinh|ke hoach|plan)\b/.test(rawNorm);
  const planningText = hotelWithCriteria ? normalizeCatalogTypos(rawNorm.replace(/\b\d+\s*(?:ngay|n)\s*\d*\s*(?:dem|d)?\b|\b\d+\s*dem\b/g, ' ')) : normalizeCatalogTypos(rawNorm);
  const isPlanningOrMutation = /\b(?:lap|len|tao|sua|dieu chinh|chinh|luu|cap nhat)\s+(?:lich trinh|ke hoach|chuyen di|trip|ngay)\b|\b(?:so sanh|doi chieu|xem chi tiet|chi tiet|booking|du tinh|dat phong|thanh toan|bo diem|hay nho|ghi nho|luu so thich|re hon|sach hon|yen tinh hon|gan khach san|thay nha hang|thay khach san|doi khach san|doi nha hang|giu khach san|giu phong|thong tin van hoa|van hoa|lich su|gio mo cua|quy dinh)\b|\b(?:thu|lua chon|phuong an)\s*(?:nhat|hai|ba|tu|nam|[1-5])\b|\b(?:khach san|nha hang|phong|cho|cai)\s+(?:nay|do|kia|vua chon|da chon|dau tien)\b|\b(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}\/\d{1,2}\/\d{4}|\d+\s*dem|\d+\s*nguoi lon)\b/.test(planningText);

  const hits = travelLocations(s).filter(x => x.role !== 'departureCity');
  const preferredDest = hits.filter(h => h.geo.kind === 'destination');
  const locations = [...new Set((preferredDest.length ? preferredDest : hits).map(x => x.geo.id))];

  const { roomView, nearBeach } = extractRoomView(s);
  let accommodationType: string | undefined;
  for (const [pat, kind] of [
    [/\bresort\b/, 'resort'],
    [/\bhomestay\b/, 'homestay'],
    [/\b(?:villa|biet thu)\b/, 'villa'],
    [/\b(?:can ho|apartment|condotel)\b/, 'apartment'],
    [/\b(?:nha khach|nha nghi|guesthouse)\b/, 'guesthouse'],
  ] as const) {
    if (pat.test(s)) { accommodationType = kind; break; }
  }

  const amenities: string[] = [];
  if (/\b(?:ho boi|be boi)\b/.test(s) && roomView !== 'POOL' && !/\bkhong can\s+(?:ho|be) boi\b/.test(s)) amenities.push('Hồ bơi');
  if (/\bban cong\b/.test(s) && !/\bkhong can\s+ban cong\b/.test(s)) amenities.push('Ban công');
  if (/\bbon tam\b/.test(s) && !/\bkhong can\s+bon tam\b/.test(s)) amenities.push('Bồn tắm');
  if (/\b(?:an sang|bua sang)\b/.test(s) && !/\bkhong can\s+(?:an|bua) sang\b/.test(s)) amenities.push('Bữa sáng');
  if (/\b(?:bai (?:do |dau )?xe)\b/.test(s) && !/\bkhong can\s+bai/.test(s)) amenities.push('Bãi đỗ xe');

  const wantsHotel = /\b(?:khach san|nha nghi|hotel|homestay|resort|villa|cho o|noi o|luu tru|phong)\b/.test(s) ||
    !!roomView || !!accommodationType || amenities.some(a => ['Ban công', 'Bồn tắm'].includes(a));
  const wantsRestaurant = /\b(?:nha hang|quan an|restaurant|cho an|an uong)\b/.test(s) && !/\b(?:gan khu an uong|chi phi an uong)\b/.test(s);
  const wantsPlaces = /\b(?:diem tham quan|dia diem tham quan|danh thang|cho choi|di choi dau)\b/.test(s);

  const activeCategories = [wantsHotel ? 'hotel' : null, wantsRestaurant ? 'restaurant' : null, wantsPlaces ? 'places' : null]
    .filter((c): c is 'hotel' | 'restaurant' | 'places' => !!c);
  const category = activeCategories.length === 1 ? activeCategories[0] : undefined;

  const maxPriceFrom = listingPriceCeiling(message);
  const minRating = category === 'hotel' || wantsHotel ? reviewRatingFloor(message) : undefined;
  const starMatch = s.match(/\b(?:khach san|hotel|resort|hang|tieu chuan)\s*(?:hang\s*)?([1-5])\s*sao\b|\b([1-5])\s*sao\s*(?:khach san|hotel|resort)\b/);
  const hotelStarRating = starMatch ? Number(starMatch[1] || starMatch[2]) : undefined;

  // Check if user message is a short follow-up location reply like "vũng tàu", "ở đà nẵng", "còn phú quốc thì sao"
  const strippedLoc = hits.reduce((acc, h) => acc.replace(s.slice(h.start, h.end), ' '), s)
    .replace(/\b(?:o|tai|con|vay|the|thi|sao|nhe|nha|a|di|tim|xem|cho|minh|toi|tinh|thanh pho|khu vuc)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const isStandaloneLocationReply = locations.length === 1 && strippedLoc.length === 0 && !isPlanningOrMutation;
  const isStandaloneCategoryReply = !!category && locations.length === 0 &&
    s.replace(/\b(?:khach san|nha nghi|hotel|homestay|resort|villa|nha hang|quan an|diem tham quan|tim|xem|chon|lay|minh|toi|muon|can|nhe|nha|a)\b/g, ' ').trim().length === 0;

  return {
    intent: {
      ...(category ? { category } : {}),
      ...(locations.length === 1 ? { locationId: locations[0] } : {}),
      ...(roomView ? { roomView } : {}),
      ...(nearBeach ? { nearBeach: true } : {}),
      ...(amenities.length ? { amenities } : {}),
      ...(accommodationType ? { accommodationType } : {}),
      ...(maxPriceFrom !== undefined ? { maxPriceFrom } : {}),
      ...(minRating !== undefined ? { minRating } : {}),
      ...(hotelStarRating !== undefined ? { hotelStarRating } : {}),
    },
    locations,
    isPlanningOrMutation,
    isStandaloneLocationReply,
    isStandaloneCategoryReply,
  };
}

export function resolveMultiTurnCatalogIntent(
  message: string,
  pending?: CatalogSearchIntent,
  lastCompleted?: CatalogSearchIntent,
): {
  action: 'NONE' | 'ASK_LOCATION' | 'EXECUTE';
  merged?: CatalogSearchIntent;
} {
  const parsed = extractCatalogSearchIntent(message);
  if (parsed.isPlanningOrMutation || parsed.locations.length > 1) return { action: 'NONE' };
  const cur = parsed.intent;
  const hasHotelConstraint = !!(cur.roomView || cur.nearBeach || cur.amenities?.length || cur.accommodationType || cur.maxPriceFrom !== undefined || cur.minRating !== undefined || cur.hotelStarRating !== undefined);

  // 1. Completing a pending search (e.g. Turn 2 asked "ở tỉnh/thành nào?" -> Turn 3 user replies "vũng tàu" or "khách snaj")
  if (pending) {
    if (cur.locationId && (!cur.category || cur.category === pending.category)) {
      const category = cur.category ?? pending.category;
      if (category) {
        return {
          action: 'EXECUTE',
          merged: {
            ...pending,
            ...cur,
            category,
            locationId: cur.locationId,
            amenities: cur.amenities?.length ? [...new Set([...(pending.amenities || []), ...cur.amenities])] : pending.amenities,
          },
        };
      }
    }
    if (cur.category && !cur.locationId && pending.locationId) {
      return {
        action: 'EXECUTE',
        merged: { ...pending, ...cur, category: cur.category, locationId: pending.locationId },
      };
    }
    if (cur.category && !cur.locationId && !pending.locationId) {
      return {
        action: 'ASK_LOCATION',
        merged: {
          ...pending,
          ...cur,
          category: cur.category,
          amenities: cur.amenities?.length ? [...new Set([...(pending.amenities || []), ...cur.amenities])] : pending.amenities,
        },
      };
    }
  }

  // 2. Switching location right after a constrained search (e.g. "còn Đà Nẵng thì sao?" / "vậy ở Phú Quốc")
  if (lastCompleted?.category && parsed.isStandaloneLocationReply && cur.locationId) {
    return {
      action: 'EXECUTE',
      merged: { ...lastCompleted, locationId: cur.locationId },
    };
  }
  if (lastCompleted?.category && lastCompleted.locationId && parsed.isStandaloneCategoryReply && cur.category === lastCompleted.category) {
    return {
      action: 'EXECUTE',
      merged: { ...lastCompleted, ...cur, locationId: lastCompleted.locationId },
    };
  }

  // 3. Current turn explicitly asks for a category WITH specific constraints (roomView / nearBeach / ceiling / rating / typo)
  if (cur.category && (hasHotelConstraint || parsed.isStandaloneCategoryReply || /\bkhach\s+(?:snaj|sanj|sna)\b|\b(?:ksan|ks)\b/.test(normalizeVietnamese(message).normalized))) {
    if (cur.locationId) return { action: 'EXECUTE', merged: cur };
    return { action: 'ASK_LOCATION', merged: cur };
  }

  // 4. Current turn asks for hotel/restaurant without location (e.g. "tôi muốn tìm khách sạn")
  if (
    cur.category &&
    !cur.locationId &&
    !pending &&
    !lastCompleted &&
    /\b(?:(?:tim|kiem|goi y|muon tim|can tim)\s+(?:cho\s+(?:minh|toi)\s+)?(?:mot\s+|vai\s+|cac\s+)?(?:khach san|nha nghi|hotel|homestay|resort|villa|cho o|noi o|nha hang|quan an|diem tham quan))\b/.test(
      normalizeCatalogTypos(normalizeVietnamese(message).normalized),
    )
  ) {
    return { action: 'ASK_LOCATION', merged: cur };
  }

  return { action: 'NONE' };
}
