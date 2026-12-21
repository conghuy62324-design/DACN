/**
 * Tìm đường và tìm tên nơi cho bản đồ của trợ lý (T010 / T024).
 * Tọa độ đi trong body POST, không lưu, không ghi log.
 * GraphHopper chạy cục bộ (127.0.0.1); nếu chưa bật sẽ tự động fallback sang OSRM có đầy đủ bước rẽ (steps=true).
 */
import http from 'node:http';
import https from 'node:https';
import { QueryTypes } from 'sequelize';
import { sequelize } from '../config/database.js';
import { HttpError } from '../utils/httpError.js';

const routerPort = () => Number(process.env.HUGO_ROUTER_PORT || 8989);

export interface Point { lat: number; lon: number }

export interface NavPlaceMatch {
  ten: string;
  lat: number;
  lon: number;
  dia_chi?: string;
  thanh_pho?: string;
  url?: string | null;
  diem?: number | null;
  gia_tu?: number | null;
}

export function parsePoint(value: any): Point | null {
  const lat = value?.lat, lon = value?.lon;
  if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  return { lat, lon };
}

export function stripAccents(input: string): string {
  return String(input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function haversineMeters(a: Point, b: Point): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const lat1 = a.lat * rad;
  const lat2 = b.lat * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

function getJson(path: string): Promise<{ status: number; body: any }> {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port: routerPort(), path, timeout: 2500 }, (res) => {
      const chunks: Buffer[] = [];
      let size = 0;
      res.on('data', (c: Buffer) => {
        size += c.length;
        if (size > 8_000_000) { req.destroy(new Error('too large')); return; }
        chunks.push(c);
      });
      res.on('end', () => {
        try { resolve({ status: res.statusCode || 0, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) }); }
        catch (error) { reject(error); }
      });
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}

type Lang = 'vi' | 'en' | 'ko' | 'zh' | 'ja';
const LOCALES: Record<Lang, string> = { vi: 'vi', en: 'en', ko: 'ko', zh: 'zh_CN', ja: 'ja' };

/** Loại rẽ của GraphHopper (sign) -> câu ngắn cho từng ngôn ngữ: [vi, en, ko, zh, ja]. */
const SIGNS: Record<number, [string, string, string, string, string]> = {
  [-98]: ['Quay đầu', 'Make a U-turn', '유턴', '掉头', 'Uターン'],
  [-8]: ['Quay đầu bên trái', 'Make a U-turn', '유턴', '向左掉头', 'Uターン'],
  [-7]: ['Đi giữ bên trái', 'Keep left', '왼쪽 유지', '靠左行驶', '左側を進む'],
  [-3]: ['Rẽ gắt sang trái', 'Turn sharp left', '급좌회전', '向左急转', '左に急カーブ'],
  [-2]: ['Rẽ trái', 'Turn left', '좌회전', '左转', '左に曲がる'],
  [-1]: ['Rẽ nhẹ sang trái', 'Turn slight left', '왼쪽 방향', '稍向左转', '左へ少し曲がる'],
  0: ['Đi thẳng', 'Continue', '직진', '直行', '直進'],
  1: ['Rẽ nhẹ sang phải', 'Turn slight right', '오른쪽 방향', '稍向右转', '右へ少し曲がる'],
  2: ['Rẽ phải', 'Turn right', '우회전', '右转', '右に曲がる'],
  3: ['Rẽ gắt sang phải', 'Turn sharp right', '급우회전', '向右急转', '右に急カーブ'],
  4: ['Bạn đã đến nơi', 'You have arrived', '목적지에 도착했습니다', '您已到达', '目的地に到着しました'],
  5: ['Điểm dừng', 'Waypoint', '경유지', '途经点', '経由地'],
  6: ['Vào vòng xuyến', 'Enter the roundabout', '회전교차로 진입', '进入环岛', 'ロータリーに入る'],
  7: ['Đi giữ bên phải', 'Keep right', '오른쪽 유지', '靠右行驶', '右側を進む'],
  8: ['Quay đầu bên phải', 'Make a U-turn', '유턴', '向右掉头', 'Uターン'],
};
const LANG_INDEX: Record<Lang, number> = { vi: 0, en: 1, ko: 2, zh: 3, ja: 4 };
const ONTO: Record<Lang, (action: string, street: string) => string> = {
  vi: (a, s) => `${a} vào ${s}`,
  en: (a, s) => `${a} onto ${s}`,
  ko: (a, s) => `${s} 쪽으로 ${a}`,
  zh: (a, s) => `${a}，进入${s}`,
  ja: (a, s) => `${s}方面へ、${a}`,
};
const EXIT: Record<Lang, (n: number) => string> = {
  vi: n => `ra ở lối thứ ${n}`, en: n => `take exit ${n}`, ko: n => `${n}번째 출구로 나가기`, zh: n => `从第${n}个出口驶出`, ja: n => `${n}番目の出口で出る`,
};

function stepText(lang: Lang, sign: number, street: string, fallback: string, exit?: number): string {
  const row = SIGNS[sign];
  if (!row) return fallback;
  const action = row[LANG_INDEX[lang]];
  if (sign === 4 || sign === 5) return action;
  const base = street && sign !== 0
    ? ONTO[lang](action, street)
    : street && sign === 0 && lang === 'vi'
      ? `${action} trên ${street}`
      : street && sign === 0 && lang === 'en'
        ? `${action} on ${street}`
        : action;
  return sign === 6 && exit ? `${base}, ${EXIT[lang](exit)}` : base;
}

/** Chuyển loại rẽ OSRM (maneuver.type + maneuver.modifier) sang mã `sign` dùng chung với MapView/SignIcon. */
function osrmToSign(type?: string, modifier?: string): number {
  const t = String(type || '').toLowerCase();
  const m = String(modifier || '').toLowerCase();
  if (t === 'arrive') return 4;
  if (t === 'depart') return 0;
  if (t === 'roundabout' || t === 'rotary' || t === 'exit roundabout' || t === 'exit rotary' || t === 'roundabout turn') return 6;
  if (m === 'uturn') return -98;
  if (m === 'sharp left') return -3;
  if (m === 'left') return -2;
  if (m === 'slight left') return t === 'fork' || t === 'off ramp' || t === 'on ramp' ? -7 : -1;
  if (m === 'slight right') return t === 'fork' || t === 'off ramp' || t === 'on ramp' ? 7 : 1;
  if (m === 'right') return 2;
  if (m === 'sharp right') return 3;
  return 0;
}

/** Tìm chỉ số điểm gần nhất trên tuyến `points` bắt đầu từ `startIdx` để gắn tọa độ ngã rẽ chính xác. */
function findNearestPointIndex(points: [number, number][], targetLat: number, targetLon: number, startIdx: number): number {
  if (!points.length) return 0;
  let bestIdx = Math.min(startIdx, points.length - 1);
  let bestDist = Infinity;
  // Quét từ startIdx đến hết tuyến; ưu tiên điểm gần đầu tiên nếu trùng khớp (< 15m)
  for (let i = bestIdx; i < points.length; i++) {
    const dLat = points[i][0] - targetLat;
    const dLon = points[i][1] - targetLon;
    const d2 = dLat * dLat + dLon * dLon;
    if (d2 < bestDist) {
      bestDist = d2;
      bestIdx = i;
      if (d2 < 1e-10) break;
    }
  }
  return bestIdx;
}

const routeCache = new Map<string, any>();

function getHttpsJson(url: string): Promise<{ status: number; body: any }> {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { timeout: 8000, headers: { 'User-Agent': 'HuGoTravel/1.0' } }, (res) => {
      const chunks: Buffer[] = [];
      let size = 0;
      res.on('data', (c: Buffer) => {
        size += c.length;
        if (size > 8_000_000) { req.destroy(new Error('too large')); return; }
        chunks.push(c);
      });
      res.on('end', () => {
        try { resolve({ status: res.statusCode || 0, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) }); }
        catch (error) { reject(error); }
      });
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}

type RouteProfile = 'car' | 'motorbike' | 'foot';

/** Tính thời gian di chuyển thực tế theo phương tiện tại Việt Nam (OSRM public luôn tính theo tốc độ ô tô). */
function realisticDurationSeconds(meters: number, osrmSeconds: number, profile: RouteProfile): number {
  const km = meters / 1000;
  if (profile === 'foot') {
    // Đi bộ trung bình 4.8 km/h (~1.33 m/s)
    return Math.max(60, Math.round((km / 4.8) * 3600));
  }
  if (profile === 'motorbike') {
    // Xe máy tại Việt Nam: nội đô ~26 km/h, liên tỉnh quốc lộ ~42 km/h (không vào cao tốc ô tô)
    const speedKmh = km < 15 ? 26 : km < 60 ? 36 : 42;
    return Math.max(60, Math.round((km / speedKmh) * 3600));
  }
  // Ô tô: nội đô ~22-30 km/h (dùng tốc độ thực tế hơn so với OSRM trống đường), đường dài ~55-62 km/h
  const minCitySec = km < 15 ? Math.round((km / 32) * 3600) : Math.round((km / 60) * 3600);
  const adjusted = Math.round(osrmSeconds * (km < 15 ? 1.15 : 1.28));
  return Math.max(60, minCitySec, adjusted);
}

async function findRouteOsrm(from: Point, to: Point, profile: RouteProfile, lang: Lang) {
  const osrmProfile = profile === 'foot' ? 'foot' : 'driving';
  const url = `https://router.project-osrm.org/route/v1/${osrmProfile}/${from.lon},${from.lat};${to.lon},${to.lat}?overview=full&geometries=geojson&steps=true`;
  const answer = await getHttpsJson(url);
  const route = answer.body?.routes?.[0];
  if (answer.status !== 200 || answer.body?.code !== 'Ok' || !route?.geometry?.coordinates?.length) {
    // Fallback an toàn cho tuyến vượt biển / ra đảo (VD: Phú Quốc) khi OSRM không có tuyến phà nối liền
    const dist = Math.round(haversineMeters(from, to));
    const secs = realisticDurationSeconds(dist, Math.round(dist / 16.5), profile);
    return {
      profile,
      meters: dist,
      seconds: secs,
      points: [
        [from.lat, from.lon],
        [to.lat, to.lon],
      ],
      steps: [
        {
          sign: 0,
          text:
            lang === 'vi'
              ? 'Di chuyển theo tuyến đường bộ kết hợp phà / tàu cao tốc hoặc máy bay đến điểm đích'
              : 'Travel via road combined with ferry or flight to destination',
          street: '',
          meters: dist,
          seconds: secs,
          from: 0,
          to: 1,
        },
        {
          sign: 4,
          text: SIGNS[4][LANG_INDEX[lang]],
          street: '',
          meters: 0,
          seconds: 0,
          from: 1,
          to: 1,
        },
      ],
    };
  }

  const totalMeters = Math.round(route.distance);
  const totalSeconds = realisticDurationSeconds(totalMeters, Math.round(route.duration), profile);
  const points: [number, number][] = (route.geometry.coordinates as number[][]).map(([lon, lat]) => [lat, lon]);
  const rawSteps: any[] = [];
  for (const leg of route.legs || []) {
    for (const st of leg.steps || []) rawSteps.push(st);
  }

  let cursor = 0;
  const mappedSteps = rawSteps.map((st, idx) => {
    const loc = Array.isArray(st?.maneuver?.location) ? st.maneuver.location : null;
    const isLast = idx === rawSteps.length - 1;
    const fromIdx = isLast
      ? Math.max(0, points.length - 1)
      : loc
        ? findNearestPointIndex(points, Number(loc[1]), Number(loc[0]), cursor)
        : cursor;
    cursor = fromIdx;

    const sign = osrmToSign(st?.maneuver?.type, st?.maneuver?.modifier);
    const street = typeof st?.name === 'string' && st.name.trim()
      ? st.name.trim()
      : typeof st?.ref === 'string' && st.ref.trim()
        ? st.ref.trim()
        : '';
    const exit = Number(st?.maneuver?.exit) || undefined;
    const text = stepText(lang, sign, street, street || SIGNS[0][LANG_INDEX[lang]], exit);
    const stepMeters = Math.round(Number(st?.distance) || 0);
    const stepSeconds = totalMeters > 0 ? Math.round((stepMeters / totalMeters) * totalSeconds) : 0;

    return {
      sign,
      text,
      street,
      meters: stepMeters,
      seconds: stepSeconds,
      from: fromIdx,
      to: fromIdx,
    };
  });

  // Gán chỉ số `to` bằng `from` của bước kế tiếp
  for (let i = 0; i < mappedSteps.length; i++) {
    mappedSteps[i].to = i < mappedSteps.length - 1 ? mappedSteps[i + 1].from : Math.max(0, points.length - 1);
  }

  return {
    profile,
    meters: totalMeters,
    seconds: totalSeconds,
    points,
    steps: mappedSteps,
  };
}

export async function findRoute(body: any) {
  const from = parsePoint(body?.from), to = parsePoint(body?.to);
  const profile: RouteProfile =
    body?.profile === 'car' ? 'car' : body?.profile === 'motorbike' ? 'motorbike' : 'foot';
  const lang: Lang = ['vi', 'en', 'ko', 'zh', 'ja'].includes(body?.locale) ? body.locale : 'vi';
  if (!from || !to) throw new HttpError(400, 'Tọa độ không hợp lệ.', 'ROUTE_POINT_INVALID');

  const cacheKey = `${profile}:${lang}:${from.lat.toFixed(5)},${from.lon.toFixed(5)}->${to.lat.toFixed(5)},${to.lon.toFixed(5)}`;
  const cached = routeCache.get(cacheKey);
  if (cached) return cached;

  const ghProfile = profile === 'foot' ? 'foot' : 'car';
  const search = new URLSearchParams([
    ['point', `${from.lat},${from.lon}`], ['point', `${to.lat},${to.lon}`],
    ['profile', ghProfile], ['points_encoded', 'false'], ['instructions', 'true'], ['locale', LOCALES[lang]],
  ]);
  let result: any;
  try {
    const answer = await getJson(`/route?${search}`);
    const path = answer.body?.paths?.[0];
    if (answer.status === 200 && path) {
      const ghMeters = Math.round(path.distance);
      const ghRawSecs = Math.round(path.time / 1000);
      const totalSeconds = profile === 'motorbike' ? realisticDurationSeconds(ghMeters, ghRawSecs, 'motorbike') : ghRawSecs;
      result = {
        profile,
        meters: ghMeters,
        seconds: totalSeconds,
        points: (path.points.coordinates as number[][]).map(([lon, lat]) => [lat, lon]),
        steps: ((path.instructions ?? []) as any[]).map(i => {
          const street = typeof i.street_name === 'string' ? i.street_name : '';
          return {
            sign: Number(i.sign) || 0,
            text: stepText(lang, Number(i.sign) || 0, street, String(i.text ?? ''), Number(i.exit_number) || undefined),
            street,
            meters: Math.round(i.distance),
            seconds: ghMeters > 0 ? Math.round((Math.round(i.distance) / ghMeters) * totalSeconds) : Math.round(i.time / 1000),
            from: i.interval?.[0] ?? 0,
            to: i.interval?.[1] ?? 0,
          };
        }),
      };
    }
  } catch {
    // GraphHopper chưa chạy cục bộ -> tự động fallback sang OSRM (cùng mạng lưới đường OpenStreetMap + steps=true)
  }

  if (!result) {
    try {
      result = await findRouteOsrm(from, to, profile, lang);
    } catch (err) {
      if (err instanceof HttpError) throw err;
      throw new HttpError(503, 'Dịch vụ tìm đường chưa sẵn sàng.', 'ROUTER_UNAVAILABLE');
    }
  }

  if (routeCache.size >= 500) routeCache.delete(routeCache.keys().next().value!);
  routeCache.set(cacheKey, result);
  return result;
}

/** Danh sách các địa danh tiêu biểu Việt Nam có tọa độ thực tế chuẩn xác (ưu tiên khớp tên ngắn phổ biến). */
const ICONIC_LANDMARKS: Array<NavPlaceMatch & { aliases?: string[] }> = [
  { ten: 'Chợ Hàn', lat: 16.0680, lon: 108.2244, dia_chi: '119 Trần Phú, Hải Châu 1, Hải Châu, Đà Nẵng', thanh_pho: 'Đà Nẵng', aliases: ['cho han', 'han market'] },
  { ten: 'Cầu Rồng', lat: 16.0610, lon: 108.2270, dia_chi: 'Đường Nguyễn Văn Linh, Hải Châu, Đà Nẵng', thanh_pho: 'Đà Nẵng', aliases: ['cau rong', 'dragon bridge'] },
  { ten: 'Cầu Sông Hàn', lat: 16.0721, lon: 108.2269, dia_chi: 'Đường Lê Duẩn, Hải Châu, Đà Nẵng', thanh_pho: 'Đà Nẵng', aliases: ['cau song han', 'han river bridge'] },
  { ten: 'Bãi biển Mỹ Khê', lat: 16.0595, lon: 108.2464, dia_chi: 'Đường Võ Nguyên Giáp, Sơn Trà, Đà Nẵng', thanh_pho: 'Đà Nẵng', aliases: ['my khe', 'bien my khe', 'my khe beach'] },
  { ten: 'Chợ Cồn', lat: 16.0686, lon: 108.2143, dia_chi: '290 Hùng Vương, Hải Châu, Đà Nẵng', thanh_pho: 'Đà Nẵng', aliases: ['cho con', 'con market'] },
  { ten: 'Bà Nà Hills', lat: 15.9977, lon: 107.9881, dia_chi: 'Hòa Ninh, Hòa Vang, Đà Nẵng', thanh_pho: 'Đà Nẵng', aliases: ['ba na', 'cau vang', 'ba na hills'] },
  { ten: 'Sân bay Quốc tế Đà Nẵng', lat: 16.0554, lon: 108.2022, dia_chi: 'Duy Tân, Hải Châu, Đà Nẵng', thanh_pho: 'Đà Nẵng', aliases: ['san bay da nang', 'da nang airport'] },
  { ten: 'Phố cổ Hội An', lat: 15.8774, lon: 108.3263, dia_chi: 'Phường Minh An, TP. Hội An', thanh_pho: 'Hội An', aliases: ['pho co hoi an', 'hoi an ancient town', 'chua cau'] },
  { ten: 'Đại Nội Huế', lat: 16.4698, lon: 107.5784, dia_chi: 'Đường 23 Tháng 8, Thuận Hòa, Huế', thanh_pho: 'Huế', aliases: ['dai noi hue', 'hoang thanh hue', 'ngo mon'] },
  { ten: 'Chợ Đông Ba', lat: 16.4718, lon: 107.5886, dia_chi: '2 Trần Hưng Đạo, Phú Hòa, Huế', thanh_pho: 'Huế', aliases: ['cho dong ba'] },
  { ten: 'Hồ Hoàn Kiếm', lat: 21.0285, lon: 105.8542, dia_chi: 'Quận Hoàn Kiếm, Hà Nội', thanh_pho: 'Hà Nội', aliases: ['ho guom', 'ho hoan kiem', 'hoan kiem lake'] },
  { ten: 'Lăng Chủ tịch Hồ Chí Minh', lat: 21.0368, lon: 105.8346, dia_chi: '2 Hùng Vương, Ba Đình, Hà Nội', thanh_pho: 'Hà Nội', aliases: ['lang bac', 'lang ho chi minh', 'quang truong ba dinh'] },
  { ten: 'Văn Miếu - Quốc Tử Giám', lat: 21.0276, lon: 105.8355, dia_chi: '58 Quốc Tử Giám, Đống Đa, Hà Nội', thanh_pho: 'Hà Nội', aliases: ['van mieu', 'quoc tu giam'] },
  { ten: 'Sân bay Nội Bài', lat: 21.2187, lon: 105.8042, dia_chi: 'Phú Minh, Sóc Sơn, Hà Nội', thanh_pho: 'Hà Nội', aliases: ['noi bai', 'san bay noi bai', 'noi bai airport'] },
  { ten: 'Chợ Bến Thành', lat: 10.7725, lon: 106.6980, dia_chi: 'Lê Lợi, Phường Bến Thành, Quận 1, TP. Hồ Chí Minh', thanh_pho: 'Thành phố Hồ Chí Minh', aliases: ['cho ben thanh', 'ben thanh market'] },
  { ten: 'Nhà thờ Đức Bà Sài Gòn', lat: 10.7798, lon: 106.6990, dia_chi: '01 Công xã Paris, Bến Nghé, Quận 1, TP. Hồ Chí Minh', thanh_pho: 'Thành phố Hồ Chí Minh', aliases: ['nha tho duc ba', 'notre dame saigon'] },
  { ten: 'Dinh Độc Lập', lat: 10.7769, lon: 106.6953, dia_chi: '135 Nam Kỳ Khởi Nghĩa, Quận 1, TP. Hồ Chí Minh', thanh_pho: 'Thành phố Hồ Chí Minh', aliases: ['dinh doc lap', 'independence palace'] },
  { ten: 'Phố đi bộ Nguyễn Huệ', lat: 10.7740, lon: 106.7037, dia_chi: 'Nguyễn Huệ, Bến Nghé, Quận 1, TP. Hồ Chí Minh', thanh_pho: 'Thành phố Hồ Chí Minh', aliases: ['pho di bo nguyen hue', 'nguyen hue'] },
  { ten: 'Sân bay Tân Sơn Nhất', lat: 10.8185, lon: 106.6588, dia_chi: 'Trường Sơn, Tân Bình, TP. Hồ Chí Minh', thanh_pho: 'Thành phố Hồ Chí Minh', aliases: ['tan son nhat', 'san bay tan son nhat'] },
  { ten: 'Hồ Xuân Hương', lat: 11.9404, lon: 108.4426, dia_chi: 'Trung tâm TP. Đà Lạt', thanh_pho: 'Đà Lạt', aliases: ['ho xuan huong', 'cho da lat'] },
  { ten: 'Quảng trường Lâm Viên', lat: 11.9401, lon: 108.4449, dia_chi: 'Trần Quốc Toản, Phường 1, Đà Lạt', thanh_pho: 'Đà Lạt', aliases: ['quang truong lam vien', 'hoa da quy'] },
  { ten: 'Tháp Bà Ponagar', lat: 12.2654, lon: 109.1954, dia_chi: '61 Hai Tháng Tư, Vĩnh Phước, Nha Trang', thanh_pho: 'Nha Trang', aliases: ['thap ba ponagar', 'ponagar'] },
  { ten: 'Viện Hải Dương Học Nha Trang', lat: 12.2075, lon: 109.2144, dia_chi: '01 Cầu Đá, Vĩnh Nguyên, Nha Trang', thanh_pho: 'Nha Trang', aliases: ['vien hai duong hoc'] },
  { ten: 'Chợ đêm Phú Quốc', lat: 10.2156, lon: 103.9585, dia_chi: '6 Bạch Đằng, Dương Đông, Phú Quốc', thanh_pho: 'Phú Quốc', aliases: ['cho dem phu quoc', 'dinh cau'] },
  { ten: 'Nhà thờ Đá Sa Pa', lat: 22.3360, lon: 103.8414, dia_chi: 'Quảng trường trung tâm, Thị xã Sa Pa', thanh_pho: 'Sa Pa', aliases: ['nha tho da sa pa', 'nha tho da sapa', 'quang truong sa pa'] },
  { ten: 'Bãi Sau Vũng Tàu', lat: 10.3407, lon: 107.0947, dia_chi: 'Thùy Vân, TP. Vũng Tàu', thanh_pho: 'Vũng Tàu', aliases: ['bai sau vung tau', 'tuong chua kito'] },
  { ten: 'Bến Ninh Kiều', lat: 10.0329, lon: 105.7875, dia_chi: 'Hai Bà Trưng, Tân An, Ninh Kiều, Cần Thơ', thanh_pho: 'Cần Thơ', aliases: ['ben ninh kieu', 'cho noi cai rang'] },
  // Trung tâm 36 tỉnh / thành phố du lịch trên khắp Việt Nam (chỉ đường liên tỉnh)
  { ten: 'Hà Nội', lat: 21.0285, lon: 105.8542, dia_chi: 'Trung tâm Thủ đô Hà Nội', thanh_pho: 'Hà Nội', aliases: ['ha noi', 'hanoi', 'thu do ha noi', 'hn'] },
  { ten: 'Thành phố Hồ Chí Minh', lat: 10.7769, lon: 106.7009, dia_chi: 'Quận 1, TP. Hồ Chí Minh', thanh_pho: 'Thành phố Hồ Chí Minh', aliases: ['tp hcm', 'tphcm', 'hcm', 'sai gon', 'saigon', 'ho chi minh', 'tp ho chi minh'] },
  { ten: 'Đà Nẵng', lat: 16.0544, lon: 108.2022, dia_chi: 'Trung tâm TP. Đà Nẵng', thanh_pho: 'Đà Nẵng', aliases: ['da nang', 'danang', 'tp da nang'] },
  { ten: 'Hải Phòng', lat: 20.8449, lon: 106.6881, dia_chi: 'Trung tâm TP. Hải Phòng', thanh_pho: 'Hải Phòng', aliases: ['hai phong', 'haiphong', 'tp hai phong'] },
  { ten: 'Cần Thơ', lat: 10.0452, lon: 105.7469, dia_chi: 'Quận Ninh Kiều, TP. Cần Thơ', thanh_pho: 'Cần Thơ', aliases: ['can tho', 'cantho', 'tp can tho'] },
  { ten: 'Huế', lat: 16.4637, lon: 107.5909, dia_chi: 'Trung tâm TP. Huế', thanh_pho: 'Huế', aliases: ['hue', 'tp hue', 'thua thien hue', 'co do hue'] },
  { ten: 'Đà Lạt', lat: 11.9404, lon: 108.4583, dia_chi: 'Trung tâm TP. Đà Lạt, Lâm Đồng', thanh_pho: 'Đà Lạt', aliases: ['da lat', 'dalat', 'lam dong', 'tp da lat'] },
  { ten: 'Nha Trang', lat: 12.2388, lon: 109.1967, dia_chi: 'Trung tâm TP. Nha Trang, Khánh Hòa', thanh_pho: 'Nha Trang', aliases: ['nha trang', 'khanh hoa', 'tp nha trang'] },
  { ten: 'Vũng Tàu', lat: 10.3460, lon: 107.0843, dia_chi: 'Trung tâm TP. Vũng Tàu', thanh_pho: 'Vũng Tàu', aliases: ['vung tau', 'ba ria vung tau', 'tp vung tau'] },
  { ten: 'Quy Nhơn', lat: 13.7830, lon: 109.2197, dia_chi: 'Trung tâm TP. Quy Nhơn, Gia Lai / Bình Định', thanh_pho: 'Quy Nhơn', aliases: ['quy nhon', 'binh dinh', 'tp quy nhon'] },
  { ten: 'Hạ Long', lat: 20.9599, lon: 107.0425, dia_chi: 'TP. Hạ Long, Quảng Ninh', thanh_pho: 'Hạ Long', aliases: ['ha long', 'quang ninh', 'vinh ha long'] },
  { ten: 'Sa Pa', lat: 22.3364, lon: 103.8438, dia_chi: 'Thị xã Sa Pa, Lào Cai', thanh_pho: 'Sa Pa', aliases: ['sa pa', 'sapa', 'lao cai'] },
  { ten: 'Phú Quốc', lat: 10.2270, lon: 103.9630, dia_chi: 'Phường Dương Đông, TP. Phú Quốc, An Giang / Kiên Giang', thanh_pho: 'Phú Quốc', aliases: ['phu quoc', 'kien giang', 'dao phu quoc'] },
  { ten: 'Hội An', lat: 15.8801, lon: 108.3380, dia_chi: 'TP. Hội An, Quảng Nam / Đà Nẵng', thanh_pho: 'Hội An', aliases: ['hoi an', 'quang nam'] },
  { ten: 'Ninh Bình', lat: 20.2506, lon: 105.9745, dia_chi: 'TP. Hoa Lư, Ninh Bình', thanh_pho: 'Ninh Bình', aliases: ['ninh binh', 'trang an', 'tam coc', 'hoa lu'] },
  { ten: 'Thanh Hóa', lat: 19.8067, lon: 105.7852, dia_chi: 'TP. Thanh Hóa, Thanh Hóa', thanh_pho: 'Thanh Hóa', aliases: ['thanh hoa', 'sam son'] },
  { ten: 'Nghệ An', lat: 18.6796, lon: 105.6813, dia_chi: 'TP. Vinh, Nghệ An', thanh_pho: 'Nghệ An', aliases: ['nghe an', 'tp vinh', 'vinh', 'cua lo'] },
  { ten: 'Hà Tĩnh', lat: 18.3428, lon: 105.9057, dia_chi: 'TP. Hà Tĩnh, Hà Tĩnh', thanh_pho: 'Hà Tĩnh', aliases: ['ha tinh'] },
  { ten: 'Quảng Trị', lat: 16.8163, lon: 107.1003, dia_chi: 'TP. Đông Hà / Đồng Hới, Quảng Trị', thanh_pho: 'Quảng Trị', aliases: ['quang tri', 'dong ha', 'quang binh', 'dong hoi', 'phong nha'] },
  { ten: 'Quảng Ngãi', lat: 15.1214, lon: 108.8044, dia_chi: 'TP. Quảng Ngãi, Quảng Ngãi', thanh_pho: 'Quảng Ngãi', aliases: ['quang ngai', 'ly son'] },
  { ten: 'Đắk Lắk', lat: 12.6667, lon: 108.0378, dia_chi: 'TP. Buôn Ma Thuột, Đắk Lắk', thanh_pho: 'Đắk Lắk', aliases: ['dak lak', 'buon ma thuot', 'bmt'] },
  { ten: 'Cà Mau', lat: 9.1768, lon: 105.1524, dia_chi: 'TP. Cà Mau, Cà Mau', thanh_pho: 'Cà Mau', aliases: ['ca mau', 'dat mui'] },
  { ten: 'Vĩnh Long', lat: 10.2537, lon: 105.9722, dia_chi: 'TP. Vĩnh Long, Vĩnh Long', thanh_pho: 'Vĩnh Long', aliases: ['vinh long'] },
  { ten: 'Đồng Tháp', lat: 10.4563, lon: 105.6350, dia_chi: 'TP. Cao Lãnh, Đồng Tháp', thanh_pho: 'Đồng Tháp', aliases: ['dong thap', 'cao lanh', 'sa dec'] },
  { ten: 'Tây Ninh', lat: 11.3100, lon: 106.0983, dia_chi: 'TP. Tây Ninh, Tây Ninh', thanh_pho: 'Tây Ninh', aliases: ['tay ninh', 'nui ba den'] },
  { ten: 'Đồng Nai', lat: 10.9574, lon: 106.8427, dia_chi: 'TP. Biên Hòa, Đồng Nai', thanh_pho: 'Đồng Nai', aliases: ['dong nai', 'bien hoa'] },
  { ten: 'Điện Biên', lat: 21.3860, lon: 103.0230, dia_chi: 'TP. Điện Biên Phủ, Điện Biên', thanh_pho: 'Điện Biên', aliases: ['dien bien', 'dien bien phu'] },
  { ten: 'Sơn La', lat: 21.3256, lon: 103.9188, dia_chi: 'TP. Sơn La / Mộc Châu, Sơn La', thanh_pho: 'Sơn La', aliases: ['son la', 'moc chau'] },
  { ten: 'Lai Châu', lat: 22.3864, lon: 103.4703, dia_chi: 'TP. Lai Châu, Lai Châu', thanh_pho: 'Lai Châu', aliases: ['lai chau'] },
  { ten: 'Cao Bằng', lat: 22.6657, lon: 106.2579, dia_chi: 'TP. Cao Bằng, Cao Bằng', thanh_pho: 'Cao Bằng', aliases: ['cao bang', 'ban gioc'] },
  { ten: 'Lạng Sơn', lat: 21.8537, lon: 106.7615, dia_chi: 'TP. Lạng Sơn, Lạng Sơn', thanh_pho: 'Lạng Sơn', aliases: ['lang son', 'mau son'] },
  { ten: 'Tuyên Quang', lat: 21.8236, lon: 105.2180, dia_chi: 'TP. Tuyên Quang / Hà Giang, Tuyên Quang', thanh_pho: 'Tuyên Quang', aliases: ['tuyen quang', 'ha giang', 'dong van'] },
  { ten: 'Thái Nguyên', lat: 21.5942, lon: 105.8482, dia_chi: 'TP. Thái Nguyên, Thái Nguyên', thanh_pho: 'Thái Nguyên', aliases: ['thai nguyen', 'ho nui coc'] },
  { ten: 'Phú Thọ', lat: 21.3227, lon: 105.4020, dia_chi: 'TP. Việt Trì, Phú Thọ', thanh_pho: 'Phú Thọ', aliases: ['phu tho', 'viet tri', 'den hung'] },
  { ten: 'Bắc Ninh', lat: 21.1861, lon: 106.0763, dia_chi: 'TP. Bắc Ninh, Bắc Ninh', thanh_pho: 'Bắc Ninh', aliases: ['bac ninh'] },
  { ten: 'Hưng Yên', lat: 20.6464, lon: 106.0511, dia_chi: 'TP. Hưng Yên, Hưng Yên', thanh_pho: 'Hưng Yên', aliases: ['hung yen', 'pho hien'] },
];

let cachedPlacesIndex: Array<{
  id: string;
  name: string;
  normName: string;
  city: string;
  normCity: string;
  address: string;
  normAddr: string;
  lat: number;
  lon: number;
  rating: number | null;
  priceFrom: number | null;
  isCuratedReal: boolean;
}> | null = null;
let cachedPlacesAt = 0;

async function getPlacesIndex() {
  if (cachedPlacesIndex && Date.now() - cachedPlacesAt < 5 * 60_000) return cachedPlacesIndex;
  const rows = await sequelize.query<any>(
    `SELECT id, name, city, address, latitude, longitude, rating, price_from,
            COALESCE((catalog_metadata->>'isCuratedReal')::boolean, false) AS is_curated_real
     FROM places
     WHERE status = 'APPROVED' AND latitude IS NOT NULL AND longitude IS NOT NULL`,
    { type: QueryTypes.SELECT },
  );
  cachedPlacesIndex = rows
    .map((r) => ({
      id: String(r.id),
      name: String(r.name || '').trim(),
      normName: stripAccents(r.name),
      city: String(r.city || '').trim(),
      normCity: stripAccents(r.city),
      address: String(r.address || '').trim(),
      normAddr: stripAccents(r.address),
      lat: Number(r.latitude),
      lon: Number(r.longitude),
      rating: r.rating != null ? Number(r.rating) : null,
      priceFrom: r.price_from != null ? Number(r.price_from) : null,
      isCuratedReal: Boolean(r.is_curated_real),
    }))
    .filter((r) => r.name && Number.isFinite(r.lat) && Number.isFinite(r.lon));
  cachedPlacesAt = Date.now();
  return cachedPlacesIndex;
}

/**
 * Tìm địa điểm thực tế trong hệ thống (ưu tiên địa danh nổi tiếng + 10.800 địa điểm trong bảng `places`).
 * Hỗ trợ tìm không dấu và ưu tiên gần vị trí `near` nếu có.
 */
export async function searchNavigationTargets(rawQuery: string, near?: Point | null, limit = 6): Promise<NavPlaceMatch[]> {
  const q = stripAccents(rawQuery);
  if (q.length < 2) return [];
  const tokens = q.split(' ').filter((w) => w.length >= 2);
  const scored: Array<{ score: number; item: NavPlaceMatch }> = [];
  const seenKeys = new Set<string>();

  // 1) Khớp địa danh tiêu biểu trước (độ chính xác cao với tên ngắn như "Chợ Hàn", "Cầu Rồng", "Hồ Gươm")
  for (const lm of ICONIC_LANDMARKS) {
    const normTen = stripAccents(lm.ten);
    const allNames = [normTen, ...(lm.aliases || []).map(stripAccents)];
    let s = 0;
    if (allNames.some((n) => n === q)) s = 1200;
    else if (allNames.some((n) => n.includes(q) || q.includes(n))) s = 950;
    else if (tokens.length > 0 && tokens.every((tk) => (normTen + ' ' + stripAccents(lm.thanh_pho || '')).includes(tk))) s = 780;
    if (s > 0) {
      if (near) {
        const distKm = haversineMeters(near, { lat: lm.lat, lon: lm.lon }) / 1000;
        if (distKm < 25) s += Math.max(0, 60 - distKm * 2);
      }
      const key = `${lm.lat.toFixed(4)},${lm.lon.toFixed(4)}:${normTen}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        scored.push({ score: s, item: { ten: lm.ten, lat: lm.lat, lon: lm.lon, dia_chi: lm.dia_chi, thanh_pho: lm.thanh_pho, url: null } });
      }
    }
  }

  // 2) Khớp toàn bộ 10.800 địa điểm trong bảng `places`
  const index = await getPlacesIndex().catch(() => []);
  for (const p of index) {
    let s = 0;
    if (p.normName === q) s = 1100;
    else if (p.normName.startsWith(q)) s = 920;
    else if (p.normName.includes(q)) s = 820 - Math.min(120, p.normName.length);
    else if (p.normAddr.includes(q)) s = 680;
    else if (tokens.length > 0 && tokens.every((tk) => p.normName.includes(tk) || p.normCity.includes(tk) || p.normAddr.includes(tk))) {
      const nameHits = tokens.filter((tk) => p.normName.includes(tk)).length;
      if (nameHits > 0) s = 540 + nameHits * 55 - Math.min(80, p.normName.length * 0.5);
    }

    if (s > 0) {
      if (p.isCuratedReal) s += 140;
      if (p.rating) s += p.rating * 6;
      if (near) {
        const distKm = haversineMeters(near, { lat: p.lat, lon: p.lon }) / 1000;
        if (distKm < 25) s += Math.max(0, 80 - distKm * 3);
      }
      const key = `${p.lat.toFixed(4)},${p.lon.toFixed(4)}:${p.normName}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        scored.push({
          score: s,
          item: {
            ten: p.name,
            lat: p.lat,
            lon: p.lon,
            dia_chi: p.address,
            thanh_pho: p.city,
            url: `/places/${p.id}`,
            diem: p.rating,
            gia_tu: p.priceFrom,
          },
        });
      }
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((x) => x.item);
}

export async function findPlacesByName(body: any) {
  const text = typeof body?.q === 'string' ? body.q.trim().replace(/[\\%_]/g, ' ') : '';
  if (text.length < 2 || text.length > 100) throw new HttpError(400, 'Gõ từ 2 đến 100 ký tự.', 'PLACE_QUERY_INVALID');
  const matches = await searchNavigationTargets(text, null, 8);
  return matches.map((m) => ({
    ten: m.thanh_pho && !stripAccents(m.ten).includes(stripAccents(m.thanh_pho)) ? `${m.ten} (${m.thanh_pho})` : m.ten,
    lat: m.lat,
    lon: m.lon,
  }));
}
