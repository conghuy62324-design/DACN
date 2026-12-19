/**
 * Tìm các điểm của một ngày tour để đặt lên bản đồ.
 * Tour chỉ có tiêu đề/mô tả (và đôi khi danh sách tên điểm), không có toạ độ, nên ghép theo TÊN với địa điểm thật
 * trong catalog cùng thành phố. Không khớp thì để trống toạ độ, không tự bịa vị trí.
 */
import type { Place, TourPackage } from '../../types';
import type { SplitDay, SplitStop } from './ItinerarySplitView';

/** Bỏ dấu, chữ thường, chỉ giữ chữ số và khoảng trắng: "Chùa Thiên Mụ" → " chua thien mu ". */
const fold = (s: string) => ` ${(s || '').normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;

/** Các cách gọi một địa điểm: tên đầy đủ, và tên đã bỏ tên thành phố ở cuối ("Đại Nội Huế" → "Đại Nội"). */
function keysOf(place: Place, city: string): string[] {
  const full = fold(place.name);
  const keys = [full];
  const cityKey = fold(city).trim();
  if (cityKey && full.trim().endsWith(` ${cityKey}`)) keys.push(full.replace(new RegExp(` ${cityKey} $`), ' '));
  // Tên quá ngắn (1 từ) dễ khớp nhầm.
  return keys.filter((k) => k.trim().split(' ').length >= 2);
}

type Matched = { title: string; place?: Place };

function matchDay(day: TourPackage['itineraryDays'][number], places: Place[], city: string): Matched[] {
  const named = day.places?.length ? day.places : day.placeRefs?.map(r => r.name);
  if (named?.length) {
    return named.map((name) => {
      const n = fold(name);
      const place = places.find((p) => keysOf(p, city).some((k) => n.includes(k) || k.includes(n)));
      return { title: name, place };
    });
  }
  const text = fold(`${day.title}. ${day.description}`);
  const hits: { at: number; place: Place }[] = [];
  for (const place of places) {
    const at = Math.min(...keysOf(place, city).map((k) => text.indexOf(k)).filter((i) => i >= 0));
    if (Number.isFinite(at)) hits.push({ at, place });
  }
  hits.sort((a, b) => a.at - b.at);
  return hits.filter((h, i) => hits.findIndex((x) => x.place.id === h.place.id) === i).map((h) => ({ title: h.place.name, place: h.place }));
}

/** Ngày tour → dữ liệu cho ItinerarySplitView. */
export function tourSplitDays(tour: TourPackage, places: Place[]): SplitDay[] {
  return (tour.itineraryDays || []).map((day) => ({
    day: day.day,
    title: day.title,
    description: day.description,
    stops: day.schedule?.length ? day.schedule.map((slot, i): SplitStop => {
      const ref = day.placeRefs?.find(r => slot.placeId ? r.placeId === slot.placeId : fold(r.name) === fold(slot.location || slot.title));
      const place = places.find(p => p.id === slot.placeId || fold(p.name) === fold(slot.location || slot.title));
      return {
        id: 'tour-' + day.day + '-' + i, title: slot.title, detail: slot.detail || slot.location,
        time: [slot.time, slot.endTime].filter(Boolean).join(' – '),
        lat: slot.latitude ?? ref?.latitude ?? place?.latitude,
        lng: slot.longitude ?? ref?.longitude ?? place?.longitude,
        tag: place ? CATEGORY[place.category] : slot.location,
      };
    }) : matchDay(day, places, tour.destinationCity).map((m, i): SplitStop => {
      const ref = day.placeRefs?.find(r => fold(r.name) === fold(m.title));
      return {
        id: 'tour-' + day.day + '-' + i,
        title: m.title, detail: m.place?.address,
        tag: m.place ? CATEGORY[m.place.category] : undefined,
        lat: ref?.latitude ?? m.place?.latitude ?? null,
        lng: ref?.longitude ?? m.place?.longitude ?? null,
      };
    }),
  }));
}

const CATEGORY: Record<string, string> = { attraction: 'Tham quan', restaurant: 'Ăn uống', hotel: 'Lưu trú', tour: 'Tour' };
