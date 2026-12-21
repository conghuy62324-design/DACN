import type { GeneratedItinerary, ItineraryActivity, ItineraryDay, Place } from '../../types';
import { straightMeters } from '../../utils/roads';
import type { MapStop } from './DayRouteMap';
import type { NamedPoint } from './DirectionsScreen';

export const DAY_COLORS = ['#c026d3', '#15803d', '#ea580c', '#7c3aed', '#be123c', '#0f766e', '#a16207'];

export const hasValidCoords = (a?: { latitude?: number | null; longitude?: number | null } | null): boolean =>
  typeof a?.latitude === 'number' && typeof a.longitude === 'number' && Number.isFinite(a.latitude) && Number.isFinite(a.longitude) && (a.latitude !== 0 || a.longitude !== 0);

export const hotelOf = (itinerary: Pick<GeneratedItinerary, 'hotelSuggestion'>): Place | undefined =>
  hasValidCoords(itinerary.hotelSuggestion) ? itinerary.hotelSuggestion : undefined;

const KIND: Record<ItineraryActivity['category'], MapStop['kind']> = { sightseeing: 'sight', food: 'food', hotel: 'hotel', leisure: 'other' };

/** Các nơi có vị trí thật trong ngày, theo đúng thứ tự đi, xuất phát từ khách sạn. */
export function itineraryStops(day: ItineraryDay, hotel?: Place): MapStop[] {
  const stops = (day.activities || []).filter(hasValidCoords).map((a): MapStop => ({
    id: a.id, title: a.title, lat: a.latitude!, lon: a.longitude!, kind: hotel && a.placeId === hotel.id ? 'hotel' : KIND[a.category],
    time: a.expectedStart ? `${a.expectedStart} - ${a.expectedEnd}` : undefined, image: a.imageUrl || undefined,
  }));
  if (!hotel || !stops.length) return stops;
  const start: MapStop = { id: `hotel-${day.dayNumber}`, title: hotel.name, lat: hotel.latitude, lon: hotel.longitude, kind: 'hotel', image: hotel.heroImage };
  const withStart = straightMeters(start, stops[0]) > 30 ? [start, ...stops] : stops;
  // Cuối ngày về lại nơi lưu trú, để thấy đủ vòng ★ → 1 → 2 … → ★.
  const last = withStart[withStart.length - 1];
  return last.kind !== 'hotel' && straightMeters(last, start) > 30 ? [...withStart, { ...start, id: `hotel-end-${day.dayNumber}`, time: undefined }] : withStart;
}

/**
 * Nơi xuất phát gợi ý khi chỉ đường: điểm liền trước trong lịch (chọn sẵn), điểm xuất phát ★ nơi lưu trú,
 * rồi các điểm đã đi trước đó trong ngày. `from` (nếu có) được đưa lên đầu.
 */
export function otherOrigins(stops: MapStop[], at: number, from?: MapStop): NamedPoint[] {
  const target = stops[at], seen = new Set<string>();
  const list = [from, ...stops.slice(0, at).reverse().filter((s) => straightMeters(s, target) > 30).slice(0, 1), stops.find((s) => s.kind === 'hotel'), ...stops.slice(0, at).reverse()];
  const label = (s: MapStop) => (s.kind === 'hotel' ? `★ Điểm xuất phát – ${s.title}` : `${s.title}`);
  return list.filter((s): s is MapStop => {
    if (!s || straightMeters(s, target) <= 30) return false;
    const key = `${s.lat.toFixed(5)},${s.lon.toFixed(5)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).map((s) => ({ id: s.id, name: label(s), lat: s.lat, lon: s.lon }));
}
