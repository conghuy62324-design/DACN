import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { addPin, createMap, fitTo, type Map as MapLibreMap, type Marker as MapLibreMarker } from '../maps/baseMap';
import { drawRoutes, type RoutePath } from '../itinerary/drawRoutes';
import { LangContext, initialLang } from '../hugo-local-ai/i18n';
import type { Position, Target } from '../hugo-local-ai/client';
import {
  BedDouble,
  Bike,
  Car,
  Compass,
  Ship,
  Plane,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  GripVertical,
  MapPin,
  Navigation,
  Plus,
  Search,
  Sparkles,
  Star,
  Utensils,
  X,
  ArrowUp,
  ArrowDown,
  Clock,
  Route,
} from 'lucide-react';
import { GeneratedItinerary, ItineraryActivity, ItineraryDay, Place } from '../../types';

const TurnByTurnMapView = React.lazy(() => import('../hugo-local-ai/MapView'));

const DAY_COLORS = ['#e11d48', '#16a34a', '#2563eb', '#ea580c', '#9333ea', '#0d9488', '#a16207'];

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatClock(totalMinutes: number): string {
  const mins = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
}

function escapeHtml(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function hasValidCoords(a: { latitude?: number | null; longitude?: number | null }): boolean {
  return (
    typeof a.latitude === 'number' &&
    typeof a.longitude === 'number' &&
    Number.isFinite(a.latitude) &&
    Number.isFinite(a.longitude) &&
    (a.latitude !== 0 || a.longitude !== 0)
  );
}

const SEA_ISLAND_RE =
  /(?:đảo\s|hòn\s+tre|hòn\s+tằm|hòn\s+mun|hòn\s+miễu|hòn\s+nội|hòn\s+khô|hòn\s+thơm|hòn\s+móng\s+tay|hòn\s+gầm\s+ghì|hòn\s+mây\s+rút|cù\s+lao|vinwonders\s+nha\s+trang|con\s+sẻ\s+tre|bãi\s+tranh|thủy\s+cung\s+trí\s+nguyên|hang\s+sửng\s+sốt|hang\s+luồn|động\s+thiên\s+cung|ti\s+tốp|lý\s+sơn|cát\s+bà|vịnh\s+lan\s+hạ|vịnh\s+bái\s+tử\s+long)/i;

function isSeaOrIslandActivity(act: ItineraryActivity): boolean {
  if (act.transportKind === 'flight') return true;
  return SEA_ISLAND_RE.test(`${act.title || ''} ${act.description || ''}`);
}

function foldVi(s: string): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const HOTEL_RETURN_RE =
  /\b(?:khach san|ks|ve phong|ve ks|nghi ngoi o phong|nghi trua o phong|nhan phong|tra phong|check.?in|check.?out|quay lai phong|ve noi o|ve cho o|homestay|resort)\b/i;

function isHotelReturnIntent(title: string): boolean {
  return HOTEL_RETURN_RE.test(foldVi(title));
}

/** Recalculate sequential start/end times and transit distances whenever user reorders, adds, or removes stops. */
export function recalculateDaySchedule(day: ItineraryDay): ItineraryDay {
  const activities = day.activities || [];
  if (!activities.length) return { ...day, activities: [] };

  const firstTitle = (activities[0].title || '').toLowerCase();
  const firstIsTransit = /bay từ|đi ô tô|đi xe máy|khởi hành/.test(firstTitle);
  let cursor =
    firstIsTransit && typeof activities[0].startMinute === 'number'
      ? activities[0].startMinute
      : firstIsTransit
        ? Math.max(300, 8 * 60 - Math.min(240, Number(activities[0].durationMinutes) || 60))
        : /ăn sáng|bữa sáng|phở|bún|bánh mì|bánh căn/.test(firstTitle)
          ? 7 * 60 + 30
          : 8 * 60;

  const updated: ItineraryActivity[] = activities.map((act, idx) => {
    let transitMins = 0;
    let distKm: number | undefined;
    if (idx > 0) {
      const prev = activities[idx - 1];
      if (hasValidCoords(prev) && hasValidCoords(act)) {
        const d = haversineKm(prev.latitude!, prev.longitude!, act.latitude!, act.longitude!);
        distKm = Number(Math.max(0.4, d).toFixed(1));
        transitMins = Math.max(5, Math.round((distKm / 28) * 60));
      } else {
        transitMins = 15;
      }
      cursor += transitMins;
    }

    // Neo khung giờ ăn uống tự nhiên (trưa >= 11:30, tối >= 18:00, dạo tối >= 19:45)
    const lowerTitle = (act.title || '').toLowerCase();
    if (act.timeSlot === 'lunch' || /ăn trưa|bữa trưa/.test(lowerTitle)) {
      cursor = Math.max(cursor, 11 * 60 + 30);
    } else if (act.timeSlot === 'dinner' || /ăn tối|bữa tối/.test(lowerTitle)) {
      cursor = Math.max(cursor, 18 * 60);
    } else if (act.timeSlot === 'evening') {
      cursor = Math.max(cursor, 19 * 60 + 45);
    }

    const duration = Math.max(30, Number(act.durationMinutes) || (act.category === 'food' ? 75 : 90));
    const startMinute = cursor;
    const endMinute = cursor + duration;
    cursor = endMinute;

    const timeSlot: ItineraryActivity['timeSlot'] =
      startMinute < 11 * 60
        ? 'morning'
        : startMinute < 13 * 60 + 30
        ? 'lunch'
        : startMinute < 17 * 60 + 30
        ? 'afternoon'
        : startMinute < 20 * 60
        ? 'dinner'
        : 'evening';

    return {
      ...act,
      timeSlot,
      startMinute,
      endMinute,
      expectedStart: formatClock(startMinute),
      expectedEnd: formatClock(endMinute),
      transitBeforeMinutes: idx > 0 ? transitMins : 0,
      aerialDistanceToNextKm: distKm,
      estimatedTransitMinutes: transitMins,
    };
  });

  // Backfill aerialDistanceToNextKm on previous item for compatibility
  for (let i = 0; i < updated.length - 1; i++) {
    updated[i].aerialDistanceToNextKm = updated[i + 1].aerialDistanceToNextKm;
    updated[i].estimatedTransitMinutes = updated[i + 1].transitBeforeMinutes;
  }
  if (updated.length > 0) {
    updated[updated.length - 1].aerialDistanceToNextKm = undefined;
  }

  return { ...day, activities: updated };
}

interface Props {
  itinerary: GeneratedItinerary;
  catalogPlaces: Place[];
  onChangeItinerary: (next: GeneratedItinerary) => void;
}

export const GodyPlannerSplitView: React.FC<Props> = ({
  itinerary,
  catalogPlaces,
  onChangeItinerary,
}) => {
  const [selectedDayTab, setSelectedDayTab] = useState<number | 'all'>('all');
  const [collapsed, setCollapsed] = useState<Record<number, boolean>>({});
  const [selectedActId, setSelectedActId] = useState<string | null>(null);

  // Drag & Drop state
  const [dragInfo, setDragInfo] = useState<{ dayNumber: number; index: number } | null>(null);
  const [dragOverInfo, setDragOverInfo] = useState<{ dayNumber: number; index: number } | null>(null);

  // Add Place Modal state
  const [addModalDay, setAddModalDay] = useState<number | null>(null);
  const [navModal, setNavModal] = useState<{ origin: Position | null; originLabel?: string; target: Target } | null>(null);
  const [navLang] = useState(initialLang);
  const [addTab, setAddTab] = useState<'catalog' | 'custom'>('catalog');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogCat, setCatalogCat] = useState<'all' | 'attraction' | 'restaurant' | 'hotel'>('all');
  const [customTitle, setCustomTitle] = useState('');
  const [customDesc, setCustomDesc] = useState('');
  const [customDuration, setCustomDuration] = useState(90);
  const [customCat, setCustomCat] = useState<'sightseeing' | 'food' | 'leisure' | 'hotel'>('sightseeing');
  const [customSelectedLoc, setCustomSelectedLoc] = useState<{
    lat: number;
    lon: number;
    label: string;
    placeId?: string;
    category?: 'sightseeing' | 'food' | 'leisure' | 'hotel';
  } | null>(null);
  const [customSuggestions, setCustomSuggestions] = useState<
    Array<{ ten: string; lat: number; lon: number; placeId?: string; category?: 'sightseeing' | 'food' | 'leisure' | 'hotel' }>
  >([]);
  const [customSearching, setCustomSearching] = useState(false);
  const [customSubmitting, setCustomSubmitting] = useState(false);

  // Map refs
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const routeCleanupRef = useRef<(() => void) | null>(null);
  const markersRef = useRef<Record<string, MapLibreMarker>>({});

  // Preserve backend TIME_AWARE_V2 timestamps if already present; only recalculate when missing
  const normalizedDays = useMemo(
    () =>
      (itinerary.days || []).map((d) =>
        (d.activities || []).every((a) => Boolean(a.expectedStart && a.expectedEnd))
          ? d
          : recalculateDaySchedule(d)
      ),
    [itinerary.days]
  );

  const visibleDays = useMemo(
    () => (selectedDayTab === 'all' ? normalizedDays : normalizedDays.filter((d) => d.dayNumber === selectedDayTab)),
    [normalizedDays, selectedDayTab]
  );

  const commitDays = (nextDays: ItineraryDay[]) => {
    const recalculated = nextDays.map((d) => recalculateDaySchedule(d));
    const totalEstimatedCostVND = recalculated.reduce(
      (sum, d) =>
        sum +
        (d.activities || []).reduce((s, a) => s + Number(a.estimatedCostVND || 0), 0) +
        Number(d.lodgingEstimatedCostVND || 0),
      0
    );
    onChangeItinerary({
      ...itinerary,
      days: recalculated,
      totalEstimatedCostVND,
    });
  };

  const handleMoveWithinOrAcross = (
    fromDay: number,
    fromIdx: number,
    toDay: number,
    toIdx: number
  ) => {
    if (fromDay === toDay && fromIdx === toIdx) return;
    const nextDays = normalizedDays.map((d) => ({ ...d, activities: [...d.activities] }));
    const srcDay = nextDays.find((d) => d.dayNumber === fromDay);
    const dstDay = nextDays.find((d) => d.dayNumber === toDay);
    if (!srcDay || !dstDay) return;
    const [moved] = srcDay.activities.splice(fromIdx, 1);
    if (!moved) return;
    const clampedIdx = Math.max(0, Math.min(toIdx, dstDay.activities.length));
    dstDay.activities.splice(clampedIdx, 0, moved);
    commitDays(nextDays);
  };

  const handleOptimizeDayRoute = (dayNumber: number) => {
    const nextDays = normalizedDays.map((d) => {
      if (d.dayNumber !== dayNumber || d.activities.length < 3) return d;

      const sights = d.activities.filter((a) => a.category === 'sightseeing');
      const meals = d.activities.filter((a) => a.category === 'food');
      const others = d.activities.filter((a) => a.category !== 'sightseeing' && a.category !== 'food');

      const validSights = sights.filter(hasValidCoords);
      const invalidSights = sights.filter((a) => !hasValidCoords(a));

      const pathDist = (arr: ItineraryActivity[]) => {
        let sum = 0;
        for (let i = 0; i < arr.length - 1; i++) {
          sum += haversineKm(arr[i].latitude!, arr[i].longitude!, arr[i + 1].latitude!, arr[i + 1].longitude!);
        }
        return sum;
      };

      let bestSights = [...validSights];
      if (validSights.length >= 3) {
        let bestDist = pathDist(bestSights);
        for (let startIdx = 0; startIdx < validSights.length; startIdx++) {
          const rem = [...validSights];
          const ord: ItineraryActivity[] = [rem.splice(startIdx, 1)[0]];
          while (rem.length) {
            const last = ord[ord.length - 1];
            let nearest = 0;
            let minD = Infinity;
            for (let i = 0; i < rem.length; i++) {
              const dist = haversineKm(last.latitude!, last.longitude!, rem[i].latitude!, rem[i].longitude!);
              if (dist < minD) {
                minD = dist;
                nearest = i;
              }
            }
            ord.push(rem.splice(nearest, 1)[0]);
          }
          // 2-opt refinement
          let improved = true;
          let rounds = 0;
          while (improved && rounds < 8) {
            improved = false;
            rounds++;
            for (let i = 0; i < ord.length - 1; i++) {
              for (let j = i + 1; j < ord.length; j++) {
                const cand = [...ord.slice(0, i), ...ord.slice(i, j + 1).reverse(), ...ord.slice(j + 1)];
                if (pathDist(cand) + 0.01 < pathDist(ord)) {
                  ord.splice(0, ord.length, ...cand);
                  improved = true;
                }
              }
            }
          }
          const candDist = pathDist(ord);
          if (candDist < bestDist) {
            bestDist = candDist;
            bestSights = ord;
          }
        }
      }

      const orderedSights = [...bestSights, ...invalidSights];
      const lunch = meals.find((m) => m.timeSlot === 'lunch') || meals[0];
      const dinner = meals.find((m) => m.id !== lunch?.id && m.timeSlot === 'dinner') || meals.find((m) => m.id !== lunch?.id);
      const extraMeals = meals.filter((m) => m.id !== lunch?.id && m.id !== dinner?.id);
      const hotelActs = others.filter((o) => o.category === 'hotel');
      const restActs = others.filter((o) => o.category !== 'hotel');

      // Xếp xen kẽ hợp lý: Sáng (1–2 điểm) -> Ăn trưa -> Nghỉ ngắn -> Chiều (1–2 điểm) -> Ăn tối -> Tối
      const morningCount = Math.min(2, Math.ceil(orderedSights.length / 2));
      const afternoonEnd = Math.min(orderedSights.length, morningCount + 2);
      const rebuilt: ItineraryActivity[] = [
        ...hotelActs,
        ...orderedSights.slice(0, morningCount),
        ...(lunch ? [lunch] : []),
        ...restActs,
        ...orderedSights.slice(morningCount, afternoonEnd),
        ...(dinner ? [dinner] : []),
        ...extraMeals,
        ...orderedSights.slice(afternoonEnd),
      ];

      return { ...d, activities: rebuilt };
    });
    commitDays(nextDays);
  };

  const handleDeleteActivity = (dayNumber: number, actId: string) => {
    const nextDays = normalizedDays.map((d) =>
      d.dayNumber === dayNumber
        ? { ...d, activities: d.activities.filter((a) => a.id !== actId) }
        : d
    );
    commitDays(nextDays);
  };

  const handleAddCatalogPlace = (dayNumber: number, place: Place) => {
    const newAct: ItineraryActivity = {
      id: `custom-${dayNumber}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      placeId: place.id,
      timeSlot: 'afternoon',
      title: place.category === 'restaurant' ? `Ăn uống – ${place.name}` : place.name,
      description: place.summary || place.address || `Ghé thăm ${place.name}.`,
      category: place.category === 'restaurant' ? 'food' : place.category === 'hotel' ? 'hotel' : 'sightseeing',
      durationMinutes: place.category === 'restaurant' ? 75 : 120,
      estimatedCostVND: Number(place.priceFrom || 0),
      latitude: place.latitude,
      longitude: place.longitude,
      imageUrl: place.heroImage,
    };
    const nextDays = normalizedDays.map((d) =>
      d.dayNumber === dayNumber ? { ...d, activities: [...d.activities, newAct] } : d
    );
    commitDays(nextDays);
    setSelectedActId(newAct.id);
    setAddModalDay(null);
  };

  // Tìm khách sạn đang lưu trú trong lịch trình (để gắn đúng tọa độ khi người dùng gõ "về khách sạn nghỉ")
  const tripHotelAnchor = useMemo(() => {
    const suggested = itinerary.hotelSuggestion;
    if (suggested && hasValidCoords(suggested)) {
      return {
        placeId: suggested.id,
        name: suggested.name,
        address: suggested.address || itinerary.destinationCity,
        lat: suggested.latitude!,
        lon: suggested.longitude!,
        imageUrl: suggested.heroImage,
      };
    }
    for (const d of normalizedDays) {
      for (const a of d.activities || []) {
        if (a.category === 'hotel' && hasValidCoords(a)) {
          return {
            placeId: a.placeId,
            name: a.title.replace(/^.*?(?:–|-)\s*/, '').trim() || a.title,
            address: a.description || itinerary.destinationCity,
            lat: a.latitude!,
            lon: a.longitude!,
            imageUrl: a.imageUrl,
          };
        }
      }
    }
    return null;
  }, [itinerary.hotelSuggestion, itinerary.destinationCity, normalizedDays]);

  // Gợi ý tự động địa điểm thật theo tên người dùng tự gõ (từ catalog cùng tỉnh + 10.800 địa điểm /api/ai-local/places)
  useEffect(() => {
    if (!addModalDay || addTab !== 'custom') {
      setCustomSuggestions([]);
      setCustomSearching(false);
      return;
    }
    const q = customTitle.trim();
    if (q.length < 2 || customSelectedLoc || isHotelReturnIntent(q)) {
      setCustomSuggestions([]);
      setCustomSearching(false);
      return;
    }

    const qFold = foldVi(q);
    const localMatches = catalogPlaces
      .filter((p) => hasValidCoords(p) && foldVi(`${p.name} ${p.address || ''}`).includes(qFold))
      .slice(0, 4)
      .map((p) => ({
        ten: p.name,
        lat: p.latitude!,
        lon: p.longitude!,
        placeId: p.id,
        category: (p.category === 'restaurant' ? 'food' : p.category === 'hotel' ? 'hotel' : 'sightseeing') as
          | 'sightseeing'
          | 'food'
          | 'hotel',
      }));

    if (localMatches.length >= 3) {
      setCustomSuggestions(localMatches);
      setCustomSearching(false);
      return;
    }

    let cancelled = false;
    setCustomSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch('/api/ai-local/places', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ q: `${q} ${itinerary.destinationCity}`.slice(0, 95) }),
        });
        const json = res.ok ? await res.json() : null;
        const remoteRaw: Array<{ ten: string; lat: number; lon: number }> = Array.isArray(json?.data) ? json.data : [];
        const cityFold = foldVi(itinerary.destinationCity);
        const filteredRemote = remoteRaw.filter((r) => {
          if (!Number.isFinite(r.lat) || !Number.isFinite(r.lon)) return false;
          // Chỉ gợi ý địa điểm thuộc cùng điểm đến nếu có ngoặc tên tỉnh, hoặc nằm gần điểm đến
          const inCity = foldVi(r.ten).includes(cityFold);
          const refCoord = tripHotelAnchor || (catalogPlaces[0] && hasValidCoords(catalogPlaces[0]) ? { lat: catalogPlaces[0].latitude!, lon: catalogPlaces[0].longitude! } : null);
          const nearCity = refCoord ? haversineKm(refCoord.lat, refCoord.lon, r.lat, r.lon) <= 55 : true;
          return inCity || nearCity;
        });

        const merged: Array<{
          ten: string;
          lat: number;
          lon: number;
          placeId?: string;
          category?: 'sightseeing' | 'food' | 'hotel';
        }> = [...localMatches];
        for (const item of filteredRemote) {
          if (!merged.some((m) => foldVi(m.ten) === foldVi(item.ten))) {
            merged.push({ ten: item.ten, lat: item.lat, lon: item.lon });
          }
          if (merged.length >= 5) break;
        }
        if (!cancelled) setCustomSuggestions(merged);
      } catch {
        if (!cancelled) setCustomSuggestions(localMatches);
      } finally {
        if (!cancelled) setCustomSearching(false);
      }
    }, 260);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [addModalDay, addTab, customTitle, customSelectedLoc, catalogPlaces, itinerary.destinationCity, tripHotelAnchor]);

  const handleAddCustomActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addModalDay || !customTitle.trim() || customSubmitting) return;
    setCustomSubmitting(true);

    try {
      const title = customTitle.trim();
      const titleFold = foldVi(title);
      let resolvedLat: number | null = null;
      let resolvedLon: number | null = null;
      let resolvedPlaceId: string | undefined = undefined;
      let resolvedCat: 'sightseeing' | 'food' | 'leisure' | 'hotel' = customCat;
      let resolvedDesc = customDesc.trim();
      let resolvedImage: string | undefined = undefined;

      // Cách 1: Người dùng đã chọn trực tiếp 1 gợi ý địa điểm thật
      if (customSelectedLoc) {
        resolvedLat = customSelectedLoc.lat;
        resolvedLon = customSelectedLoc.lon;
        resolvedPlaceId = customSelectedLoc.placeId;
        if (customSelectedLoc.category) resolvedCat = customSelectedLoc.category;
        if (!resolvedDesc) resolvedDesc = `Địa điểm tự thêm: ${customSelectedLoc.label}.`;
      }
      // Cách 2: Tự nhận diện ý định "về khách sạn nghỉ / quay lại phòng / check-in / check-out"
      else if (isHotelReturnIntent(title) && tripHotelAnchor) {
        resolvedLat = tripHotelAnchor.lat;
        resolvedLon = tripHotelAnchor.lon;
        resolvedPlaceId = tripHotelAnchor.placeId;
        resolvedCat = 'hotel';
        resolvedImage = tripHotelAnchor.imageUrl;
        if (!resolvedDesc) {
          resolvedDesc = `Về nghỉ ngơi tại ${tripHotelAnchor.name} (${tripHotelAnchor.address}).`;
        }
      }
      // Cách 3: Thử khớp nhanh địa điểm thật cùng tỉnh trong catalog hoặc /api/ai-local/places
      else {
        const localExact = catalogPlaces.find(
          (p) =>
            hasValidCoords(p) &&
            (foldVi(p.name) === titleFold ||
              (titleFold.length >= 4 && foldVi(p.name).includes(titleFold)))
        );
        if (localExact) {
          resolvedLat = localExact.latitude!;
          resolvedLon = localExact.longitude!;
          resolvedPlaceId = localExact.id;
          resolvedImage = localExact.heroImage;
          if (!resolvedDesc) resolvedDesc = localExact.summary || localExact.address || `Ghé thăm ${localExact.name}.`;
        } else if (titleFold.length >= 4) {
          try {
            const res = await fetch('/api/ai-local/places', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ q: `${title} ${itinerary.destinationCity}`.slice(0, 95) }),
            });
            const json = res.ok ? await res.json() : null;
            const top = Array.isArray(json?.data) ? json.data[0] : null;
            const refCoord =
              tripHotelAnchor ||
              (catalogPlaces[0] && hasValidCoords(catalogPlaces[0])
                ? { lat: catalogPlaces[0].latitude!, lon: catalogPlaces[0].longitude! }
                : null);
            if (
              top &&
              Number.isFinite(top.lat) &&
              Number.isFinite(top.lon) &&
              (foldVi(top.ten).includes(titleFold) || titleFold.includes(foldVi(top.ten).split('(')[0].trim())) &&
              (!refCoord || haversineKm(refCoord.lat, refCoord.lon, top.lat, top.lon) <= 45)
            ) {
              resolvedLat = top.lat;
              resolvedLon = top.lon;
              if (!resolvedDesc) resolvedDesc = `Địa điểm tại ${itinerary.destinationCity}: ${top.ten}.`;
            }
          } catch {
            // Không tìm được tọa độ -> giữ null (không tự bịa tọa độ)
          }
        }
      }

      // Cách 4 (Hoạt động tự do không có trong hệ thống): giữ latitude = null, longitude = null — KHÔNG tự cộng +0.004!
      const newAct: ItineraryActivity = {
        id: `custom-${addModalDay}-${Date.now()}`,
        placeId: resolvedPlaceId,
        timeSlot: resolvedCat === 'hotel' ? 'evening' : 'afternoon',
        title,
        description:
          resolvedDesc ||
          (resolvedLat === null
            ? 'Hoạt động tự do do bạn thêm (chưa gắn vị trí trên bản đồ).'
            : 'Hoạt động tự thêm theo sở thích cá nhân.'),
        category: resolvedCat,
        durationMinutes: customDuration,
        estimatedCostVND: 0,
        latitude: resolvedLat,
        longitude: resolvedLon,
        imageUrl: resolvedImage,
      };
      const nextDays = normalizedDays.map((d) =>
        d.dayNumber === addModalDay ? { ...d, activities: [...d.activities, newAct] } : d
      );
      commitDays(nextDays);
      setSelectedActId(newAct.id);
      setCustomTitle('');
      setCustomDesc('');
      setCustomSelectedLoc(null);
      setCustomSuggestions([]);
      setAddModalDay(null);
    } finally {
      setCustomSubmitting(false);
    }
  };

  // Init MapLibre offline Vietnam vector map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;
    const map = createMap(mapContainerRef.current, { lat: 16.0544, lon: 108.2022 }, 12);
    mapRef.current = map;

    return () => {
      routeCleanupRef.current?.();
      routeCleanupRef.current = null;
      Object.values(markersRef.current).forEach((m) => m.remove());
      markersRef.current = {};
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Re-render color-coded pins & real road polylines whenever itinerary changes (including drag & drop!)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    routeCleanupRef.current?.();
    routeCleanupRef.current = null;
    Object.values(markersRef.current).forEach((m) => m.remove());
    markersRef.current = {};

    const bounds: [number, number][] = [];
    const routePaths: RoutePath[] = [];

    visibleDays.forEach((day) => {
      const dayColor = DAY_COLORS[(day.dayNumber - 1) % DAY_COLORS.length];
      const dayCoords: [number, number][] = [];
      const dayValidActs: ItineraryActivity[] = [];

      day.activities.forEach((act, idx) => {
        if (!hasValidCoords(act)) return;
        const pos: [number, number] = [act.latitude!, act.longitude!];
        dayCoords.push(pos);
        dayValidActs.push(act);
        bounds.push(pos);

        const code = `${day.dayNumber}.${idx + 1}`;
        const isSelected = selectedActId === act.id;
        const size = isSelected ? 36 : 30;
        const pinEl = document.createElement('div');
        pinEl.className = 'gody-planner-pin';
        pinEl.textContent = code;
        pinEl.style.cssText = `width:${size}px;height:${size}px;border-radius:9999px;background:${dayColor};color:#fff;border:${isSelected ? '3px solid #0f172a' : '2.5px solid #fff'};box-shadow:0 3px 10px rgba(15,23,42,.35);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:${isSelected ? '12px' : '11px'};cursor:pointer;`;

        const popupEl = document.createElement('div');
        popupEl.innerHTML = `
          <div style="min-width:200px;max-width:240px;font-family:inherit;">
            ${act.imageUrl ? `<img src="${escapeHtml(act.imageUrl)}" alt="" style="width:100%;height:92px;object-fit:cover;border-radius:8px;margin-bottom:8px;" />` : ''}
            <div style="display:flex;align-items:center;gap:6px;margin-bottom:4px;">
              <span style="background:${dayColor};color:#fff;font-size:11px;font-weight:800;padding:2px 7px;border-radius:999px;">${code}</span>
              <span style="font-size:11px;color:#64748b;font-weight:600;">${escapeHtml(act.expectedStart || '')} - ${escapeHtml(act.expectedEnd || '')}</span>
            </div>
            <div style="font-size:13.5px;font-weight:700;color:#0f172a;margin-bottom:3px;">${escapeHtml(act.title)}</div>
            <div style="font-size:12px;color:#475569;line-height:1.45;">${escapeHtml(act.description || '')}</div>
          </div>
        `;

        const marker = addPin(map, pos[0], pos[1], pinEl, {
          popup: popupEl,
          onClick: () => setSelectedActId(act.id),
        });
        markersRef.current[act.id] = marker;
      });

      if (dayCoords.length >= 2) {
        const legModes = dayValidActs.slice(1).map((endAct, i) => {
          const startAct = dayValidActs[i];
          if (startAct.transportKind === 'flight' || endAct.transportKind === 'flight') return 'sea_air' as const;
          if (isSeaOrIslandActivity(startAct) || isSeaOrIslandActivity(endAct)) return 'sea_air' as const;
          return 'road' as const;
        });
        routePaths.push({
          id: `planner-route-day-${day.dayNumber}`,
          color: dayColor,
          coords: dayCoords,
          width: 4,
          legModes,
        });
      }
    });

    if (routePaths.length > 0) {
      routeCleanupRef.current = drawRoutes(map, routePaths);
    }

    if (bounds.length === 1) {
      map.jumpTo({ center: [bounds[0][1], bounds[0][0]], zoom: 13 });
    } else if (bounds.length > 1) {
      fitTo(map, bounds, 36, 14);
    }

    return () => {
      routeCleanupRef.current?.();
      routeCleanupRef.current = null;
    };
  }, [visibleDays, selectedActId]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedActId) return;
    const act = visibleDays.flatMap((d) => d.activities).find((a) => a.id === selectedActId);
    if (!act || !hasValidCoords(act)) return;
    map.flyTo({ center: [act.longitude!, act.latitude!], zoom: 13, duration: 700 });
    const marker = markersRef.current[act.id];
    if (marker && !marker.getPopup()?.isOpen()) marker.togglePopup();
  }, [selectedActId, visibleDays]);

  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return catalogPlaces.filter((p) => {
      if (catalogCat !== 'all' && p.category !== catalogCat) return false;
      if (!q) return true;
      return (p.name + ' ' + (p.summary || '') + ' ' + (p.address || '')).toLowerCase().includes(q);
    });
  }, [catalogPlaces, catalogSearch, catalogCat]);

  const totalStopsCount = useMemo(
    () => normalizedDays.reduce((sum, d) => sum + d.activities.length, 0),
    [normalizedDays]
  );

  const recommendedHotel = itinerary.hotelSuggestion as (Place & {
    avgDistanceToStopsKm?: number;
    convenienceNote?: string;
  }) | undefined;

  return (
    <div className="bg-white rounded-2xl border border-[#083B63]/15 shadow-lg overflow-hidden">
      {/* Unified HuGoTravel Navy + Orange Header (100% đồng nhất với TripMap của Trợ lý AI) */}
      <header className="flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-[#083B63] via-[#0B4978] to-[#0C4D7D] px-5 py-3.5 text-white">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F25C05] text-white shadow-sm">
            <MapPin className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-base font-extrabold tracking-tight sm:text-lg text-white">
              {itinerary.destinationCity} · {itinerary.daysCount} ngày {itinerary.nightsCount} đêm
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-sky-100/90">
              <span>{itinerary.startDate} → {itinerary.endDate}</span>
              <span>·</span>
              <span>{totalStopsCount} điểm dừng</span>
              {itinerary.totalEstimatedCostVND > 0 && (
                <>
                  <span>·</span>
                  <span>Dự kiến {Math.round(itinerary.totalEstimatedCostVND).toLocaleString('vi-VN')} ₫</span>
                </>
              )}
            </div>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-1.5 text-xs font-semibold text-white ring-1 ring-white/25">
          <GripVertical className="w-3.5 h-3.5 text-orange-300" />
          Kéo thả để đổi thứ tự – bản đồ tự cập nhật
        </span>
      </header>

      {/* Khách sạn AI đề xuất thuận tiện nhất cho tuyến đi chơi */}
      {recommendedHotel && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-orange-100 bg-gradient-to-r from-orange-50/90 via-white to-sky-50/60 px-5 py-3">
          <div className="flex min-w-0 items-start gap-3">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#083B63] text-white shadow-xs">
              <BedDouble className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-[#F25C05] px-2 py-0.5 text-[10.5px] font-bold text-white">
                  <Sparkles className="w-3 h-3" /> Khách sạn AI đề xuất tiện đường nhất
                </span>
                {typeof recommendedHotel.rating === 'number' && recommendedHotel.rating > 0 && (
                  <span className="inline-flex items-center gap-0.5 text-xs font-bold text-slate-700">
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                    {recommendedHotel.rating.toFixed(1)}/5
                  </span>
                )}
                {typeof recommendedHotel.priceFrom === 'number' && recommendedHotel.priceFrom > 0 && (
                  <span className="text-xs font-bold text-[#083B63]">
                    Từ {Math.round(recommendedHotel.priceFrom).toLocaleString('vi-VN')} ₫/đêm
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-sm font-extrabold text-slate-900 truncate">
                {recommendedHotel.name}
              </p>
              <p className="text-xs text-slate-600">
                {recommendedHotel.convenienceNote ||
                  `Nằm gần trung tâm cụm điểm tham quan trong lịch trình (${recommendedHotel.address || itinerary.destinationCity}).`}
              </p>
            </div>
          </div>
          {recommendedHotel.id && (
            <Link
              to={`/places/${encodeURIComponent(recommendedHotel.id)}`}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#F25C05] px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-[#D94E04]"
            >
              Xem phòng &amp; Đặt ngay <ExternalLink className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>
      )}

      {/* Top Day Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 border-b border-slate-100 bg-slate-50/60">
        <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Lọc ngày lịch trình">
          <button
            type="button"
            role="tab"
            aria-selected={selectedDayTab === 'all'}
            onClick={() => setSelectedDayTab('all')}
            className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
              selectedDayTab === 'all'
                ? 'bg-[#F25C05] text-white shadow-sm'
                : 'bg-white border border-slate-200 text-[#083B63] hover:border-orange-300'
            }`}
          >
            Tất cả
          </button>
          {normalizedDays.map((day) => {
            const color = DAY_COLORS[(day.dayNumber - 1) % DAY_COLORS.length];
            const active = selectedDayTab === day.dayNumber;
            return (
              <button
                key={day.dayNumber}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedDayTab(day.dayNumber)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer"
                style={{
                  border: active ? `1.5px solid ${color}` : '1px solid #e2e8f0',
                  background: active ? `${color}14` : '#fff',
                  color: active ? color : '#334155',
                }}
              >
                <span className="w-2 h-2 rounded-full inline-block" style={{ background: color }} />
                Ngày {day.dayNumber}
              </button>
            );
          })}
        </div>
      </div>

      {/* Split-View: Left Scrollable Drag-and-Drop Timeline | Right Sticky Leaflet Map */}
      <div className="grid grid-cols-1 lg:grid-cols-2 items-stretch">
        {/* Left Timeline */}
        <div className="max-h-[680px] overflow-y-auto px-5 py-4 border-b lg:border-b-0 lg:border-r border-slate-100 space-y-5">
          {visibleDays.map((day) => {
            const color = DAY_COLORS[(day.dayNumber - 1) % DAY_COLORS.length];
            const isCollapsed = !!collapsed[day.dayNumber];
            let totalKm = 0;
            let totalMins = 0;
            for (let i = 1; i < day.activities.length; i++) {
              const a = day.activities[i - 1];
              const b = day.activities[i];
              if (hasValidCoords(a) && hasValidCoords(b)) {
                const km = Number(Math.max(0.4, haversineKm(a.latitude!, a.longitude!, b.latitude!, b.longitude!)).toFixed(1));
                totalKm += km;
                totalMins += Math.max(5, Math.round((km / 28) * 60));
              }
            }

            return (
              <div
                key={day.dayNumber}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragInfo && day.activities.length === 0) {
                    handleMoveWithinOrAcross(dragInfo.dayNumber, dragInfo.index, day.dayNumber, 0);
                    setDragInfo(null);
                    setDragOverInfo(null);
                  }
                }}
              >
                {/* Day Header */}
                <div className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-slate-50 hover:bg-slate-100/80 border border-slate-100 mb-3">
                  <button
                    type="button"
                    onClick={() => setCollapsed((c) => ({ ...c, [day.dayNumber]: !c[day.dayNumber] }))}
                    className="flex-1 flex items-center justify-between gap-2 text-left cursor-pointer"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: color }} />
                        <span className="text-sm font-extrabold text-slate-900">
                          Ngày {day.dayNumber} – {day.themeTitle.replace(/^Ngày \d+:\s*/i, '')}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5 pl-4">
                        {day.activities.length} điểm · Tổng: xe ~{totalKm.toFixed(1)} km · {totalMins} phút di chuyển
                      </p>
                    </div>
                  </button>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    {day.activities.some(hasValidCoords) && (
                      <button
                        type="button"
                        onClick={() => {
                          const coordsActs = day.activities.filter(hasValidCoords);
                          if (!coordsActs.length) return;
                          if (coordsActs.length >= 2) {
                            setNavModal({
                              origin: { lat: coordsActs[0].latitude!, lon: coordsActs[0].longitude! },
                              originLabel: coordsActs[0].title,
                              target: { ten: coordsActs[1].title, lat: coordsActs[1].latitude!, lon: coordsActs[1].longitude! },
                            });
                          } else {
                            setNavModal({
                              origin: null,
                              target: { ten: coordsActs[0].title, lat: coordsActs[0].latitude!, lon: coordsActs[0].longitude! },
                            });
                          }
                        }}
                        title="Mở bản đồ dẫn đường từng bước cho ngày này"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#083B63] hover:bg-[#0C4D7D] text-white text-[11px] font-bold transition-colors cursor-pointer"
                      >
                        <Navigation className="w-3.5 h-3.5" />
                        Dẫn đường
                      </button>
                    )}
                    {day.activities.length >= 3 && (
                      <button
                        type="button"
                        onClick={() => handleOptimizeDayRoute(day.dayNumber)}
                        title="Tự động sắp xếp lại thứ tự các điểm trong ngày cho tiện đường nhất"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-orange-50 hover:bg-orange-100 text-[#EA580C] border border-orange-200/80 text-[11px] font-bold transition-colors cursor-pointer"
                      >
                        <Route className="w-3.5 h-3.5" />
                        Tối ưu đường
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={isCollapsed ? 'Mở rộng ngày' : 'Thu gọn ngày'}
                      onClick={() => setCollapsed((c) => ({ ...c, [day.dayNumber]: !c[day.dayNumber] }))}
                      className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      {isCollapsed ? (
                        <ChevronDown className="w-4 h-4" />
                      ) : (
                        <ChevronUp className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Day Activities */}
                {!isCollapsed && (
                  <div className="space-y-1.5">
                    {day.activities.map((act, idx) => {
                      const prev = idx > 0 ? day.activities[idx - 1] : null;
                      const segKm =
                        prev && hasValidCoords(prev) && hasValidCoords(act)
                          ? Number(Math.max(0.4, haversineKm(prev.latitude!, prev.longitude!, act.latitude!, act.longitude!)).toFixed(1))
                          : null;
                      const segMins = segKm !== null ? Math.max(5, Math.round((segKm / 28) * 60)) : null;
                      const isSelected = selectedActId === act.id;
                      const isDragOver =
                        dragOverInfo?.dayNumber === day.dayNumber && dragOverInfo?.index === idx;

                      return (
                        <React.Fragment key={act.id}>
                          {segKm !== null && segMins !== null && (
                            <div className="flex flex-wrap items-center gap-2 pl-6 py-0.5">
                              <div className="w-0.5 h-5 rounded-full" style={{ background: `${color}44` }} />
                              <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-full px-2.5 py-0.5">
                                {segKm > 14 ? <Ship className="w-3 h-3" /> : <Car className="w-3 h-3" />}
                                {segKm} km · {segMins} phút
                              </span>
                              {prev && hasValidCoords(prev) && hasValidCoords(act) && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setNavModal({
                                      origin: { lat: prev.latitude!, lon: prev.longitude! },
                                      originLabel: prev.title,
                                      target: { ten: act.title, lat: act.latitude!, lon: act.longitude! },
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded-full border border-[#083B63]/20 bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#083B63] hover:border-[#F25C05] hover:bg-orange-50 hover:text-[#F25C05] transition cursor-pointer"
                                >
                                  <Navigation className="w-3 h-3" />
                                  Chỉ đường chặng này
                                </button>
                              )}
                            </div>
                          )}

                          <div
                            draggable
                            onDragStart={() => setDragInfo({ dayNumber: day.dayNumber, index: idx })}
                            onDragOver={(e) => {
                              e.preventDefault();
                              setDragOverInfo({ dayNumber: day.dayNumber, index: idx });
                            }}
                            onDragEnd={() => {
                              setDragInfo(null);
                              setDragOverInfo(null);
                            }}
                            onDrop={(e) => {
                              e.preventDefault();
                              if (dragInfo) {
                                handleMoveWithinOrAcross(dragInfo.dayNumber, dragInfo.index, day.dayNumber, idx);
                              }
                              setDragInfo(null);
                              setDragOverInfo(null);
                            }}
                            onClick={() => setSelectedActId(act.id)}
                            className={`group flex items-start gap-3 p-2.5 rounded-xl border transition-all cursor-grab active:cursor-grabbing ${
                              isDragOver
                                ? 'border-orange-500 bg-orange-50/70 ring-2 ring-orange-200'
                                : isSelected
                                ? 'bg-slate-50 shadow-sm'
                                : 'border-slate-100 bg-white hover:border-slate-200 hover:bg-slate-50/50'
                            }`}
                            style={isSelected && !isDragOver ? { borderColor: color } : undefined}
                          >
                            {/* Thumbnail or Transport Icon */}
                            {act.imageUrl ? (
                              <img
                                src={act.imageUrl}
                                alt={act.title}
                                loading="lazy"
                                className="w-13 h-13 rounded-lg object-cover flex-shrink-0 border border-slate-200"
                                style={{ width: 52, height: 52 }}
                              />
                            ) : act.transportKind === 'flight' || act.schedulingSource === 'PLANNER_TRANSIT_MILESTONE' && /máy bay|bay từ|sân bay/i.test(act.title) && !/bằng ô tô|bằng xe máy/i.test(act.title) ? (
                              <div
                                className="rounded-lg bg-sky-50 border border-sky-200 flex items-center justify-center flex-shrink-0 text-[#083B63]"
                                style={{ width: 52, height: 52 }}
                              >
                                <Plane className="w-5 h-5" />
                              </div>
                            ) : act.transportKind === 'motorbike' ? (
                              <div
                                className="rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center flex-shrink-0 text-[#083B63]"
                                style={{ width: 52, height: 52 }}
                              >
                                <Bike className="w-5 h-5" />
                              </div>
                            ) : act.transportKind === 'car' || act.schedulingSource === 'PLANNER_TRANSIT_MILESTONE' ? (
                              <div
                                className="rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center flex-shrink-0 text-[#083B63]"
                                style={{ width: 52, height: 52 }}
                              >
                                <Car className="w-5 h-5" />
                              </div>
                            ) : (
                              <div
                                className="rounded-lg bg-slate-100 flex items-center justify-center flex-shrink-0 text-slate-400"
                                style={{ width: 52, height: 52 }}
                              >
                                <MapPin className="w-5 h-5" />
                              </div>
                            )}

                            {/* Time & Content */}
                            <div className="flex-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5 mb-1">
                                <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-bold text-slate-700 tabular-nums">
                                  <Clock className="w-3 h-3" />
                                  {act.expectedStart || '08:30'} - {act.expectedEnd || '10:30'}
                                </span>
                                {act.transportKind === 'flight' ? (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-[10.5px] font-semibold text-[#083B63]">
                                    <Plane className="w-2.5 h-2.5" /> Chặng bay
                                  </span>
                                ) : act.transportKind || act.schedulingSource === 'PLANNER_TRANSIT_MILESTONE' ? (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-semibold text-[#083B63]">
                                    <Car className="w-2.5 h-2.5" /> Di chuyển
                                  </span>
                                ) : act.category === 'food' ? (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[10.5px] font-semibold text-rose-700">
                                    <Utensils className="w-2.5 h-2.5" /> Ăn uống
                                  </span>
                                ) : act.category === 'hotel' ? (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[10.5px] font-semibold text-[#083B63]">
                                    <BedDouble className="w-2.5 h-2.5" /> Lưu trú
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-2 py-0.5 text-[10.5px] font-semibold text-[#C2410C]">
                                    <Compass className="w-2.5 h-2.5" /> Tham quan
                                  </span>
                                )}
                                {hasValidCoords(act) && !act.transportKind && (
                                  <span
                                    className="text-[10px] font-extrabold text-white px-1.5 py-0.5 rounded-full"
                                    style={{ background: color }}
                                  >
                                    {day.dayNumber}.{idx + 1}
                                  </span>
                                )}
                              </div>
                              <div className="text-sm font-bold text-slate-900 leading-snug">
                                {act.title}
                              </div>
                              {act.description && (
                                <p className="text-xs text-slate-500 mt-0.5 line-clamp-2 leading-relaxed">
                                  {act.description}
                                </p>
                              )}
                              {act.transportKind === 'flight' ? (
                                <div className="mt-1.5">
                                  <span className="inline-flex items-center gap-1 rounded-lg bg-sky-50 border border-sky-200 px-2.5 py-0.5 text-[11px] font-semibold text-[#083B63]">
                                    <Plane className="w-3 h-3" />
                                    {act.transitOrigin && act.transitDestination
                                      ? `${act.transitOrigin.name} → ${act.transitDestination.name}`
                                      : 'Chặng bay thẳng'}
                                  </span>
                                </div>
                              ) : act.transitOrigin && act.transitDestination ? (
                                <div className="mt-1.5 flex flex-wrap items-center gap-2" onClick={(e) => e.stopPropagation()}>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setNavModal({
                                        origin: { lat: act.transitOrigin!.latitude, lon: act.transitOrigin!.longitude },
                                        originLabel: act.transitOrigin!.name,
                                        target: {
                                          ten: act.transitDestination!.name,
                                          lat: act.transitDestination!.latitude,
                                          lon: act.transitDestination!.longitude,
                                        },
                                      })
                                    }
                                    className="inline-flex items-center gap-1 rounded-lg border border-[#083B63]/25 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-[#083B63] hover:border-[#F25C05] hover:bg-[#F25C05] hover:text-white transition cursor-pointer"
                                  >
                                    <Navigation className="w-3 h-3" />
                                    Chỉ đường {act.transitOrigin.name} → {act.transitDestination.name}
                                  </button>
                                </div>
                              ) : hasValidCoords(act) ? (
                                <div className="mt-1.5 flex flex-wrap items-center gap-2" onClick={(e) => e.stopPropagation()}>
                                  {isSeaOrIslandActivity(act) && (
                                    <span className="inline-flex items-center gap-1 rounded-lg bg-sky-50 border border-sky-200 px-2.5 py-1 text-[11px] font-semibold text-[#083B63]">
                                      <Ship className="w-3 h-3" /> Đi tàu / cáp treo ra đảo
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setNavModal({
                                        origin: prev && hasValidCoords(prev) ? { lat: prev.latitude!, lon: prev.longitude! } : null,
                                        originLabel: prev && hasValidCoords(prev) ? prev.title : undefined,
                                        target: { ten: act.title, lat: act.latitude!, lon: act.longitude! },
                                      })
                                    }
                                    className="inline-flex items-center gap-1 rounded-lg border border-orange-200 bg-orange-50/70 px-2.5 py-1 text-[11px] font-bold text-[#EA580C] hover:bg-[#F25C05] hover:text-white transition cursor-pointer"
                                  >
                                    <Navigation className="w-3 h-3" />
                                    Chỉ đường tới đây
                                  </button>
                                </div>
                              ) : (
                                <div className="mt-1.5">
                                  <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 border border-amber-200/80 px-2.5 py-0.5 text-[11px] font-medium text-amber-800">
                                    <MapPin className="w-3 h-3" /> Chưa có vị trí trên bản đồ
                                  </span>
                                </div>
                              )}
                            </div>

                            {/* Drag handle + quick Up/Down + Delete */}
                            <div
                              className="flex flex-col items-center gap-1 flex-shrink-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="flex items-center gap-0.5">
                                <span title="Kéo thả để đổi vị trí" className="p-1 text-slate-400 hover:text-slate-700">
                                  <GripVertical className="w-4 h-4" />
                                </span>
                                <button
                                  type="button"
                                  title="Xóa địa điểm này"
                                  aria-label={`Xóa ${act.title}`}
                                  onClick={() => handleDeleteActivity(day.dayNumber, act.id)}
                                  className="p-1 rounded-md text-rose-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </div>
                              <div className="flex items-center gap-0.5 opacity-70 group-hover:opacity-100">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  title="Đẩy lên trước"
                                  onClick={() => handleMoveWithinOrAcross(day.dayNumber, idx, day.dayNumber, idx - 1)}
                                  className="p-0.5 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 disabled:opacity-25 cursor-pointer"
                                >
                                  <ArrowUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === day.activities.length - 1}
                                  title="Đẩy xuống sau"
                                  onClick={() => handleMoveWithinOrAcross(day.dayNumber, idx, day.dayNumber, idx + 1)}
                                  className="p-0.5 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 disabled:opacity-25 cursor-pointer"
                                >
                                  <ArrowDown className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          </div>
                        </React.Fragment>
                      );
                    })}

                    {/* "+ Thêm địa điểm" button at bottom of each day (Exact Gody Style) */}
                    <div className="pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          setAddModalDay(day.dayNumber);
                          setAddTab('catalog');
                          setCatalogSearch('');
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-dashed border-slate-300 text-xs font-bold text-slate-700 hover:border-orange-400 hover:text-orange-600 hover:bg-orange-50/50 transition-all cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        Thêm địa điểm vào Ngày {day.dayNumber}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Right Sticky Interactive Map */}
        <div className="relative min-h-[520px] lg:min-h-[680px] bg-slate-100">
          <div ref={mapContainerRef} className="w-full h-full min-h-[520px] lg:min-h-[680px]" style={{ zIndex: 1 }} />

          <div
            className="absolute bottom-3.5 left-3.5 bg-white/95 backdrop-blur border border-slate-200 rounded-xl px-3 py-1.5 flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-700 shadow-md"
            style={{ zIndex: 10 }}
          >
            <span className="inline-flex items-center gap-1.5">
              <i className="h-2.5 w-2.5 rounded-full bg-[#F25C05]" /> Tham quan
            </span>
            <span className="inline-flex items-center gap-1.5">
              <i className="h-2.5 w-2.5 rounded-full bg-[#e11d48]" /> Ăn uống
            </span>
            <span className="inline-flex items-center gap-1.5">
              <i className="h-2.5 w-2.5 rounded-full bg-[#083B63]" /> Lưu trú
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 h-0.5 bg-[#083B63] inline-block" />
              <Car className="w-3 h-3 text-[#083B63]" /> Đường thực tế
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 border-t-2 border-dotted border-slate-500 inline-block" />
              <Plane className="w-3 h-3" /> Máy bay / phà
            </span>
          </div>
        </div>
      </div>

      {/* Add Place Modal */}
      {addModalDay !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Thêm địa điểm vào lịch trình"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAddModalDay(null);
          }}
        >
          <div className="w-full max-w-xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[85vh]">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 bg-slate-50">
              <h3 className="text-base font-extrabold text-slate-900">
                Thêm địa điểm vào Ngày {addModalDay} ({itinerary.destinationCity})
              </h3>
              <button
                type="button"
                onClick={() => setAddModalDay(null)}
                className="p-1.5 rounded-full hover:bg-slate-200 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex border-b border-slate-100 px-5 pt-2 gap-4">
              <button
                type="button"
                onClick={() => setAddTab('catalog')}
                className={`pb-2.5 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
                  addTab === 'catalog'
                    ? 'border-orange-500 text-orange-600'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                Chọn từ địa điểm nổi tiếng ({catalogPlaces.length})
              </button>
              <button
                type="button"
                onClick={() => setAddTab('custom')}
                className={`pb-2.5 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
                  addTab === 'custom'
                    ? 'border-orange-500 text-orange-600'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                Tự nhập địa điểm theo ý mình
              </button>
            </div>

            {addTab === 'catalog' ? (
              <div className="p-4 flex flex-col gap-3 overflow-hidden flex-1">
                <div className="flex flex-wrap gap-2">
                  <div className="relative flex-1 min-w-[180px]">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="search"
                      value={catalogSearch}
                      onChange={(e) => setCatalogSearch(e.target.value)}
                      placeholder="Tìm quán ăn, điểm tham quan, cà phê..."
                      className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:border-orange-400"
                    />
                  </div>
                  <div className="flex gap-1">
                    {([
                      ['all', 'Tất cả'],
                      ['attraction', 'Tham quan'],
                      ['restaurant', 'Ăn uống'],
                      ['hotel', 'Lưu trú'],
                    ] as const).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setCatalogCat(key)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                          catalogCat === key
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="overflow-y-auto space-y-2 pr-1" style={{ maxHeight: 360 }}>
                  {filteredCatalog.length === 0 ? (
                    <p className="text-center text-xs text-slate-500 py-8">
                      Không tìm thấy địa điểm khớp từ khóa. Bạn có thể chuyển sang tab “Tự nhập địa điểm theo ý mình”.
                    </p>
                  ) : (
                    filteredCatalog.map((place) => (
                      <div
                        key={place.id}
                        className="flex items-center gap-3 p-2.5 rounded-xl border border-slate-100 hover:border-orange-300 hover:bg-orange-50/30 transition-all"
                      >
                        <img
                          src={place.heroImage}
                          alt={place.name}
                          className="w-12 h-12 rounded-lg object-cover flex-shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="text-xs font-bold text-slate-900 truncate">{place.name}</div>
                          <div className="text-[11px] text-slate-500 truncate">{place.address || place.summary}</div>
                          <div className="text-[11px] text-amber-600 font-semibold mt-0.5">
                            ★ {Number(place.rating || 4.6).toFixed(1)} ·{' '}
                            {place.category === 'restaurant'
                              ? 'Nhà hàng / Quán ăn'
                              : place.category === 'hotel'
                              ? 'Khách sạn'
                              : 'Điểm tham quan'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleAddCatalogPlace(addModalDay, place)}
                          className="px-3 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold flex-shrink-0 cursor-pointer"
                        >
                          + Thêm
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            ) : (
              <form onSubmit={handleAddCustomActivity} className="p-5 space-y-4">
                {tripHotelAnchor && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50/70 px-3.5 py-2.5">
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold text-[#083B63] flex items-center gap-1.5">
                        <BedDouble className="w-3.5 h-3.5 text-[#F25C05]" />
                        Gắn nhanh khách sạn của chuyến đi
                      </div>
                      <div className="text-[11px] text-slate-600 truncate">{tripHotelAnchor.name}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setCustomTitle(`Về khách sạn nghỉ ngơi – ${tripHotelAnchor.name}`);
                        setCustomCat('hotel');
                        setCustomSelectedLoc({
                          lat: tripHotelAnchor.lat,
                          lon: tripHotelAnchor.lon,
                          label: tripHotelAnchor.name,
                          placeId: tripHotelAnchor.placeId,
                          category: 'hotel',
                        });
                        setCustomDesc(`Về nghỉ ngơi tại ${tripHotelAnchor.name} (${tripHotelAnchor.address}).`);
                      }}
                      className="shrink-0 rounded-lg bg-[#083B63] hover:bg-[#0B4978] px-3 py-1.5 text-[11px] font-bold text-white transition cursor-pointer"
                    >
                      Chọn khách sạn này
                    </button>
                  </div>
                )}

                <div className="relative">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Tên địa điểm / quán ăn / hoạt động *
                  </label>
                  <input
                    required
                    value={customTitle}
                    onChange={(e) => {
                      setCustomTitle(e.target.value);
                      setCustomSelectedLoc(null);
                    }}
                    placeholder="Ví dụ: Về khách sạn nghỉ, Ghé chợ đêm, Uống cà phê..."
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:outline-none focus:border-orange-400"
                  />

                  {/* Trạng thái nhận diện vị trí tự động */}
                  {customSelectedLoc ? (
                    <div className="mt-1.5 flex items-center justify-between gap-2 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-[11px] text-emerald-800">
                      <span className="truncate font-semibold">
                        📍 Đã khớp vị trí bản đồ: {customSelectedLoc.label}
                      </span>
                      <button
                        type="button"
                        onClick={() => setCustomSelectedLoc(null)}
                        className="shrink-0 text-emerald-700 hover:underline font-bold cursor-pointer"
                      >
                        Bỏ ghim
                      </button>
                    </div>
                  ) : isHotelReturnIntent(customTitle) && tripHotelAnchor ? (
                    <div className="mt-1.5 rounded-lg bg-sky-50 border border-sky-200 px-3 py-1.5 text-[11px] text-[#083B63] font-medium">
                      🏨 Tự động nhận diện: sẽ dẫn đường về đúng <b>{tripHotelAnchor.name}</b> trên bản đồ.
                    </div>
                  ) : customTitle.trim().length >= 2 && !customSearching && customSuggestions.length === 0 ? (
                    <div className="mt-1.5 rounded-lg bg-slate-50 border border-slate-200 px-3 py-1.5 text-[11px] text-slate-600">
                      Không có trong danh sách tọa độ — sẽ lưu dạng <b>hoạt động tự do</b> (không thả ghim sai lên bản đồ).
                    </div>
                  ) : null}

                  {/* Gợi ý địa điểm thật để người dùng chọn tọa độ chuẩn */}
                  {customSuggestions.length > 0 && !customSelectedLoc && (
                    <div className="mt-1.5 rounded-xl border border-slate-200 bg-white shadow-md overflow-hidden divide-y divide-slate-100">
                      <div className="px-3 py-1.5 bg-slate-50 text-[10.5px] font-bold text-slate-500 uppercase tracking-wide">
                        Gợi ý địa điểm có sẵn tọa độ bản đồ
                      </div>
                      {customSuggestions.map((sg, i) => (
                        <button
                          key={`${sg.ten}-${i}`}
                          type="button"
                          onClick={() => {
                            setCustomTitle(sg.ten);
                            setCustomSelectedLoc({
                              lat: sg.lat,
                              lon: sg.lon,
                              label: sg.ten,
                              placeId: sg.placeId,
                              category: sg.category,
                            });
                            if (sg.category) setCustomCat(sg.category);
                            setCustomSuggestions([]);
                          }}
                          className="w-full text-left px-3 py-2 hover:bg-orange-50 flex items-center gap-2 text-xs text-slate-800 cursor-pointer"
                        >
                          <MapPin className="w-3.5 h-3.5 text-[#F25C05] shrink-0" />
                          <span className="truncate font-semibold">{sg.ten}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Loại hoạt động</label>
                    <select
                      value={customCat}
                      onChange={(e) => setCustomCat(e.target.value as any)}
                      className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 bg-white"
                    >
                      <option value="sightseeing">Tham quan / Check-in</option>
                      <option value="food">Ăn uống / Cà phê</option>
                      <option value="leisure">Nghỉ ngơi / Dạo phố</option>
                      <option value="hotel">Lưu trú / Về khách sạn</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" /> Thời lượng dự kiến
                    </label>
                    <select
                      value={customDuration}
                      onChange={(e) => setCustomDuration(Number(e.target.value))}
                      className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 bg-white"
                    >
                      <option value={45}>45 phút</option>
                      <option value={60}>1 giờ</option>
                      <option value={90}>1 giờ 30 phút</option>
                      <option value={120}>2 giờ</option>
                      <option value={180}>3 giờ</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Ghi chú thêm (tùy chọn)</label>
                  <textarea
                    rows={2}
                    value={customDesc}
                    onChange={(e) => setCustomDesc(e.target.value)}
                    placeholder="Ghi chú món cần thử, giờ mở cửa..."
                    className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:border-orange-400"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setAddModalDay(null)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold cursor-pointer"
                  >
                    Thêm vào Ngày {addModalDay}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Modal Dẫn đường từng bước tích hợp trực tiếp vào Lịch trình */}
      {navModal && (
        <LangContext.Provider value={navLang}>
          <Suspense fallback={null}>
            <TurnByTurnMapView
              position={navModal.origin}
              originLabel={navModal.originLabel}
              target={navModal.target}
              onPick={(pt) => setNavModal((prev) => (prev ? { ...prev, origin: pt, originLabel: undefined } : null))}
              onMove={(pt) => setNavModal((prev) => (prev ? { ...prev, origin: pt } : null))}
              onClose={() => setNavModal(null)}
            />
          </Suspense>
        </LangContext.Provider>
      )}
    </div>
  );
};
