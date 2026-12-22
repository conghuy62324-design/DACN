/** Đường đi thật giữa hai điểm, lấy qua backend. Tọa độ chỉ đi trong body, kết quả chỉ giữ trong bộ nhớ của trang. */
import { useEffect, useState } from 'react';
import { api } from '../services/api';

export type TravelProfile = 'car' | 'motorbike' | 'foot';
export type LatLon = [number, number];
export interface GeoPoint { lat: number; lon: number }
/** Chặng cáp treo hoặc tàu nối với đường bộ; số phút là giả định. */
export interface AccessLeg extends GeoPoint { kind: 'cable' | 'boat' | 'shuttle'; name: string; minutes: number }
export interface RouteStep { sign: number; text: string; street: string; meters: number; seconds: number; from: number; to: number }
export interface RoadRoute {
  profile: TravelProfile;
  meters: number;
  seconds: number;
  points: LatLon[];
  before: AccessLeg | null;
  after: AccessLeg | null;
  steps: RouteStep[];
}
export interface RouteFailure { code: string; message: string }

const MAX_CACHE = 400;
const CONCURRENCY = 6;
const routes = new Map<string, RoadRoute>();
const pending = new Map<string, Promise<RoadRoute>>();
const waiting: (() => void)[] = [];
let active = 0;

const part = (p: GeoPoint) => `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`;
export const routeKey = (from: GeoPoint, to: GeoPoint, profile: TravelProfile) => `${profile}|${part(from)}|${part(to)}`;

async function inTurn<T>(run: () => Promise<T>): Promise<T> {
  if (active >= CONCURRENCY) await new Promise<void>((resolve) => waiting.push(resolve));
  active += 1;
  try { return await run(); } finally { active -= 1; waiting.shift()?.(); }
}

export function routeFailure(error: any): RouteFailure {
  const data = error?.response?.data ?? error;
  const code = String(data?.code || data?.error?.code || 'ROUTE_FAILED');
  if (code === 'ROUTER_UNAVAILABLE') return { code, message: 'Máy chủ tìm đường chưa bật nên chưa vẽ được đường thật.' };
  if (code === 'ROUTE_NOT_FOUND') return { code, message: 'Không có đường cho loại xe này giữa hai điểm. Bạn thử đổi phương tiện hoặc đi bộ.' };
  if (code === 'ROUTE_RATE_LIMITED') return { code, message: 'Bạn tìm đường quá nhanh, vui lòng thử lại sau ít phút.' };
  return { code, message: 'Chưa tìm được đường. Kiểm tra kết nối rồi thử lại.' };
}

export const knownRoute = (from: GeoPoint, to: GeoPoint, profile: TravelProfile) => routes.get(routeKey(from, to, profile));

export function fetchRoute(from: GeoPoint, to: GeoPoint, profile: TravelProfile): Promise<RoadRoute> {
  const key = routeKey(from, to, profile);
  const known = routes.get(key);
  if (known) return Promise.resolve(known);
  const running = pending.get(key);
  if (running) return running;
  const job = inTurn(async () => {
    const body: any = await api.post('/directions/route', { from: { lat: from.lat, lon: from.lon }, to: { lat: to.lat, lon: to.lon }, profile });
    const route = (body?.data?.data ?? body?.data ?? body) as RoadRoute;
    if (!Array.isArray(route?.points)) throw new Error('ROUTE_FAILED');
    if (routes.size >= MAX_CACHE) routes.delete(routes.keys().next().value as string);
    routes.set(key, route);
    return route;
  }).finally(() => pending.delete(key));
  pending.set(key, job);
  return job;
}

/** Bảng phút đi lại giữa mọi cặp điểm, dùng để sắp thứ tự; null ở cặp không có đường. */
export async function fetchMinutes(points: GeoPoint[], profile: TravelProfile): Promise<(number | null)[][]> {
  const body: any = await api.post('/directions/matrix', { points: points.map(({ lat, lon }) => ({ lat, lon })), profile });
  return (body?.data?.data ?? body?.data ?? body).minutes;
}

export type LegState = { status: 'loading' } | { status: 'ok'; route: RoadRoute } | { status: 'error'; failure: RouteFailure };
export interface Leg { from: GeoPoint; to: GeoPoint }

