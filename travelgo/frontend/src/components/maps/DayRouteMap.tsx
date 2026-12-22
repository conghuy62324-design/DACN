import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { LocateFixed, Loader2, Maximize2, Navigation } from 'lucide-react';
import { distanceText, legMinutes, minutesText, routeKey, straightMeters, type GeoPoint, type Leg, type LegState, type TravelProfile } from '../../utils/roads';
import { createMap, drawMyLocation, drawRoute, escapeHtml, gpsMessage } from './leafletBase';
import { DayGoogleMapsLinks } from './DayGoogleMapsLinks';

export interface MapStop extends GeoPoint {
  id: string;
  title: string;
  kind: 'sight' | 'food' | 'hotel' | 'other';
  time?: string;
  image?: string;
}
export interface MapDay { dayNumber: number; color: string; stops: MapStop[] }

/** Các chặng liền nhau trong ngày, bỏ chặng không di chuyển. */
export function dayLegs(stops: MapStop[]): (Leg & { from: MapStop; to: MapStop })[] {
  const legs: (Leg & { from: MapStop; to: MapStop })[] = [];
  for (let i = 1; i < stops.length; i++) if (straightMeters(stops[i - 1], stops[i]) > 30) legs.push({ from: stops[i - 1], to: stops[i] });
  return legs;
}

/** Số thứ tự trên ghim: đánh 1, 2, 3… cho nơi ghé, khách sạn dùng biểu tượng giường. */
export function stopNumbers(stops: MapStop[]): Map<string, number> {
  const numbers = new Map<string, number>(), seen: { stop: MapStop; n: number }[] = [];
  stops.forEach((stop) => {
    if (stop.kind === 'hotel') return;
    const same = seen.find((s) => s.stop.title === stop.title || (straightMeters(s.stop, stop) < 5 && s.stop.kind === stop.kind));
    if (!same) seen.push({ stop, n: seen.length + 1 });
    numbers.set(stop.id, same ? same.n : seen.length);
  });
  return numbers;
}

/** Điểm xuất phát (nơi lưu trú): ngôi sao xanh lá, khác hẳn ghim đánh số. */
export const START_COLOR = '#16a34a';
const STAR_PATH = 'M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z';
export const startIcon = (size: number) => L.divIcon({
  className: '',
  html: `<div style="width:${size}px;height:${size}px;filter:drop-shadow(0 3px 5px rgba(15,23,42,.45))"><svg viewBox="0 0 24 24" width="${size}" height="${size}"><path d="${STAR_PATH}" fill="${START_COLOR}" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg></div>`,
  iconSize: [size, size], iconAnchor: [size / 2, size / 2], popupAnchor: [0, -size / 2],
});
/** Nhãn ngắn của một nơi trong danh sách chặng: ★ cho điểm xuất phát, số cho nơi ghé. */
const stopLabel = (stop: MapStop, numbers: Map<string, number>) => (stop.kind === 'hotel' ? '★' : String(numbers.get(stop.id) ?? '•'));

interface Props {
  days: MapDay[];
  activeDay: number | 'all';
  profile: TravelProfile;
  legState: (from: GeoPoint, to: GeoPoint) => LegState;
  selectedStopId?: string | null;
  selectedLeg?: string | null;
  onSelectStop?: (id: string) => void;
  onDirections?: (stop: MapStop) => void;
  /** Chỉ đường cho một chặng cụ thể (từ nơi trước tới nơi sau). */
  onLegDirections?: (from: MapStop, to: MapStop) => void;
  /** Bắt đầu đi cả ngày: mở chỉ đường chặng đầu ★ → 1, rồi bấm "Chặng tiếp" để đi lần lượt. */
  onStartDay?: (day: number) => void;
  onPickDay?: (day: number) => void;
  minHeight?: number;
}

