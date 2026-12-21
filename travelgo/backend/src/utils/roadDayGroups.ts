import type { RoadTimes } from '../services/roadNetworkService.js';

/**
 * Chia lại điểm tham quan giữa các ngày theo thời gian đi đường thật (khách sạn → các điểm → khách sạn).
 * Bắt đầu từ cách chia theo hướng có sẵn, rồi đổi hoặc chuyển điểm giữa hai ngày khi tổng thời gian đi giảm.
 * Trả nguyên cách chia cũ nếu có điểm chưa có tuyến đường bộ.
 */
export interface DayLoad<T> {
  /** Số phút cần ở mỗi điểm; mặc định 90. */
  minutes?: (place: T) => number;
  /** Số phút tham quan và đi lại được của từng ngày. Có ngày ngắn (đến muộn, về sớm) thì thứ tự ngày được giữ. */
  available?: number[];
  maxPerDay?: number;
  /** Điểm chỉ đi buổi tối: không chiếm quỹ giờ ban ngày. */
  evening?: (place: T) => boolean;
  /** Số phút còn lại sau bữa tối của từng ngày; 0 nếu đã rời đi. */
  eveningMinutes?: number[];
}
export function regroupDaysByRoad<T>(days: T[][], roads: RoadTimes, hotel?: unknown, load: DayLoad<T> = {}): T[][] {
  const places = days.flat();
  if (days.length < 2 || places.length < 3) return days;
  if (!places.every((a, i) => places.every((b, j) => i === j || roads.leg(a, b)))) return days;
  const start = hotel && places.every(p => roads.leg(hotel, p) && roads.leg(p, hotel)) ? hotel : undefined;
  const average = places.length / days.length;
  const stay = new Map(places.map(p => [p, load.minutes?.(p) ?? 90]));
  const total = places.reduce((n, p) => n + stay.get(p)!, 0);
  const available = load.available?.length === days.length ? load.available : undefined;
  const uneven = !!available && new Set(available).size > 1, room = available?.reduce((a, b) => a + b, 0) || 1;
  const most = Math.min(Math.ceil(average) + (uneven ? 2 : 1), load.maxPerDay ?? Infinity), least = uneven ? 0 : Math.max(1, Math.floor(average) - 1);
  const seconds = (a: unknown, b: unknown) => roads.leg(a, b)!.seconds;

  /** Thứ tự ngắn nhất trong ngày: thử hết khi ít điểm, nhiều hơn thì chọn điểm gần nhất kế tiếp. */
  const route = (day: T[]): { order: T[]; cost: number } => {
    if (!day.length) return { order: day, cost: 0 };
    let best = { order: day, cost: Infinity };
    const walk = (order: T[], rest: T[], cost: number) => {
      if (cost >= best.cost) return;
      const last = order[order.length - 1];
      if (!rest.length) {
        const full = cost + (start ? seconds(last, start) : 0);
        if (full < best.cost) best = { order, cost: full };
        return;
      }
      const from = last ?? start;
      const next = rest.map(p => ({ p, s: from ? seconds(from, p) : 0 })).sort((a, b) => a.s - b.s);
      for (const { p, s } of day.length > 6 && from ? next.slice(0, 1) : next) walk([...order, p], rest.filter(x => x !== p), cost + s);
    };
    walk([], day, 0);
    return best;
  };
  const memo = new Map<string, number>();
  const ids = new Map(places.map((p, i) => [p, i]));
  const cost = (day: T[]) => {
    const key = day.map(p => ids.get(p)!).sort((a, b) => a - b).join(',');
    if (!memo.has(key)) memo.set(key, route(day).cost);
    return memo.get(key)!;
  };
  // Cộng ngày dài nhất để không dồn hết điểm xa vào một ngày; mỗi ngày nên có lượng tham quan tương xứng quỹ giờ,
  // và vượt quỹ giờ thì phạt nặng vì điểm cuối sẽ không xếp được.
  const score = (plan: T[][]) => {
    const costs = plan.map(cost);
    return costs.reduce((a, b) => a + b, 0) + Math.max(...costs) + plan.reduce((n, day, i) => {
      const work = day.reduce((sum, p) => sum + stay.get(p)!, 0), target = uneven ? total * available![i] / room : total / days.length;
      const daytime = day.filter(p => !load.evening?.(p));
      const over = available ? Math.max(0, daytime.reduce((sum, p) => sum + stay.get(p)!, 0) * 60 + cost(daytime) + daytime.length * 720 - available[i] * 60) : 0;
      // Buổi tối không đủ giờ cho các điểm buổi tối của ngày đó (mỗi điểm cộng 20 phút đi và nghỉ).
      const nights = day.filter(p => load.evening?.(p)).reduce((sum, p) => sum + stay.get(p)! + 20, 0);
      const evening = load.eveningMinutes?.[i] ?? Infinity;
      const lost = evening <= 0 ? 2 * (day.length - daytime.length) : nights > evening ? 1 : 0;
      return n + 600 * ((work - target) / 90) ** 2 + 3 * over + 14_400 * lost;
    }, 0);
  };

  let current = days.map(day => [...day]), currentScore = score(current);
  for (let round = 0; round < 12; round++) {
    let best: T[][] | undefined, bestScore = currentScore - 60; // đổi phải lợi ít nhất một phút
    const consider = (plan: T[][]) => { const s = score(plan); if (s < bestScore) { best = plan; bestScore = s; } };
    for (let a = 0; a < current.length; a++) for (let b = 0; b < current.length; b++) {
      if (a === b) continue;
      for (const p of current[a]) {
        if (current[a].length > least && current[b].length < most)
          consider(current.map((day, i) => i === a ? day.filter(x => x !== p) : i === b ? [...day, p] : day));
        if (a < b) for (const q of current[b])
          consider(current.map((day, i) => i === a ? day.map(x => x === p ? q : x) : i === b ? day.map(x => x === q ? p : x) : day));
      }
    }
    if (!best) break;
    current = best; currentScore = bestScore;
  }
  // Ngày đi ít đường nhất xếp trước, như cách chia cũ: nhẹ cho ngày đầu nhận phòng. Ngày trống (nếu có) để cuối.
  if (uneven) return current.map(day => route(day).order);
  return current.map(route).sort((a, b) => Number(!a.order.length) - Number(!b.order.length) || a.cost - b.cost).map(day => day.order);
}
