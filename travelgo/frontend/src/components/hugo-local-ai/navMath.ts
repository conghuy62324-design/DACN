/**
 * Toán dẫn đường (T024): chiếu vị trí lên tuyến, tìm chỗ rẽ kế tiếp, còn lại bao xa, mốc đọc to.
 * Hàm thuần, không phụ thuộc React để test được bằng node.
 */
export interface NavStep { sign: number; text: string; street: string; meters: number; seconds: number; from: number; to: number }
export type LatLon = [number, number];
export interface Pt { lat: number; lon: number }

const RAD = Math.PI / 180;

export function cumulative(points: LatLon[]): number[] {
  const out = [0];
  for (let i = 1; i < points.length; i++) {
    const [la, lo] = points[i - 1], [lb, lob] = points[i];
    const kx = 111320 * Math.cos(((la + lb) / 2) * RAD);
    out.push(out[i - 1] + Math.hypot((lob - lo) * kx, (lb - la) * 110540));
  }
  return out;
}

/** Chiếu điểm lên đường gấp khúc: `along` là số mét đã đi dọc tuyến, `off` là độ lệch khỏi tuyến. */
export function project(p: Pt, points: LatLon[], cum: number[]): { along: number; off: number } {
  if (points.length < 2) return { along: 0, off: points.length ? Math.hypot((points[0][1] - p.lon) * 111320 * Math.cos(p.lat * RAD), (points[0][0] - p.lat) * 110540) : Infinity };
  const kx = 111320 * Math.cos(p.lat * RAD), ky = 110540;
  let best = { along: 0, off: Infinity };
  for (let i = 1; i < points.length; i++) {
    const ax = (points[i - 1][1] - p.lon) * kx, ay = (points[i - 1][0] - p.lat) * ky;
    const bx = (points[i][1] - p.lon) * kx, by = (points[i][0] - p.lat) * ky;
    const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
    const t = len ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / len)) : 0;
    const off = Math.hypot(ax + t * dx, ay + t * dy);
    if (off < best.off) best = { along: cum[i - 1] + t * (cum[i] - cum[i - 1]), off };
  }
  return best;
}

export function bearing(a: Pt, b: Pt): number {
  const y = Math.sin((b.lon - a.lon) * RAD) * Math.cos(b.lat * RAD);
  const x = Math.cos(a.lat * RAD) * Math.sin(b.lat * RAD) - Math.sin(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.cos((b.lon - a.lon) * RAD);
  return (Math.atan2(y, x) / RAD + 360) % 360;
}

export function distanceBetween(a: Pt, b: Pt): number {
  const kx = 111320 * Math.cos(((a.lat + b.lat) / 2) * RAD);
  return Math.hypot((b.lon - a.lon) * kx, (b.lat - a.lat) * 110540);
}

/** Điểm cách `meters` mét theo hướng `deg` (độ, 0 = bắc). */
export function offsetPoint(p: Pt, deg: number, meters: number): Pt {
  return { lat: p.lat + (Math.cos(deg * RAD) * meters) / 110540, lon: p.lon + (Math.sin(deg * RAD) * meters) / (111320 * Math.cos(p.lat * RAD)) };
}

/** Vị trí và hướng đi tại `dist` mét dọc tuyến. */
export function pointAt(points: LatLon[], cum: number[], dist: number): Pt & { heading: number } {
  const d = Math.max(0, Math.min(dist, cum[cum.length - 1] ?? 0));
  let i = 1;
  while (i < points.length - 1 && cum[i] < d) i++;
  const [la, lo] = points[i - 1], [lb, lob] = points[i] ?? points[i - 1];
  const span = cum[i] - cum[i - 1];
  const t = span > 0 ? (d - cum[i - 1]) / span : 0;
  return { lat: la + (lb - la) * t, lon: lo + (lob - lo) * t, heading: bearing({ lat: la, lon: lo }, { lat: lb, lon: lob }) };
}

/** Chỗ rẽ kế tiếp phía trước `along`: lệnh của bước k được thực hiện tại điểm đầu của bước đó. */
export function nextManeuver(steps: NavStep[], cum: number[], along: number): { index: number; meters: number } | null {
  if (!steps.length) return null;
  const total = cum[cum.length - 1] ?? 0;
  for (let k = 1; k < steps.length; k++) {
    const at = cum[Math.min(steps[k].from, cum.length - 1)];
    if (at - along > 3) return { index: k, meters: at - along };
  }
  return { index: steps.length - 1, meters: Math.max(0, total - along) };
}

export function remaining(totalMeters: number, totalSeconds: number, along: number) {
  const meters = Math.max(0, totalMeters - along);
  return { meters, seconds: totalMeters > 0 ? totalSeconds * (meters / totalMeters) : 0 };
}

export const WARN_FAR = 200, WARN_NEAR = 30, ARRIVE_M = 25;

/**
 * Mốc đọc to cho chỗ rẽ `k` cách `meters`: trả '200' hoặc '30' đúng một lần mỗi mốc, mỗi bước; không thì null.
 * Đã ở trong 30 m thì bỏ luôn mốc 200 để không đọc hai câu liền nhau.
 */
export function dueAnnouncement(said: Set<string>, k: number, meters: number): '200' | '30' | null {
  if (meters <= WARN_NEAR) {
    said.add(`${k}:200`);
    if (said.has(`${k}:30`)) return null;
    said.add(`${k}:30`);
    return '30';
  }
  if (meters <= WARN_FAR && !said.has(`${k}:200`)) { said.add(`${k}:200`); return '200'; }
  return null;
}