/** Tải đường cho các chặng đang xem; trả hàm tra trạng thái từng chặng. */
export function useRoadLegs(legs: Leg[], profile: TravelProfile): (from: GeoPoint, to: GeoPoint) => LegState {
  const [failures, setFailures] = useState<Record<string, RouteFailure>>({});
  const [, refresh] = useState(0);
  const keys = legs.map((leg) => routeKey(leg.from, leg.to, profile)).join(';');
  useEffect(() => {
    let live = true;
    setFailures({});
    legs.forEach((leg) => {
      const key = routeKey(leg.from, leg.to, profile);
      if (routes.has(key)) return;
      fetchRoute(leg.from, leg.to, profile).then(
        () => { if (live) refresh((n) => n + 1); },
        (error) => { if (live) setFailures((old) => ({ ...old, [key]: routeFailure(error) })); },
      );
    });
    return () => { live = false; };
    // `keys` đại diện đầy đủ cho legs và profile.
  }, [keys]);
  return (from, to) => {
    const key = routeKey(from, to, profile), route = routes.get(key);
    if (route) return { status: 'ok', route };
    return failures[key] ? { status: 'error', failure: failures[key] } : { status: 'loading' };
  };
}

export function straightMeters(a: GeoPoint, b: GeoPoint): number {
  const rad = Math.PI / 180, dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 12_742_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Tổng phút của một chặng, gồm cả tàu hoặc cáp treo. */
export const legMinutes = (route: RoadRoute) => Math.max(1, Math.round(route.seconds / 60)) + (route.before?.minutes ?? 0) + (route.after?.minutes ?? 0);
export const distanceText = (meters: number) => meters < 950 ? `${Math.max(10, Math.round(meters / 10) * 10)} m`
  : `${(meters / 1000).toLocaleString('vi-VN', { maximumFractionDigits: meters < 99_500 ? 1 : 0 })} km`;
export function minutesText(minutes: number): string {
  const total = Math.max(1, Math.round(minutes));
  return total < 60 ? `${total} phút` : `${Math.floor(total / 60)} giờ${total % 60 ? ` ${total % 60} phút` : ''}`;
}
export const accessText = (access: AccessLeg) => `${access.kind === 'cable' ? 'cáp treo' : access.kind === 'boat' ? 'tàu' : 'xe trung chuyển'} ~${access.minutes} phút`;

/**
 * Link Google Maps đi qua nhiều điểm theo đúng thứ tự (điểm đầu → các điểm dừng → điểm cuối).
 * Google cho tối đa 9 điểm dừng, riêng trình duyệt điện thoại chỉ 3; quá thì chia thành nhiều phần nối tiếp
 * (điểm cuối phần trước là điểm đầu phần sau).
 */
export interface MapsLink { url: string; from: number; to: number }
export const isPhone = () => typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
export function googleMapsTripLinks(points: GeoPoint[], profile: TravelProfile, maxStops = isPhone() ? 3 : 9): MapsLink[] {
  // Bỏ điểm trùng liền nhau; `at` giữ chỉ số gốc để nhãn phần (★ → 3) khớp danh sách ban đầu.
  const at = points.map((_, i) => i).filter((i) => i === 0 || part(points[i]) !== part(points[i - 1])), pts = at.map((i) => points[i]);
  if (pts.length < 2) return [];
  // Google Maps chưa vẽ lộ trình nhiều điểm cho xe hai bánh ở Việt Nam ("outside coverage for two-wheelers"),
  // nên lộ trình cả ngày dùng chế độ ô tô: đường đi gần như trùng, và Google vẽ đủ mọi điểm.
  const mode = profile === 'foot' ? 'walking' : 'driving', span = maxStops + 1, links: MapsLink[] = [];
  for (let start = 0; start < pts.length - 1; start += span) {
    const end = Math.min(pts.length - 1, start + span), stops = pts.slice(start + 1, end);
    const query = new URLSearchParams({ api: '1', origin: part(pts[start]), destination: part(pts[end]), travelmode: mode });
    if (stops.length) query.set('waypoints', stops.map(part).join('|'));
    links.push({ url: `https://www.google.com/maps/dir/?${query}`, from: at[start], to: at[end] });
  }
  return links;
}

export function googleMapsUrl(to: GeoPoint, profile: TravelProfile, from?: GeoPoint | null): string {
  // Một chặng: app Google Maps trên điện thoại có chế độ xe máy; trình duyệt máy tính thì dùng ô tô cho chắc vẽ được đường.
  const query = new URLSearchParams({ api: '1', destination: `${to.lat},${to.lon}`, travelmode: profile === 'foot' ? 'walking' : profile === 'motorbike' && isPhone() ? 'two-wheeler' : 'driving' });
  if (from) query.set('origin', `${from.lat},${from.lon}`);
  return `https://www.google.com/maps/dir/?${query}`;
}
