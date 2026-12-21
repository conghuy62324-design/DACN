import { QueryTypes } from 'sequelize';
import { sequelize } from '../config/database.js';
import { TourPlannerService, type GeneratedItinerary, type ItineraryActivity } from '../services/tourPlannerService.js';
import { GeoService } from '../services/geoService.js';
import { normalizeVietnamese, moneyMentions, travelLocations } from '../agent/vietnameseNormalizer.js';
import { vietnamToday } from '../agent/vietnameseConversation.js';
import { resolveLocation } from '../geography/vietnam.js';
import type { TravelPreference } from '../utils/travelPreferences.js';

const fold = (v: string) =>
  normalizeVietnamese(v || '').normalized.replace(/[^a-z0-9\s]+/g, ' ').replace(/\s+/g, ' ').trim();

const addDays = (iso: string, n: number) =>
  new Date(Date.parse(iso + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);

const ITINERARY_INTENT_RE =
  /\b(?:lich trinh|ke hoach|tour tu tuc|tao chuyen di|lap chuyen di|len chuyen di|di choi \d+\s*ngay|du lich \d+\s*ngay|di [a-z\s]{2,20} \d+\s*ngay|itinerary|trip plan)\b/i;

const SLOT_MAP: Record<ItineraryActivity['timeSlot'], 'sang' | 'trua' | 'chieu' | 'toi' | 'dem'> = {
  morning: 'sang',
  lunch: 'trua',
  afternoon: 'chieu',
  dinner: 'toi',
  evening: 'dem',
};

const CAT_MAP: Record<ItineraryActivity['category'], 'choi' | 'an' | 'nghi'> = {
  sightseeing: 'choi',
  leisure: 'choi',
  food: 'an',
  hotel: 'nghi',
};

function parseDays(norm: string): number {
  const m = norm.match(/\b(\d+)\s*(?:ngay|day|days|n\d*d)\b/);
  if (m) return Math.max(1, Math.min(7, Number(m[1])));
  return 2;
}

function parsePeople(norm: string, fallbackPartySize?: number): number {
  const m = norm.match(/\b(\d+)\s*(?:nguoi|khach|ban|adult|people|pax)\b/);
  if (m) return Math.max(1, Math.min(20, Number(m[1])));
  if (fallbackPartySize && fallbackPartySize >= 1) return Math.min(20, fallbackPartySize);
  return 2;
}

function parsePreferences(norm: string): TravelPreference[] {
  const prefs: TravelPreference[] = [];
  if (/\b(?:bien|hai san|tam bien|dao|resort)\b/.test(norm)) prefs.push('bien');
  if (/\b(?:an|am thuc|quan ngon|dac san|mon ngon|food)\b/.test(norm)) prefs.push('am-thuc');
  if (/\b(?:nghi duong|thu gian|spa|nhe nhang)\b/.test(norm)) prefs.push('nghi-duong');
  if (/\b(?:van hoa|lich su|bao tang|pho co|chua)\b/.test(norm)) prefs.push('van-hoa');
  if (/\b(?:nui|thien nhien|san may|thac|vuon)\b/.test(norm)) prefs.push('thien-nhien');
  return prefs.length ? prefs : ['van-hoa', 'am-thuc'];
}

const FAR_FLIGHT_PAIRS = new Set([
  'hà nội', 'hải phòng', 'quảng ninh', 'hạ long', 'sa pa', 'lào cai', 'điện biên', 'sơn la', 'cao bằng', 'tuyên quang', 'lạng sơn', 'lai châu',
]);
const SOUTH_CITIES = new Set([
  'thành phố hồ chí minh', 'hồ chí minh', 'tp.hcm', 'vũng tàu', 'phú quốc', 'cần thơ', 'cà mau', 'an giang', 'đồng tháp', 'vĩnh long', 'tây ninh', 'đồng nai', 'đà lạt', 'nha trang', 'khánh hòa', 'lâm đồng',
]);

function parseTransport(norm: string, departureCity: string, destinationCity: string): 'car' | 'motorbike' | 'flight' {
  if (/\b(?:may bay|bay|flight|hang khong)\b/.test(norm)) return 'flight';
  if (/\b(?:xe may|phuot|motorbike)\b/.test(norm)) return 'motorbike';
  if (/\b(?:o to|xe hoi|xe khach|car)\b/.test(norm)) return 'car';
  const dep = departureCity.toLowerCase();
  const dest = destinationCity.toLowerCase();
  if ((FAR_FLIGHT_PAIRS.has(dep) && SOUTH_CITIES.has(dest)) || (SOUTH_CITIES.has(dep) && FAR_FLIGHT_PAIRS.has(dest)) || dest.includes('phú quốc')) {
    return 'flight';
  }
  return 'car';
}

function parseDepartureAndDestination(norm: string): { departureCity: string; destinationCity: string } {
  const fromMatch = norm.match(/\b(?:tu|xuat phat tu|di tu)\s+([a-z0-9\s]{2,25}?)\s+(?:di|den|toi|ra|vao)\b/);
  let departureCity = '';
  if (fromMatch) {
    const depLocs = travelLocations(fromMatch[1], 'destination');
    if (depLocs[0]?.geo.catalogName) departureCity = depLocs[0].geo.catalogName;
  }
  const allLocs = travelLocations(norm, 'destination');
  const destLoc = allLocs.find((l) => l.geo.catalogName !== departureCity) || allLocs[0];
  const destinationCity = destLoc?.geo.catalogName || resolveLocation('da-nang')?.catalogName || 'Đà Nẵng';
  if (!departureCity) {
    departureCity = destinationCity.toLowerCase().includes('hồ chí minh') ? 'Hà Nội' : 'TP.HCM';
  }
  return { departureCity, destinationCity };
}

function toTripPlan(itinerary: GeneratedItinerary) {
  let lodgingTotal = 0;
  let foodTotal = 0;
  let sightTotal = 0;
  const isFlight = itinerary.transportation === 'flight';
  const xeLabel = isFlight ? 'ô tô / taxi' : itinerary.transportation === 'motorbike' ? 'xe máy' : 'ô tô';
  const hotel = itinerary.hotelSuggestion || null;

  const ngay = itinerary.days.map((d, dayIdx) => {
    lodgingTotal += d.lodgingEstimatedCostVND || 0;
    const isFirstDay = dayIdx === 0;
    const isLastDay = dayIdx === itinerary.days.length - 1;

    const muc: Array<{
      buoi: 'sang' | 'trua' | 'chieu' | 'toi' | 'dem';
      loai: 'choi' | 'an' | 'nghi';
      gio: string | null;
      ten: string;
      thoi_luong: string | null;
      tien: number;
      uoc: boolean;
      xe?: string | null;
      km: number | null;
      phut: number | null;
      lat: number | null;
      lon: number | null;
      ghi_chu: string | null;
    }> = [];

    for (const a of d.activities) {
      if (a.category === 'food') foodTotal += a.estimatedCostVND || 0;
      else if (a.category === 'hotel') lodgingTotal += a.estimatedCostVND || 0;
      else sightTotal += a.estimatedCostVND || 0;

      muc.push({
        buoi: SLOT_MAP[a.timeSlot] || 'sang',
        loai: CAT_MAP[a.category] || 'choi',
        gio: a.expectedStart || null,
        ten: a.title,
        thoi_luong: a.durationMinutes ? `${a.durationMinutes} phút` : null,
        tien: Math.round(a.estimatedCostVND || 0),
        uoc: true,
        xe: xeLabel,
        km: typeof a.aerialDistanceToNextKm === 'number' ? Number(a.aerialDistanceToNextKm.toFixed(1)) : null,
        phut: typeof a.estimatedTransitMinutes === 'number' ? Math.round(a.estimatedTransitMinutes) : null,
        lat: a.latitude ?? null,
        lon: a.longitude ?? null,
        ghi_chu: a.recommendationReason || a.description || null,
      });
    }

    // Chỉ bổ sung nếu TourPlannerService chưa chèn mốc đi xe/bay đến, nhận phòng, trả phòng, hoặc về lại
    const hasArrivalTransit = muc.some((m) => /khởi hành|đi xe từ|đi ô tô|đi xe máy|bay từ|di chuyển đến/i.test(m.ten));
    if (isFirstDay && !hasArrivalTransit) {
      const firstGeo = muc.find((m) => m.lat != null && m.lon != null);
      const interTravel = GeoService.estimateInterProvinceTravel(itinerary.departureCity, itinerary.destinationCity, itinerary.transportation);
      muc.unshift({
        buoi: 'sang',
        loai: 'choi',
        gio: '06:30',
        ten: isFlight
          ? `Bay từ ${itinerary.departureCity} đến ${itinerary.destinationCity} (tổng ~${interTravel.displayDuration})`
          : `Đi ${xeLabel} từ ${itinerary.departureCity} đến ${itinerary.destinationCity} (~${interTravel.roadDistanceKm.toLocaleString('vi-VN')} km · ~${interTravel.displayDuration})`,
        thoi_luong: interTravel.displayDuration,
        tien: 0,
        uoc: true,
        xe: xeLabel,
        km: null,
        phut: interTravel.totalMinutes,
        lat: hotel?.latitude ?? firstGeo?.lat ?? null,
        lon: hotel?.longitude ?? firstGeo?.lon ?? null,
        ghi_chu: `Khởi hành từ ${itinerary.departureCity} tới ${itinerary.destinationCity} (${interTravel.displayDuration}).`,
      });
    }

    const hasCheckIn = muc.some((m) => /nhận phòng|check-in/i.test(m.ten));
    if (isFirstDay && hotel && itinerary.daysCount >= 2 && !hasCheckIn) {
      const lunchIdx = muc.findIndex((m) => m.buoi === 'trua' || /ăn trưa/i.test(m.ten));
      const checkInItem = {
        buoi: 'chieu' as const,
        loai: 'nghi' as const,
        gio: '13:30',
        ten: `Di chuyển tới khách sạn & Nhận phòng (Check-in) – ${hotel.name}`,
        thoi_luong: '45 phút',
        tien: 0,
        uoc: true,
        xe: xeLabel,
        km: null,
        phut: null,
        lat: hotel.latitude ?? null,
        lon: hotel.longitude ?? null,
        ghi_chu: `Làm thủ tục nhận phòng, cất hành lý & nghỉ trưa tại ${hotel.address || hotel.name} (tiền phòng đã tính trong mục Lưu trú).`,
      };
      if (lunchIdx >= 0) muc.splice(lunchIdx + 1, 0, checkInItem);
      else muc.push(checkInItem);
    }

    const hasCheckOut = muc.some((m) => /trả phòng|check-out/i.test(m.ten));
    if (isLastDay && hotel && itinerary.daysCount >= 2 && !hasCheckOut) {
      const lunchIdx = muc.findIndex((m) => m.buoi === 'trua' || /ăn trưa/i.test(m.ten));
      const checkOutItem = {
        buoi: 'sang' as const,
        loai: 'nghi' as const,
        gio: '11:15',
        ten: `Về khách sạn & Trả phòng (Check-out) – ${hotel.name}`,
        thoi_luong: '30 phút',
        tien: 0,
        uoc: true,
        xe: xeLabel,
        km: null,
        phut: null,
        lat: hotel.latitude ?? null,
        lon: hotel.longitude ?? null,
        ghi_chu: `Thu dọn hành lý và làm thủ tục trả phòng trước 12:00 tại ${hotel.address || hotel.name}.`,
      };
      if (lunchIdx >= 0) muc.splice(lunchIdx, 0, checkOutItem);
      else muc.push(checkOutItem);
    }

    const hasReturnTransit = muc.some((m) => /trở về|về lại|lên xe về|lên ô tô|lên xe máy|bay về|ra sân bay/i.test(m.ten));
    if (isLastDay && !hasReturnTransit) {
      const lastGeo = [...muc].reverse().find((m) => m.lat != null && m.lon != null);
      const interTravel = GeoService.estimateInterProvinceTravel(itinerary.departureCity, itinerary.destinationCity, itinerary.transportation);
      muc.push({
        buoi: 'toi',
        loai: 'choi',
        gio: '20:30',
        ten: isFlight
          ? `Ra sân bay & bay về lại ${itinerary.departureCity} (tổng ~${interTravel.displayDuration})`
          : `Lên ${xeLabel} di chuyển trở về ${itinerary.departureCity} (~${interTravel.roadDistanceKm.toLocaleString('vi-VN')} km · ~${interTravel.displayDuration})`,
        thoi_luong: interTravel.displayDuration,
        tien: 0,
        uoc: true,
        xe: xeLabel,
        km: null,
        phut: interTravel.totalMinutes,
        lat: hotel?.latitude ?? lastGeo?.lat ?? null,
        lon: hotel?.longitude ?? lastGeo?.lon ?? null,
        ghi_chu: `Kiểm tra hành lý, kết thúc chuyến đi ${itinerary.destinationCity} và trở về ${itinerary.departureCity} (~${interTravel.displayDuration}).`,
      });
    }

    // Tính chính xác quãng đường (km) và thời gian đi xe (phút) cho từng chặng giữa 2 điểm liên tiếp
    for (let i = 1; i < muc.length; i++) {
      const prev = muc[i - 1];
      const cur = muc[i];
      if (prev.lat != null && prev.lon != null && cur.lat != null && cur.lon != null) {
        const dist = GeoService.calculateHaversineDistance(
          { latitude: prev.lat, longitude: prev.lon },
          { latitude: cur.lat, longitude: cur.lon }
        );
        cur.km = Number(Math.max(0.3, dist).toFixed(1));
        cur.phut = Math.max(5, GeoService.estimateTravelTimeMinutes(dist, itinerary.transportation));
        cur.xe = xeLabel;
      }
    }

    return { ngay: d.date, so: d.dayNumber, muc };
  });

  const chi_phi = [
    ...(lodgingTotal > 0 ? [{ muc: 'Lưu trú (ước tính)', tien: Math.round(lodgingTotal), uoc: true }] : []),
    ...(foodTotal > 0 ? [{ muc: 'Ăn uống (ước tính)', tien: Math.round(foodTotal), uoc: true }] : []),
    ...(sightTotal > 0 ? [{ muc: 'Tham quan & vui chơi', tien: Math.round(sightTotal), uoc: true }] : []),
  ];

  const canh_bao = [...(itinerary.costAssumptions || []).slice(0, 2)];
  if (itinerary.overBudgetVND && itinerary.overBudgetVND > 0) {
    canh_bao.unshift(
      `Chi phí ước tính đang cao hơn ngân sách khoảng ${Math.round(itinerary.overBudgetVND).toLocaleString('vi-VN')}đ.`
    );
  }

  return {
    thanh_pho: itinerary.destinationCity,
    tu: itinerary.startDate,
    so_ngay: itinerary.daysCount,
    so_nguoi: itinerary.adults + itinerary.children,
    khach_san: itinerary.hotelSuggestion
      ? {
          id: itinerary.hotelSuggestion.id,
          ten: itinerary.hotelSuggestion.name,
          dia_chi: itinerary.hotelSuggestion.address || null,
          gia_tu: itinerary.hotelSuggestion.priceFrom || null,
          diem: itinerary.hotelSuggestion.rating || null,
          ly_do: (itinerary.hotelSuggestion as any).convenienceNote || null,
          phong: null,
        }
      : null,
    ngay,
    chi_phi,
    tong: Math.round(itinerary.totalEstimatedCostVND),
    ngan_sach: Math.round(itinerary.totalBudgetUserVND),
    canh_bao,
    goi_y: ['Xem bản đồ từng ngày bên dưới', 'Bấm "Lưu vào Chuyến đi của tôi" để quản lý & chỉnh sửa trong Chuyến đi của tôi'],
    planner_itinerary: itinerary,
  };
}

export async function tryBuildAiTripPlan(params: {
  question: string;
  userId?: string | null;
  partySize?: number;
  notes?: string;
}): Promise<{ answer: string; lich_trinh: ReturnType<typeof toTripPlan>; goi_y: string[] } | null> {
  const norm = fold(params.question);
  if (!ITINERARY_INTENT_RE.test(norm)) return null;

  let savedPrefs: TravelPreference[] = [];
  let savedPace: 'relaxed' | 'balanced' | 'packed' = 'balanced';
  let savedTransport: 'car' | 'motorbike' | null = null;
  if (params.userId) {
    const prefRows = await sequelize
      .query<{ type: string; value: unknown }>(
        `SELECT type, value FROM customer_travel_preferences WHERE customer_id = $1 AND status = 'ACTIVE'`,
        { bind: [params.userId], type: QueryTypes.SELECT }
      )
      .catch(() => []);
    for (const row of prefRows) {
      const val = typeof row.value === 'string' ? row.value.replace(/^"|"$/g, '') : String(row.value || '').replace(/^"|"$/g, '');
      if (row.type === 'interest') {
        if (val === 'nature') savedPrefs.push('thien-nhien');
        else if (val === 'culture') savedPrefs.push('van-hoa');
        else if (val === 'food') savedPrefs.push('am-thuc');
        else if (val === 'relax') savedPrefs.push('nghi-duong');
      } else if (row.type === 'pace' && (val === 'relaxed' || val === 'balanced' || val === 'packed')) {
        savedPace = val;
      } else if (row.type === 'transportation' && (val === 'car' || val === 'motorbike')) {
        savedTransport = val;
      }
    }
  }

  const { departureCity, destinationCity: cityName } = parseDepartureAndDestination(norm);
  const days = parseDays(norm);
  const adults = parsePeople(norm, params.partySize);
  const explicitTransport = /\b(?:may bay|bay|flight|hang khong|xe may|phuot|motorbike|o to|xe hoi|xe khach|car)\b/.test(norm);
  const transportation = explicitTransport
    ? parseTransport(norm, departureCity, cityName)
    : (parseTransport(norm, departureCity, cityName) === 'flight' ? 'flight' : (savedTransport || parseTransport(norm, departureCity, cityName)));
  const money = moneyMentions(params.question);
  const totalBudget = money[0]?.amount && money[0].amount >= 500_000
    ? money[0].amount
    : days * adults * 1_500_000;

  const startDate = addDays(vietnamToday(Date.now()), 1);
  const endDate = addDays(startDate, days - 1);
  const explicitPrefs = parsePreferences(fold(`${params.question} ${params.notes || ''}`));
  const preferences: TravelPreference[] = [...new Set([...explicitPrefs, ...savedPrefs])];

  const itinerary = await TourPlannerService.generatePersonalizedItinerary({
    departureCity,
    destinationCity: cityName,
    startDate,
    endDate,
    adults,
    children: 0,
    totalBudget,
    transportation,
    preferences,
    pacing: savedPace,
    planningVersion: 'TIME_AWARE_V2',
  });

  const plan = toTripPlan(itinerary);
  const hotelExtra = (itinerary.hotelSuggestion as any)?.convenienceNote
    ? ` (${(itinerary.hotelSuggestion as any).convenienceNote})`
    : ' (đã tính giờ nhận/trả phòng)';
  const hotelNote = plan.khach_san?.ten ? `\n\n🏨 **Khách sạn AI đề xuất thuận tiện nhất cho lịch trình**: **${plan.khach_san.ten}**${hotelExtra}` : '';
  const interTravel = GeoService.estimateInterProvinceTravel(departureCity, cityName, transportation);
  const transitNote = interTravel.sameCity
    ? ''
    : transportation === 'flight'
      ? ` · Chặng bay ~${interTravel.airDistanceKm.toLocaleString('vi-VN')} km (tổng ~${interTravel.displayDuration} gồm trung chuyển)`
      : ` · Quãng đường bộ ~${interTravel.roadDistanceKm.toLocaleString('vi-VN')} km (~${interTravel.displayDuration})`;
  const answer =
    `Mình đã kết hợp bộ lập lịch trình **HuGo Planner** tạo xong lịch trình **${plan.thanh_pho} ${plan.so_ngay} ngày** cho **${plan.so_nguoi} người** ` +
    `(xuất phát từ **${departureCity}**, phương tiện **${transportation === 'flight' ? 'máy bay + xe đưa đón' : transportation === 'motorbike' ? 'xe máy' : 'ô tô'}**${transitNote}, từ ${plan.tu}, tổng ước tính khoảng **${plan.tong.toLocaleString('vi-VN')}đ**` +
    `${plan.ngan_sach ? ` / ngân sách ${plan.ngan_sach.toLocaleString('vi-VN')}đ` : ''}).${hotelNote}\n\n` +
    `Lịch trình đã tính đúng thời gian di chuyển liên tỉnh, giờ **nhận phòng (Check-in)** ngày đầu, **trả phòng (Check-out)** ngày cuối và đường đi thực tế trên bản đồ. Bạn có thể bấm **Bản đồ ngày** hoặc **Lưu vào Chuyến đi của tôi** bên dưới nhé!`;

  return {
    answer,
    lich_trinh: plan,
    goi_y: [
      `Gợi ý thêm quán ăn ngon ở ${plan.thanh_pho}`,
      `Khách sạn nào ở ${plan.thanh_pho} giá tốt?`,
      `Lập lịch trình ${plan.thanh_pho} ${Math.min(5, plan.so_ngay + 1)} ngày`,
    ],
  };
}
