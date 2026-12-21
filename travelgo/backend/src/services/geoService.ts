/**
 * GeoService - Hệ thống thông tin địa lý (GIS) cho HuGo Travel
 * Hỗ trợ tính khoảng cách Haversine, ước tính thời gian di chuyển
 * và nhóm cụm địa lý (Geographic Clustering) phục vụ sắp xếp lịch trình.
 */

import { geoFold, resolveLocation } from '../geography/vietnam.js';

export interface Coordinates {
  latitude: number;
  longitude: number;
}

export interface VietnamAirportInfo {
  code: string;
  name: string;
  latitude: number;
  longitude: number;
  roadKm: number;
  driveMinutes: number;
}

export interface InterProvinceTravelEstimate {
  sameCity: boolean;
  airDistanceKm: number;
  roadDistanceKm: number;
  totalMinutes: number;
  flightAirMinutes?: number;
  displayDuration: string;
  suggestFlightNote?: string;
}

const VIETNAM_CITY_COORDS: Record<string, Coordinates> = {
  'ha noi': { latitude: 21.0285, longitude: 105.8542 },
  'cao bang': { latitude: 22.6656, longitude: 106.2578 },
  'tuyen quang': { latitude: 21.8235, longitude: 105.2140 },
  'ha giang': { latitude: 22.8232, longitude: 104.9835 },
  'dien bien': { latitude: 21.3860, longitude: 103.0195 },
  'lai chau': { latitude: 22.3964, longitude: 103.4582 },
  'son la': { latitude: 21.3260, longitude: 103.9182 },
  'lao cai': { latitude: 22.4856, longitude: 103.9707 },
  'sa pa': { latitude: 22.3358, longitude: 103.8415 },
  'thai nguyen': { latitude: 21.5942, longitude: 105.8482 },
  'lang son': { latitude: 21.8536, longitude: 106.7615 },
  'quang ninh': { latitude: 20.9565, longitude: 107.0468 },
  'ha long': { latitude: 20.9565, longitude: 107.0468 },
  'bac ninh': { latitude: 21.1861, longitude: 106.0763 },
  'phu tho': { latitude: 21.3227, longitude: 105.4019 },
  'hai phong': { latitude: 20.8561, longitude: 106.6822 },
  'hung yen': { latitude: 20.6464, longitude: 106.0511 },
  'ninh binh': { latitude: 20.2506, longitude: 105.9745 },
  'thanh hoa': { latitude: 19.8067, longitude: 105.7852 },
  'nghe an': { latitude: 18.6796, longitude: 105.6813 },
  'ha tinh': { latitude: 18.3428, longitude: 105.9057 },
  'quang tri': { latitude: 16.8163, longitude: 107.1003 },
  'hue': { latitude: 16.4637, longitude: 107.5909 },
  'da nang': { latitude: 16.0544, longitude: 108.2022 },
  'hoi an': { latitude: 15.8772, longitude: 108.3268 },
  'quang ngai': { latitude: 15.1214, longitude: 108.8044 },
  'gia lai': { latitude: 13.9833, longitude: 108.0000 },
  'quy nhon': { latitude: 13.7765, longitude: 109.2202 },
  'khanh hoa': { latitude: 12.2388, longitude: 109.1967 },
  'nha trang': { latitude: 12.2388, longitude: 109.1967 },
  'dak lak': { latitude: 12.6667, longitude: 108.0500 },
  'lam dong': { latitude: 11.9404, longitude: 108.4583 },
  'da lat': { latitude: 11.9404, longitude: 108.4583 },
  'dong nai': { latitude: 10.9574, longitude: 106.8427 },
  'ho chi minh': { latitude: 10.7769, longitude: 106.7009 },
  'thanh pho ho chi minh': { latitude: 10.7769, longitude: 106.7009 },
  'vung tau': { latitude: 10.3460, longitude: 107.0843 },
  'tay ninh': { latitude: 11.3100, longitude: 106.0983 },
  'dong thap': { latitude: 10.4602, longitude: 105.6329 },
  'vinh long': { latitude: 10.2537, longitude: 105.9722 },
  'an giang': { latitude: 10.3864, longitude: 105.4352 },
  'phu quoc': { latitude: 10.2198, longitude: 103.9630 },
  'can tho': { latitude: 10.0452, longitude: 105.7469 },
  'ca mau': { latitude: 9.1769, longitude: 105.1524 },
};

