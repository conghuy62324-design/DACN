import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import maplibregl from 'maplibre-gl';
import { createMap, fitTo, setLine } from '../maps/baseMap';
import { ArrowUp, ArrowUpLeft, ArrowUpRight, Bike, Car, ChevronDown, ChevronUp, Compass, CornerDownLeft, CornerDownRight, CornerUpLeft, CornerUpRight, ExternalLink, Flag, Footprints, LocateFixed, Mic, Navigation, RotateCw, Search, Send, Undo2, Volume2, VolumeX, X } from 'lucide-react';
import { findPlaces, findRoute, type FoundPlace, type Position, type RouteResult, type Target } from './client';
import { LangContext, useT } from './i18n';
import { useVoice } from './useVoice';
import { useDemoPoiLayer } from './DemoPoiLayer';
import { parseNavCommand } from './navCommands';
import { ARRIVE_M, bearing, cumulative, distanceBetween, dueAnnouncement, nextManeuver, offsetPoint, pointAt, project, remaining } from './navMath';

/** Thông tin quán đã có trong chat (nếu có) để hiện ở thẻ "đã đến nơi". */
export interface PlaceInfo { url?: string | null; gio_mo_cua?: string; phone?: string }

interface Props {
  position: Position | null;
  /** Có điểm đến thì là bản đồ dẫn đường; không thì là bản đồ chọn vị trí. */
  target: Target | null;
  onPick(position: Position): void;
  onMove(position: Position): void;
  onClose(): void;
  /** Mở thẳng chế độ dẫn đường, bám theo vị trí (AI đã chắc đích đến). */
  auto?: boolean;
  /** Người dùng đang dùng giọng hoặc đã bật loa: đọc to chỉ dẫn. */
  speak?: boolean;
  /** Chế độ riêng tư: đọc bằng Piper, nhận giọng bằng Whisper trong máy. */
  privateVoice?: boolean;
  info?: PlaceInfo | null;
  onNotThis?(): void;
  onOther?(): void;
  onOpenPlace?(): void;
  onBookTable?(name: string): void;
}

type Mode = 'foot' | 'motorbike' | 'car';
const MODES: { id: Mode; label: string; icon: typeof Car; google: string }[] = [
  { id: 'foot', label: 'Đi bộ', icon: Footprints, google: 'walking' },
  { id: 'motorbike', label: 'Xe máy', icon: Bike, google: 'two-wheeler' },
  { id: 'car', label: 'Ô tô', icon: Car, google: 'driving' },
];

const VIETNAM = { lat: 16.05, lon: 108.2 };
const OFF_ROUTE_METERS = 40;

function dot(color: string, size: number, title: string, label?: string) {
  const el = document.createElement('div');
  el.title = title;
  el.style.cssText = `width:${size}px;height:${size}px;border-radius:9999px;background:${color};border:3px solid #fff;box-sizing:border-box;box-shadow:0 1px 4px rgba(0,0,0,.3);pointer-events:none`;
  if (label) {
    const tag = document.createElement('span');
    tag.textContent = label;
    tag.style.cssText = 'position:absolute;bottom:calc(100% + 6px);left:50%;transform:translateX(-50%);width:max-content;max-width:14rem;padding:3px 8px;border-radius:6px;background:#fff;color:#0f172a;font:500 12px system-ui;box-shadow:0 1px 4px rgba(0,0,0,.25)';
    el.appendChild(tag);
  }
  return el;
}

