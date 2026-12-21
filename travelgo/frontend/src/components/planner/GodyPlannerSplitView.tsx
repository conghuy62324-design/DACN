import React, { useMemo, useRef, useState } from 'react';
import {
  Bike,
  Car,
  ChevronDown,
  ChevronUp,
  GripVertical,
  MapPin,
  Navigation,
  Plus,
  Search,
  X,
  ArrowUp,
  ArrowDown,
  Clock,
  Route,
} from 'lucide-react';
import { GeneratedItinerary, ItineraryActivity, ItineraryDay, Place } from '../../types';
import { DayRouteMap, dayLegs, stopNumbers } from '../maps/DayRouteMap';
import { DirectionsScreen, type NamedPoint } from '../maps/DirectionsScreen';
import { DAY_COLORS, hasValidCoords, hotelOf, itineraryStops, otherOrigins } from '../maps/itineraryStops';
import { accessText, distanceText, fetchMinutes, fetchRoute, knownRoute, legMinutes, minutesText, routeKey, straightMeters, useRoadLegs, type TravelProfile } from '../../utils/roads';

function formatClock(totalMinutes: number): string {
  const mins = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
}

/** Phút đi giữa hai hoạt động: đường thật nếu đã tải, chưa có thì ước lượng từ đường chim bay. */
function travelTime(from: ItineraryActivity | Place, to: ItineraryActivity, profile: TravelProfile) {
  if (!hasValidCoords(from) || !hasValidCoords(to)) return { minutes: 15, meters: undefined, basis: undefined };
  const a = { lat: from.latitude!, lon: from.longitude! }, b = { lat: to.latitude!, lon: to.longitude! };
  const straight = straightMeters(a, b);
  if (straight <= 30) return { minutes: 0, meters: 0, basis: undefined };
  const route = knownRoute(a, b, profile);
  if (route) return { minutes: legMinutes(route), meters: route.meters, basis: 'ROAD_NETWORK_ETA' };
  return { minutes: Math.max(5, Math.round((straight * 1.35) / 1000 / 28 * 60)), meters: undefined, basis: undefined };
}