export const DayRouteMap: React.FC<Props> = ({ days, activeDay, profile, legState, selectedStopId, selectedLeg, onSelectStop, onDirections, onLegDirections, onStartDay, onPickDay, minHeight = 520 }) => {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const roadsLayer = useRef<L.LayerGroup | null>(null);
  const pinsLayer = useRef<L.LayerGroup | null>(null);
  const meLayer = useRef<L.LayerGroup | null>(null);
  const markers = useRef<Record<string, L.Marker>>({});
  const handlers = useRef({ onSelectStop, onDirections, onPickDay });
  handlers.current = { onSelectStop, onDirections, onPickDay };
  const [locating, setLocating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // Danh sách chặng mở sẵn sẽ che gần nửa bản đồ: để gọn, khách bấm "Thứ tự đi" khi cần.
  const [legsOpen, setLegsOpen] = useState(false);
  const overlay = useRef<HTMLDivElement>(null);

  const overview = activeDay === 'all' && days.length > 1;
  const shown = useMemo(() => (activeDay === 'all' ? days : days.filter((d) => d.dayNumber === activeDay)), [days, activeDay]);
  const shape = shown.map((d) => `${d.dayNumber}:${d.stops.map((s) => `${s.id}@${s.lat},${s.lon}@${s.title}@${s.time}`).join('|')}`).join('#');
  const legs = overview ? [] : shown.flatMap((d) => dayLegs(d.stops));
  const states = legs.map((leg) => legState(leg.from, leg.to));
  const statesKey = states.map((s) => s.status).join(',');
  const failure = states.find((s) => s.status === 'error');
  const ready = states.filter((s): s is Extract<LegState, { status: 'ok' }> => s.status === 'ok');

  const fit = () => {
    if (!map.current) return;
    const points = shown.flatMap((d) => d.stops.map((s) => [s.lat, s.lon] as [number, number]));
    if (!overview) ready.forEach((s) => { for (let i = 0; i < s.route.points.length; i += 8) points.push(s.route.points[i]); });
    // Chừa chỗ cho bảng thứ tự đi ở góc trên để không che ★ điểm xuất phát.
    const top = overview ? 44 : Math.min(map.current.getSize().y * 0.55, Math.max(44, (overlay.current?.offsetHeight ?? 0) + 28));
    if (points.length === 1) map.current.setView(points[0], 15);
    else if (points.length) map.current.fitBounds(L.latLngBounds(points), { paddingTopLeft: [44, top], paddingBottomRight: [44, 44], maxZoom: 16 });
  };

  useEffect(() => {
    if (!box.current) return undefined;
    const created = createMap(box.current, { wheel: false });
    map.current = created;
    roadsLayer.current = L.layerGroup().addTo(created);
    pinsLayer.current = L.layerGroup().addTo(created);
    meLayer.current = L.layerGroup().addTo(created);
    const watcher = new ResizeObserver(() => created.invalidateSize());
    watcher.observe(box.current);
    return () => { watcher.disconnect(); created.remove(); map.current = null; markers.current = {}; };
  }, []);

  // Ghim địa điểm
  useEffect(() => {
    const layer = pinsLayer.current;
    if (!layer) return;
    layer.clearLayers();
    markers.current = {};
    const placed = new Set<string>();
    shown.forEach((day) => {
      const numbers = stopNumbers(day.stops);
      day.stops.forEach((stop) => {
        const spot = `${overview ? '' : day.dayNumber}|${stop.lat.toFixed(5)},${stop.lon.toFixed(5)}|${stop.kind}`;
        const start = stop.kind === 'hotel';
        const label = String(overview ? day.dayNumber : numbers.get(stop.id));
        if (placed.has(start ? `start|${spot}` : spot)) return; // cùng một nơi ghé hai lần: một ghim là đủ
        placed.add(start ? `start|${spot}` : spot);
        const color = day.color, size = overview ? 24 : 32;
        const marker = L.marker([stop.lat, stop.lon], {
          zIndexOffset: start ? 400 : 200,
          title: start ? `Điểm xuất phát: ${stop.title}` : stop.title,
          icon: start ? startIcon(overview ? 30 : 38) : L.divIcon({
            className: '',
            html: `<div style="width:${size}px;height:${size}px;border-radius:9999px 9999px 9999px 4px;transform:rotate(-45deg);background:${color};border:2.5px solid #fff;box-shadow:0 3px 8px rgba(15,23,42,.4);display:flex;align-items:center;justify-content:center"><span style="transform:rotate(45deg);color:#fff;font-weight:800;font-size:${overview ? 11 : 13}px;display:flex">${label}</span></div>`,
            iconSize: [size, size], iconAnchor: [size / 2, size * 1.2], popupAnchor: [0, -size * 1.1],
          }),
        }).addTo(layer);
        const popup = document.createElement('div');
        popup.style.cssText = 'width:220px;font-family:inherit';
        popup.innerHTML = `${stop.image ? `<img src="${escapeHtml(stop.image)}" alt="" style="width:100%;height:96px;object-fit:cover;border-radius:8px;margin-bottom:8px">` : ''}
          <div style="font-size:14px;font-weight:700;color:#0f172a;line-height:1.35">${escapeHtml(stop.title)}</div>
          <div style="font-size:12px;color:${start ? START_COLOR : '#64748b'};margin-top:2px;font-weight:${start ? 700 : 400}">${start ? `★ Điểm xuất phát${overview ? '' : ` ngày ${day.dayNumber}`} (nơi lưu trú)` : `Ngày ${day.dayNumber}${stop.time ? ` · ${escapeHtml(stop.time)}` : ''}`}</div>`;
        if (handlers.current.onDirections) {
          const button = document.createElement('button');
          button.type = 'button';
          button.textContent = 'Chỉ đường tới đây';
          button.style.cssText = 'margin-top:8px;width:100%;padding:8px;border:0;border-radius:8px;background:#1a73e8;color:#fff;font-weight:700;font-size:13px;cursor:pointer';
          button.onclick = () => handlers.current.onDirections?.(stop);
          popup.appendChild(button);
        }
        marker.bindPopup(popup);
        marker.on('click', () => handlers.current.onSelectStop?.(stop.id));
        day.stops.filter((s) => s.lat === stop.lat && s.lon === stop.lon).forEach((s) => { markers.current[s.id] = marker; });
      });
    });
    fit();
  }, [shape, overview]);

  // Đường đi thật của ngày đang xem
  useEffect(() => {
    const layer = roadsLayer.current;
    if (!layer) return;
    layer.clearLayers();
    if (overview) return;
    const draw = (highlight: boolean) => shown.forEach((day) => dayLegs(day.stops).forEach((leg) => {
      const picked = selectedLeg === routeKey(leg.from, leg.to, profile);
      if (picked !== highlight) return;
      const state = legState(leg.from, leg.to);
      if (state.status === 'ok') drawRoute(layer, state.route, leg, { color: picked ? '#1a73e8' : day.color, weight: picked ? 7 : 5, faded: Boolean(selectedLeg) && !picked });
      else if (state.status === 'error') L.polyline([[leg.from.lat, leg.from.lon], [leg.to.lat, leg.to.lon]], { color: '#94a3b8', weight: 2, dashArray: '4 8', interactive: false }).addTo(layer);
    }));
    draw(false);
    draw(true);
  }, [shape, statesKey, selectedLeg, overview, profile]);

  // Đủ đường thì khung hình ôm trọn cả tuyến
  useEffect(() => { if (states.length && !statesKey.includes('loading')) fit(); }, [statesKey, shape, legsOpen]);

  useEffect(() => {
    if (!map.current || !selectedLeg) return;
    const leg = legs.find((l) => routeKey(l.from, l.to, profile) === selectedLeg), state = leg && legState(leg.from, leg.to);
    if (!leg) return;
    map.current.closePopup();
    map.current.fitBounds(L.latLngBounds([[leg.from.lat, leg.from.lon], [leg.to.lat, leg.to.lon], ...(state?.status === 'ok' ? state.route.points : [])]), { padding: [60, 60], maxZoom: 17 });
  }, [selectedLeg]);

  useEffect(() => {
    const marker = selectedStopId ? markers.current[selectedStopId] : undefined;
    if (!map.current || !marker) return;
    map.current.setView(marker.getLatLng(), Math.max(map.current.getZoom(), 15), { animate: true });
    marker.openPopup();
  }, [selectedStopId]);

  const locate = () => {
    if (!navigator.geolocation || !window.isSecureContext) { setNotice(gpsMessage(undefined)); return; }
    setLocating(true);
    setNotice(null);
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      setLocating(false);
      if (!map.current || !meLayer.current) return;
      const at = { lat: coords.latitude, lon: coords.longitude };
      drawMyLocation(meLayer.current, at, coords.accuracy);
      map.current.setView([at.lat, at.lon], 15);
    }, (error) => { setLocating(false); setNotice(gpsMessage(error)); }, { enableHighAccuracy: true, timeout: 15_000, maximumAge: 30_000 });
  };

  const roadMeters = ready.reduce((sum, s) => sum + s.route.meters, 0), roadMinutes = ready.reduce((sum, s) => sum + legMinutes(s.route), 0);
  return (
    <div className="relative h-full isolate bg-slate-100" style={{ minHeight }}>
      <div ref={box} className="absolute inset-0" style={{ zIndex: 1 }} aria-label="Bản đồ lịch trình" />
      <div ref={overlay} className="absolute top-3 left-3 right-16 flex flex-col items-start gap-2 pointer-events-none" style={{ zIndex: 500 }}>
        {overview ? (
          <div className="pointer-events-auto bg-white rounded-xl shadow-md px-3 py-2 text-xs text-slate-700">
            <div className="font-bold mb-1.5">Chọn một ngày để xem đường đi</div>
            <div className="flex flex-wrap gap-1.5">
              {days.map((d) => (
                <button key={d.dayNumber} type="button" onClick={() => onPickDay?.(d.dayNumber)} className="px-2.5 py-1.5 rounded-full text-white font-bold cursor-pointer" style={{ background: d.color }}>
                  Ngày {d.dayNumber}
                </button>
              ))}
            </div>
          </div>
        ) : legs.length > 0 && (
          <div className="pointer-events-auto bg-white/95 rounded-xl shadow-md px-3 py-2 text-xs text-slate-700 max-w-[22rem]" role="status">
            {statesKey.includes('loading') ? (
              <span className="inline-flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Đang tìm đường…</span>
            ) : failure?.status === 'error' ? (
              <span className="text-amber-700 font-semibold">{failure.failure.message}{ready.length < states.length ? ' Nét đứt xám chỉ nối thẳng để tham khảo.' : ''}</span>
            ) : (
              <span className="inline-flex items-center gap-1.5 font-semibold"><Navigation className="w-3.5 h-3.5 text-blue-600" /> {distanceText(roadMeters)} đường bộ · {minutesText(roadMinutes)} di chuyển</span>
            )}
            {shown.length === 1 && (() => {
              const day = shown[0], numbers = stopNumbers(day.stops), dayLegList = dayLegs(day.stops);
              return (
                <div className="mt-1.5">
                  <button type="button" onClick={() => setLegsOpen((v) => !v)} aria-expanded={legsOpen} className="text-[11px] font-bold text-slate-500 hover:text-slate-800 cursor-pointer">
                    {legsOpen ? '▾' : '▸'} Thứ tự đi ({dayLegList.length} chặng)
                  </button>
                  {legsOpen && (
                    <ol className="mt-1 max-h-36 overflow-y-auto space-y-0.5 pr-1" aria-label="Các chặng trong ngày">
                      {dayLegList.map((leg, i) => {
                        const state = legState(leg.from, leg.to), key = routeKey(leg.from, leg.to, profile);
                        const badge = (s: MapStop) => (
                          <span className="inline-flex h-5 min-w-5 px-1 items-center justify-center rounded-full text-[10px] font-extrabold text-white flex-shrink-0" style={{ background: s.kind === 'hotel' ? START_COLOR : day.color }}>{stopLabel(s, numbers)}</span>
                        );
                        return (
                          <li key={key + i}>
                            <button type="button" title={`Chỉ đường: ${leg.from.title} → ${leg.to.title}`}
                              onClick={() => (onLegDirections ? onLegDirections(leg.from, leg.to) : onDirections?.(leg.to))}
                              className={`w-full flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-left hover:bg-blue-50 cursor-pointer ${selectedLeg === key ? 'bg-blue-50' : ''}`}>
                              {badge(leg.from)}<span className="text-slate-400">→</span>{badge(leg.to)}
                              <span className="min-w-0 flex-1 truncate text-slate-700">{leg.to.kind === 'hotel' ? 'Về nơi lưu trú' : leg.to.title}</span>
                              <span className="flex-shrink-0 text-slate-500">{state.status === 'ok' ? `${distanceText(state.route.meters)} · ${minutesText(legMinutes(state.route))}` : state.status === 'loading' ? '…' : `~${distanceText(straightMeters(leg.from, leg.to))}`}</span>
                            </button>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                  <div className="mt-1.5 pt-1.5 border-t border-slate-100 flex flex-wrap items-center gap-1.5">
                    {onStartDay && dayLegList.length > 0 && (
                      <button type="button" onClick={() => onStartDay(day.dayNumber)} className="inline-flex items-center gap-1 rounded-full bg-blue-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-blue-700 cursor-pointer">
                        <Navigation className="h-3.5 w-3.5" /> Bắt đầu đi ngày {day.dayNumber}
                      </button>
                    )}
                    <DayGoogleMapsLinks stops={day.stops} profile={profile} compact />
                  </div>
                </div>
              );
            })()}
          </div>
        )}
        {!overview && shown.some((d) => d.stops.some((s) => s.kind === 'hotel')) && (
          <div className="pointer-events-auto bg-white/95 rounded-full shadow px-2.5 py-1 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1">
            <span style={{ color: START_COLOR }}>★</span> Điểm xuất phát: {shown[0].stops.find((s) => s.kind === 'hotel')?.title}
          </div>
        )}
        {notice && (
          <div role="alert" className="pointer-events-auto bg-white rounded-xl shadow-md px-3 py-2 text-xs text-rose-700 max-w-xs">
            {notice} <button type="button" className="underline font-bold cursor-pointer" onClick={() => setNotice(null)}>Đóng</button>
          </div>
        )}
      </div>
      <div className="absolute top-3 right-3 flex flex-col gap-2" style={{ zIndex: 500 }}>
        <button type="button" onClick={locate} title="Vị trí của tôi" aria-label="Vị trí của tôi" className="w-11 h-11 rounded-full bg-white shadow-md flex items-center justify-center text-blue-600 hover:bg-blue-50 cursor-pointer">
          {locating ? <Loader2 className="w-5 h-5 animate-spin" /> : <LocateFixed className="w-5 h-5" />}
        </button>
        <button type="button" onClick={fit} title="Xem toàn bộ" aria-label="Xem toàn bộ" className="w-11 h-11 rounded-full bg-white shadow-md flex items-center justify-center text-slate-600 hover:bg-slate-50 cursor-pointer">
          <Maximize2 className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
};