function formatDurationVi(totalMinutes: number): string {
  const rounded = Math.max(15, Math.round(totalMinutes / 5) * 5);
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  if (h <= 0) return `${m} phút`;
  if (m === 0) return `${h} giờ`;
  return `${h} giờ ${m} phút`;
}

const VIETNAM_AIRPORTS: Record<string, { code: string; name: string; latitude: number; longitude: number; defaultRoadKm?: number; defaultDriveMin?: number }> = {
  HAN: { code: 'HAN', name: 'Sân bay Nội Bài', latitude: 21.2187, longitude: 105.8042, defaultRoadKm: 29, defaultDriveMin: 39 },
  SGN: { code: 'SGN', name: 'Sân bay Tân Sơn Nhất', latitude: 10.8185, longitude: 106.6588, defaultRoadKm: 8, defaultDriveMin: 25 },
  DAD: { code: 'DAD', name: 'Sân bay Quốc tế Đà Nẵng', latitude: 16.0554, longitude: 108.2022, defaultRoadKm: 4, defaultDriveMin: 15 },
  CXR: { code: 'CXR', name: 'Sân bay Cam Ranh', latitude: 11.9982, longitude: 109.2194, defaultRoadKm: 37, defaultDriveMin: 47 },
  DLI: { code: 'DLI', name: 'Sân bay Liên Khương', latitude: 11.7505, longitude: 108.3736, defaultRoadKm: 30, defaultDriveMin: 40 },
  PQC: { code: 'PQC', name: 'Sân bay Quốc tế Phú Quốc', latitude: 10.1698, longitude: 103.9931, defaultRoadKm: 11, defaultDriveMin: 20 },
  HUI: { code: 'HUI', name: 'Sân bay Phú Bài', latitude: 16.4015, longitude: 107.7026, defaultRoadKm: 16, defaultDriveMin: 25 },
  HPH: { code: 'HPH', name: 'Sân bay Cát Bi', latitude: 20.8194, longitude: 106.7248, defaultRoadKm: 8, defaultDriveMin: 20 },
  VDO: { code: 'VDO', name: 'Sân bay Vân Đồn', latitude: 21.1178, longitude: 107.4142, defaultRoadKm: 52, defaultDriveMin: 55 },
  VCA: { code: 'VCA', name: 'Sân bay Quốc tế Cần Thơ', latitude: 10.0851, longitude: 105.7119, defaultRoadKm: 10, defaultDriveMin: 20 },
  UIH: { code: 'UIH', name: 'Sân bay Phù Cát', latitude: 13.9550, longitude: 109.0422, defaultRoadKm: 32, defaultDriveMin: 45 },
  VII: { code: 'VII', name: 'Sân bay Quốc tế Vinh', latitude: 18.7376, longitude: 105.6708, defaultRoadKm: 8, defaultDriveMin: 18 },
  THD: { code: 'THD', name: 'Sân bay Thọ Xuân', latitude: 19.9017, longitude: 105.4678, defaultRoadKm: 45, defaultDriveMin: 55 },
  VDH: { code: 'VDH', name: 'Sân bay Đồng Hới', latitude: 17.5150, longitude: 106.5906, defaultRoadKm: 10, defaultDriveMin: 20 },
  VCL: { code: 'VCL', name: 'Sân bay Chu Lai', latitude: 15.4061, longitude: 108.7056, defaultRoadKm: 42, defaultDriveMin: 55 },
  BMV: { code: 'BMV', name: 'Sân bay Buôn Ma Thuột', latitude: 12.6683, longitude: 108.1203, defaultRoadKm: 10, defaultDriveMin: 20 },
  PXU: { code: 'PXU', name: 'Sân bay Pleiku', latitude: 14.0045, longitude: 108.0172, defaultRoadKm: 6, defaultDriveMin: 15 },
  DIN: { code: 'DIN', name: 'Sân bay Điện Biên Phủ', latitude: 21.3975, longitude: 103.0078, defaultRoadKm: 4, defaultDriveMin: 15 },
  CAH: { code: 'CAH', name: 'Sân bay Cà Mau', latitude: 9.1755, longitude: 105.1794, defaultRoadKm: 4, defaultDriveMin: 15 },
};

