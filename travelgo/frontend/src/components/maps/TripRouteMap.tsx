import React, { useEffect, useMemo, useState } from 'react';
import type { GeneratedItinerary, ItineraryDay } from '../../types';
import { useRoadLegs, type TravelProfile } from '../../utils/roads';
import { DayRouteMap, dayLegs, stopNumbers, type MapStop } from './DayRouteMap';
import { DirectionsScreen, type NamedPoint } from './DirectionsScreen';
import { DAY_COLORS, hotelOf, itineraryStops, otherOrigins } from './itineraryStops';

interface Props {
  days: ItineraryDay[];
  activeDay: number | 'all';
  transportation?: GeneratedItinerary['transportation'];
  hotelSuggestion?: GeneratedItinerary['hotelSuggestion'];
  directionsTo?: string | null;
  onDirectionsClosed?: () => void;
  onPickDay: (day: number) => void;
  selectedStopId?: string | null;
  onSelectStop?: (id: string) => void;
  height: number;
}

/** Bản đồ một ngày của chuyến đi đã lưu, kèm chỉ đường. */
export const TripRouteMap: React.FC<Props> = ({ days, activeDay, transportation, hotelSuggestion, directionsTo, onDirectionsClosed, onPickDay, selectedStopId, onSelectStop, height }) => {
  const profile: TravelProfile = transportation === 'motorbike' ? 'motorbike' : 'car';
  const [opened, setOpened] = useState<string | null>(null);
  const [legFrom, setLegFrom] = useState<string | null>(null);
  const mapDays = useMemo(() => days.map((day) => ({ dayNumber: day.dayNumber, color: DAY_COLORS[(day.dayNumber - 1) % DAY_COLORS.length], stops: itineraryStops(day, hotelOf({ hotelSuggestion })) })), [days, hotelSuggestion]);
  const legState = useRoadLegs(mapDays.filter((d) => d.dayNumber === activeDay || mapDays.length === 1).flatMap((d) => dayLegs(d.stops)), profile);
  // "Đi ngay" từ ngoài bản đồ: mở chỉ đường tới điểm đó, rồi đi tiếp được từng chặng ngay trong màn chỉ đường.
  useEffect(() => { if (directionsTo) { setOpened(directionsTo); setLegFrom(null); } }, [directionsTo]);
  const wanted = opened ?? directionsTo, day = mapDays.find((d) => d.stops.some((s) => s.id === wanted));
  const at = day ? day.stops.findIndex((s) => s.id === wanted) : -1, stop = day?.stops[at];
  const target: NamedPoint | undefined = stop && { id: stop.id, name: stop.title, lat: stop.lat, lon: stop.lon };
  const legs = day ? dayLegs(day.stops) : [];
  const legAt = Math.max(legs.findIndex((l) => l.to.id === wanted && (!legFrom || l.from.id === legFrom)), legs.findIndex((l) => l.to.id === wanted));
  const numbers = day ? stopNumbers(day.stops) : new Map<string, number>();
  const tag = (s: MapStop) => (s.kind === 'hotel' ? '★' : String(numbers.get(s.id) ?? ''));
  const goLeg = (i: number) => { const leg = legs[i]; if (leg) { setLegFrom(leg.from.id); setOpened(leg.to.id); } };
  const close = () => { setOpened(null); setLegFrom(null); onDirectionsClosed?.(); };
  return (
    <div style={{ height }}>
      <DayRouteMap days={mapDays} activeDay={activeDay} profile={profile} legState={legState} minHeight={height} selectedStopId={selectedStopId} onSelectStop={onSelectStop} onPickDay={onPickDay}
        onDirections={(s) => { setLegFrom(null); setOpened(s.id); }} onLegDirections={(from, to) => { setLegFrom(from.id); setOpened(to.id); }}
        onStartDay={(d) => { const first = dayLegs(mapDays.find((x) => x.dayNumber === d)?.stops ?? [])[0]; if (first) { setLegFrom(first.from.id); setOpened(first.to.id); } }} />
      {target && day && (() => {
        const from = legFrom ? day.stops.find((s) => s.id === legFrom) : undefined, origins = otherOrigins(day.stops, at, from);
        const leg = legAt >= 0 ? {
          index: legAt, total: legs.length, label: `${tag(legs[legAt].from)} → ${tag(legs[legAt].to)}`,
          prev: legAt > 0 ? `${tag(legs[legAt - 1].from)} → ${tag(legs[legAt - 1].to)}` : undefined,
          next: legAt < legs.length - 1 ? `${tag(legs[legAt + 1].from)} → ${tag(legs[legAt + 1].to)} ${legs[legAt + 1].to.kind === 'hotel' ? 'Về nơi lưu trú' : legs[legAt + 1].to.title}` : undefined,
          onPrev: () => goLeg(legAt - 1), onNext: () => goLeg(legAt + 1),
        } : undefined;
        return <DirectionsScreen key={`${legFrom}>${target.id}`} destination={target} origins={origins} fromId={origins[0]?.id} profile={profile} leg={leg} onClose={close} />;
      })()}
    </div>
  );
};
