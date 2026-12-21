/**
 * Thời gian đi thực tế từ thời gian "đường trống" của máy tìm đường.
 *
 * GraphHopper tính theo tốc độ cho phép của từng loại đường, nên trong phố thường nhanh hơn Google 1,3–2 lần
 * (đèn đỏ, xe đông, quay đầu). Ở đây nhân thêm hệ số theo cỡ thành phố, phương tiện và giờ trong ngày:
 * - Hà Nội, TP. Hồ Chí Minh: phố đông nhất, giờ cao điểm chậm rõ.
 * - Các thành phố du lịch khác: đông vừa.
 * - Chặng dài (ra ngoại ô, lên đèo): chỉ phần đầu trong phố bị chậm, phần còn lại gần với tốc độ đường.
 * Cộng thêm thời gian khởi hành/đèn đỏ cho mỗi chặng. Đây là ước lượng theo giờ, không phải dữ liệu kẹt xe trực tiếp.
 */
export type TrafficMode = 'car' | 'motorbike';

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase();
const BIG = /\b(?:ha noi|ho chi minh|sai gon|hcm)\b/;

/** Hệ số [ô tô, xe máy] cho giờ thường và giờ cao điểm. */
const FACTORS = {
  big: { normal: [1.7, 1.55], peak: [2.3, 1.9] },
  city: { normal: [1.3, 1.25], peak: [1.55, 1.4] },
} as const;

/** Giờ cao điểm ngày thường: 7:00–8:59 và 16:30–18:59 (phút trong ngày). Cuối tuần nhẹ hơn một nửa. */
export function peakShare(minute: number | undefined, date?: string): number {
  if (minute === undefined) return 0;
  const peak = (minute >= 420 && minute < 540) || (minute >= 990 && minute < 1140);
  if (!peak) return 0;
  const day = date ? new Date(`${date}T00:00:00Z`).getUTCDay() : 1;
  return day === 0 || day === 6 ? 0.5 : 1;
}

/** Nội thành Hà Nội hoặc TP. Hồ Chí Minh theo tọa độ (cho API chỉ đường, nơi không có tên thành phố). */
export const inBigCity = (lat: number, lon: number) =>
  (lat > 20.9 && lat < 21.12 && lon > 105.72 && lon < 105.95) || (lat > 10.68 && lat < 10.92 && lon > 106.58 && lon < 106.85);

/** Số giây đi thực tế cho một chặng. `minute`: giờ khởi hành (phút trong ngày), nếu biết. `city`: tên thành phố hoặc `true` nếu là Hà Nội/TP.HCM. */
export function trafficSeconds(seconds: number, meters: number, city: string | boolean, mode: TrafficMode, minute?: number, date?: string): number {
  if (meters < 50) return seconds;
  const big = typeof city === 'boolean' ? city : BIG.test(plain(city || ''));
  const table = big ? FACTORS.big : FACTORS.city, i = mode === 'motorbike' ? 1 : 0;
  const share = peakShare(minute, date), urban = table.normal[i] + (table.peak[i] - table.normal[i]) * share;
  // Khoảng 8 km đầu là đường phố; phần xa hơn (quốc lộ, đèo) chỉ chậm thêm 10%.
  const inTown = Math.min(meters, 8000), factor = (inTown * urban + Math.max(0, meters - 8000) * 1.1) / meters;
  return Math.round(seconds * factor + 90); // + ~1,5 phút khởi hành, đèn đỏ, vào bãi
}