const CITY_AIRPORT_MAP: Record<string, { code: string; roadKm?: number; driveMinutes?: number }> = {
  'ha noi': { code: 'HAN', roadKm: 29, driveMinutes: 39 },
  'ho chi minh': { code: 'SGN', roadKm: 8, driveMinutes: 25 },
  'thanh pho ho chi minh': { code: 'SGN', roadKm: 8, driveMinutes: 25 },
  'da nang': { code: 'DAD', roadKm: 4, driveMinutes: 15 },
  'hoi an': { code: 'DAD', roadKm: 30, driveMinutes: 45 },
  'nha trang': { code: 'CXR', roadKm: 37, driveMinutes: 47 },
  'khanh hoa': { code: 'CXR', roadKm: 37, driveMinutes: 47 },
  'da lat': { code: 'DLI', roadKm: 30, driveMinutes: 40 },
  'lam dong': { code: 'DLI', roadKm: 30, driveMinutes: 40 },
  'phu quoc': { code: 'PQC', roadKm: 11, driveMinutes: 20 },
  'an giang': { code: 'VCA', roadKm: 62, driveMinutes: 75 },
  'hue': { code: 'HUI', roadKm: 16, driveMinutes: 25 },
  'hai phong': { code: 'HPH', roadKm: 8, driveMinutes: 20 },
  'ha long': { code: 'VDO', roadKm: 52, driveMinutes: 55 },
  'quang ninh': { code: 'VDO', roadKm: 52, driveMinutes: 55 },
  'can tho': { code: 'VCA', roadKm: 10, driveMinutes: 20 },
  'quy nhon': { code: 'UIH', roadKm: 32, driveMinutes: 45 },
  'gia lai': { code: 'PXU', roadKm: 6, driveMinutes: 15 },
  'nghe an': { code: 'VII', roadKm: 8, driveMinutes: 18 },
  'ha tinh': { code: 'VII', roadKm: 55, driveMinutes: 65 },
  'thanh hoa': { code: 'THD', roadKm: 45, driveMinutes: 55 },
  'quang tri': { code: 'VDH', roadKm: 45, driveMinutes: 55 },
  'quang ngai': { code: 'VCL', roadKm: 42, driveMinutes: 55 },
  'dak lak': { code: 'BMV', roadKm: 10, driveMinutes: 20 },
  'dien bien': { code: 'DIN', roadKm: 4, driveMinutes: 15 },
  'ca mau': { code: 'CAH', roadKm: 4, driveMinutes: 15 },
  'vung tau': { code: 'SGN', roadKm: 98, driveMinutes: 115 },
  'dong nai': { code: 'SGN', roadKm: 32, driveMinutes: 45 },
  'tay ninh': { code: 'SGN', roadKm: 88, driveMinutes: 105 },
  'vinh long': { code: 'VCA', roadKm: 42, driveMinutes: 50 },
  'dong thap': { code: 'VCA', roadKm: 68, driveMinutes: 80 },
  'ninh binh': { code: 'HAN', roadKm: 120, driveMinutes: 110 },
  'bac ninh': { code: 'HAN', roadKm: 34, driveMinutes: 40 },
  'hung yen': { code: 'HAN', roadKm: 68, driveMinutes: 75 },
  'phu tho': { code: 'HAN', roadKm: 62, driveMinutes: 65 },
  'thai nguyen': { code: 'HAN', roadKm: 54, driveMinutes: 55 },
  'lang son': { code: 'HAN', roadKm: 155, driveMinutes: 145 },
  'tuyen quang': { code: 'HAN', roadKm: 125, driveMinutes: 120 },
  'cao bang': { code: 'HAN', roadKm: 260, driveMinutes: 270 },
  'sa pa': { code: 'HAN', roadKm: 295, driveMinutes: 290 },
  'lao cai': { code: 'HAN', roadKm: 265, driveMinutes: 240 },
  'son la': { code: 'DIN', roadKm: 155, driveMinutes: 185 },
  'lai chau': { code: 'DIN', roadKm: 185, driveMinutes: 215 },
};

function lookupCityKey(city: string): string | null {
  const loc = resolveLocation(city);
  const candidates = [loc?.name, loc?.catalogName, city].filter(Boolean) as string[];
  for (const c of candidates) {
    const key = geoFold(c).replace(/^(?:tinh|thanh pho|tp)\s+/, '');
    if (VIETNAM_CITY_COORDS[key]) return key;
  }
  return null;
}

