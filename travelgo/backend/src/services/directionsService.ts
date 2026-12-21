/**
 * Chỉ đường từng bước cho bản đồ. Tọa độ đi trong body POST, không lưu và không ghi log.
 * GraphHopper chỉ nghe 127.0.0.1; trình duyệt luôn đi qua backend.
 */
import http from 'node:http';
import { placeAccess, type PlaceAccess } from '../utils/placeTraits.js';
import { loadRoadTimes } from './roadNetworkService.js';
import { inBigCity, trafficSeconds } from '../utils/trafficModel.js';
import { HttpError } from '../utils/httpError.js';

type Profile = 'car' | 'motorbike' | 'foot';
interface Point { lat: number; lon: number }
const routerPort = () => Number(process.env.HUGO_ROUTER_PORT || 8989);

function parsePoint(value: any): Point | null {
  const lat = value?.lat, lon = value?.lon;
  return typeof lat === 'number' && typeof lon === 'number' && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}

function getJson(path: string): Promise<{ status: number; body: any }> {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port: routerPort(), path, timeout: 8000 }, res => {
      const chunks: Buffer[] = [];
      let size = 0;
      res.on('data', (c: Buffer) => { size += c.length; if (size > 8_000_000) req.destroy(new Error('too large')); else chunks.push(c); });
      res.on('end', () => { try { resolve({ status: res.statusCode || 0, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) }); } catch (error) { reject(error); } });
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}

/** Loại rẽ của GraphHopper (sign) -> câu tiếng Việt. */
const SIGNS: Record<number, string> = {
  [-98]: 'Quay đầu', [-8]: 'Quay đầu bên trái', [-7]: 'Đi giữ bên trái', [-3]: 'Rẽ gắt sang trái', [-2]: 'Rẽ trái', [-1]: 'Rẽ nhẹ sang trái', 0: 'Đi thẳng',
  1: 'Rẽ nhẹ sang phải', 2: 'Rẽ phải', 3: 'Rẽ gắt sang phải', 4: 'Bạn đã đến nơi', 5: 'Điểm dừng', 6: 'Vào vòng xuyến', 7: 'Đi giữ bên phải', 8: 'Quay đầu bên phải',
};
function stepText(sign: number, street: string, fallback: string, exit?: number): string {
  const action = SIGNS[sign];
  if (!action) return fallback;
  if (sign === 4 || sign === 5) return action;
  const full = sign === 6 && exit ? `${action}, ra ở lối thứ ${exit}` : action;
  return street ? `${full} ${sign === 0 ? 'trên' : 'vào'} ${street}` : full;
}
const beyond = (access: PlaceAccess | undefined) => access ? { kind: access.kind, name: access.name, minutes: access.minutes, lat: access.station.latitude, lon: access.station.longitude } : null;

export async function findRoute(body: any) {
  const start = parsePoint(body?.from), target = parsePoint(body?.to);
  if (!start || !target) throw new HttpError(400, 'Tọa độ không hợp lệ.', 'ROUTE_POINT_INVALID');
  let fromAccess = placeAccess(start.lat, start.lon), toAccess = placeAccess(target.lat, target.lon);
  // Cùng một đảo hoặc cùng đỉnh núi: đi lại tại chỗ, không quay về bến.
  if (fromAccess && toAccess && fromAccess.name === toAccess.name) fromAccess = toAccess = undefined;
  const from = fromAccess ? { lat: fromAccess.station.latitude, lon: fromAccess.station.longitude } : start;
  const to = toAccess ? { lat: toAccess.station.latitude, lon: toAccess.station.longitude } : target;
  let profile: Profile = ['car', 'motorbike', 'foot'].includes(body?.profile) ? body.profile : 'car';
  const search = new URLSearchParams([['point', `${from.lat},${from.lon}`], ['point', `${to.lat},${to.lon}`],
    ['profile', profile], ['points_encoded', 'false'], ['instructions', 'true'], ['locale', 'vi']]);
  const ask = async () => {
    try { return await getJson(`/route?${search}`); }
    catch { throw new HttpError(503, 'Máy chủ tìm đường chưa bật.', 'ROUTER_UNAVAILABLE'); }
  };
  let answer = await ask();
  // Máy chủ tìm đường cũ chưa có cấu hình xe máy: lấy đường ô tô và báo đúng loại đường trong `profile`.
  if (profile === 'motorbike' && answer.status === 400 && /profile/i.test(String(answer.body?.message ?? ''))) {
    profile = 'car';
    search.set('profile', profile);
    answer = await ask();
  }
  const path = answer.body?.paths?.[0];
  if (answer.status !== 200 || !path) throw new HttpError(422, 'Không tìm được đường giữa hai điểm này.', 'ROUTE_NOT_FOUND');
  // Thời gian đường trống của máy tìm đường nhân hệ số đèn đỏ, xe đông (giờ thường), cùng cách tính với lịch trình.
  const free = path.time / 1000, big = inBigCity(from.lat, from.lon) || inBigCity(to.lat, to.lon);
  const total = profile === 'foot' ? free : trafficSeconds(free, path.distance, big, profile === 'motorbike' ? 'motorbike' : 'car');
  const scale = free > 0 ? total / free : 1;
  return {
    profile,
    meters: Math.round(path.distance),
    seconds: Math.round(total),
    /** Thời gian khi đường trống, không tính kẹt xe. */
    freeFlowSeconds: Math.round(free),
    points: (path.points.coordinates as number[][]).map(([lon, lat]) => [lat, lon]),
    /** Chặng cáp treo hoặc tàu nối với đường bộ; `minutes` là giả định, chưa tính trong `seconds`. */
    before: beyond(fromAccess),
    after: beyond(toAccess),
    steps: ((path.instructions ?? []) as any[]).map(i => {
      const street = typeof i.street_name === 'string' ? i.street_name : '', sign = Number(i.sign) || 0;
      return {
        sign, street,
        text: sign === 4 && toAccess ? `Đến ${toAccess.name}, ${toAccess.kind === 'cable' ? 'đi cáp treo' : toAccess.kind === 'boat' ? 'đi tàu' : 'đi xe trung chuyển'} tiếp tới điểm tham quan`
          : stepText(sign, street, String(i.text ?? ''), Number(i.exit_number) || undefined),
        meters: Math.round(i.distance), seconds: Math.round(i.time / 1000 * scale), from: i.interval?.[0] ?? 0, to: i.interval?.[1] ?? 0,
      };
    }),
  };
}

/** Phút đi giữa mọi cặp điểm (tối đa 12), dùng để sắp lại thứ tự trong ngày. */
export async function findMinutes(body: any) {
  const points = Array.isArray(body?.points) ? body.points.map(parsePoint) : [];
  if (points.length < 2 || points.length > 12 || points.some((p: Point | null) => !p)) throw new HttpError(400, 'Cần từ 2 đến 12 điểm có tọa độ hợp lệ.', 'ROUTE_POINT_INVALID');
  const spots = (points as Point[]).map(p => ({ latitude: p.lat, longitude: p.lon }));
  const roads = await loadRoadTimes(spots, body?.profile === 'motorbike' ? 'motorbike' : 'car', 4000);
  if (!roads) throw new HttpError(503, 'Máy chủ tìm đường chưa bật.', 'ROUTER_UNAVAILABLE');
  const mode = body?.profile === 'motorbike' ? 'motorbike' : 'car';
  return { minutes: spots.map(a => spots.map(b => { const leg = roads.leg(a, b); return leg ? Math.round(trafficSeconds(leg.seconds, leg.meters, inBigCity(a.latitude, a.longitude), mode) / 60) : null; })) };
}
