/**
 * Đo độ "vòng vèo" của lịch trình planner tạo ra (dữ liệu thật trong DB).
 * Mỗi ngày: tuyến = nơi lưu trú → các điểm có toạ độ theo đúng giờ (tham quan, quán ăn, về nghỉ) → nơi lưu trú.
 *  - dư km: (km thực đi / km của thứ tự ngắn nhất cùng các điểm) − 1, đường chim bay;
 *  - cắt nhau: số cặp đoạn đường tự cắt nhau trên bản đồ (hình chữ X = đi ngược lại).
 * Chạy: npx tsx scripts/measureRouteZigzag.mts  [--json out.json]
 */
import { TourPlannerService } from '../src/services/tourPlannerService.js';
import { sequelize } from '../src/config/database.js';

const CITIES = ['Đà Lạt', 'Đà Nẵng', 'Hà Nội', 'Thành phố Hồ Chí Minh', 'Huế', 'Hội An', 'Nha Trang', 'Phú Quốc'];
const R = 6371;
const hv = (a: any, b: any) => { const t = Math.PI / 180, dl = (b.latitude - a.latitude) * t, dn = (b.longitude - a.longitude) * t; const x = Math.sin(dl / 2) ** 2 + Math.cos(a.latitude * t) * Math.cos(b.latitude * t) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };
const len = (pts: any[]) => pts.slice(1).reduce((s, p, i) => s + hv(pts[i], p), 0);
function best(hotel: any, stops: any[]): number {
  if (stops.length > 8) return NaN;
  let min = Infinity;
  const go = (rest: any[], path: any[]) => { if (!rest.length) { min = Math.min(min, len([hotel, ...path, hotel])); return; } rest.forEach((p, i) => go([...rest.slice(0, i), ...rest.slice(i + 1)], [...path, p])); };
  go(stops, []);
  return min;
}
const cross = (p: any, q: any, r: any, s: any) => {
  const o = (a: any, b: any, c: any) => Math.sign((b.longitude - a.longitude) * (c.latitude - a.latitude) - (b.latitude - a.latitude) * (c.longitude - a.longitude));
  return o(p, q, r) * o(p, q, s) < 0 && o(r, s, p) * o(r, s, q) < 0;
};
const crossings = (pts: any[]) => { let n = 0; for (let i = 0; i < pts.length - 1; i++) for (let j = i + 2; j < pts.length - 1; j++) if (!(i === 0 && j === pts.length - 2) && cross(pts[i], pts[i + 1], pts[j], pts[j + 1])) n++; return n; };

const rows: any[] = [];
for (const city of CITIES) {
  const input: any = { departureCity: 'Hà Nội', destinationCity: city, startDate: '2027-01-12', endDate: '2027-01-14', adults: 2, children: 0, totalBudget: 12_000_000, transportation: 'car', preferences: [], pacing: 'balanced', planningVersion: 'TIME_AWARE_V2' };
  let plan: any;
  try { plan = await TourPlannerService.generatePersonalizedItinerary(input, { roadBudgetMs: 5000 }); } catch (e: any) { console.log(city, 'lỗi', e.message); continue; }
  const hotel = plan.hotelSuggestion && Number.isFinite(plan.hotelSuggestion.latitude) ? plan.hotelSuggestion : null;
  for (const day of plan.days) {
    const stops = day.activities.filter((a: any) => Number.isFinite(a.latitude) && Number.isFinite(a.longitude) && a.category !== 'hotel')
      .sort((a: any, b: any) => a.startMinute - b.startMinute)
      .filter((a: any, i: number, all: any[]) => !(i && a.latitude === all[i - 1].latitude && a.longitude === all[i - 1].longitude));
    const uniq = stops.filter((a: any) => !hotel || hv(a, hotel) > 0.05);
    const start = hotel ?? uniq[0];
    if (!start || uniq.length < 2) continue;
    const pts = [start, ...uniq, start];
    const actual = len(pts), opt = best(start, uniq);
    rows.push({ city, day: day.dayNumber, stops: uniq.length, actualKm: +actual.toFixed(1), bestKm: +opt.toFixed(1), excessPct: Math.round((actual / opt - 1) * 100), crossings: crossings(pts), order: uniq.map((a: any) => `${a.expectedStart} ${a.title}`) });
  }
}
await sequelize.close().catch(() => undefined);
for (const r of rows) console.log(`${r.city} ngày ${r.day}: ${r.stops} điểm, ${r.actualKm} km (ngắn nhất ${r.bestKm}), dư ${r.excessPct}%, cắt nhau ${r.crossings}`);
const avg = (k: string) => Math.round(rows.reduce((s, r) => s + r[k], 0) / rows.length * 10) / 10;
console.log(JSON.stringify({ days: rows.length, avgExcessPct: avg('excessPct'), daysOver25pct: rows.filter(r => r.excessPct > 25).length, daysWithCrossing: rows.filter(r => r.crossings > 0).length, totalKm: Math.round(rows.reduce((s, r) => s + r.actualKm, 0)), bestKm: Math.round(rows.reduce((s, r) => s + r.bestKm, 0)) }));
const out = process.argv.indexOf('--json');
if (out > 0) (await import('node:fs')).writeFileSync(process.argv[out + 1], JSON.stringify(rows, null, 1));
