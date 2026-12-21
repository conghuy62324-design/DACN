import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { addPin, createMap, fitTo, type Map as MapLibreMap, type Marker as MapLibreMarker } from '../maps/baseMap';
import { drawRoutes, type RoutePath } from '../itinerary/drawRoutes';
import { LangContext, initialLang } from '../hugo-local-ai/i18n';
import type { Position, Target } from '../hugo-local-ai/client';
import { ChevronDown, ChevronUp, MapPin, Navigation, Car, Ship, Plane, Plus } from 'lucide-react';
import { Place } from '../../types';

const TurnByTurnMapView = React.lazy(() => import('../hugo-local-ai/MapView'));

export interface RichScheduleSlot {
  time: string;
  endTime?: string;
  period?: string;
  title: string;
  detail: string;
  location?: string;
  latitude?: number;
  longitude?: number;
  image?: string;
  placeId?: string;
  category?: string;
}

export interface RichTourDay {
  day: number;
  title: string;
  description?: string;
  places?: string[];
  schedule?: RichScheduleSlot[];
}

interface Props {
  days: RichTourDay[];
  destinationCity: string;
  suggestedPlaces: Place[];
  onAddPlaceClick?: () => void;
  addPlaceLabel?: string;
}

const DAY_COLORS = ['#e11d48', '#16a34a', '#2563eb', '#ea580c', '#9333ea', '#0891b2'];

const CITY_CENTERS: Record<string, [number, number]> = {
  'huế': [16.4637, 107.5909],
  'đà nẵng': [16.0544, 108.2022],
  'hội an': [15.8801, 108.338],
  'đà lạt': [11.9404, 108.4583],
  'phú quốc': [10.227, 103.9631],
  'hà nội': [21.0285, 105.8542],
  'thành phố hồ chí minh': [10.7769, 106.7009],
  'hồ chí minh': [10.7769, 106.7009],
  'nha trang': [12.2388, 109.1967],
  'hạ long': [20.9517, 107.0448],
  'sa pa': [22.3364, 103.8438],
  'sapa': [22.3364, 103.8438],
  'vũng tàu': [10.346, 107.0843],
  'quy nhơn': [13.783, 109.2197],
};

