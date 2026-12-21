/** Toán dẫn đường: chiếu vị trí lên tuyến, tìm chỗ rẽ kế tiếp, quãng đường còn lại. Hàm thuần, không phụ thuộc React. */
import type { GeoPoint, LatLon, RouteStep } from './roads';

const RAD = Math.PI / 180;
export const ARRIVE_M = 40;
export const OFF_ROUTE_M = 45;

/** Số mét từ đầu tuyến tới từng điểm. */
export function cumulative(points: LatLon[]): number[] {
  const out = [0];
  for (let i = 1; i < points.length; i++) {
    const [la, lo] = points[i - 1], [lb, lob] = points[i];
    out.push(out[i - 1] + Math.hypot((lob - lo) * 111320 * Math.cos(((la + lb) / 2) * RAD), (lb - la) * 110540));
  }
  return out;
}

/** `along`: số mét đã đi dọc tuyến; `off`: độ lệch khỏi tuyến; `at`: điểm trên tuyến gần nhất. */
export function project(p: GeoPoint, points: LatLon[], cum: number[]): { along: number; off: number; at: LatLon } {
  const kx = 111320 * Math.cos(p.lat * RAD), ky = 110540;
  let best = { along: 0, off: points.length ? Math.hypot((points[0][1] - p.lon) * kx, (points[0][0] - p.lat) * ky) : Infinity, at: points[0] ?? ([p.lat, p.lon] as LatLon) };
  for (let i = 1; i < points.length; i++) {
    const ax = (points[i - 1][1] - p.lon) * kx, ay = (points[i - 1][0] - p.lat) * ky;
    const dx = (points[i][1] - p.lon) * kx - ax, dy = (points[i][0] - p.lat) * ky - ay, len = dx * dx + dy * dy;
    const t = len ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / len)) : 0;
    const off = Math.hypot(ax + t * dx, ay + t * dy);
    if (off < best.off) best = {
      along: cum[i - 1] + t * (cum[i] - cum[i - 1]), off,
      at: [points[i - 1][0] + t * (points[i][0] - points[i - 1][0]), points[i - 1][1] + t * (points[i][1] - points[i - 1][1])],
    };
  }
  return best;
}

/** Chỗ rẽ kế tiếp phía trước: lệnh của bước k thực hiện tại điểm đầu của bước đó. */
export function nextManeuver(steps: RouteStep[], cum: number[], along: number): { index: number; meters: number } | null {
  if (!steps.length) return null;
  for (let k = 1; k < steps.length; k++) {
    const at = cum[Math.min(steps[k].from, cum.length - 1)];
    if (at - along > 5) return { index: k, meters: at - along };
  }
  return { index: steps.length - 1, meters: Math.max(0, (cum[cum.length - 1] ?? 0) - along) };
}
