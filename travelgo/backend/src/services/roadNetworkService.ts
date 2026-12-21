/**
 * Thời gian và quãng đường đường bộ giữa các điểm của một ngày, lấy từ GraphHopper chạy trên máy (127.0.0.1).
 * Dùng cho trình lập lịch. Máy chủ tìm đường tắt hoặc chậm thì trả phần đã có; chỗ thiếu, trình lập lịch tự
 * quay về ước lượng đường chim bay và ghi rõ nguồn.
 */
import http from 'node:http';
import { placeAccess } from '../utils/placeTraits.js';

export type RoadMode = 'car' | 'motorbike';
export interface RoadLeg { meters: number; seconds: number }
export interface RoadPoint { latitude: number; longitude: number }
export interface RoadTimes { leg(from: unknown, to: unknown): RoadLeg | undefined }

const routerPort = () => Number(process.env.HUGO_ROUTER_PORT || 8989);
const enabled = () => process.env.HUGO_PLANNER_ROADS !== '0';
const CONCURRENCY = 6;
const CACHE_MAX = 20_000;
const DOWN_MS = 30_000;
const SLOW_MS = 5_000;

const cache = new Map<string, RoadLeg>();
let downUntil = 0;

const valid = (p: any): p is RoadPoint => typeof p?.latitude === 'number' && Number.isFinite(p.latitude) && Math.abs(p.latitude) <= 90
  && typeof p?.longitude === 'number' && Number.isFinite(p.longitude) && Math.abs(p.longitude) <= 180;
// 5 chữ số thập phân ~ 1 m: đủ để dùng lại kết quả mà không lệch điểm.
const text = (p: RoadPoint) => `${p.latitude.toFixed(5)},${p.longitude.toFixed(5)}`;
/** Nơi xe tới được: đỉnh núi, đảo thì tính tới ga cáp treo hoặc bến tàu. */
const at = (p: RoadPoint) => text(placeAccess(p.latitude, p.longitude)?.station ?? p);

function request(from: RoadPoint, to: RoadPoint, mode: RoadMode, timeoutMs: number): Promise<{ status: number; leg?: RoadLeg }> {
  const query = new URLSearchParams([['point', at(from)], ['point', at(to)], ['profile', mode], ['calc_points', 'false'], ['instructions', 'false']]);
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port: routerPort(), path: `/route?${query}` }, res => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { body += chunk; if (body.length > 200_000) req.destroy(new Error('too large')); });
      res.on('error', reject);
      res.on('end', () => {
        try {
          const path = JSON.parse(body)?.paths?.[0];
          const ok = res.statusCode === 200 && Number.isFinite(path?.distance) && Number.isFinite(path?.time);
          resolve({ status: res.statusCode || 0, leg: ok ? { meters: Math.round(path.distance), seconds: Math.round(path.time / 1000) } : undefined });
        } catch (error) { reject(error); }
      });
    });
    const timer = setTimeout(() => req.destroy(new Error('timeout')), timeoutMs);
    req.on('close', () => clearTimeout(timer));
    req.on('error', reject);
  });
}

/** Tính sẵn mọi cặp điểm (hai chiều, vì đường một chiều làm hai lượt khác nhau) trong `budgetMs`. */
export async function loadRoadTimes(points: unknown[], mode: RoadMode, budgetMs = 1200, maxPoints = 12): Promise<RoadTimes | undefined> {
  if (!enabled() || Date.now() < downUntil) return undefined;
  const unique = [...new Map(points.filter(valid).map(p => [at(p), p])).values()].slice(0, maxPoints);
  if (unique.length < 2) return undefined;
  const deadline = Date.now() + budgetMs;
  const jobs: [RoadPoint, RoadPoint, string][] = [];
  for (const a of unique) for (const b of unique) {
    const key = `${mode}|${at(a)}|${at(b)}`;
    if (a !== b && !cache.has(key)) jobs.push([a, b, key]);
  }
  let unreachable = false;
  const worker = async () => {
    for (let job = jobs.shift(); job && !unreachable; job = jobs.shift()) {
      const left = deadline - Date.now();
      if (left <= 0) { downUntil = Math.max(downUntil, Date.now() + SLOW_MS); return; } // đang quá chậm: đừng bắt lượt lập lịch kế tiếp chờ thêm
      try {
        const { leg } = await request(job[0], job[1], mode, left);
        if (!leg) continue;
        if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
        cache.set(job[2], leg);
      } catch (error) {
        // Chưa bật máy chủ: nghỉ một lúc để các ngày sau không phải chờ lại.
        if (['ECONNREFUSED', 'EACCES', 'ECONNRESET'].includes((error as NodeJS.ErrnoException).code || '')) { unreachable = true; downUntil = Date.now() + DOWN_MS; }
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  const times: RoadTimes = {
    leg: (from, to) => {
      if (!valid(from) || !valid(to)) return undefined;
      const a = at(from), b = at(to);
      if (a === b) return { meters: 0, seconds: text(from) === text(to) ? 0 : 600 }; // cùng bến hoặc cùng ga: đi lại trong khu
      const road = local.get(`${a}|${b}`);
      const beyond = [from, to].reduce((sum, p) => sum + (placeAccess(p.latitude, p.longitude)?.minutes ?? 0), 0);
      return road && beyond ? { meters: road.meters, seconds: road.seconds + beyond * 60 } : road;
    },
  };
  // Chép riêng cho ngày này để việc dọn cache không làm mất chặng giữa chừng.
  const local = new Map<string, RoadLeg>();
  for (const a of unique) for (const b of unique) {
    const leg = cache.get(`${mode}|${at(a)}|${at(b)}`);
    if (leg) local.set(`${at(a)}|${at(b)}`, leg);
  }
  return local.size ? times : undefined;
}

/** Chỉ dùng trong kiểm thử. */
export function resetRoadNetwork() { cache.clear(); downUntil = 0; }