function formatDistance(meters: number) {
  return meters < 1000 ? `${Math.max(10, Math.round(meters / 10) * 10)} m` : `${(meters / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} km`;
}
function formatTime(seconds: number, t: ReturnType<typeof useT>) {
  const minutes = Math.max(1, Math.round(seconds / 60));
  return minutes < 60 ? t('{n} phút', { n: minutes }) : t('{h} giờ {m} phút', { h: Math.floor(minutes / 60), m: minutes % 60 });
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
function spokenDistance(meters: number, t: ReturnType<typeof useT>) {
  if (meters < 1000) return t('{n} mét', { n: Math.max(10, Math.round(meters / 10) * 10) });
  return t('{n} ki-lô-mét', { n: (Math.round(meters / 100) / 10).toString() });
}
function SignIcon({ sign, size = 28 }: { sign: number; size?: number }) {
  const Icon = sign === 4 ? Flag : sign === 6 ? RotateCw : sign === -98 || sign === -8 || sign === 8 ? Undo2
    : sign === -3 ? CornerDownLeft : sign === 3 ? CornerDownRight : sign === -2 ? CornerUpLeft : sign === 2 ? CornerUpRight
    : sign === -1 || sign === -7 ? ArrowUpLeft : sign === 1 || sign === 7 ? ArrowUpRight : ArrowUp;
  return <Icon size={size} aria-hidden="true" />;
}
const DEV_SIM = import.meta.env.DEV && import.meta.env.VITE_HUGO_MAP_SIMULATE === '1';

/** Khoảng cách (mét) từ điểm tới đường gấp khúc, chiếu phẳng quanh điểm đó. */
export function metersToRoute(p: Position, points: [number, number][]) {
  const kx = 111320 * Math.cos((p.lat * Math.PI) / 180), ky = 110540;
  const xy = points.map(([lat, lon]) => [(lon - p.lon) * kx, (lat - p.lat) * ky]);
  if (xy.length === 1) return Math.hypot(xy[0][0], xy[0][1]);
  let best = Infinity;
  for (let i = 1; i < xy.length; i++) {
    const [ax, ay] = xy[i - 1], [bx, by] = xy[i];
    const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
    const t = len ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / len)) : 0;
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}