/** Xếp lại giờ sau khi khách đổi thứ tự, thêm hoặc bớt điểm. Bữa trưa và tối vẫn rơi vào giờ ăn. */
export function recalculateDaySchedule(day: ItineraryDay, options: { hotel?: Place; profile?: TravelProfile } = {}): ItineraryDay {
  const activities = day.activities || [];
  if (!activities.length) return { ...day, activities: [] };
  const profile = options.profile ?? 'car';
  const starts = activities.map((a) => a.startMinute).filter((m): m is number => typeof m === 'number');
  let cursor = day.travelWindow?.start ?? (starts.length ? Math.max(360, Math.min(...starts)) : 450);
  let previous: ItineraryActivity | Place | undefined = hasValidCoords(options.hotel) ? options.hotel : undefined;

  const updated: ItineraryActivity[] = activities.map((act, idx) => {
    const moves = hasValidCoords(act) && previous;
    const trip = moves ? travelTime(previous!, act, profile) : { minutes: 0, meters: undefined, basis: undefined };
    cursor += idx > 0 || (moves && starts.length === 0) ? trip.minutes : 0;
    if (act.category === 'food' && idx > 0) {
      if (act.timeSlot === 'lunch' || (act.timeSlot === 'dinner' && cursor < 14 * 60)) cursor = Math.max(cursor, 11 * 60);
      else if (act.timeSlot === 'dinner') cursor = Math.max(cursor, 17 * 60 + 30);
    }
    const durationMinutes = Math.max(15, Math.round(Number(act.durationMinutes)) || (act.category === 'food' ? 75 : 90));
    const startMinute = cursor, endMinute = cursor + durationMinutes;
    cursor = endMinute;
    if (hasValidCoords(act)) previous = act;
    const timeSlot: ItineraryActivity['timeSlot'] = startMinute < 660 ? 'morning' : startMinute < 810 ? 'lunch' : startMinute < 1050 ? 'afternoon' : startMinute < 1200 ? 'dinner' : 'evening';
    const { transitBeforeMeters: _m, transitBasis: _b, transitBeforeMinutes: _t, ...rest } = act;
    return {
      ...rest, timeSlot, durationMinutes, startMinute, endMinute,
      expectedStart: formatClock(startMinute), expectedEnd: formatClock(endMinute),
      ...(moves ? { transitBeforeMinutes: trip.minutes } : {}),
      ...(trip.basis ? { transitBeforeMeters: trip.meters, transitBasis: trip.basis } : {}),
    };
  });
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
  const [selectedDayTab, setSelectedDayTab] = useState<number | 'all'>(1);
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

  const [selectedLeg, setSelectedLeg] = useState<string | null>(null);
  const [directions, setDirections] = useState<{ to: NamedPoint; origins: NamedPoint[] } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [optimizing, setOptimizing] = useState(false);
  const latest = useRef(itinerary);
  latest.current = itinerary;

  const profile: TravelProfile = itinerary.transportation === 'motorbike' ? 'motorbike' : 'car';
  const hotel = hotelOf(itinerary);
  // Giữ nguyên giờ do trình lập lịch tính; chỉ ngày khách sửa mới xếp lại.
  const normalizedDays = itinerary.days || [];
  const mapDays = useMemo(() => normalizedDays.map((day) => ({
    dayNumber: day.dayNumber,
    color: DAY_COLORS[(day.dayNumber - 1) % DAY_COLORS.length],
    stops: itineraryStops(day, hotel),
  })), [itinerary.days, hotel]);

  const visibleDays = useMemo(
    () => (selectedDayTab === 'all' ? normalizedDays : normalizedDays.filter((d) => d.dayNumber === selectedDayTab)),
    [normalizedDays, selectedDayTab]
  );

  const legState = useRoadLegs(mapDays.filter((d) => selectedDayTab === 'all' || d.dayNumber === selectedDayTab).flatMap((d) => dayLegs(d.stops)), profile);

  const commitDays = (nextDays: ItineraryDay[], changed: number[]) => {
    const apply = (days: ItineraryDay[]) => {
      const timed = days.map((d) => (changed.includes(d.dayNumber) ? recalculateDaySchedule(d, { hotel, profile }) : d));
      const next: GeneratedItinerary = {
        ...latest.current,
        days: timed,
        totalEstimatedCostVND: timed.reduce((sum, d) => sum + (d.activities || []).reduce((s, a) => s + Number(a.estimatedCostVND || 0), 0) + Number(d.lodgingEstimatedCostVND || 0), 0),
      };
      latest.current = next;
      onChangeItinerary(next);
      return next;
    };
    setSelectedLeg(null);
    const first = apply(nextDays);
    const late = first.days.find((d) => changed.includes(d.dayNumber) && (d.activities[d.activities.length - 1]?.endMinute ?? 0) > 1350);
    setNotice(late ? `Ngày ${late.dayNumber} kết thúc sau 22:30. Bạn nên bớt một điểm hoặc chuyển sang ngày khác.` : null);
    // Có đường thật rồi thì chỉnh giờ lần nữa, trừ khi khách đã sửa tiếp.
    const legs = first.days.filter((d) => changed.includes(d.dayNumber)).flatMap((d) => dayLegs(itineraryStops(d, hotel)));
    if (legs.every((leg) => knownRoute(leg.from, leg.to, profile))) return;
    void Promise.allSettled(legs.map((leg) => fetchRoute(leg.from, leg.to, profile))).then(() => { if (latest.current === first) apply(first.days); });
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
    commitDays(nextDays, [fromDay, toDay]);
  };

  /** Sắp lại điểm tham quan theo phút đi thật, bắt đầu từ khách sạn; điểm buổi tối và bữa ăn giữ đúng buổi. */
  const handleOptimizeDayRoute = async (dayNumber: number) => {
    const day = normalizedDays.find((d) => d.dayNumber === dayNumber);
    if (!day || optimizing) return;
    const evening = (a: ItineraryActivity) => (a.startMinute ?? 0) >= 1080;
    const slots = day.activities.map((a, i) => ({ a, i })).filter(({ a }) => a.category === 'sightseeing' && hasValidCoords(a) && !evening(a)).slice(0, 7);
    if (slots.length < 2) { setNotice('Ngày này chỉ có một điểm tham quan ban ngày nên không cần sắp lại.'); return; }
    const anchor = hasValidCoords(hotel) ? hotel : undefined;
    const points = [...(anchor ? [anchor] : []), ...slots.map(({ a }) => a)].map((p) => ({ lat: p.latitude!, lon: p.longitude! }));
    setOptimizing(true);
    try {
      const table = await fetchMinutes(points, profile), shift = anchor ? 1 : 0, startedFrom = latest.current;
      const cost = (order: number[]) => {
        const path = [...(anchor ? [0] : []), ...order.map((i) => i + shift), ...(anchor ? [0] : [])];
        return path.slice(1).reduce((sum, to, i) => sum + (table[path[i]][to] ?? 240), 0);
      };
      const current = slots.map((_, i) => i);
      let best = current, bestCost = cost(current);
      const walk = (done: number[], left: number[]) => {
        if (!left.length) { const value = cost(done); if (value < bestCost) { best = done; bestCost = value; } return; }
        left.forEach((i) => walk([...done, i], left.filter((j) => j !== i)));
      };
      const before = cost(current);
      walk([], current);
      if (before - bestCost < 3) { setNotice('Thứ tự hiện tại đã thuận đường nhất.'); return; }
      if (latest.current !== startedFrom) return;
      const activities = [...day.activities];
      slots.forEach(({ i }, k) => { activities[i] = slots[best[k]].a; });
      commitDays(normalizedDays.map((d) => (d.dayNumber === dayNumber ? { ...d, activities } : d)), [dayNumber]);
      setNotice(`Đã sắp lại Ngày ${dayNumber}, bớt khoảng ${minutesText(before - bestCost)} đi đường. Giờ đẹp của từng điểm có thể thay đổi, bạn kiểm tra lại giúp nhé.`);
    } catch {
      setNotice('Chưa tính được đường thật nên chưa sắp lại. Máy chủ tìm đường có thể chưa bật.');
    } finally { setOptimizing(false); }
  };

  const handleDeleteActivity = (dayNumber: number, actId: string) => {
    const nextDays = normalizedDays.map((d) =>
      d.dayNumber === dayNumber
        ? { ...d, activities: d.activities.filter((a) => a.id !== actId) }
        : d
    );
    commitDays(nextDays, [dayNumber]);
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
      latitude: hasValidCoords(place) ? place.latitude : null,
      longitude: hasValidCoords(place) ? place.longitude : null,
      imageUrl: place.heroImage,
    };
    const nextDays = normalizedDays.map((d) =>
      d.dayNumber === dayNumber ? { ...d, activities: [...d.activities, newAct] } : d
    );
    commitDays(nextDays, [dayNumber]);
    setSelectedActId(newAct.id);
    setAddModalDay(null);
  };

  const handleAddCustomActivity = (e: React.FormEvent) => {
    e.preventDefault();
    if (!addModalDay || !customTitle.trim()) return;
    const newAct: ItineraryActivity = {
      id: `custom-${addModalDay}-${Date.now()}`,
      timeSlot: 'afternoon',
      title: customTitle.trim(),
      description: customDesc.trim() || 'Hoạt động tự thêm theo sở thích cá nhân.',
      category: customCat,
      durationMinutes: customDuration,
      estimatedCostVND: 0,
      // Nơi tự nhập chưa rõ vị trí nên không đặt ghim đoán.
      latitude: null,
      longitude: null,
    };
    const nextDays = normalizedDays.map((d) =>
      d.dayNumber === addModalDay ? { ...d, activities: [...d.activities, newAct] } : d
    );
    commitDays(nextDays, [addModalDay]);
    setSelectedActId(newAct.id);
    setCustomTitle('');
    setCustomDesc('');
    setAddModalDay(null);
  };

  const openDirections = (dayNumber: number, stopId: string) => {
    const stops = mapDays.find((d) => d.dayNumber === dayNumber)?.stops ?? [], at = stops.findIndex((s) => s.id === stopId);
    if (at >= 0) setDirections({ to: { id: stops[at].id, name: stops[at].title, lat: stops[at].lat, lon: stops[at].lon }, origins: otherOrigins(stops, at) });
  };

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
            onClick={() => { setSelectedDayTab('all'); setSelectedLeg(null); setSelectedActId(null); }}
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
                onClick={() => { setSelectedDayTab(day.dayNumber); setSelectedLeg(null); setSelectedActId(null); }}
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

      {notice && (
        <div role="status" className="px-5 py-2.5 bg-amber-50 border-b border-amber-100 text-xs text-amber-900 flex items-center justify-between gap-3">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="font-bold underline cursor-pointer">Đóng</button>
        </div>
      )}

      {/* Split-View: Left Scrollable Drag-and-Drop Timeline | Right Sticky Leaflet Map */}
      <div className="grid grid-cols-1 lg:grid-cols-2 items-stretch">
        {/* Left Timeline */}
        <div className="max-h-[680px] overflow-y-auto px-5 py-4 border-b lg:border-b-0 lg:border-r border-slate-100 space-y-5">
          {visibleDays.map((day) => {
            const color = DAY_COLORS[(day.dayNumber - 1) % DAY_COLORS.length];
            const isCollapsed = !!collapsed[day.dayNumber];
            const stops = mapDays.find((d) => d.dayNumber === day.dayNumber)?.stops ?? [];
            const numbers = stopNumbers(stops);
            const legs = dayLegs(stops);
            const loaded = legs.map((leg) => legState(leg.from, leg.to)).flatMap((s) => (s.status === 'ok' ? [s.route] : []));
            const roadText = legs.length && loaded.length === legs.length
              ? `${distanceText(loaded.reduce((sum, x) => sum + x.meters, 0))} đường bộ · ${minutesText(loaded.reduce((sum, x) => sum + legMinutes(x), 0))} di chuyển`
              : null;
            const ModeIcon = profile === 'motorbike' ? Bike : Car;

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
                <div className="w-full flex flex-wrap sm:flex-nowrap items-center justify-end gap-2 px-3 py-2.5 rounded-xl bg-slate-50 hover:bg-slate-100/80 border border-slate-100 mb-3">
                  <button
                    type="button"
                    onClick={() => setCollapsed((c) => ({ ...c, [day.dayNumber]: !c[day.dayNumber] }))}
                    className="w-full sm:w-auto sm:flex-1 flex items-center justify-between gap-2 text-left cursor-pointer"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: color }} />
                        <span className="text-sm font-extrabold text-slate-900">
                          Ngày {day.dayNumber} – {day.themeTitle.replace(/^Ngày \d+:\s*/i, '')}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5 pl-4">
                        {new Set(numbers.values()).size} nơi ghé{roadText ? ` · ${roadText}` : ''}
                      </p>
                    </div>
                  </button>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    {day.activities.length >= 3 && (
                      <button
                        type="button"
                        disabled={optimizing}
                        onClick={() => void handleOptimizeDayRoute(day.dayNumber)}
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
                      const stopAt = stops.findIndex((s) => s.id === act.id);
                      const leg = stopAt > 0 ? legs.find((l) => l.to.id === act.id) : undefined;
                      const legInfo = leg && legState(leg.from, leg.to);
                      const legKey = leg && routeKey(leg.from, leg.to, profile);
                      const number = numbers.get(act.id);
                      const isSelected = selectedActId === act.id;
                      const isDragOver =
                        dragOverInfo?.dayNumber === day.dayNumber && dragOverInfo?.index === idx;

                      return (
                        <React.Fragment key={act.id}>
                          {leg && legInfo && (
                            <div className="flex items-center gap-2 pl-6 py-0.5">
                              <div className="w-0.5 h-6 rounded-full" style={{ background: `${color}66` }} />
                              <button
                                type="button"
                                aria-pressed={selectedLeg === legKey}
                                title="Xem chặng này trên bản đồ"
                                onClick={() => { setSelectedDayTab(day.dayNumber); setSelectedActId(null); setSelectedLeg(selectedLeg === legKey ? null : legKey!); }}
                                className={`inline-flex items-center gap-1.5 text-xs rounded-full px-3 py-1.5 border cursor-pointer ${selectedLeg === legKey ? 'bg-blue-600 border-blue-600 text-white font-bold' : 'text-slate-600 bg-slate-50 border-slate-200 hover:border-blue-400'}`}
                              >
                                <ModeIcon className="w-3.5 h-3.5" />
                                {legInfo.status === 'ok'
                                  ? <>{distanceText(legInfo.route.meters)} · {minutesText(legInfo.route.seconds / 60)}{[legInfo.route.before, legInfo.route.after].filter(Boolean).map((a) => ` + ${accessText(a!)}`).join('')}</>
                                  : legInfo.status === 'loading' ? 'Đang tìm đường…' : 'Chưa có đường, bấm để xem hướng'}
                              </button>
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
                            onClick={() => { setSelectedLeg(null); setSelectedActId(act.id); }}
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
                                {number !== undefined ? (
                                  <span className="text-[11px] font-extrabold text-white min-w-5 h-5 px-1 rounded-full inline-flex items-center justify-center" style={{ background: color }}>
                                    {number}
                                  </span>
                                ) : !hasValidCoords(act) && act.category === 'sightseeing' ? (
                                  <span className="text-[10px] font-medium text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded">
                                    Chưa có vị trí trên bản đồ
                                  </span>
                                ) : null}
                              </div>
                              <div className="text-sm font-bold text-slate-900 leading-snug">
                                {act.title}
                              </div>
                              {act.description && (
                                <p className="text-xs text-slate-500 mt-0.5 line-clamp-2 leading-relaxed">
                                  {act.description}
                                </p>
                              )}
                              {stopAt >= 0 && (
                                <button
                                  type="button"
                                  onClick={(e) => { e.stopPropagation(); openDirections(day.dayNumber, act.id); }}
                                  className="mt-1.5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-bold cursor-pointer"
                                >
                                  <Navigation className="w-3.5 h-3.5" /> Chỉ đường
                                </button>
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

        {/* Bản đồ: mặc định xem từng ngày để đường không chồng lên nhau */}
        <DayRouteMap
          days={mapDays}
          activeDay={selectedDayTab}
          profile={profile}
          legState={legState}
          selectedStopId={selectedActId}
          selectedLeg={selectedLeg}
          onSelectStop={setSelectedActId}
          onPickDay={setSelectedDayTab}
          onDirections={(stop) => { const d = mapDays.find((x) => x.stops.some((s) => s.id === stop.id)); if (d) openDirections(d.dayNumber, stop.id); }}
        />
      </div>

      {directions && <DirectionsScreen destination={directions.to} origins={directions.origins} profile={profile} onClose={() => setDirections(null)} />}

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
