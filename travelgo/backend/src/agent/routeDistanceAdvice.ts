/**
 * "Hà Nội đi Hạ Long bao nhiêu km?", "Sài Gòn đi Vũng Tàu đi ô tô mất bao lâu?":
 * trả lời quãng đường và thời gian bằng máy chủ tìm đường (GraphHopper), không dùng câu viết sẵn.
 * Router tắt thì intercityOptions tự ước lượng theo đường chim bay × 1,35, và câu trả lời nói rõ là ước lượng.
 */
import { normalizeVietnamese, travelLocations } from './vietnameseNormalizer.js';
import { intercityOptions, type IntercityOption } from '../services/tripCostService.js';
import { resolveLocation } from '../geography/vietnam.js';

const ASKS = /\b(?:bao xa|bao nhieu km|bao nhieu cay so|may km|may cay so|mat bao lau|bao lau|bao nhieu tieng|bao nhieu gio|may tieng|may gio|quang duong|khoang cach|cach nhau)\b/;
const NOT_ROUTE = /\b(?:chi phi|bao nhieu tien|gia ve|tien xang|lich trinh|choi bao lau|o bao lau|nen o|nen choi|bao nhieu ngay|may ngay|san bay)\b/;

/** Hai nơi khách nói tới, theo thứ tự "từ A đi B". */
export function routePair(message: string): [string, string] | null {
  const norm = normalizeVietnamese(message || '').normalized;
  // Bộ chuẩn hoá đổi "km" thành "khuyến mãi", "khoảng" thành "không": nhận câu hỏi trên bản gốc chỉ bỏ dấu.
  const plain = (message || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase();
  if (!ASKS.test(plain) || NOT_ROUTE.test(plain)) return null;
  const names: string[] = [];
  for (const l of travelLocations(norm, 'destination')) {
    const name = resolveLocation(l.geo.catalogName)?.catalogName ?? l.geo.catalogName;
    if (l.geo.id !== 'all' && !names.includes(name)) names.push(name);
  }
  return names.length >= 2 ? [names[0], names[1]] : null;
}

const hours = (h: number) => {
  if (h < 1) return `${Math.max(5, Math.round(h * 12) * 5)} phút`;
  const whole = Math.floor(h), min = Math.round((h - whole) * 60 / 15) * 15;
  return min === 60 ? `${whole + 1} giờ` : min ? `${whole} giờ ${min} phút` : `${whole} giờ`;
};

/** null khi câu không hỏi quãng đường giữa hai nơi có trên bản đồ. */
export async function routeDistanceReply(message: string): Promise<string | null> {
  const pair = routePair(message);
  if (!pair) return null;
  const [from, to] = pair;
  const found = await intercityOptions(from, to, { adults: 1, children: 0 }).catch(() => null);
  if (!found || !found.km) return null;
  const pick = (mode: IntercityOption['mode']) => found.options.find(o => o.mode === mode);
  const car = pick('car'), coach = pick('coach'), plane = pick('plane'), bike = pick('motorbike');
  const island = /phu quoc/.test(normalizeVietnamese(`${from} ${to}`).normalized);
  const lines = [
    car && `- Ô tô riêng: khoảng **${hours(car.hours)}**${island ? ' (gồm khoảng 2,5 giờ tàu/phà ra đảo)' : ''}`,
    coach && `- Xe khách: khoảng **${hours(coach.hours)}** (có dừng nghỉ, đón trả khách)`,
    bike && found.km <= 450 && `- Xe máy: khoảng ${hours(bike.hours)}`,
    plane && `- Máy bay: khoảng ${hours(plane.hours)} tính cả ra sân bay, làm thủ tục`,
  ].filter(Boolean);
  const where = island ? `${from} – ${to} (đường bộ tới bến tàu Hà Tiên)` : `${from} – ${to}`;
  return `**${where}: khoảng ${found.km.toLocaleString('vi-VN')} km đường bộ.**\n\nThời gian mỗi lượt:\n${lines.join('\n')}\n\n` +
    'Quãng đường tính theo bản đồ đường bộ; thời gian còn tùy giờ đi, kẹt xe và thời tiết. Bạn muốn mình tính chi phí chuyến đi hoặc lên lịch trình luôn không?';
}