function foldVi(s: string): string {
  return (s || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function escapeHtml(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function addMinutesToTime(hhmm: string, mins: number): string {
  const m = hhmm.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return '';
  const total = Number(m[1]) * 60 + Number(m[2]) + mins;
  const h = Math.floor(total / 60) % 24;
  const min = total % 60;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

type ResolvedStop = {
  id: string;
  code: string;
  day: number;
  dayColor: string;
  timeRange: string;
  title: string;
  detail: string;
  location: string;
  image?: string;
  lat: number;
  lng: number;
  placeId?: string;
  isWaterOrFar?: boolean;
  distFromPrevKm?: number;
  minsFromPrev?: number;
};

type ResolvedDay = {
  day: number;
  color: string;
  title: string;
  description: string;
  stops: ResolvedStop[];
  totalKm: number;
  totalMins: number;
};

export const GodyItinerarySplitView: React.FC<Props> = ({
  days,
  destinationCity,
  suggestedPlaces,
  onAddPlaceClick,
  addPlaceLabel = 'Tùy biến / thêm địa điểm',
}) => {
  const [activeDay, setActiveDay] = useState<number | 'all'>('all');
  const [collapsed, setCollapsed] = useState<Record<number, boolean>>({});
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  const [navModal, setNavModal] = useState<{ origin: Position | null; originLabel?: string; target: Target } | null>(null);
  const [navLang] = useState(initialLang);

  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const routeCleanupRef = useRef<(() => void) | null>(null);
  const markersRef = useRef<Record<string, MapLibreMarker>>({});

  // Resolve every schedule stop with real coordinates & thumbnails matched from suggestedPlaces or deterministic offsets around destination
  const resolvedDays = useMemo<ResolvedDay[]>(() => {
    const cityKey = destinationCity.trim().toLowerCase();
    const baseCenter =
      suggestedPlaces.length > 0 && suggestedPlaces[0].latitude
        ? ([suggestedPlaces[0].latitude, suggestedPlaces[0].longitude] as [number, number])
        : CITY_CENTERS[cityKey] || [16.0544, 108.2022];

    const validPlaces = suggestedPlaces.filter(
      (p) => typeof p.latitude === 'number' && typeof p.longitude === 'number' && (p.latitude !== 0 || p.longitude !== 0)
    );

    const usedPlaceIds = new Set<string>();

    return days.map((d, dIdx) => {
      const color = DAY_COLORS[dIdx % DAY_COLORS.length];
      const rawSlots: RichScheduleSlot[] =
        Array.isArray(d.schedule) && d.schedule.length > 0
          ? d.schedule
          : Array.isArray((d as any).activities) && (d as any).activities.length > 0
            ? (d as any).activities.map((a: any, idx: number) => ({
                time: a.time || a.startTime || `${String(8 + idx * 2).padStart(2, '0')}:00`,
                endTime: a.endTime,
                title: a.title || a.name || `Điểm dừng ${idx + 1}`,
                detail: a.detail || a.description || d.description || '',
                location: a.location || destinationCity,
                latitude: typeof a.latitude === 'number' ? a.latitude : undefined,
                longitude: typeof a.longitude === 'number' ? a.longitude : undefined,
                image: a.image || a.imageUrl,
                placeId: a.placeId,
              }))
            : (d.places || []).map((placeName, idx) => ({
                time: `${String(8 + idx * 2).padStart(2, '0')}:00`,
                title: placeName,
                detail: d.description || `Tham quan và trải nghiệm tại ${placeName}.`,
                location: placeName,
              }));

      const stops: ResolvedStop[] = [];
      let totalKm = 0;
      let totalMins = 0;

      rawSlots.forEach((slot, sIdx) => {
        const hay = foldVi(`${slot.title} ${slot.location || ''} ${slot.detail || ''}`);

        // Find best matching real place in DB for real coordinates + image
        let matched: Place | undefined;
        if (slot.placeId) {
          matched = validPlaces.find((p) => p.id === slot.placeId);
        }
        if (!matched) {
          matched = validPlaces.find((p) => {
            const pName = foldVi(p.name);
            const tokens = pName.split(' ').filter((w) => w.length >= 3);
            const hits = tokens.filter((w) => hay.includes(w)).length;
            return hits >= 2;
          });
        }
        if (!matched && validPlaces.length > 0) {
          const isFood = /an |bun |com |lau |hai san|banh |ca phe|chay|nha hang|food|buffet/.test(hay);
          const isHotel = /nhan phong|khach san|resort|nghi ngoi|tra phong/.test(hay);
          const preferredCat = isHotel ? 'hotel' : isFood ? 'restaurant' : 'attraction';
          matched =
            validPlaces.find((p) => p.category === preferredCat && !usedPlaceIds.has(p.id)) ||
            validPlaces.find((p) => !usedPlaceIds.has(p.id)) ||
            validPlaces[(dIdx * 4 + sIdx) % validPlaces.length];
        }
        if (matched) usedPlaceIds.add(matched.id);

        // Spread coordinates gently if two stops share the exact same fallback coordinate
        const angle = ((dIdx * 5 + sIdx) * 1.15) % (Math.PI * 2);
        const radius = 0.006 + ((sIdx % 3) + 1) * 0.005;
        const lat =
          typeof slot.latitude === 'number'
            ? slot.latitude
            : matched
            ? matched.latitude + (sIdx % 2 === 0 ? 0 : Math.sin(angle) * 0.004)
            : baseCenter[0] + Math.sin(angle) * radius;
        const lng =
          typeof slot.longitude === 'number'
            ? slot.longitude
            : matched
            ? matched.longitude + (sIdx % 2 === 0 ? 0 : Math.cos(angle) * 0.004)
            : baseCenter[1] + Math.cos(angle) * radius;

        const nextSlot = rawSlots[sIdx + 1];
        const endTime = slot.endTime || (nextSlot ? addMinutesToTime(slot.time, 90) : addMinutesToTime(slot.time, 120));
        const timeRange = endTime ? `${slot.time} - ${endTime}` : slot.time;

        let distFromPrevKm: number | undefined;
        let minsFromPrev: number | undefined;
        let isWaterOrFar = false;

        if (stops.length > 0) {
          const prev = stops[stops.length - 1];
          const rawDist = Math.max(0.6, haversineKm(prev.lat, prev.lng, lat, lng));
          distFromPrevKm = Number(rawDist.toFixed(1));
          minsFromPrev = Math.max(3, Math.round((distFromPrevKm / 30) * 60));
          totalKm += distFromPrevKm;
          totalMins += minsFromPrev;
          isWaterOrFar = distFromPrevKm > 12 || /dao |cano|thuyen|vinh |du thuyen|cap treo/.test(hay);
        }

        stops.push({
          id: `day-${d.day}-stop-${sIdx + 1}`,
          code: `${d.day}.${sIdx + 1}`,
          day: d.day,
          dayColor: color,
          timeRange,
          title: slot.title,
          detail: slot.detail,
          location: slot.location || matched?.address || destinationCity,
          image: slot.image || matched?.heroImage,
          lat,
          lng,
          placeId: slot.placeId || matched?.id,
          isWaterOrFar,
          distFromPrevKm,
          minsFromPrev,
        });
      });

      return {
        day: d.day,
        color,
        title: String(d.title || '').replace(/^\s*Ngày\s*\d+\s*[:–-]\s*/i, '').trim() || d.title,
        description: d.description || '',
        stops,
        totalKm: Number(totalKm.toFixed(1)),
        totalMins,
      };
    });
  }, [days, destinationCity, suggestedPlaces]);

  const visibleDays = useMemo(
    () => (activeDay === 'all' ? resolvedDays : resolvedDays.filter((d) => d.day === activeDay)),
    [resolvedDays, activeDay]
  );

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

  // Draw color-coded Day.Stop pins & real road polylines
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
      if (day.stops.length >= 2) {
        routePaths.push({
          id: `tour-split-day-${day.day}`,
          color: day.color,
          coords: day.stops.map((s) => [s.lat, s.lng] as [number, number]),
          width: 4,
        });
      }

      // Draw numbered circular badges ("1.1", "1.2", "2.1"...)
      day.stops.forEach((stop) => {
        const isSelected = selectedStopId === stop.id;
        const size = isSelected ? 36 : 30;
        const pinEl = document.createElement('div');
        pinEl.className = 'gody-stop-pin';
        pinEl.textContent = stop.code;
        pinEl.style.cssText = `width:${size}px;height:${size}px;border-radius:9999px;background:${day.color};color:#fff;border:${isSelected ? '3px solid #0f172a' : '2.5px solid #fff'};box-shadow:0 3px 10px rgba(15,23,42,.35);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:${isSelected ? '12px' : '11px'};letter-spacing:-0.02em;cursor:pointer;`;

        const popupEl = document.createElement('div');
        popupEl.innerHTML = `
          <div style="min-width:210px;max-width:250px;font-family:inherit;">
            ${stop.image ? `<img src="${escapeHtml(stop.image)}" alt="" style="width:100%;height:96px;object-fit:cover;border-radius:8px;margin-bottom:8px;" />` : ''}
            <div style="display:flex;align-items:center;gap:6px;margin-bottom:4px;">
              <span style="background:${day.color};color:#fff;font-size:11px;font-weight:800;padding:2px 7px;border-radius:999px;">${stop.code}</span>
              <span style="font-size:11px;color:#64748b;font-weight:600;">${escapeHtml(stop.timeRange)}</span>
            </div>
            <div style="font-size:14px;font-weight:700;color:#0f172a;margin-bottom:4px;">${escapeHtml(stop.title)}</div>
            <div style="font-size:12px;color:#475569;line-height:1.45;margin-bottom:6px;">${escapeHtml(stop.detail)}</div>
            ${stop.placeId ? `<a href="/places/${stop.placeId}" style="display:inline-block;padding:4px 10px;border-radius:6px;background:#0f172a;color:#fff;font-size:12px;font-weight:600;text-decoration:none;">Xem địa điểm →</a>` : ''}
          </div>
        `;

        const marker = addPin(map, stop.lat, stop.lng, pinEl, {
          popup: popupEl,
          onClick: () => setSelectedStopId(stop.id),
        });

        markersRef.current[stop.id] = marker;
        bounds.push([stop.lat, stop.lng]);
      });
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
  }, [visibleDays, selectedStopId]);

  // Focus selected stop
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedStopId) return;
    const stop = visibleDays.flatMap((d) => d.stops).find((s) => s.id === selectedStopId);
    if (!stop) return;
    map.flyTo({ center: [stop.lng, stop.lat], zoom: 13, duration: 750 });
    const marker = markersRef.current[stop.id];
    if (marker && !marker.getPopup()?.isOpen()) marker.togglePopup();
  }, [selectedStopId, visibleDays]);

  return (
    <div
      style={{
        background: '#fff',
        border: '1px solid #e2e8f0',
        borderRadius: 18,
        overflow: 'hidden',
        boxShadow: '0 8px 28px rgba(15, 23, 42, 0.06)',
      }}
    >
      {/* Top Color-Coded Day Pills (Gody style) */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          padding: '14px 18px',
          borderBottom: '1px solid #f1f5f9',
          background: '#fff',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }} role="tablist" aria-label="Chọn ngày xem lộ trình">
          <button
            type="button"
            role="tab"
            aria-selected={activeDay === 'all'}
            onClick={() => setActiveDay('all')}
            style={{
              padding: '7px 16px',
              borderRadius: 999,
              fontSize: 13,
              fontWeight: 700,
              cursor: 'pointer',
              border: activeDay === 'all' ? '1px solid #f97316' : '1px solid #e2e8f0',
              background: activeDay === 'all' ? '#f97316' : '#fff',
              color: activeDay === 'all' ? '#fff' : '#334155',
            }}
          >
            Tất cả
          </button>
          {resolvedDays.map((d) => {
            const active = activeDay === d.day;
            return (
              <button
                key={d.day}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveDay(d.day)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '7px 14px',
                  borderRadius: 999,
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: 'pointer',
                  border: active ? `1.5px solid ${d.color}` : '1px solid #e2e8f0',
                  background: active ? `${d.color}14` : '#fff',
                  color: active ? d.color : '#334155',
                }}
              >
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: d.color, display: 'inline-block' }} />
                Ngày {d.day}
              </button>
            );
          })}
        </div>
        {onAddPlaceClick && (
          <button
            type="button"
            onClick={onAddPlaceClick}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '7px 13px',
              borderRadius: 10,
              border: '1px solid #cbd5e1',
              background: '#fff',
              color: '#0f172a',
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <Plus size={15} /> {addPlaceLabel}
          </button>
        )}
      </div>

      {/* Split-View Body: Left Scrollable Timeline | Right Sticky Interactive Map */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
          alignItems: 'stretch',
        }}
      >
        {/* Left: Detailed Day-by-Day Timeline */}
        <div
          style={{
            maxHeight: 620,
            overflowY: 'auto',
            padding: '16px 18px',
            borderRight: '1px solid #f1f5f9',
            background: '#fff',
          }}
        >
          {visibleDays.map((day) => {
            const isCollapsed = !!collapsed[day.day];
            return (
              <div key={day.day} style={{ marginBottom: 20 }}>
                <button
                  type="button"
                  onClick={() => setCollapsed((c) => ({ ...c, [day.day]: !c[day.day] }))}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '10px 12px',
                    borderRadius: 12,
                    border: '1px solid #f1f5f9',
                    background: '#f8fafc',
                    cursor: 'pointer',
                    textAlign: 'left',
                    marginBottom: 10,
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ width: 10, height: 10, borderRadius: '50%', background: day.color, flexShrink: 0 }} />
                      <strong style={{ fontSize: 15, color: '#0f172a' }}>
                        Ngày {day.day} – {day.title}
                      </strong>
                    </div>
                    <div style={{ fontSize: 12, color: '#64748b', marginTop: 3, paddingLeft: 18 }}>
                      {day.stops.length} điểm dừng · Tổng di chuyển ~{day.totalKm} km · ~{day.totalMins} phút
                    </div>
                  </div>
                  {isCollapsed ? <ChevronDown size={18} color="#64748b" /> : <ChevronUp size={18} color="#64748b" />}
                </button>

                {!isCollapsed && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {day.stops.map((stop, idx) => {
                      const prevStop = idx > 0 ? day.stops[idx - 1] : null;
                      const active = selectedStopId === stop.id;
                      return (
                        <React.Fragment key={stop.id}>
                          {idx > 0 && stop.distFromPrevKm !== undefined && (
                            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, paddingLeft: 26, margin: '2px 0' }}>
                              <div style={{ width: 2, height: 22, background: `${day.color}44`, borderRadius: 2 }} />
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 5,
                                  fontSize: 11.5,
                                  color: '#64748b',
                                  background: '#f8fafc',
                                  border: '1px solid #e2e8f0',
                                  borderRadius: 999,
                                  padding: '2px 10px',
                                }}
                              >
                                {stop.isWaterOrFar ? <Ship size={12} /> : <Car size={12} />}
                                ~{stop.distFromPrevKm} km · {stop.minsFromPrev} phút
                              </span>
                              {prevStop && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setNavModal({
                                      origin: { lat: prevStop.lat, lon: prevStop.lng },
                                      originLabel: prevStop.title,
                                      target: { ten: stop.title, lat: stop.lat, lon: stop.lng },
                                    })
                                  }
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 4,
                                    fontSize: 11,
                                    fontWeight: 700,
                                    color: '#083B63',
                                    background: '#fff',
                                    border: '1px solid rgba(8,59,99,0.22)',
                                    borderRadius: 999,
                                    padding: '2px 10px',
                                    cursor: 'pointer',
                                  }}
                                >
                                  <Navigation size={11} color="#F25C05" />
                                  Chỉ đường chặng này
                                </button>
                              )}
                            </div>
                          )}

                          <div
                            role="button"
                            tabIndex={0}
                            onClick={() => setSelectedStopId(stop.id)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setSelectedStopId(stop.id);
                              }
                            }}
                            style={{
                              display: 'flex',
                              alignItems: 'flex-start',
                              gap: 12,
                              padding: 11,
                              borderRadius: 12,
                              cursor: 'pointer',
                              border: active ? `1.5px solid ${day.color}` : '1px solid #f1f5f9',
                              background: active ? `${day.color}0a` : '#fff',
                              transition: 'all .15s ease',
                            }}
                          >
                            {/* Thumbnail or Pin */}
                            {stop.image ? (
                              <img
                                src={stop.image}
                                alt={stop.title}
                                loading="lazy"
                                style={{
                                  width: 56,
                                  height: 56,
                                  borderRadius: 10,
                                  objectFit: 'cover',
                                  flexShrink: 0,
                                  border: '1px solid #e2e8f0',
                                }}
                              />
                            ) : (
                              <div
                                style={{
                                  width: 56,
                                  height: 56,
                                  borderRadius: 10,
                                  background: '#f1f5f9',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  flexShrink: 0,
                                  color: '#64748b',
                                }}
                              >
                                <MapPin size={20} />
                              </div>
                            )}

                            {/* Details */}
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 2 }}>
                                <span style={{ fontSize: 12, fontWeight: 600, color: '#64748b' }}>{stop.timeRange}</span>
                                <span
                                  style={{
                                    background: day.color,
                                    color: '#fff',
                                    fontSize: 11,
                                    fontWeight: 800,
                                    padding: '2px 7px',
                                    borderRadius: 999,
                                    flexShrink: 0,
                                  }}
                                >
                                  {stop.code}
                                </span>
                              </div>
                              <div style={{ fontSize: 14, fontWeight: 700, color: '#0f172a', marginBottom: 3, lineHeight: 1.35 }}>
                                {stop.title}
                              </div>
                              <p style={{ margin: 0, fontSize: 12.5, color: '#475569', lineHeight: 1.5 }}>
                                {stop.detail}
                              </p>
                              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginTop: 6 }}>
                                {stop.location && (
                                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, color: '#083B63', fontWeight: 600 }}>
                                    <MapPin size={12} color="#F25C05" /> {stop.location}
                                  </div>
                                )}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setNavModal({
                                      origin: prevStop ? { lat: prevStop.lat, lon: prevStop.lng } : null,
                                      originLabel: prevStop ? prevStop.title : undefined,
                                      target: { ten: stop.title, lat: stop.lat, lon: stop.lng },
                                    });
                                  }}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 4,
                                    padding: '3px 10px',
                                    borderRadius: 8,
                                    border: '1px solid #FDBA74',
                                    background: '#FFF7ED',
                                    color: '#EA580C',
                                    fontSize: 11,
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                  }}
                                >
                                  <Navigation size={11} />
                                  Chỉ đường tới đây
                                </button>
                              </div>
                            </div>
                          </div>
                        </React.Fragment>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Right: Sticky Leaflet Map with Color-Coded Day.Stop Pins & Route Polylines */}
        <div style={{ position: 'relative', minHeight: 500, background: '#e2e8f0' }}>
          <div ref={mapContainerRef} style={{ width: '100%', height: '100%', minHeight: 500, zIndex: 1 }} />

          {/* Bottom Floating Legend Pill (matching Gody) */}
          <div
            style={{
              position: 'absolute',
              bottom: 14,
              left: 14,
              zIndex: 10,
              background: 'rgba(255,255,255,0.95)',
              backdropFilter: 'blur(4px)',
              border: '1px solid #e2e8f0',
              borderRadius: 10,
              padding: '6px 12px',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: 12,
              fontSize: 11.5,
              color: '#334155',
              boxShadow: '0 4px 12px rgba(15,23,42,.1)',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span style={{ width: 16, height: 2.5, background: '#334155', display: 'inline-block' }} />
              <Car size={12} /> Đường bộ
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span style={{ width: 16, borderTop: '2.5px dashed #2563eb', display: 'inline-block' }} />
              <Ship size={12} /> Phà / tàu thủy / đảo
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span style={{ width: 16, borderTop: '2.5px dotted #64748b', display: 'inline-block' }} />
              <Plane size={12} /> Máy bay / tàu hỏa
            </span>
          </div>
        </div>
      </div>

      {/* Modal Dẫn đường từng bước tích hợp cho Tour / Chuyến đi đã lưu */}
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
