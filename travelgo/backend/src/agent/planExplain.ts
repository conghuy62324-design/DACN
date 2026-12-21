import { cachedReviewSignals, praiseText, starsText } from '../services/reviewSignals.js';
import { GeoService } from '../services/geoService.js';

const ok = (p: any) => typeof p?.latitude === 'number' && typeof p?.longitude === 'number' && Number.isFinite(p.latitude) && Number.isFinite(p.longitude);
const km = (n: number) => n < 10 ? n.toFixed(1).replace('.', ',') : String(Math.round(n));

/**
 * Giải thích ngắn vì sao chọn khách sạn (theo đánh giá thật của khách) và quãng đường từng ngày,
 * để khách thấy lịch đi theo một chiều, không vòng vèo.
 */
export function planWhyText(plan: any): string {
  const lines: string[] = [];
  const signals = cachedReviewSignals();
  const hotel = plan?.hotelSuggestion;
  const sig = hotel?.id ? signals?.get(hotel.id) : undefined;
  if (hotel?.name && sig) {
    const praise = praiseText(sig, 3);
    lines.push(`**Chỗ ở:** ${hotel.name} — khách chấm ${starsText(sig)}${praise ? `, hay khen ${praise}` : ''}.`);
  }
  const days = (plan?.days || []).map((d: any) => {
    const stops = (d.activities || []).filter((a: any) => a.category !== 'hotel' && ok(a));
    const pts = [...(ok(hotel) ? [hotel] : []), ...stops, ...(ok(hotel) ? [hotel] : [])];
    let total = 0; for (let i = 1; i < pts.length; i++) total += GeoService.calculateHaversineDistance(pts[i - 1], pts[i]);
    const sights = (d.activities || []).filter((a: any) => a.category === 'sightseeing').length;
    return sights ? `Ngày ${d.dayNumber}: ${sights} điểm, khoảng ${km(total)} km` : '';
  }).filter(Boolean);
  if (days.length) lines.push(`**Lộ trình:** mỗi ngày gom các điểm gần nhau và đi theo một chiều, ăn ở quán thuận đường (${days.join('; ')}, tính đường chim bay gồm cả đi về chỗ ở).`);
  return lines.length ? '\n' + lines.join('\n') : '';
}
