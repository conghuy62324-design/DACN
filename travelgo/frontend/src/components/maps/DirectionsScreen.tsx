import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import L from 'leaflet';
import { ArrowLeft, ArrowUp, Bike, Car, CornerUpLeft, CornerUpRight, ExternalLink, Flag, Footprints, Loader2, LocateFixed, MapPin, Navigation, RotateCcw, RotateCw, Volume2, VolumeX } from 'lucide-react';
import { accessText, distanceText, fetchRoute, googleMapsUrl, legMinutes, minutesText, routeFailure, type GeoPoint, type RoadRoute, type TravelProfile } from '../../utils/roads';
import { ARRIVE_M, cumulative, nextManeuver, OFF_ROUTE_M, project } from '../../utils/navigation';
import { createMap, drawMyLocation, drawRoute, escapeHtml, gpsMessage } from './leafletBase';

export interface NamedPoint extends GeoPoint { id: string; name: string }
interface Fix extends GeoPoint { accuracy: number }
interface Props {
  destination: NamedPoint;
  /** Nơi xuất phát khác ngoài vị trí hiện tại, ví dụ điểm liền trước và khách sạn. */
  origins: NamedPoint[];
  /** Nơi xuất phát chọn sẵn; mặc định là nơi đầu tiên trong origins (điểm liền trước trong lịch). */
  fromId?: string;
  /** Đang đi theo lịch: chặng thứ mấy, và chuyển sang chặng trước/sau. */
  leg?: { index: number; total: number; label: string; prev?: string; next?: string; onPrev: () => void; onNext: () => void };
  profile: TravelProfile;
  onClose: () => void;
}

const ME = 'me';
const MODES = [['car', 'Ô tô', Car], ['motorbike', 'Xe máy', Bike], ['foot', 'Đi bộ', Footprints]] as const;

function StepIcon({ sign, className }: { sign: number; className: string }) {
  if (sign === 4 || sign === 5) return <Flag className={className} />;
  if (sign === 6) return <RotateCw className={className} />;
  if (sign === -98 || sign === -8 || sign === 8) return <RotateCcw className={className} />;
  if (sign < 0) return <CornerUpLeft className={className} />;
  return sign > 0 ? <CornerUpRight className={className} /> : <ArrowUp className={className} />;
}

