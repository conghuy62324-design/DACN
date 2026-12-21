import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, MapPin, Car, Navigation, Plus } from 'lucide-react';
import { DayRouteMap, dayLegs, stopNumbers, type MapStop } from '../maps/DayRouteMap';
import { DirectionsScreen, type NamedPoint } from '../maps/DirectionsScreen';
import { DAY_COLORS, hasValidCoords, otherOrigins } from '../maps/itineraryStops';
import { accessText, distanceText, legMinutes, minutesText, useRoadLegs } from '../../utils/roads';
import { Place } from '../../types';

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

function foldVi(s: string): string {
  return (s || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Chỉ nhận khi tên khớp thật: tên này là phần đầu của tên kia. Không khớp thì không đặt ghim đoán. */
function findPlace(places: Place[], name: string): Place | undefined {
  const bare = (s: string) => foldVi(s.replace(/\(.*?\)/g, ' '));
  const wanted = bare(name);
  if (wanted.split(' ').length < 2) return undefined;
  return places.map((p) => ({ p, key: bare(p.name) }))
    .filter(({ key }) => key.split(' ').length >= 2 && (key === wanted || key.startsWith(wanted + ' ') || wanted.startsWith(key + ' ')))
    .sort((a, b) => Math.abs(a.key.length - wanted.length) - Math.abs(b.key.length - wanted.length))[0]?.p;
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
  place?: Place;
};

type ResolvedDay = {
  day: number;
  color: string;
  title: string;
  description: string;
  stops: ResolvedStop[];
};

export const GodyItinerarySplitView: React.FC<Props> = ({
  days,
  destinationCity,
  suggestedPlaces,
  onAddPlaceClick,
  addPlaceLabel = 'Tùy biến / thêm địa điểm',
}) => {
  const [activeDay, setActiveDay] = useState<number | 'all'>(days[0]?.day ?? 'all');
  const [collapsed, setCollapsed] = useState<Record<number, boolean>>({});
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);

  const [directions, setDirections] = useState<{ to: NamedPoint; origins: NamedPoint[] } | null>(null);

  const resolvedDays = useMemo<ResolvedDay[]>(() => {
    const validPlaces = suggestedPlaces.filter(hasValidCoords);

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

      rawSlots.forEach((slot, sIdx) => {
        const matched = (slot.placeId && validPlaces.find((p) => p.id === slot.placeId)) || findPlace(validPlaces, slot.title) || (slot.location && findPlace(validPlaces, slot.location)) || undefined;
        const nextSlot = rawSlots[sIdx + 1];
        const endTime = slot.endTime || (nextSlot ? addMinutesToTime(slot.time, 90) : addMinutesToTime(slot.time, 120));
        const timeRange = endTime ? `${slot.time} - ${endTime}` : slot.time;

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
          place: matched,
        });
      });

      return {
        day: d.day,
        color,
        title: String(d.title || '').replace(/^\s*Ngày\s*\d+\s*[:–-]\s*/i, '').trim() || d.title,
        description: d.description || '',
        stops,
      };
    });
  }, [days, destinationCity, suggestedPlaces]);

  const visibleDays = useMemo(
    () => (activeDay === 'all' ? resolvedDays : resolvedDays.filter((d) => d.day === activeDay)),
    [resolvedDays, activeDay]
  );

  const mapDays = useMemo(() => resolvedDays.map((d) => ({
    dayNumber: d.day, color: d.color,
    stops: d.stops.filter((s) => s.place).map((s): MapStop => ({ id: s.id, title: s.title, lat: s.place!.latitude, lon: s.place!.longitude, kind: s.place!.category === 'restaurant' ? 'food' : s.place!.category === 'hotel' ? 'hotel' : 'sight', time: s.timeRange, image: s.image })),
  })), [resolvedDays]);
  const legState = useRoadLegs(mapDays.filter((d) => activeDay === 'all' || d.dayNumber === activeDay).flatMap((d) => dayLegs(d.stops)), 'car');
  const openDirections = (stopId: string) => {
    const day = mapDays.find((d) => d.stops.some((s) => s.id === stopId));
    if (!day) return;
    const at = day.stops.findIndex((s) => s.id === stopId), stop = day.stops[at];
    setDirections({ to: { id: stop.id, name: stop.title, lat: stop.lat, lon: stop.lon }, origins: otherOrigins(day.stops, at) });
  };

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
            onClick={() => { setActiveDay('all'); setSelectedStopId(null); }}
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
                onClick={() => { setActiveDay(d.day); setSelectedStopId(null); }}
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
            const mapStops = mapDays.find((d) => d.dayNumber === day.day)?.stops ?? [];
            const numbers = stopNumbers(mapStops);
            const legs = dayLegs(mapStops);
            const roads = legs.map((l) => legState(l.from, l.to)).flatMap((s) => (s.status === 'ok' ? [s.route] : []));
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
                      {day.stops.length} điểm dừng{legs.length > 0 && roads.length === legs.length ? ` · ${distanceText(roads.reduce((n, x) => n + x.meters, 0))} đường bộ · ${minutesText(roads.reduce((n, x) => n + legMinutes(x), 0))} di chuyển` : ''}
                    </div>
                  </div>
                  {isCollapsed ? <ChevronDown size={18} color="#64748b" /> : <ChevronUp size={18} color="#64748b" />}
                </button>

                {!isCollapsed && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {day.stops.map((stop, idx) => {
                      const active = selectedStopId === stop.id;
                      const leg = legs.find((l) => l.to.id === stop.id);
                      const state = leg && legState(leg.from, leg.to);
                      return (
                        <React.Fragment key={stop.id}>
                          {idx > 0 && state?.status === 'ok' && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingLeft: 26, margin: '2px 0' }}>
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
                                <Car size={12} /> {distanceText(state.route.meters)} · {minutesText(state.route.seconds / 60)}{[state.route.before, state.route.after].filter(Boolean).map((a) => ` + ${accessText(a!)}`).join('')}
                              </span>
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
                                  {numbers.get(stop.id) ?? '•'}
                                </span>
                              </div>
                              <div style={{ fontSize: 14, fontWeight: 700, color: '#0f172a', marginBottom: 3, lineHeight: 1.35 }}>
                                {stop.title}
                              </div>
                              <p style={{ margin: 0, fontSize: 12.5, color: '#475569', lineHeight: 1.5 }}>
                                {stop.detail}
                              </p>
                              {stop.location && (
                                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 5, fontSize: 11.5, color: '#0f766e', fontWeight: 600 }}>
                                  <MapPin size={12} /> {stop.location}
                                </div>
                              )}
                              {stop.place && (
                                <button type="button" onClick={(e) => { e.stopPropagation(); openDirections(stop.id); }} style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 7, padding: '6px 12px', borderRadius: 999, border: 0, background: '#eff6ff', color: '#1d4ed8', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                                  <Navigation size={13} /> Chỉ đường
                                </button>
                              )}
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

        <DayRouteMap days={mapDays} activeDay={activeDay} profile="car" legState={legState} selectedStopId={selectedStopId} onSelectStop={setSelectedStopId} onPickDay={setActiveDay} onDirections={(s) => openDirections(s.id)} minHeight={500} />
        {directions && <DirectionsScreen destination={directions.to} origins={directions.origins} profile="car" onClose={() => setDirections(null)} />}
      </div>
    </div>
  );
};
