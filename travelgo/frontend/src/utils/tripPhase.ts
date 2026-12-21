/**
 * Trạng thái chuyến đi theo ngày, để hiển thị và lọc.
 * Trạng thái lưu trong hệ thống do khách tự bấm "Bắt đầu" / "Kết thúc" (check-in cần trạng thái "đang diễn ra"),
 * nên ở đây không đổi dữ liệu, chỉ tính lại theo ngày hôm nay (giờ Việt Nam).
 */
export type TripPhase = 'upcoming' | 'active' | 'completed' | 'cancelled';

/** Ngày hôm nay theo giờ Việt Nam, dạng YYYY-MM-DD. */
export const todayVN = (now = new Date()) => new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 10);

export function tripPhase(trip: { status: string; startDate: string; endDate: string }, today = todayVN()): TripPhase {
  if (trip.status === 'cancelled' || trip.status === 'completed') return trip.status;
  const start = String(trip.startDate).slice(0, 10), end = String(trip.endDate).slice(0, 10);
  if (end && today > end) return 'completed';
  if (trip.status === 'active' || (start && today >= start)) return 'active';
  return 'upcoming';
}

/** Lời nhắc khi trạng thái đã lưu chưa theo kịp ngày đi. */
export function tripPhaseHint(trip: { status: string; startDate: string; endDate: string }, today = todayVN()): string | null {
  const phase = tripPhase(trip, today);
  if (trip.status === 'upcoming' && phase === 'active') return 'Hôm nay đã tới ngày đi. Bấm "Bắt đầu chuyến đi" để check-in từng điểm.';
  if (trip.status === 'upcoming' && phase === 'completed') return 'Chuyến đi đã qua ngày kết thúc mà chưa được bắt đầu.';
  if (trip.status === 'active' && phase === 'completed') return 'Chuyến đi đã qua ngày kết thúc. Bấm "Kết thúc chuyến đi" để lưu lại.';
  return null;
}