function lookupCityCoord(city: string): Coordinates | null {
  const key = lookupCityKey(city);
  return key ? VIETNAM_CITY_COORDS[key] : null;
}

export class GeoService {
  private static readonly EARTH_RADIUS_KM = 6371; // Bán kính Trái Đất (km)

  public static getCityCoordinates(city: string): Coordinates | null {
    return lookupCityCoord(city);
  }

  public static getAirportForCity(city: string): VietnamAirportInfo | null {
    const key = lookupCityKey(city);
    if (!key) return null;
    const mapped = CITY_AIRPORT_MAP[key];
    if (!mapped) return null;
    const ap = VIETNAM_AIRPORTS[mapped.code];
    if (!ap) return null;
    const cityCoord = VIETNAM_CITY_COORDS[key];
    const airDist = cityCoord
      ? this.calculateHaversineDistance(cityCoord, { latitude: ap.latitude, longitude: ap.longitude })
      : ap.defaultRoadKm || 20;
    const roadKm = mapped.roadKm ?? ap.defaultRoadKm ?? Math.max(5, Math.round(airDist * 1.28));
    const driveMinutes = mapped.driveMinutes ?? ap.defaultDriveMin ?? Math.max(15, Math.round((roadKm / 46) * 60));
    return {
      code: ap.code,
      name: ap.name,
      latitude: ap.latitude,
      longitude: ap.longitude,
      roadKm,
      driveMinutes,
    };
  }

  /**
   * Tính quãng đường và thời gian di chuyển thực tế liên tỉnh giữa 2 tỉnh/thành Việt Nam.
   */
  public static estimateInterProvinceTravel(
    departureCity: string,
    destinationCity: string,
    mode: 'car' | 'motorbike' | 'flight' = 'car'
  ): InterProvinceTravelEstimate {
    const depCoord = lookupCityCoord(departureCity);
    const destCoord = lookupCityCoord(destinationCity);
    if (!depCoord || !destCoord) {
      const fallbackMins = mode === 'flight' ? 150 : 120;
      return {
        sameCity: false,
        airDistanceKm: 120,
        roadDistanceKm: 150,
        totalMinutes: fallbackMins,
        displayDuration: formatDurationVi(fallbackMins),
      };
    }

    const airKm = Math.round(this.calculateHaversineDistance(depCoord, destCoord));
    if (airKm < 22) {
      return {
        sameCity: true,
        airDistanceKm: airKm,
        roadDistanceKm: Math.max(8, Math.round(airKm * 1.25)),
        totalMinutes: 30,
        displayDuration: '30 phút',
      };
    }

    // Hệ số đường bộ thực tế Việt Nam (QL1A / cao tốc / đường đèo ~ 1.28)
    const roadKm = Math.max(airKm + 5, Math.round(airKm * 1.28));

    if (mode === 'flight') {
      const flightAirMinutes = Math.max(45, Math.round((airKm / 760) * 60 + 20));
      const airportTransferAndCheckin = 75; // thủ tục sân bay + xe vào trung tâm
      const totalMinutes = flightAirMinutes + airportTransferAndCheckin;
      return {
        sameCity: false,
        airDistanceKm: airKm,
        roadDistanceKm: roadKm,
        totalMinutes,
        flightAirMinutes,
        displayDuration: formatDurationVi(totalMinutes),
      };
    }

    // Ô tô (~58 km/h trung bình liên tỉnh + nghỉ 15 phút mỗi 200 km) hoặc Xe máy (~43 km/h + nghỉ 15 phút mỗi 120 km)
    const avgSpeed = mode === 'motorbike' ? 43 : 58;
    const restStepKm = mode === 'motorbike' ? 120 : 200;
    const driveMinutes = Math.round((roadKm / avgSpeed) * 60);
    const restMinutes = Math.floor(roadKm / restStepKm) * 15;
    const totalMinutes = Math.max(30, driveMinutes + restMinutes);

    const suggestFlightMinutes = Math.max(45, Math.round((airKm / 760) * 60 + 20));
    const suggestFlightNote =
      roadKm >= 450
        ? `Quãng đường khá xa (~${roadKm.toLocaleString('vi-VN')} km), bạn nên cân nhắc chọn Máy bay (~${formatDurationVi(suggestFlightMinutes)} bay) để tiết kiệm thời gian.`
        : undefined;

    return {
      sameCity: false,
      airDistanceKm: airKm,
      roadDistanceKm: roadKm,
      totalMinutes,
      displayDuration: formatDurationVi(totalMinutes),
      suggestFlightNote,
    };
  }