export default function MapView({ position, target, onPick, onMove, onClose, auto, speak, privateVoice, info, onNotThis, onOther, onOpenPlace, onBookTable }: Props) {
  const t = useT();
  const lang = useContext(LangContext);
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const markers = useRef<maplibregl.Marker[]>([]);
  const fitted = useRef('');
  const [mode, setMode] = useState<Mode>('foot');
  const [route, setRoute] = useState<RouteResult | null>(null);
  const [error, setError] = useState('');
  const [following, setFollowing] = useState(!!auto && !!position);
  const [origin, setOrigin] = useState(position);
  const [picking, setPicking] = useState(!target || !position);
  const [simulating, setSimulating] = useState(false);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<FoundPlace[] | null>(null);
  const live = useRef({ picking, simulating, onPick, onMove, route });
  live.current = { picking, simulating, onPick, onMove, route };

  // ----- dẫn đường (T024) -----
  const [sound, setSound] = useState(!!speak);
  const soundRef = useRef(sound);
  soundRef.current = sound;
  const [rotate, setRotate] = useState(true);
  const [listOpen, setListOpen] = useState(false);
  const [arrived, setArrived] = useState(false);
  const [notice, setNotice] = useState('');
  const [typed, setTyped] = useState('');
  const [running, setRunning] = useState(false);
  const [speed, setSpeed] = useState(40);
  const said = useRef(new Set<string>());
  const arrivedRef = useRef(false);
  const spokenLog = useRef<string[]>([]);
  const reroutes = useRef(0);
  const simDist = useRef(0);
  const resumeSim = useRef(false);
  const heading = useRef<number | null>(null);
  const gpsHeading = useRef<{ deg: number; at: number } | null>(null);
  const lastPos = useRef<Position | null>(null);
  const zoomed = useRef(false);

  const voice = useVoice(lang, { onInterim: () => undefined, onFinal: text => runCommand(text), onError: () => setNotice(t('Mình chưa nghe được. Bạn thử lại hoặc gõ chữ nhé.')) }, !!privateVoice);
  const announce = (text: string) => {
    spokenLog.current.push(text);
    if (soundRef.current) voice.say(text);
  };

  useEffect(() => {
    const m = createMap(box.current!, position ?? VIETNAM, position ? 15 : 6);
    m.on('click', e => {
      const point = { lat: e.lngLat.lat, lon: e.lngLat.lng };
      if (live.current.picking) { live.current.onPick(point); setOrigin(point); setPicking(false); }
      else if (live.current.simulating) live.current.onMove(point);
    });
    map.current = m;
    return () => { m.remove(); map.current = null; };
  }, []);
  useDemoPoiLayer(map); // T025: lớp điểm dữ liệu thử, bật/tắt bằng nút "Thử" trên bản đồ

  // Lệch tuyến quá ngưỡng thì lấy vị trí hiện tại làm điểm xuất phát mới để tính lại.
  useEffect(() => {
    if (!position) return;
    const current = live.current.route;
    if (!origin || !current || (metersToRoute(position, current.points) > OFF_ROUTE_METERS && distanceBetween(position, origin) > 15)) setOrigin(position);
    // Hướng đi: lấy từ GPS nếu vừa có, không thì từ hai điểm liên tiếp.
    const before = lastPos.current;
    if (before && distanceBetween(before, position) > 3) heading.current = bearing(before, position);
    if (gpsHeading.current && Date.now() - gpsHeading.current.at < 3000) heading.current = gpsHeading.current.deg;
    lastPos.current = position;
  }, [position]);

  useEffect(() => {
    if (!target || !origin) return;
    let cancelled = false;
    setError('');
    findRoute(origin, target, mode === 'foot' ? 'foot' : 'car', lang)
      .then(r => { if (!cancelled) setRoute(r); })
      .catch(e => { if (!cancelled) { setRoute(null); setError(e instanceof Error ? e.message : t('Không tìm được đường.')); } });
    return () => { cancelled = true; };
  }, [origin, target?.lat, target?.lon, mode, lang]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    markers.current.forEach(marker => marker.remove());
    markers.current = [];
    setLine(m, 'route', route ? route.points : [], { 'line-color': '#0f766e', 'line-width': 5, 'line-opacity': 0.85 });
    if (position) markers.current.push(new maplibregl.Marker({ element: dot('#2563eb', 21, t('Bạn ở đây')) }).setLngLat([position.lon, position.lat]).addTo(m));
    if (target) markers.current.push(new maplibregl.Marker({ element: dot('#e11d48', 23, target.ten, target.ten) }).setLngLat([target.lon, target.lat]).addTo(m));
    const key = target ? `${target.lat},${target.lon},${mode},${route ? 1 : 0}` : '';
    if (target && fitted.current !== key && !following) {
      fitted.current = key;
      const pts: [number, number][] = route ? route.points : [[target.lat, target.lon], ...(position ? [[position.lat, position.lon] as [number, number]] : [])];
      fitTo(m, pts, 60, 17);
    } else if (following && position) {
      const turn = rotate && heading.current !== null && !arrivedRef.current;
      m.easeTo({ center: [position.lon, position.lat], bearing: turn ? heading.current! : 0, zoom: zoomed.current ? m.getZoom() : Math.max(m.getZoom(), 17), duration: 500 });
      zoomed.current = true;
    }
  }, [route, position, target, mode, following, rotate]);

  useEffect(() => {
    if (!following || !navigator.geolocation || running || simulating) return;
    const id = navigator.geolocation.watchPosition(
      p => {
        const deg = p.coords.heading;
        if (deg !== null && Number.isFinite(deg) && (p.coords.speed ?? 0) > 0.5) gpsHeading.current = { deg, at: Date.now() };
        live.current.onMove({ lat: p.coords.latitude, lon: p.coords.longitude });
      },
      () => { setFollowing(false); setError(t('Không lấy được vị trí. Kiểm tra quyền vị trí của trình duyệt.')); },
      { enableHighAccuracy: true, maximumAge: 3000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [following, running, simulating]);

  // ----- tính chỉ dẫn từ vị trí hiện tại -----
  const cum = useMemo(() => (route ? cumulative(route.points) : []), [route]);
  const steps = route?.steps ?? [];
  const along = position && route ? project(position, route.points, cum).along : null;
  const next = along !== null && steps.length ? nextManeuver(steps, cum, along) : null;
  const left = along !== null && route ? remaining(route.meters, route.seconds, along) : null;
  const navActive = !!target && !!route && !picking && !!next && !!left;
  const finishing = !!next && next.index === steps.length - 1;

  // Tuyến mới (đổi đích, đổi phương tiện, tính lại khi lệch): mốc đọc to làm lại từ đầu.
  useEffect(() => {
    said.current = new Set();
    simDist.current = 0;
    if (route) {
      reroutes.current += 1;
      if (resumeSim.current) { resumeSim.current = false; setRunning(true); }
    }
  }, [route]);

  useEffect(() => {
    if (arrivedRef.current && left && left.meters > 100) { arrivedRef.current = false; setArrived(false); }
    if (!navActive || !next || !left || !target || arrivedRef.current) return;
    if (left.meters < ARRIVE_M) {
      arrivedRef.current = true; setArrived(true); setRunning(false); setListOpen(false);
      announce(t('Bạn đã đến {name}', { name: target.ten }));
      return;
    }
    if (finishing) return;
    const due = dueAnnouncement(said.current, next.index, next.meters);
    const step = steps[next.index];
    if (due === '200') announce(t('Sau {d}, {text}', { d: spokenDistance(next.meters, t), text: lowerFirst(step.text) }));
    else if (due === '30') announce(step.text);
  }, [along, route]);

  // Đổi đích thì bắt đầu lại.
  useEffect(() => { arrivedRef.current = false; setArrived(false); }, [target?.lat, target?.lon]);

  // Chạy thử theo tuyến (chỉ khi phát triển).
  useEffect(() => {
    if (!DEV_SIM || !running || !route) return;
    const total = cum[cum.length - 1] ?? 0;
    const id = window.setInterval(() => {
      simDist.current = Math.min(total, simDist.current + speed * 0.5);
      const p = pointAt(route.points, cum, simDist.current);
      heading.current = p.heading;
      live.current.onMove({ lat: p.lat, lon: p.lon });
      if (simDist.current >= total) setRunning(false);
    }, 500);
    return () => window.clearInterval(id);
  }, [running, route, speed]);
  const driftOff = () => {
    if (!position) return;
    resumeSim.current = running;
    setRunning(false);
    live.current.onMove(offsetPoint(position, ((heading.current ?? 0) + 90) % 360, 80));
  };
  if (import.meta.env.DEV) {
    (window as unknown as { __hugoNav?: unknown }).__hugoNav = {
      step: next?.index ?? null, nextText: next ? steps[next.index]?.text ?? '' : '', nextMeters: next ? Math.round(next.meters) : null,
      spoken: spokenLog.current, remainingM: left ? Math.round(left.meters) : null, arrived, reroutes: Math.max(0, reroutes.current - 1), mode, sound,
    };
  }

  const runCommand = (raw: string) => {
    const text = raw.trim();
    if (!text) return;
    const command = parseNavCommand(text, lang);
    setTyped('');
    if (!command) { setNotice(t('Mình chưa hiểu lệnh này.')); return; }
    if (command.type === 'stop') { voice.hush(); onClose(); return; }
    if (command.type === 'other') { voice.hush(); (onOther ?? onClose)(); return; }
    if (command.type === 'mode') {
      setMode(command.mode);
      const message = t('Đã đổi sang {mode}.', { mode: t(MODES.find(x => x.id === command.mode)!.label) });
      setNotice(message); announce(message);
      return;
    }
    if (left) {
      const message = t('Còn {d}, khoảng {time}.', { d: spokenDistance(left.meters, t), time: formatTime(left.seconds, t) });
      setNotice(message); announce(message);
    }
  };
  const toggleMic = () => { if (voice.listening || voice.recognizing) voice.stop(); else { voice.hush(); voice.listen(); } };
  const arrival = left ? new Date(Date.now() + left.seconds * 1000).toLocaleTimeString(lang === 'vi' ? 'vi-VN' : undefined, { hour: '2-digit', minute: '2-digit' }) : '';

  const search = async (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim().length < 2) return;
    setError('');
    try { setFound(await findPlaces(query)); }
    catch (err) { setError(err instanceof Error ? err.message : t('Không tìm được.')); }
  };
  const choose = (p: FoundPlace) => {
    const point = { lat: p.lat, lon: p.lon };
    onPick(point); setOrigin(point); setPicking(false); setFound(null);
    map.current?.jumpTo({ center: [p.lon, p.lat], zoom: 15 });
  };

  const googleUrl = target ? `https://www.google.com/maps/dir/?api=1&destination=${target.lat},${target.lon}&travelmode=${MODES.find(x => x.id === mode)!.google}` : '';

  const btn = 'flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold';
  const idle = 'border-slate-200 text-slate-700 hover:border-teal-600';

  return (
    <div role="dialog" aria-label={target ? t('Đường tới {name}', { name: target.ten }) : t('Chọn vị trí')}
      className="fixed inset-0 z-[1300] flex flex-col bg-white" onKeyDown={e => { if (e.key === 'Escape') onClose(); }}>
      <header className="flex items-center gap-2 bg-teal-700 px-3 py-2 text-white">
        <h2 className="min-w-0 flex-1 truncate text-sm font-bold" data-testid="nav-target">
          {target ? (navActive ? t('Đích: {name}', { name: target.ten }) : t('Đường tới {name}', { name: target.ten })) : t('Bạn đang ở đâu?')}
        </h2>
        {target && onNotThis && (
          <button type="button" onClick={() => { voice.hush(); onNotThis(); }}
            className="min-h-11 shrink-0 rounded-full border border-white/50 px-3 text-xs font-semibold hover:bg-teal-800">{t('Không phải quán này?')}</button>
        )}
        {navActive && (
          <button type="button" onClick={() => { if (sound) voice.hush(); setSound(!sound); }} aria-pressed={sound}
            aria-label={t(sound ? 'Tắt tiếng chỉ dẫn' : 'Bật tiếng chỉ dẫn')} title={t(sound ? 'Tắt tiếng chỉ dẫn' : 'Bật tiếng chỉ dẫn')}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-teal-800">
            {sound ? <Volume2 size={22} aria-hidden="true" /> : <VolumeX size={22} aria-hidden="true" />}
          </button>
        )}
        <button type="button" onClick={() => { voice.hush(); onClose(); }} aria-label={t('Đóng bản đồ')} autoFocus
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-teal-800"><X size={22} aria-hidden="true" /></button>
      </header>

      {navActive && next && (
        <div className="relative z-10 bg-teal-900 text-white" data-testid="nav-banner">
          <button type="button" onClick={() => setListOpen(!listOpen)} aria-expanded={listOpen} aria-label={t('Các bước chỉ đường')}
            className="flex min-h-16 w-full items-center gap-3 px-4 py-2 text-left">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/15"><SignIcon sign={steps[next.index].sign} size={30} /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-xl font-bold leading-tight" data-testid="nav-distance">{finishing ? t('Tới nơi') : formatDistance(next.meters)}</span>
              <span className="block truncate text-sm" data-testid="nav-text">{steps[next.index].text}</span>
            </span>
            {listOpen ? <ChevronUp size={22} aria-hidden="true" /> : <ChevronDown size={22} aria-hidden="true" />}
          </button>
          {listOpen && (
            <ol className="absolute inset-x-0 top-full max-h-[55vh] overflow-y-auto bg-white text-slate-900 shadow-lg" aria-label={t('Các bước chỉ đường')}>
              {steps.map((st, i) => (
                <li key={i} className={`flex items-center gap-3 border-b border-slate-100 px-4 py-2 text-sm ${i === next.index ? 'bg-teal-50 font-semibold' : i < next.index ? 'text-slate-400' : ''}`}>
                  <span className="shrink-0 text-teal-800"><SignIcon sign={st.sign} size={20} /></span>
                  <span className="min-w-0 flex-1">{st.text}</span>
                  <span className="shrink-0 text-xs text-slate-500">{st.meters > 0 ? formatDistance(st.meters) : ''}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}

      {picking && (
        <div className="border-b border-slate-200 p-2">
          <p className="mb-2 text-xs text-slate-600">{t('Chạm vào bản đồ chỗ bạn đang đứng, hoặc gõ tên nơi.')}</p>
          <form onSubmit={search} className="flex gap-2">
            <input value={query} onChange={e => setQuery(e.target.value)} maxLength={100} placeholder={t('Ví dụ: chợ Bến Thành')} aria-label={t('Tên nơi bạn đang ở')}
              className="min-h-11 min-w-0 flex-1 rounded-xl border border-slate-300 px-3 text-base outline-none focus:border-teal-600 sm:text-sm" />
            <button type="submit" aria-label={t('Tìm nơi')} className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-700 text-white"><Search size={19} aria-hidden="true" /></button>
          </form>
          {found && (found.length ? (
            <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto">
              {found.map((p, i) => (
                <li key={i}><button type="button" onClick={() => choose(p)} className="min-h-11 w-full rounded-lg px-3 text-left text-sm text-slate-800 hover:bg-teal-50">{p.ten}</button></li>
              ))}
            </ul>
          ) : <p className="mt-2 text-xs text-slate-500">{t('Không thấy nơi nào tên như vậy.')}</p>)}
        </div>
      )}

      <div className="relative z-0 min-h-0 flex-1">
        {/* maplibre đặt position:relative lên chính phần tử này, nên phải ghi đè bằng style trực tiếp thì mới giữ được kích thước của khung cha */}
        <div ref={box} style={{ position: 'absolute', inset: 0 }} />
        {navActive && following && heading.current !== null && rotate && (
          <button type="button" onClick={() => { setRotate(false); map.current?.easeTo({ bearing: 0 }); }} aria-label={t('Giữ bản đồ hướng bắc')} title={t('Giữ bản đồ hướng bắc')}
            className="absolute right-3 top-3 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white text-teal-800 shadow"><Compass size={22} aria-hidden="true" /></button>
        )}
      </div>

      {error && <p role="alert" className="bg-rose-50 px-4 py-2 text-xs text-rose-800">{error}</p>}
      {notice && <p role="status" className="bg-teal-50 px-4 py-2 text-xs text-teal-900" data-testid="nav-notice">{notice}</p>}

      {target && (
        <footer className="space-y-2 border-t border-slate-200 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {arrived ? (
            <div className="rounded-xl border border-teal-200 bg-teal-50 p-3" data-testid="arrival-card">
              <p className="text-sm font-bold text-teal-900">{t('Bạn đã đến {name}', { name: target.ten })}</p>
              {info?.gio_mo_cua && <p className="mt-1 text-xs text-slate-700">{t('Giờ mở cửa: {x}', { x: info.gio_mo_cua })}</p>}
              <div className="mt-2 flex flex-wrap gap-2">
                {onBookTable && info?.url && /^\/restaurants\/[\w-]+$/.test(info.url) && (
                  <button type="button" className={btn + ' border-teal-700 bg-teal-700 text-white'} onClick={() => onBookTable(target.ten)}>{t('Đặt bàn')}</button>
                )}
                {info?.phone && <a href={`tel:${info.phone.replace(/[^\d+]/g, '')}`} className={`${btn} ${idle}`}>{info.phone}</a>}
                {info?.url && /^\/[\w/-]+$/.test(info.url) && (
                  <Link to={info.url} onClick={() => onOpenPlace?.()} className={`${btn} border-teal-700 bg-teal-700 text-white`}>{t('Xem chi tiết')}</Link>
                )}
              </div>
            </div>
          ) : route ? (
            navActive && left ? (
              <p className="text-sm text-slate-800" data-testid="route-summary">
                <strong>{formatDistance(left.meters)}</strong> · <strong>{formatTime(left.seconds, t)}</strong> · {t('Đến lúc {time}', { time: arrival })}
                {mode === 'motorbike' && <span className="text-slate-500"> {t('(ước tính theo đường ô tô)')}</span>}
              </p>
            ) : (
              <p className="text-sm text-slate-800" data-testid="route-summary">
                <strong>{formatDistance(route.meters)}</strong> · {t('khoảng')} <strong>{formatTime(route.seconds, t)}</strong>
                {mode === 'motorbike' && <span className="text-slate-500"> {t('(ước tính theo đường ô tô)')}</span>}
              </p>
            )
          ) : !error && <p className="text-sm text-slate-500">{origin ? t('Đang tìm đường…') : t('Chọn vị trí của bạn để tìm đường.')}</p>}
          <div className="flex gap-2">
            {MODES.map(({ id, label, icon: Icon }) => (
              <button key={id} type="button" onClick={() => setMode(id)} aria-pressed={mode === id}
                className={`${btn} ${mode === id ? 'border-teal-700 bg-teal-700 text-white' : idle}`}>
                <Icon size={16} aria-hidden="true" />{t(label)}
              </button>
            ))}
          </div>
          {navActive && !arrived && (
            <form onSubmit={e => { e.preventDefault(); runCommand(typed); }} className="flex gap-2">
              <input value={typed} onChange={e => setTyped(e.target.value)} maxLength={80} aria-label={t('Gửi lệnh')} placeholder={t('Nói hoặc gõ: còn bao xa, đổi sang đi bộ, dừng…')}
                className="min-h-11 min-w-0 flex-1 rounded-xl border border-slate-300 px-3 text-base outline-none focus:border-teal-600 sm:text-sm" />
              {voice.supported && (
                <button type="button" onClick={toggleMic} aria-pressed={voice.listening} aria-label={t(voice.listening ? 'Dừng nghe' : 'Nói lệnh')} title={t(voice.listening ? 'Dừng nghe' : 'Nói lệnh')}
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${voice.listening || voice.recognizing ? 'border-rose-600 bg-rose-50 text-rose-700' : 'border-slate-300 text-slate-700'}`}>
                  <Mic size={19} aria-hidden="true" />
                </button>
              )}
              <button type="submit" aria-label={t('Gửi lệnh')} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-700 text-white"><Send size={18} aria-hidden="true" /></button>
            </form>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => { zoomed.current = false; setFollowing(!following); }} aria-pressed={following}
              className={`${btn} ${following ? 'border-teal-700 bg-teal-50 text-teal-800' : idle}`}>
              <Navigation size={16} aria-hidden="true" />{following ? t('Đang đi theo — dừng') : t('Đi theo vị trí của tôi')}
            </button>
            {navActive && (
              <button type="button" onClick={() => { setRotate(!rotate); if (rotate) map.current?.easeTo({ bearing: 0 }); }} aria-pressed={rotate}
                className={`${btn} ${rotate ? 'border-teal-700 bg-teal-50 text-teal-800' : idle}`}>
                <Compass size={16} aria-hidden="true" />{t(rotate ? 'Giữ bản đồ hướng bắc' : 'Xoay bản đồ theo hướng đi')}
              </button>
            )}
            <a href={googleUrl} target="_blank" rel="noopener noreferrer" className={`${btn} ${idle}`}>
              <ExternalLink size={16} aria-hidden="true" />{t('Mở bằng Google Maps')}
            </a>
            <button type="button" onClick={() => { setPicking(true); setSimulating(false); setRunning(false); }} className={`${btn} ${idle}`}>
              <LocateFixed size={16} aria-hidden="true" />{t('Đổi vị trí')}
            </button>
            {/* Chỉ để thử khi phát triển: cần cả chạy dev lẫn bật VITE_HUGO_MAP_SIMULATE=1. */}
            {DEV_SIM && (
              <button type="button" onClick={() => { setSimulating(!simulating); setPicking(false); setRunning(false); }} aria-pressed={simulating}
                className={`${btn} border-dashed ${simulating ? 'border-amber-600 bg-amber-50 text-amber-800' : 'border-slate-300 text-slate-500'}`}>
                {simulating ? t('Giả lập: chạm để di chuyển') : t('Giả lập di chuyển (dev)')}
              </button>
            )}
            {DEV_SIM && route && (
              <>
                <button type="button" data-testid="sim-run" onClick={() => {
                  if (running) { setRunning(false); return; }
                  if (position) simDist.current = project(position, route.points, cum).along;
                  setSimulating(false); setFollowing(true); setRunning(true);
                }} aria-pressed={running}
                  className={`${btn} border-dashed ${running ? 'border-amber-600 bg-amber-50 text-amber-800' : 'border-slate-300 text-slate-500'}`}>
                  {running ? t('Dừng chạy thử') : t('Chạy thử theo tuyến')}
                </button>
                <label className="flex min-h-11 items-center gap-1 text-xs text-slate-500">
                  m/s<input type="number" min={5} max={400} value={speed} onChange={e => setSpeed(Math.max(5, Number(e.target.value) || 40))} aria-label="m/s"
                    className="w-16 rounded-lg border border-slate-300 px-2 py-1 text-xs" />
                </label>
                <button type="button" data-testid="sim-drift" onClick={driftOff} className={`${btn} border-dashed border-slate-300 text-slate-500`}>{t('Lệch tuyến')}</button>
              </>
            )}
          </div>
        </footer>
      )}
    </div>
  );
}
