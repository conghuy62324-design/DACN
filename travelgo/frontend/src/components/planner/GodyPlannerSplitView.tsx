import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Car,
  Ship,
  Plane,
  ChevronDown,
  ChevronUp,
  GripVertical,
  MapPin,
  Plus,
  Search,
  X,
  ArrowUp,
  ArrowDown,
  Clock,
  Route,
} from 'lucide-react';
import { GeneratedItinerary, ItineraryActivity, ItineraryDay, Place } from '../../types';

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

/** Recalculate sequential start/end times and transit distances whenever user reorders, adds, or removes stops. */
export function recalculateDaySchedule(day: ItineraryDay): ItineraryDay {
  const activities = day.activities || [];
  if (!activities.length) return { ...day, activities: [] };

  const firstTitle = (activities[0].title || '').toLowerCase();
  let cursor = /ăn sáng|bữa sáng|phở|bún|bánh mì|bánh căn/.test(firstTitle) ? 7 * 60 : 7 * 60 + 30;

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
  const [addTab, setAddTab] = useState<'catalog' | 'custom'>('catalog');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogCat, setCatalogCat] = useState<'all' | 'attraction' | 'restaurant' | 'hotel'>('all');
  const [customTitle, setCustomTitle] = useState('');
  const [customDesc, setCustomDesc] = useState('');
  const [customDuration, setCustomDuration] = useState(90);
  const [customCat, setCustomCat] = useState<'sightseeing' | 'food' | 'leisure'>('sightseeing');

  // Map refs
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const markersRef = useRef<Record<string, L.Marker>>({});

  // Ensure every day has clean start/end times calculated on first view
  const normalizedDays = useMemo(
    () => (itinerary.days || []).map((d) => recalculateDaySchedule(d)),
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

  const handleAddCustomActivity = (e: React.FormEvent) => {
    e.preventDefault();
    if (!addModalDay || !customTitle.trim()) return;
    const targetDay = normalizedDays.find((d) => d.dayNumber === addModalDay);
    const lastWithCoord = [...(targetDay?.activities || [])].reverse().find(hasValidCoords);
    const newAct: ItineraryActivity = {
      id: `custom-${addModalDay}-${Date.now()}`,
      timeSlot: 'afternoon',
      title: customTitle.trim(),
      description: customDesc.trim() || 'Hoạt động tự thêm theo sở thích cá nhân.',
      category: customCat,
      durationMinutes: customDuration,
      estimatedCostVND: 0,
      latitude: lastWithCoord ? lastWithCoord.latitude! + 0.004 : catalogPlaces[0]?.latitude,
      longitude: lastWithCoord ? lastWithCoord.longitude! + 0.004 : catalogPlaces[0]?.longitude,
    };
    const nextDays = normalizedDays.map((d) =>
      d.dayNumber === addModalDay ? { ...d, activities: [...d.activities, newAct] } : d
    );
    commitDays(nextDays);
    setSelectedActId(newAct.id);
    setCustomTitle('');
    setCustomDesc('');
    setAddModalDay(null);
  };

  // Init Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;
    const map = L.map(mapContainerRef.current, {
      center: [16.0544, 108.2022],
      zoom: 12,
      zoomControl: true,
      scrollWheelZoom: false,
    });
    L.tileLayer('https://a.tile.openstreetmap.de/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
      markersRef.current = {};
    };
  }, []);

  // Re-render color-coded pins & polylines whenever itinerary changes (including drag & drop!)
  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    markersRef.current = {};
    const bounds: [number, number][] = [];

    visibleDays.forEach((day) => {
      const dayColor = DAY_COLORS[(day.dayNumber - 1) % DAY_COLORS.length];
      const dayPoints: { pos: [number, number]; far: boolean }[] = [];

      day.activities.forEach((act, idx) => {
        if (!hasValidCoords(act)) return;
        const pos: [number, number] = [act.latitude!, act.longitude!];
        const prev = dayPoints[dayPoints.length - 1];
        const far = prev ? haversineKm(prev.pos[0], prev.pos[1], pos[0], pos[1]) > 14 : false;
        dayPoints.push({ pos, far });
        bounds.push(pos);

        const code = `${day.dayNumber}.${idx + 1}`;
        const isSelected = selectedActId === act.id;
        const size = isSelected ? 36 : 30;
        const icon = L.divIcon({
          className: 'gody-planner-pin',
          html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${dayColor};color:#fff;border:${isSelected ? '3px solid #0f172a' : '2.5px solid #fff'};box-shadow:0 3px 10px rgba(15,23,42,.35);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:${isSelected ? '12px' : '11px'};">${code}</div>`,
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2],
          popupAnchor: [0, -size / 2 - 4],
        });

        const marker = L.marker(pos, { icon }).addTo(layer);
        marker.bindPopup(`
          <div style="min-width:200px;max-width:240px;font-family:inherit;">
            ${act.imageUrl ? `<img src="${escapeHtml(act.imageUrl)}" alt="" style="width:100%;height:92px;object-fit:cover;border-radius:8px;margin-bottom:8px;" />` : ''}
            <div style="display:flex;align-items:center;gap:6px;margin-bottom:4px;">
              <span style="background:${dayColor};color:#fff;font-size:11px;font-weight:800;padding:2px 7px;border-radius:999px;">${code}</span>
              <span style="font-size:11px;color:#64748b;font-weight:600;">${escapeHtml(act.expectedStart || '')} - ${escapeHtml(act.expectedEnd || '')}</span>
            </div>
            <div style="font-size:13.5px;font-weight:700;color:#0f172a;margin-bottom:3px;">${escapeHtml(act.title)}</div>
            <div style="font-size:12px;color:#475569;line-height:1.45;">${escapeHtml(act.description || '')}</div>
          </div>
        `);
        marker.on('click', () => setSelectedActId(act.id));
        markersRef.current[act.id] = marker;
      });

      for (let i = 1; i < dayPoints.length; i++) {
        L.polyline([dayPoints[i - 1].pos, dayPoints[i].pos], {
          color: dayColor,
          weight: 3.5,
          opacity: 0.85,
          dashArray: dayPoints[i].far ? '7, 7' : undefined,
        }).addTo(layer);
      }
    });

    if (bounds.length === 1) {
      map.setView(bounds[0], 14);
    } else if (bounds.length > 1) {
      map.fitBounds(L.latLngBounds(bounds), { padding: [36, 36], maxZoom: 14 });
    }
  }, [visibleDays, selectedActId]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedActId) return;
    const act = visibleDays.flatMap((d) => d.activities).find((a) => a.id === selectedActId);
    if (!act || !hasValidCoords(act)) return;
    map.flyTo([act.latitude!, act.longitude!], 14, { duration: 0.7 });
    markersRef.current[act.id]?.openPopup();
  }, [selectedActId, visibleDays]);

  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return catalogPlaces.filter((p) => {
      if (catalogCat !== 'all' && p.category !== catalogCat) return false;
      if (!q) return true;
      return (p.name + ' ' + (p.summary || '') + ' ' + (p.address || '')).toLowerCase().includes(q);
    });
  }, [catalogPlaces, catalogSearch, catalogCat]);

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-lg overflow-hidden">
      {/* Top Day Tabs (Exact Gody Style) */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-b border-slate-100 bg-white">
        <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Lọc ngày lịch trình">
          <button
            type="button"
            role="tab"
            aria-selected={selectedDayTab === 'all'}
            onClick={() => setSelectedDayTab('all')}
            className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
              selectedDayTab === 'all'
                ? 'bg-orange-500 text-white shadow-sm'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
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

        <span className="text-xs text-slate-500 flex items-center gap-1.5">
          <GripVertical className="w-3.5 h-3.5 text-slate-400" />
          Kéo thả để đổi thứ tự – giờ giấc &amp; bản đồ tự cập nhật
        </span>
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
                    {day.activities.length >= 3 && (
                      <button
                        type="button"
                        onClick={() => handleOptimizeDayRoute(day.dayNumber)}
                        title="Tự động sắp xếp lại thứ tự các điểm trong ngày cho tiện đường nhất"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/80 text-[11px] font-bold transition-colors cursor-pointer"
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
                            <div className="flex items-center gap-2 pl-6 py-0.5">
                              <div className="w-0.5 h-5 rounded-full" style={{ background: `${color}44` }} />
                              <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-full px-2.5 py-0.5">
                                {segKm > 14 ? <Ship className="w-3 h-3" /> : <Car className="w-3 h-3" />}
                                {segKm} km · {segMins} phút
                              </span>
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
                            {/* Thumbnail */}
                            {act.imageUrl ? (
                              <img
                                src={act.imageUrl}
                                alt={act.title}
                                loading="lazy"
                                className="w-13 h-13 rounded-lg object-cover flex-shrink-0 border border-slate-200"
                                style={{ width: 52, height: 52 }}
                              />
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
                              <div className="flex items-center gap-2 mb-0.5">
                                <span className="text-xs font-semibold text-slate-500 tabular-nums">
                                  {act.expectedStart || '08:30'} - {act.expectedEnd || '10:30'}
                                </span>
                                {hasValidCoords(act) ? (
                                  <span
                                    className="text-[10px] font-extrabold text-white px-1.5 py-0.5 rounded-full"
                                    style={{ background: color }}
                                  >
                                    {day.dayNumber}.{idx + 1}
                                  </span>
                                ) : (
                                  <span className="text-[10px] font-medium text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded">
                                    Chưa có vị trí trên bản đồ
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
            className="absolute bottom-3.5 left-3.5 bg-white/95 backdrop-blur border border-slate-200 rounded-xl px-3 py-1.5 flex flex-wrap items-center gap-3 text-[11px] text-slate-700 shadow-md"
            style={{ zIndex: 400 }}
          >
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 h-0.5 bg-slate-700 inline-block" />
              <Car className="w-3 h-3" /> Đường bộ
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 border-t-2 border-dashed border-blue-600 inline-block" />
              <Ship className="w-3 h-3" /> Phà / tàu thủy
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 border-t-2 border-dotted border-slate-500 inline-block" />
              <Plane className="w-3 h-3" /> Máy bay / tàu hỏa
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
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Tên địa điểm / quán ăn / hoạt động *
                  </label>
                  <input
                    required
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder="Ví dụ: Uống cà phê ngắm hoàng hôn, Ghé chợ đêm..."
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:outline-none focus:border-orange-400"
                  />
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
    </div>
  );
};