export const DirectionsScreen: React.FC<Props> = ({ destination, origins, fromId, leg, profile: initial, onClose }) => {
  // Đi theo lịch: mặc định từ điểm liền trước (★ nơi lưu trú → điểm 1 → điểm 2…); vẫn chọn được vị trí GPS hiện tại.
  const [originId, setOriginId] = useState(() => (fromId && origins.some((o) => o.id === fromId) ? fromId : origins[0]?.id ?? ME));
  const [profile, setProfile] = useState<TravelProfile>(initial);
  const [me, setMe] = useState<Fix | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [start, setStart] = useState<GeoPoint | null>(null);
  const [route, setRoute] = useState<RoadRoute | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [moving, setMoving] = useState(false);
  const [arrived, setArrived] = useState(false);
  const [follow, setFollow] = useState(true);
  const [voice, setVoice] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const box = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const map = useRef<L.Map | null>(null);
  const roadLayer = useRef<L.LayerGroup | null>(null);
  const meLayer = useRef<L.LayerGroup | null>(null);
  const offFixes = useRef(0);
  const reroutedAt = useRef(0);
  const spoken = useRef(new Set<string>());

  const fromMe = originId === ME;
  const origin = origins.find((o) => o.id === originId);
  const cum = useMemo(() => (route ? cumulative(route.points) : [0]), [route]);
  const progress = useMemo(() => (route && me && fromMe ? project(me, route.points, cum) : null), [route, me, cum, fromMe]);
  const next = route && progress ? nextManeuver(route.steps, cum, progress.along) : null;
  const total = cum[cum.length - 1] || 0;
  const leftMeters = progress ? Math.max(0, total - progress.along) : route?.meters ?? 0;
  const leftMinutes = route ? (moving && total ? (route.seconds / 60) * (leftMeters / total) + (route.after?.minutes ?? 0) : legMinutes(route)) : 0;

  useEffect(() => {
    if (!box.current) return undefined;
    const created = createMap(box.current, { wheel: true });
    map.current = created;
    roadLayer.current = L.layerGroup().addTo(created);
    meLayer.current = L.layerGroup().addTo(created);
    created.setView([destination.lat, destination.lon], 14);
    created.on('dragstart', () => setFollow(false));
    const watcher = new ResizeObserver(() => created.invalidateSize());
    watcher.observe(box.current);
    const before = document.activeElement as HTMLElement | null, overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButton.current?.focus();
    return () => {
      watcher.disconnect(); created.remove(); map.current = null;
      document.body.style.overflow = overflow;
      window.speechSynthesis?.cancel();
      before?.focus?.();
    };
  }, []);

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);

  // Theo dõi GPS khi xuất phát từ vị trí của khách
  useEffect(() => {
    if (!fromMe) return undefined;
    setGpsError(null);
    if (!navigator.geolocation || !window.isSecureContext) { setGpsError(gpsMessage(undefined)); return undefined; }
    const id = navigator.geolocation.watchPosition(
      ({ coords }) => { setGpsError(null); setMe({ lat: coords.latitude, lon: coords.longitude, accuracy: coords.accuracy }); },
      (problem) => setGpsError(gpsMessage(problem)),
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 3_000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [fromMe, attempt]);

  // Điểm bắt đầu của tuyến: chỉ đổi khi chọn nơi khác, có GPS lần đầu hoặc đi lệch đường
  useEffect(() => { if (!fromMe) { setStart(origin ?? null); setMoving(false); } else setStart(me); }, [originId]);  useEffect(() => { if (fromMe && me && !start) setStart(me); }, [fromMe, me, start]);

  useEffect(() => {
    if (!start) { setRoute(null); return undefined; }
    let live = true;
    setLoading(true);
    setError(null);
    fetchRoute(start, destination, profile).then(
      (found) => { if (live) { setRoute(found); setLoading(false); spoken.current.clear(); } },
      (problem) => { if (live) { if (!moving) setRoute(null); setLoading(false); setError(routeFailure(problem).message); } },
    );
    return () => { live = false; };
  }, [start, profile, destination.lat, destination.lon, attempt]);

  useEffect(() => {
    const layer = roadLayer.current;
    if (!layer || !map.current) return;
    layer.clearLayers();
    const pin = (at: GeoPoint, color: string, name: string) => L.circleMarker([at.lat, at.lon], { radius: 9, color: '#fff', weight: 3, fillColor: color, fillOpacity: 1 }).bindTooltip(escapeHtml(name)).addTo(layer);
    if (route && start) {
      drawRoute(layer, route, { from: start, to: destination }, { color: '#1a73e8', weight: 7 });
      if (!moving) map.current.fitBounds(L.latLngBounds([[start.lat, start.lon], [destination.lat, destination.lon], ...route.points]), { padding: [50, 50], maxZoom: 17 });
    }
    if (origin && !fromMe) pin(origin, '#16a34a', origin.name);
    pin(destination, '#ea4335', destination.name);
  }, [route]);

  useEffect(() => {
    if (!meLayer.current || !map.current) return;
    if (!me || !fromMe) { meLayer.current.clearLayers(); return; }
    const onRoad = moving && progress && progress.off < 25 ? { lat: progress.at[0], lon: progress.at[1] } : me;
    drawMyLocation(meLayer.current, onRoad, me.accuracy);
    if (moving && follow) map.current.setView([onRoad.lat, onRoad.lon], Math.max(map.current.getZoom(), 17), { animate: true });
  }, [me, moving, follow, fromMe, route]);

  // Đi lệch, tới nơi
  useEffect(() => {
    if (!moving || !me || !route || !progress || loading) return;
    if (leftMeters <= ARRIVE_M && progress.off < 60) { setArrived(true); setMoving(false); return; }
    offFixes.current = progress.off > OFF_ROUTE_M + Math.min(me.accuracy, 60) ? offFixes.current + 1 : 0;
    if (offFixes.current >= 2 && Date.now() - reroutedAt.current > 8_000) {
      offFixes.current = 0;
      reroutedAt.current = Date.now();
      setStart({ lat: me.lat, lon: me.lon });
    }
  }, [me]);

  const say = (text: string) => {
    if (!voice || !window.speechSynthesis) return;
    const line = new SpeechSynthesisUtterance(text);
    line.lang = 'vi-VN';
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(line);
  };
  useEffect(() => {
    if (!moving || !next || !route) return;
    const near = next.meters <= 40 ? 'near' : next.meters <= 250 ? 'far' : null;
    if (!near || spoken.current.has(`${next.index}:${near}`)) return;
    spoken.current.add(`${next.index}:${near}`);
    if (near === 'near') spoken.current.add(`${next.index}:far`);
    say(near === 'near' ? route.steps[next.index].text : `Còn ${distanceText(next.meters)}, ${route.steps[next.index].text}`);
  }, [next?.index, next?.meters, moving, voice]);
  useEffect(() => { if (arrived) say('Bạn đã đến nơi'); }, [arrived]);

  const begin = () => {
    setArrived(false); setFollow(true); setMoving(true); offFixes.current = 0;
    if (me && progress && progress.off > OFF_ROUTE_M) setStart({ lat: me.lat, lon: me.lon });
  };
  const arrival = new Date(Date.now() + leftMinutes * 60_000).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`Chỉ đường tới ${destination.name}`} className="fixed inset-0 flex flex-col-reverse md:flex-row bg-white text-slate-900" style={{ zIndex: 2000 }}>
      <section className="w-full md:w-[400px] flex-shrink-0 h-[52%] md:h-full flex flex-col border-t md:border-t-0 md:border-r border-slate-200 min-h-0">
        <header className="px-4 py-3 border-b border-slate-100 space-y-3 flex-shrink-0">
          <div className="flex items-center gap-2">
            <button ref={closeButton} type="button" onClick={onClose} aria-label="Quay lại lịch trình" className="w-11 h-11 -ml-2 rounded-full hover:bg-slate-100 flex items-center justify-center cursor-pointer"><ArrowLeft className="w-5 h-5" /></button>
            <div className="min-w-0 flex-1">
              <div className="text-xs text-slate-500">Chỉ đường tới</div>
              <div className="font-bold truncate">{destination.name}</div>
            </div>
            <button type="button" onClick={() => setVoice((v) => !v)} aria-pressed={voice} aria-label={voice ? 'Tắt giọng đọc' : 'Bật giọng đọc'} title={voice ? 'Tắt giọng đọc' : 'Bật giọng đọc'} className={`w-11 h-11 rounded-full flex items-center justify-center cursor-pointer ${voice ? 'bg-blue-50 text-blue-600' : 'text-slate-500 hover:bg-slate-100'}`}>
              {voice ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
            </button>
          </div>
          {leg && (
            <div className="flex items-center gap-2 rounded-lg bg-slate-50 px-2 py-1.5 text-xs">
              <button type="button" disabled={!leg.prev} onClick={leg.onPrev} aria-label="Chặng trước" title={leg.prev ? `Chặng trước: ${leg.prev}` : undefined}
                className="h-9 w-9 flex-shrink-0 rounded-full bg-white border border-slate-200 font-bold text-slate-700 disabled:opacity-30 cursor-pointer">‹</button>
              <div className="min-w-0 flex-1 text-center">
                <div className="font-bold text-slate-800">Chặng {leg.index + 1}/{leg.total} · {leg.label}</div>
                {leg.next && <div className="truncate text-slate-500">Tiếp theo: {leg.next}</div>}
              </div>
              <button type="button" disabled={!leg.next} onClick={leg.onNext} aria-label="Chặng tiếp" title={leg.next ? `Chặng tiếp: ${leg.next}` : undefined}
                className="h-9 w-9 flex-shrink-0 rounded-full bg-white border border-slate-200 font-bold text-slate-700 disabled:opacity-30 cursor-pointer">›</button>
            </div>
          )}
          {!moving && (
            <>
              <label className="flex items-center gap-2 text-sm">
                <span className="text-slate-500 flex-shrink-0">Đi từ</span>
                <select value={originId} onChange={(e) => { setRoute(null); setArrived(false); setOriginId(e.target.value); }} className="flex-1 min-w-0 h-11 px-3 rounded-lg border border-slate-300 bg-white font-semibold">
                  {origins.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                  <option value={ME}>📍 Vị trí hiện tại của tôi (GPS)</option>
                </select>
              </label>
              <div className="grid grid-cols-3 gap-2" role="group" aria-label="Phương tiện">
                {MODES.map(([key, label, Icon]) => (
                  <button key={key} type="button" aria-pressed={profile === key} onClick={() => setProfile(key)} className={`h-11 rounded-lg text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer ${profile === key ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>
                    <Icon className="w-4 h-4" /> {label}
                  </button>
                ))}
              </div>
            </>
          )}
        </header>

        <div className="px-4 py-3 border-b border-slate-100 flex-shrink-0" aria-live="polite">
          {arrived ? (
            <div>
              <p className="font-bold text-emerald-700 flex items-start gap-2"><Flag className="w-5 h-5 flex-shrink-0" /> {route?.after ? `Bạn đã đến ${route.after.name}. Đi tiếp ${accessText(route.after)} để tới ${destination.name}.` : 'Bạn đã đến nơi.'}</p>
              {leg?.next && <button type="button" onClick={leg.onNext} className="mt-2 h-11 px-4 rounded-full bg-blue-600 hover:bg-blue-700 text-white font-bold cursor-pointer">Xong, đi chặng tiếp: {leg.next}</button>}
            </div>
          ) : fromMe && gpsError && !me ? (
            <div className="text-sm">
              <p className="text-rose-700">{gpsError}</p>
              <button type="button" onClick={() => setAttempt((n) => n + 1)} className="mt-2 h-11 px-4 rounded-lg bg-slate-900 text-white font-bold cursor-pointer">Thử định vị lại</button>
            </div>
          ) : fromMe && !me ? (
            <p className="text-sm text-slate-600 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Đang xác định vị trí của bạn…</p>
          ) : error ? (
            <div className="text-sm">
              <p className="text-rose-700">{error}</p>
              <button type="button" onClick={() => setAttempt((n) => n + 1)} className="mt-2 h-11 px-4 rounded-lg bg-slate-900 text-white font-bold cursor-pointer">Thử lại</button>
            </div>
          ) : !route || loading && !moving ? (
            <p className="text-sm text-slate-600 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Đang tìm đường…</p>
          ) : (
            <>
              <div className="flex items-end justify-between gap-3">
                <div>
                  <div className="text-2xl font-extrabold text-emerald-700 leading-tight">{minutesText(leftMinutes)}</div>
                  <div className="text-sm text-slate-600">{distanceText(leftMeters)} · đến khoảng {arrival}</div>
                </div>
                {fromMe && (moving
                  ? <button type="button" onClick={() => setMoving(false)} className="h-11 px-4 rounded-full bg-rose-600 text-white font-bold cursor-pointer">Kết thúc</button>
                  : <button type="button" onClick={begin} className="h-11 px-5 rounded-full bg-blue-600 hover:bg-blue-700 text-white font-bold flex items-center gap-2 cursor-pointer"><Navigation className="w-4 h-4" /> Bắt đầu</button>)}
              </div>
              {(route.before || route.after) && <p className="mt-2 text-xs text-slate-600">{[route.before, route.after].filter(Boolean).map((a) => `${accessText(a!)} (${a!.name})`).join(', ')} đã tính trong thời gian trên, là ước lượng. Hãy hỏi giờ tàu hoặc cáp treo trước khi đi.</p>}
              {route.profile !== profile && <p className="mt-2 text-xs text-amber-700">Chưa có dữ liệu riêng cho phương tiện này, đang dùng đường ô tô.</p>}
              {!moving && <p className="mt-2 text-xs text-slate-500">{profile === 'foot' ? 'Thời gian đi bộ ước tính.' : 'Đã tính đèn đỏ, xe đông giờ thường. Giờ cao điểm (7–9h, 16h30–19h) có thể lâu hơn.'}</p>}
            </>
          )}
        </div>

        <ol className="flex-1 overflow-y-auto min-h-0" aria-label="Các bước đi">
          {route?.steps.map((step, i) => (
            <li key={i}>
              <button type="button" onClick={() => { const at = route.points[Math.min(step.from, route.points.length - 1)]; setFollow(false); map.current?.setView(at, 17); }} className={`w-full text-left px-4 py-3 flex gap-3 border-b border-slate-100 cursor-pointer hover:bg-slate-50 ${moving && next?.index === i ? 'bg-blue-50' : ''}`}>
                <StepIcon sign={step.sign} className="w-5 h-5 mt-0.5 text-slate-600 flex-shrink-0" />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{step.text}</span>
                  {step.meters > 0 && <span className="block text-xs text-slate-500">{distanceText(step.meters)}</span>}
                </span>
              </button>
            </li>
          ))}
        </ol>
        <a href={googleMapsUrl(destination, profile, fromMe ? null : origin)} target="_blank" rel="noreferrer" className="flex-shrink-0 h-11 flex items-center justify-center gap-1.5 text-sm font-bold text-blue-700 border-t border-slate-100 hover:bg-slate-50">
          <ExternalLink className="w-4 h-4" /> Mở bằng Google Maps
        </a>
      </section>

      <div className="relative flex-1 min-h-0 isolate">
        <div ref={box} className="absolute inset-0" style={{ zIndex: 1 }} />
        {moving && next && route && (
          <div className="absolute top-3 left-3 right-3 md:right-auto md:w-[420px] rounded-2xl bg-emerald-800 text-white shadow-lg px-4 py-3 flex items-center gap-3" style={{ zIndex: 500 }} role="status">
            <StepIcon sign={route.steps[next.index].sign} className="w-9 h-9 flex-shrink-0" />
            <div className="min-w-0">
              <div className="text-xl font-extrabold">{distanceText(next.meters)}</div>
              <div className="text-sm font-semibold leading-snug">{route.steps[next.index].text}</div>
            </div>
            {loading && <Loader2 className="w-5 h-5 animate-spin ml-auto" aria-label="Đang tìm lại đường" />}
          </div>
        )}
        {fromMe && me && (
          <button type="button" onClick={() => { setFollow(true); map.current?.setView([me.lat, me.lon], 17); }} className="absolute bottom-28 right-3 h-11 px-4 rounded-full bg-white shadow-md text-blue-600 font-bold text-sm flex items-center gap-2 cursor-pointer" style={{ zIndex: 500 }}>
            <LocateFixed className="w-5 h-5" /> Vị trí của tôi
          </button>
        )}
        {!route && !loading && fromMe && !me && <div className="absolute bottom-6 left-3 bg-white rounded-xl shadow-md px-3 py-2 text-xs flex items-center gap-1.5" style={{ zIndex: 500 }}><MapPin className="w-4 h-4 text-rose-600" /> {destination.name}</div>}
      </div>
    </div>,
    document.body,
  );
};