  /**
   * Tính khoảng cách đường chim bay giữa 2 điểm tọa độ theo công thức Haversine
   * Lưu ý: Đây là khoảng cách đường chim bay (aerial distance), không phải khoảng cách đường bộ thực tế.
   */
  public static calculateHaversineDistance(
    point1: Coordinates,
    point2: Coordinates
  ): number {
    const toRad = (angle: number) => (angle * Math.PI) / 180;

    const lat1 = toRad(point1.latitude);
    const lon1 = toRad(point1.longitude);
    const lat2 = toRad(point2.latitude);
    const lon2 = toRad(point2.longitude);

    const dLat = lat2 - lat1;
    const dLon = lon2 - lon1;

    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);

    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const distanceKm = this.EARTH_RADIUS_KM * c;

    return Number(distanceKm.toFixed(2));
  }

  /**
   * Ước tính thời gian di chuyển theo loại phương tiện dựa trên khoảng cách
   * @param distanceKm Khoảng cách (km)
   * @param mode Phương tiện ('car' | 'motorbike' | 'walking')
   * @returns Thời gian ước tính tính bằng phút
   */
  public static estimateTravelTimeMinutes(
    distanceKm: number,
    mode: 'car' | 'motorbike' | 'flight' | 'walking' = 'car'
  ): number {
    // Vận tốc trung bình trong đô thị / vùng du lịch Việt Nam (khi đi máy bay, di chuyển nội đô dùng taxi/ô tô)
    let avgSpeedKmH = 30; // Ô tô / taxi nội đô
    if (mode === 'motorbike') avgSpeedKmH = 35;
    if (mode === 'walking') avgSpeedKmH = 4.5;

    // Hệ số khúc khuỷu đường bộ thực tế so với đường chim bay (detour factor thông thường ~ 1.3 - 1.4)
    const detourFactor = 1.35;
    const actualRoadKm = distanceKm * detourFactor;

    const hours = actualRoadKm / avgSpeedKmH;
    const minutes = Math.ceil(hours * 60);

    return Math.max(5, minutes);
  }

  /**
   * Tìm điểm trung tâm (Centroid) của một tập hợp các tọa độ
   */
  public static calculateCentroid(points: Coordinates[]): Coordinates {
    if (points.length === 0) return { latitude: 16.0544, longitude: 108.2022 }; // Đà Nẵng fallback

    const sumLat = points.reduce((sum, p) => sum + p.latitude, 0);
    const sumLon = points.reduce((sum, p) => sum + p.longitude, 0);

    return {
      latitude: Number((sumLat / points.length).toFixed(6)),
      longitude: Number((sumLon / points.length).toFixed(6)),
    };
  }

  private static hasValidCoords(point: { latitude?: number | null; longitude?: number | null } | null | undefined): point is Coordinates {
    return (
      typeof point?.latitude === 'number' &&
      Number.isFinite(point.latitude) &&
      Math.abs(point.latitude) <= 90 &&
      typeof point?.longitude === 'number' &&
      Number.isFinite(point.longitude) &&
      Math.abs(point.longitude) <= 180 &&
      (point.latitude !== 0 || point.longitude !== 0)
    );
  }

  /**
   * Tổng quãng đường tuần tự của một lộ trình (km), tùy chọn xuất phát từ điểm neo (khách sạn).
   */
  public static calculatePathDistance<T extends { latitude?: number | null; longitude?: number | null }>(
    items: T[],
    anchor?: { latitude?: number | null; longitude?: number | null } | null
  ): number {
    let total = 0;
    let prev: Coordinates | undefined = this.hasValidCoords(anchor) ? anchor : undefined;
    for (const item of items) {
      if (this.hasValidCoords(item)) {
        if (prev) total += this.calculateHaversineDistance(prev, item);
        prev = item;
      }
    }
    return Number(total.toFixed(2));
  }

  /**
   * Tối ưu thứ tự các điểm tham quan trong 1 ngày theo thuật toán Nearest Neighbor + 2-opt mở
   * để tuyến đường đi theo một chiều liền mạch, hạn chế tối đa đi ngược/zig-zag.
   */
  public static optimizeDayRoute<T extends { latitude?: number | null; longitude?: number | null }>(
    items: T[],
    anchor?: { latitude?: number | null; longitude?: number | null } | null
  ): T[] {
    if (items.length <= 2) return [...items];

    const valid = items.filter((item) => this.hasValidCoords(item));
    const invalid = items.filter((item) => !this.hasValidCoords(item));
    if (valid.length <= 2) return [...valid, ...invalid];

    const hasAnchor = this.hasValidCoords(anchor);

    const buildNearestNeighbor = (startIdx: number): T[] => {
      const remaining = [...valid];
      const ordered: T[] = [remaining.splice(startIdx, 1)[0]];
      while (remaining.length > 0) {
        const last = ordered[ordered.length - 1];
        let bestIdx = 0;
        let minDist = Infinity;
        for (let i = 0; i < remaining.length; i++) {
          const d = this.calculateHaversineDistance(last as Coordinates, remaining[i] as Coordinates);
          if (d < minDist) {
            minDist = d;
            bestIdx = i;
          }
        }
        ordered.push(remaining.splice(bestIdx, 1)[0]);
      }
      return ordered;
    };

    const runTwoOpt = (route: T[]): T[] => {
      const best = [...route];
      let bestDist = this.calculatePathDistance(best, hasAnchor ? anchor : undefined);
      let improved = true;
      let rounds = 0;
      while (improved && rounds < 10) {
        improved = false;
        rounds++;
        for (let i = 0; i < best.length - 1; i++) {
          for (let j = i + 1; j < best.length; j++) {
            const candidate = [
              ...best.slice(0, i),
              ...best.slice(i, j + 1).reverse(),
              ...best.slice(j + 1),
            ];
            const candDist = this.calculatePathDistance(candidate, hasAnchor ? anchor : undefined);
            if (candDist + 0.01 < bestDist) {
              best.splice(0, best.length, ...candidate);
              bestDist = candDist;
              improved = true;
            }
          }
        }
      }
      return best;
    };

    // Thử nhiều điểm xuất phát (nếu có khách sạn thì ưu tiên điểm gần khách sạn nhất, đồng thời so sánh các đầu mút khác)
    const startIndices = hasAnchor
      ? (() => {
          const byAnchor = valid
            .map((p, idx) => ({ idx, d: this.calculateHaversineDistance(anchor as Coordinates, p as Coordinates) }))
            .sort((a, b) => a.d - b.d)
            .slice(0, Math.min(3, valid.length))
            .map((x) => x.idx);
          return byAnchor;
        })()
      : valid.map((_, idx) => idx);

    let globalBest: T[] = [...valid];
    let globalBestDist = this.calculatePathDistance(globalBest, hasAnchor ? anchor : undefined);

    for (const startIdx of startIndices) {
      const candidate = runTwoOpt(buildNearestNeighbor(startIdx));
      const candDist = this.calculatePathDistance(candidate, hasAnchor ? anchor : undefined);
      if (candDist < globalBestDist) {
        globalBest = candidate;
        globalBestDist = candDist;
      }
    }

    return [...globalBest, ...invalid];
  }

  /**
   * Thuật toán Angular Corridor Sweep + Swap Refinement để phân cụm địa điểm theo ngày.
   * Mỗi ngày gom các điểm cùng hướng/cụm địa lý (tránh đi sáng hướng Đông, chiều hướng Tây),
   * sau đó sắp xếp lộ trình từng ngày bằng 2-opt TSP.
   */
  public static clusterPlacesIntoDays<T extends { latitude: number; longitude: number }>(
    items: T[],
    daysCount: number,
    anchor?: { latitude?: number | null; longitude?: number | null } | null
  ): T[][] {
    if (items.length === 0) return Array.from({ length: daysCount }, () => []);
    if (daysCount <= 1) return [this.optimizeDayRoute(items, anchor)];

    const validItems = items.filter((item) => this.hasValidCoords(item));
    const invalidItems = items.filter((item) => !this.hasValidCoords(item));

    const clusters: T[][] = Array.from({ length: daysCount }, () => []);

    if (validItems.length > 0) {
      // 1. Tính tâm cụm (centroid) và sắp xếp theo góc phương vị (polar angle) từ tâm
      // để chia thành các quạt/hướng địa lý liền mạch nhau
      const center = this.calculateCentroid(validItems);
      const withAngle = validItems.map((item) => ({
        item,
        angle: Math.atan2(item.latitude - center.latitude, item.longitude - center.longitude),
        distFromCenter: this.calculateHaversineDistance(center, item),
      }));
      withAngle.sort((a, b) => a.angle - b.angle || a.distFromCenter - b.distFromCenter);

      // Tìm khoảng hở góc lớn nhất để cắt ranh giới ngày đầu/ngày cuối thật tự nhiên
      let bestGapIdx = 0;
      let maxGap = -1;
      for (let i = 0; i < withAngle.length; i++) {
        const curr = withAngle[i].angle;
        const next = withAngle[(i + 1) % withAngle.length].angle;
        const gap = i === withAngle.length - 1 ? next + 2 * Math.PI - curr : next - curr;
        if (gap > maxGap) {
          maxGap = gap;
          bestGapIdx = (i + 1) % withAngle.length;
        }
      }
      const rotated = [
        ...withAngle.slice(bestGapIdx),
        ...withAngle.slice(0, bestGapIdx),
      ].map((x) => x.item);

      // 2. Chia đều các điểm liên tiếp theo hướng vào từng ngày
      const baseSize = Math.floor(rotated.length / daysCount);
      const remainder = rotated.length % daysCount;
      let cursor = 0;
      for (let d = 0; d < daysCount; d++) {
        const size = baseSize + (d < remainder ? 1 : 0);
        clusters[d] = rotated.slice(cursor, cursor + size);
        cursor += size;
      }

      // 3. Tinh chỉnh bằng hoán đổi (Swap Refinement): nếu đổi 2 điểm giữa 2 ngày làm giảm tổng độ phân tán cụm thì đổi
      const clusterCompactness = (cluster: T[]): number => {
        if (cluster.length <= 1) return 0;
        const c = this.calculateCentroid(cluster);
        return cluster.reduce((sum, p) => sum + this.calculateHaversineDistance(c, p), 0);
      };

      for (let iter = 0; iter < 4; iter++) {
        let swapped = false;
        for (let d1 = 0; d1 < daysCount; d1++) {
          for (let d2 = d1 + 1; d2 < daysCount; d2++) {
            const c1 = clusters[d1];
            const c2 = clusters[d2];
            if (!c1.length || !c2.length) continue;

            for (let i = 0; i < c1.length; i++) {
              for (let j = 0; j < c2.length; j++) {
                const beforeScore = clusterCompactness(c1) + clusterCompactness(c2);
                const tmp = c1[i];
                c1[i] = c2[j];
                c2[j] = tmp;
                const afterScore = clusterCompactness(c1) + clusterCompactness(c2);
                if (afterScore + 0.05 < beforeScore) {
                  swapped = true;
                } else {
                  c2[j] = c1[i];
                  c1[i] = tmp;
                }
              }
            }
          }
        }
        if (!swapped) break;
      }

      // 4. Sắp xếp các ngày sao cho ngày gần khách sạn/trung tâm nhất đi trước (thuận tiện ngày đầu nhận phòng)
      const refPoint = this.hasValidCoords(anchor) ? anchor : center;
      clusters.sort((a, b) => {
        if (!a.length && !b.length) return 0;
        if (!a.length) return 1;
        if (!b.length) return -1;
        const ca = this.calculateCentroid(a);
        const cb = this.calculateCentroid(b);
        return (
          this.calculateHaversineDistance(refPoint, ca) -
          this.calculateHaversineDistance(refPoint, cb)
        );
      });
    }

    // Phân bổ các điểm thiếu tọa độ đều vào các ngày ít điểm nhất
    for (const item of invalidItems) {
      let minIdx = 0;
      for (let d = 1; d < daysCount; d++) {
        if (clusters[d].length < clusters[minIdx].length) minIdx = d;
      }
      clusters[minIdx].push(item);
    }

    // 5. Tối ưu thứ tự di chuyển trong từng ngày (Nearest Neighbor + 2-opt)
    return clusters.map((cluster) => this.optimizeDayRoute(cluster, anchor));
  }
}
