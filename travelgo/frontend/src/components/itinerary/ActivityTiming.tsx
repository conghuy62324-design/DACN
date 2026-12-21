/**
 * Giờ đến, giờ rời, thời gian ở lại và chặng đi giữa hai hoạt động của một ngày.
 * Dùng chung cho thẻ lịch trình của trợ lý AI và trang chi tiết chuyến đi.
 */
import React from 'react';
import { Car } from 'lucide-react';
import { distanceText } from '../../utils/roads';

export interface TimedActivity {
  category?: string;
  title?: string;
  startMinute?: number;
  endMinute?: number;
  expectedStart?: string;
  expectedEnd?: string;
  durationMinutes?: number;
  timeSlot?: string;
  transitBeforeMinutes?: number;
  transitBeforeMeters?: number;
  transitBasis?: string;
  bufferBeforeMinutes?: number;
  latitude?: number | null;
  longitude?: number | null;
}

/** Phút trong ngày → "HH:MM". */
export const clock = (minute: number) => {
  const m = ((Math.round(minute) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
export const durationText = (minutes: number) =>
  minutes < 60 ? `${minutes} phút` : `${Math.floor(minutes / 60)} giờ${minutes % 60 ? ` ${minutes % 60} phút` : ''}`;

const SLOT: Record<string, string> = { morning: 'Buổi sáng', lunch: 'Bữa trưa', afternoon: 'Buổi chiều', dinner: 'Bữa tối', evening: 'Buổi tối', night: 'Buổi tối' };
/** "morning" → "Buổi sáng". */
export const slotLabel = (slot?: string) => (slot ? SLOT[slot] ?? slot : '');

export const isRestActivity = (a: TimedActivity) => /nghỉ ngơi|dự phòng|nhận phòng|trả phòng/i.test(a.title || '');
const hasCoords = (a: TimedActivity) => typeof a.latitude === 'number' && typeof a.longitude === 'number';

/** Nhãn giờ: "Đến 09:53 → Rời 11:23" (khoảng nghỉ thì "14:00 – 14:20"). */
export function timeLabel(a: TimedActivity): string {
  if (a.expectedStart && a.expectedEnd) return isRestActivity(a) ? `${a.expectedStart} – ${a.expectedEnd}` : `Đến ${a.expectedStart} → Rời ${a.expectedEnd}`;
  return slotLabel(a.timeSlot);
}

/** Số phút ở lại một điểm. */
export function stayMinutes(a: TimedActivity): number | undefined {
  return typeof a.startMinute === 'number' && typeof a.endMinute === 'number' ? a.endMinute - a.startMinute : a.durationMinutes;
}

export interface TravelLeg { travel: number; buffer: number; leave: number; arrive: number; spare: number; fromHotel: boolean; meters?: number; road: boolean }

/** Chặng đi tới hoạt động thứ `index`: rời điểm trước lúc nào, chạy bao lâu, tới nơi lúc nào. */
export function travelLeg(activities: TimedActivity[], index: number): TravelLeg | null {
  const a = activities[index];
  if (typeof a?.transitBeforeMinutes !== 'number' || typeof a.startMinute !== 'number') return null;
  const prev = index > 0 ? activities[index - 1] : undefined;
  const travel = a.transitBeforeMinutes, buffer = a.bufferBeforeMinutes ?? 0;
  const leave = prev && typeof prev.endMinute === 'number' ? prev.endMinute : a.startMinute - travel - buffer;
  // Tới nơi = rời + chạy xe + gửi xe/đi bộ vào cổng.
  const arrive = leave + travel + buffer;
  const fromHotel = !activities.slice(0, index).some((x) => hasCoords(x) && x.category !== 'hotel');
  if (travel <= 0 && (a.transitBeforeMeters ?? 0) <= 30) return null;
  return { travel, buffer, leave, arrive, spare: a.startMinute - arrive, fromHotel, meters: a.transitBeforeMeters, road: a.transitBasis === 'ROAD_NETWORK_ETA' };
}

/** Dòng "Rời … → đi … → tới nơi …" đặt trước thẻ hoạt động. */
export const TravelLegRow: React.FC<{ leg: TravelLeg; className?: string }> = ({ leg, className = '' }) => (
  <div className={`flex flex-wrap items-center gap-x-1.5 gap-y-0.5 rounded-lg border border-dashed border-blue-200 bg-blue-50/60 px-2.5 py-1.5 text-[11px] text-blue-900 ${className}`}
    title={leg.road ? 'Tính theo đường thật, cộng thêm đèn đỏ, xe đông theo giờ trong ngày' : 'Ước lượng theo đường chim bay'}>
    <Car className="h-3.5 w-3.5 flex-shrink-0 text-blue-600" />
    <span>Rời {leg.fromHotel ? '★ nơi lưu trú' : 'điểm trước'} <b>{clock(leg.leave)}</b></span>
    <span>→ đi <b>{leg.travel} phút</b>{leg.meters !== undefined ? ` · ${distanceText(leg.meters)}` : ''}{leg.road ? '' : ' (ước lượng)'}{leg.buffer ? ` + ${leg.buffer} phút gửi xe, đi bộ vào` : ''}</span>
    <span>→ tới nơi <b>{clock(leg.arrive)}</b></span>
    {leg.spare >= 15 && <span className="text-slate-500">· còn dư {leg.spare} phút</span>}
  </div>
);

/** Nhãn "Ở lại 1 giờ 15 phút" / "Ăn 75 phút". */
export const StayBadge: React.FC<{ activity: TimedActivity; food?: boolean }> = ({ activity, food }) => {
  const stay = stayMinutes(activity);
  if (!stay || isRestActivity(activity)) return null;
  return <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700">{food ? 'Ăn' : 'Ở lại'} {durationText(stay)}</span>;
};
