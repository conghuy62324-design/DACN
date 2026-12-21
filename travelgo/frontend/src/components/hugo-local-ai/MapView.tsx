import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import * as maplibregl from 'maplibre-gl';
import { createMap, fitTo, setLine } from '../maps/baseMap';
import {
  ArrowUp,
  ArrowUpLeft,
  ArrowUpRight,
  Bike,
  Car,
  ChevronDown,
  ChevronUp,
  Compass,
  CornerDownLeft,
  CornerDownRight,
  CornerUpLeft,
  CornerUpRight,
  ExternalLink,
  Flag,
  Footprints,
  LocateFixed,
  MapPin,
  Maximize2,
  Navigation,
  RotateCw,
  Search,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { findPlaces, findRoute, type FoundPlace, type Position, type RouteResult, type Target } from './client';
import { LangContext, useT } from './i18n';
import { useVoice } from './useVoice';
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
  /** Chế độ nhúng trong trang /dan-duong thay vì overlay cố định toàn màn hình. */
  inline?: boolean;
  /** Nhãn tùy chỉnh cho nút đổi điểm đến ở header (dùng trong /dan-duong). */
  changeTargetLabel?: string;
  /** Phương tiện mặc định khi mở từ trang chỉ đường hoặc lịch trình. */
  defaultMode?: Mode;
  /** Tên điểm xuất phát hiển thị ở tiêu đề (VD: "TP. Hồ Chí Minh → Đà Lạt"). */
  originLabel?: string;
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
  el.style.cssText = `width:${size}px;height:${size}px;border-radius:9999px;background:${color};border:3px solid #fff;box-sizing:border-box;box-shadow:0 2px 8px rgba(8,59,99,.38);pointer-events:none`;
  if (label) {
    const tag = document.createElement('span');
    tag.textContent = label;
    tag.style.cssText = 'position:absolute;bottom:calc(100% + 8px);left:50%;transform:translateX(-50%);width:max-content;max-width:15rem;padding:4px 10px;border-radius:9999px;background:#083B63;color:#fff;font:700 12px system-ui;box-shadow:0 4px 12px rgba(8,59,99,.3);border:1.5px solid #fff';
    el.appendChild(tag);
  }
  return el;
}

function formatDistance(meters: number) {
  return meters < 1000
    ? `${Math.max(10, Math.round(meters / 10) * 10)} m`
    : `${(meters / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} km`;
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
function SignIcon({ sign, size = 26 }: { sign: number; size?: number }) {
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

export default function MapView({
  position,
  target,
  onPick,
  onMove,
  onClose,
  auto,
  speak,
  privateVoice,
  info,
  onNotThis,
  onOpenPlace,
  onBookTable,
  inline = false,
  changeTargetLabel,
  defaultMode,
  originLabel,
}: Props) {
  const t = useT();
  const lang = useContext(LangContext);
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const markers = useRef<maplibregl.Marker[]>([]);
  const fitted = useRef('');

  const initialMode: Mode = useMemo(() => {
    if (defaultMode) return defaultMode;
    if (position && target) {
      return distanceBetween(position, target) > 3000 ? 'car' : 'foot';
    }
    return 'car';
  }, []);

  const [mode, setMode] = useState<Mode>(initialMode);
  const [route, setRoute] = useState<RouteResult | null>(null);
  const [loadingRoute, setLoadingRoute] = useState(false);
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
  const modeAutoAdjusted = useRef(false);

  const voice = useVoice(
    lang,
    {
      onInterim: () => undefined,
      onFinal: () => undefined,
      onError: () => undefined,
    },
    !!privateVoice,
  );
  const announce = (text: string) => {
    spokenLog.current.push(text);
    if (soundRef.current) voice.say(text);
  };

  useEffect(() => {
    const initialCenter = position ?? (target ? { lat: target.lat, lon: target.lon } : VIETNAM);
    const initialZoom = position ? 15 : target ? 14.5 : 6;
    const m = createMap(box.current!, initialCenter, initialZoom);
    m.on('click', e => {
      const point = { lat: e.lngLat.lat, lon: e.lngLat.lng };
      if (live.current.picking) {
        live.current.onPick(point);
        setOrigin(point);
        setPicking(false);
      } else if (live.current.simulating) {
        live.current.onMove(point);
      }
    });
    map.current = m;
    return () => { m.remove(); map.current = null; };
  }, []);

  // Đồng bộ khi prop target thay đổi từ bên ngoài (vd trong trang /dan-duong)
  useEffect(() => {
    arrivedRef.current = false;
    setArrived(false);
    setListOpen(false);
    fitted.current = '';
    if (target && !origin && !position) {
      setPicking(true);
      map.current?.flyTo({ center: [target.lon, target.lat], zoom: 14.5, duration: 500 });
    }
  }, [target?.lat, target?.lon]);

  // Lệch tuyến quá ngưỡng thì lấy vị trí hiện tại làm điểm xuất phát mới để tính lại.
  useEffect(() => {
    if (!position) return;
    if (picking && target) setPicking(false);
    const current = live.current.route;
    if (!origin || !current || (metersToRoute(position, current.points) > OFF_ROUTE_METERS && distanceBetween(position, origin) > 15)) {
      setOrigin(position);
    }
    if (!modeAutoAdjusted.current && target) {
      modeAutoAdjusted.current = true;
      setMode(distanceBetween(position, target) > 3000 ? 'car' : 'foot');
    }
    const before = lastPos.current;
    if (before && distanceBetween(before, position) > 3) heading.current = bearing(before, position);
    if (gpsHeading.current && Date.now() - gpsHeading.current.at < 3000) heading.current = gpsHeading.current.deg;
    lastPos.current = position;
  }, [position]);

  useEffect(() => {
    if (!target || !origin) return;
    let cancelled = false;
    setError('');
    setLoadingRoute(true);
    findRoute(origin, target, mode, lang)
      .then(r => { if (!cancelled) setRoute(r); })
      .catch(e => { if (!cancelled) { setRoute(null); setError(e instanceof Error ? e.message : t('Không tìm được đường.')); } })
      .finally(() => { if (!cancelled) setLoadingRoute(false); });
    return () => { cancelled = true; };
  }, [origin, target?.lat, target?.lon, mode, lang]);

  const fitFullRoute = () => {
    const m = map.current;
    if (!m) return;
    setFollowing(false);
    const pts: [number, number][] = route
      ? route.points
      : [...(target ? [[target.lat, target.lon] as [number, number]] : []), ...(position ? [[position.lat, position.lon] as [number, number]] : [])];
    if (pts.length) fitTo(m, pts, 90, 16.5);
  };

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    markers.current.forEach(marker => marker.remove());
    markers.current = [];
    setLine(m, 'route', route ? route.points : [], { 'line-color': '#F25C05', 'line-width': 6, 'line-opacity': 0.94 });
    if (position) {
      markers.current.push(
        new maplibregl.Marker({ element: dot('#083B63', 20, t('Bạn ở đây')) })
          .setLngLat([position.lon, position.lat])
          .addTo(m),
      );
    }
    if (target) {
      markers.current.push(
        new maplibregl.Marker({ element: dot('#F25C05', 22, target.ten, target.ten) })
          .setLngLat([target.lon, target.lat])
          .addTo(m),
      );
    }
    const key = target ? `${target.lat},${target.lon},${mode},${route ? 1 : 0}` : '';
    if (target && fitted.current !== key && !following) {
      fitted.current = key;
      const pts: [number, number][] = route
        ? route.points
        : [[target.lat, target.lon], ...(position ? [[position.lat, position.lon] as [number, number]] : [])];
      fitTo(m, pts, 90, 16.5);
    } else if (following && position) {
      const turn = rotate && heading.current !== null && !arrivedRef.current;
      m.easeTo({
        center: [position.lon, position.lat],
        bearing: turn ? heading.current! : 0,
        zoom: zoomed.current ? m.getZoom() : Math.max(m.getZoom(), 16.5),
        duration: 500,
      });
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
      step: next?.index ?? null,
      nextText: next ? steps[next.index]?.text ?? '' : '',
      nextMeters: next ? Math.round(next.meters) : null,
      spoken: spokenLog.current,
      remainingM: left ? Math.round(left.meters) : null,
      arrived,
      reroutes: Math.max(0, reroutes.current - 1),
      mode,
      sound,
    };
  }

  const arrival = left
    ? new Date(Date.now() + left.seconds * 1000).toLocaleTimeString(lang === 'vi' ? 'vi-VN' : undefined, { hour: '2-digit', minute: '2-digit' })
    : '';

  const search = async (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim().length < 2) return;
    setError('');
    try { setFound(await findPlaces(query)); }
    catch (err) { setError(err instanceof Error ? err.message : t('Không tìm được.')); }
  };

  const choose = (p: FoundPlace) => {
    const point = { lat: p.lat, lon: p.lon };
    onPick(point);
    setOrigin(point);
    setPicking(false);
    setFound(null);
    map.current?.jumpTo({ center: [p.lon, p.lat], zoom: 15 });
  };

  const requestGps = () => {
    if (!navigator.geolocation) {
      setError(t('Trình duyệt không hỗ trợ GPS. Bạn chạm lên bản đồ hoặc gõ tên nơi nhé.'));
      return;
    }
    setNotice(t('Đang lấy vị trí GPS của bạn…'));
    navigator.geolocation.getCurrentPosition(
      p => {
        const pt = { lat: p.coords.latitude, lon: p.coords.longitude };
        setNotice('');
        onPick(pt);
        setOrigin(pt);
        setPicking(false);
      },
      () => {
        setNotice('');
        setError(t('Không lấy được GPS. Bạn chạm trực tiếp lên bản đồ hoặc gõ tên nơi xuất phát nhé.'));
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  const googleUrl = target
    ? `https://www.google.com/maps/dir/?api=1&destination=${target.lat},${target.lon}&travelmode=${MODES.find(x => x.id === mode)!.google}`
    : '';

  const containerClass = inline
    ? 'relative flex h-[calc(100vh-64px)] w-full flex-col overflow-hidden bg-slate-100'
    : 'fixed inset-0 z-[1300] flex flex-col overflow-hidden bg-slate-100';

  return (
    <div
      role={inline ? 'region' : 'dialog'}
      aria-label={target ? t('Đường tới {name}', { name: target.ten }) : t('Chọn vị trí')}
      className={containerClass}
      onKeyDown={e => { if (e.key === 'Escape' && !inline) onClose(); }}
    >
      {/* Header Navy chuẩn HuGo Travel */}
      <header
        className="z-20 flex shrink-0 items-center justify-between gap-3 px-4 py-2.5 shadow-md"
        style={{ background: 'linear-gradient(90deg, #083B63 0%, #0C4D7D 100%)', color: '#FFFFFF' }}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl shadow-sm"
            style={{ background: '#F25C05', color: '#FFFFFF' }}
          >
            <Navigation size={18} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-extrabold tracking-tight sm:text-base" style={{ color: '#FFFFFF' }} data-testid="nav-target">
              {target
                ? originLabel
                  ? `${originLabel} → ${target.ten}`
                  : navActive
                    ? t('Đích: {name}', { name: target.ten })
                    : t('Đường tới {name}', { name: target.ten })
                : t('Bạn đang ở đâu?')}
            </h2>
            <p className="truncate text-[11px]" style={{ color: '#CBD5E1' }}>
              {loadingRoute
                ? 'Đang tính toán tuyến đường tối ưu…'
                : navActive && left
                  ? `${formatDistance(left.meters)} · ${formatTime(left.seconds, t)} · Đến lúc ${arrival}`
                  : 'Dẫn đường từng bước HuGo Maps'}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {target && onNotThis && (
            <button
              type="button"
              onClick={() => { voice.hush(); onNotThis(); }}
              className="inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold transition cursor-pointer"
              style={{ background: 'rgba(255,255,255,0.14)', color: '#FFFFFF', border: '1px solid rgba(255,255,255,0.3)' }}
            >
              <MapPin size={13} aria-hidden="true" />
              <span>{changeTargetLabel || t('Không phải quán này?')}</span>
            </button>
          )}
          {navActive && (
            <button
              type="button"
              onClick={() => { if (sound) voice.hush(); setSound(!sound); }}
              aria-pressed={sound}
              aria-label={t(sound ? 'Tắt tiếng chỉ dẫn' : 'Bật tiếng chỉ dẫn')}
              title={t(sound ? 'Tắt tiếng chỉ dẫn' : 'Bật tiếng chỉ dẫn')}
              className="flex h-9 w-9 items-center justify-center rounded-full transition cursor-pointer"
              style={{ background: sound ? '#F25C05' : 'rgba(255,255,255,0.14)', color: '#FFFFFF' }}
            >
              {sound ? <Volume2 size={18} aria-hidden="true" /> : <VolumeX size={18} aria-hidden="true" />}
            </button>
          )}
          {!inline && (
            <button
              type="button"
              onClick={() => { voice.hush(); onClose(); }}
              aria-label={t('Đóng bản đồ')}
              autoFocus
              className="flex h-9 w-9 items-center justify-center rounded-full transition cursor-pointer"
              style={{ background: 'rgba(255,255,255,0.14)', color: '#FFFFFF' }}
            >
              <X size={20} aria-hidden="true" />
            </button>
          )}
        </div>
      </header>

      {/* Khu vực Bản đồ Full-Bleed + Floating Cards */}
      <div className="relative z-0 min-h-0 flex-1">
        {/* MapLibre container */}
        <div ref={box} style={{ position: 'absolute', inset: 0 }} />

        {/* Thẻ nổi chỉ dẫn từng ngã rẽ (Floating Turn-by-Turn Card) */}
        {navActive && next && (
          <div
            className="absolute left-3 right-3 top-3 z-20 sm:right-auto sm:w-[420px]"
            data-testid="nav-banner"
          >
            <div
              className="overflow-hidden rounded-2xl shadow-xl"
              style={{
                background: 'linear-gradient(135deg, #083B63 0%, #0C4D7D 100%)',
                border: '1px solid rgba(255,255,255,0.18)',
                color: '#FFFFFF',
              }}
            >
              <button
                type="button"
                onClick={() => setListOpen(!listOpen)}
                aria-expanded={listOpen}
                aria-label={t('Các bước chỉ đường')}
                className="flex w-full items-center gap-3.5 px-4 py-3.5 text-left transition cursor-pointer"
                style={{ background: 'transparent', color: '#FFFFFF' }}
              >
                <span
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl shadow-md"
                  style={{ background: '#F25C05', color: '#FFFFFF' }}
                >
                  <SignIcon sign={steps[next.index].sign} size={28} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <span className="text-xl font-black leading-tight tracking-tight" style={{ color: '#FFFFFF' }} data-testid="nav-distance">
                      {finishing ? t('Tới nơi') : formatDistance(next.meters)}
                    </span>
                    <span
                      className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider"
                      style={{ background: 'rgba(255,255,255,0.16)', color: '#FDE68A' }}
                    >
                      {steps.length} bước rẽ
                    </span>
                  </span>
                  <span className="mt-0.5 block truncate text-sm font-semibold" style={{ color: '#F1F5F9' }} data-testid="nav-text">
                    {steps[next.index].text}
                  </span>
                </span>
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
                  style={{ background: 'rgba(255,255,255,0.14)', color: '#FFFFFF' }}
                >
                  {listOpen ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
                </span>
              </button>

              {listOpen && (
                <ol
                  className="max-h-[46vh] divide-y divide-slate-100 overflow-y-auto bg-white text-slate-900"
                  aria-label={t('Các bước chỉ đường')}
                >
                  {steps.map((st, i) => (
                    <li
                      key={i}
                      className={`flex items-center gap-3 px-4 py-2.5 text-sm ${
                        i === next.index
                          ? 'bg-orange-50/90 font-bold text-[#083B63]'
                          : i < next.index
                            ? 'text-slate-400'
                            : 'text-slate-700'
                      }`}
                    >
                      <span
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
                        style={{
                          background: i === next.index ? '#F25C05' : '#F1F5F9',
                          color: i === next.index ? '#FFFFFF' : '#083B63',
                        }}
                      >
                        <SignIcon sign={st.sign} size={16} />
                      </span>
                      <span className="min-w-0 flex-1 leading-snug">{st.text}</span>
                      <span className="shrink-0 text-xs font-semibold text-slate-500">
                        {st.meters > 0 ? formatDistance(st.meters) : ''}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        )}

        {/* Thẻ nổi chọn điểm xuất phát (Floating Origin Picker Card) */}
        {picking && (
          <div className="absolute left-3 right-3 top-3 z-20 sm:right-auto sm:w-[420px]">
            <div className="rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-xl backdrop-blur-md">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-extrabold uppercase tracking-wide text-[#083B63]">
                  Chọn điểm xuất phát
                </p>
                {position && target && (
                  <button
                    type="button"
                    onClick={() => setPicking(false)}
                    className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    Đóng
                  </button>
                )}
              </div>
              <p className="mt-1 text-xs text-slate-600">
                {t('Chạm vào bản đồ chỗ bạn đang đứng, hoặc gõ tên nơi.')}
              </p>

              <form onSubmit={search} className="mt-2.5 flex gap-2">
                <input
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                  maxLength={100}
                  placeholder={t('Ví dụ: Cầu Sông Hàn, Chợ Bến Thành...')}
                  aria-label={t('Tên nơi bạn đang ở')}
                  className="min-h-10 min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-800 outline-none focus:border-[#F25C05]"
                />
                <button
                  type="submit"
                  aria-label={t('Tìm nơi')}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl cursor-pointer"
                  style={{ background: '#083B63', color: '#FFFFFF' }}
                >
                  <Search size={18} aria-hidden="true" />
                </button>
              </form>

              <div className="mt-2.5 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={requestGps}
                  className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition cursor-pointer"
                  style={{ background: '#083B63', color: '#FFFFFF' }}
                >
                  <LocateFixed size={13} aria-hidden="true" />
                  Dùng GPS của tôi
                </button>
                {target && (
                  <button
                    type="button"
                    onClick={() => {
                      const demoStart = offsetPoint({ lat: target.lat, lon: target.lon }, 245, 750);
                      onPick(demoStart);
                      setOrigin(demoStart);
                      setPicking(false);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition cursor-pointer"
                    style={{ background: '#FFF7ED', color: '#EA580C', border: '1px solid #FDBA74' }}
                  >
                    <Navigation size={13} aria-hidden="true" />
                    Thử nhanh cách đích 750m
                  </button>
                )}
              </div>

              {found && (
                found.length ? (
                  <ul className="mt-2.5 max-h-44 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white">
                    {found.map((p, i) => (
                      <li key={i}>
                        <button
                          type="button"
                          onClick={() => choose(p)}
                          className="flex min-h-10 w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-slate-800 hover:bg-orange-50 hover:text-[#083B63] cursor-pointer"
                        >
                          <MapPin size={14} className="shrink-0 text-[#F25C05]" aria-hidden="true" />
                          <span className="truncate">{p.ten}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-xs text-slate-500">{t('Không thấy nơi nào tên như vậy.')}</p>
                )
              )}
            </div>
          </div>
        )}

        {/* Nút điều khiển nổi bên phải bản đồ */}
        <div className="absolute right-3 top-3 z-10 flex flex-col gap-2">
          {route && (
            <button
              type="button"
              onClick={fitFullRoute}
              title="Xem toàn tuyến đường"
              aria-label="Xem toàn tuyến đường"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white/95 text-[#083B63] shadow-md backdrop-blur hover:border-[#F25C05] hover:text-[#F25C05] cursor-pointer"
            >
              <Maximize2 size={18} aria-hidden="true" />
            </button>
          )}
          {navActive && following && heading.current !== null && rotate && (
            <button
              type="button"
              onClick={() => { setRotate(false); map.current?.easeTo({ bearing: 0 }); }}
              aria-label={t('Giữ bản đồ hướng bắc')}
              title={t('Giữ bản đồ hướng bắc')}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white/95 text-[#083B63] shadow-md backdrop-blur hover:border-[#F25C05] cursor-pointer"
            >
              <Compass size={19} aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Thông báo lỗi / trạng thái nổi gọn gàng */}
        {(error || notice) && (
          <div className="pointer-events-none absolute inset-x-3 bottom-[200px] z-20 flex justify-center sm:bottom-[180px]">
            {error ? (
              <p role="alert" className="pointer-events-auto rounded-xl border border-rose-200 bg-rose-50/95 px-4 py-2 text-xs font-semibold text-rose-800 shadow-md backdrop-blur">
                {error}
              </p>
            ) : (
              <p role="status" className="pointer-events-auto rounded-xl border border-orange-200 bg-orange-50/95 px-4 py-2 text-xs font-semibold text-[#083B63] shadow-md backdrop-blur" data-testid="nav-notice">
                {notice}
              </p>
            )}
          </div>
        )}

        {/* Bảng điều khiển nổi phía dưới (Floating Bottom Navigation Dock) */}
        {target && (
          <footer className="pointer-events-none absolute inset-x-0 bottom-0 z-20 p-2.5 sm:p-4">
            <div className="pointer-events-auto mx-auto max-w-3xl rounded-2xl border border-slate-200/90 bg-white/95 p-3.5 shadow-2xl backdrop-blur-md sm:p-4">
              {arrived ? (
                <div className="rounded-xl border border-orange-200 bg-orange-50/90 p-3.5" data-testid="arrival-card">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-extrabold text-[#083B63]">{t('Bạn đã đến {name}', { name: target.ten })}</p>
                      {info?.gio_mo_cua && <p className="mt-0.5 text-xs text-slate-600">{t('Giờ mở cửa: {x}', { x: info.gio_mo_cua })}</p>}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {onBookTable && info?.url && /^\/restaurants\/[\w-]+$/.test(info.url) && (
                        <button
                          type="button"
                          onClick={() => onBookTable(target.ten)}
                          className="inline-flex h-9 items-center rounded-xl px-4 text-xs font-bold cursor-pointer"
                          style={{ background: '#F25C05', color: '#FFFFFF' }}
                        >
                          {t('Đặt bàn')}
                        </button>
                      )}
                      {info?.phone && (
                        <a href={`tel:${info.phone.replace(/[^\d+]/g, '')}`} className="inline-flex h-9 items-center rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700">
                          {info.phone}
                        </a>
                      )}
                      {info?.url && /^\/[\w/-]+$/.test(info.url) && (
                        <Link
                          to={info.url}
                          onClick={() => onOpenPlace?.()}
                          className="inline-flex h-9 items-center rounded-xl px-4 text-xs font-bold"
                          style={{ background: '#083B63', color: '#FFFFFF' }}
                        >
                          {t('Xem chi tiết')}
                        </Link>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  {/* Hàng 1: ETA / Khoảng cách + Bộ chọn phương tiện dạng Segmented Control */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      {route ? (
                        navActive && left ? (
                          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5" data-testid="route-summary">
                            <span className="text-lg font-black text-[#083B63] sm:text-xl">{formatTime(left.seconds, t)}</span>
                            <span className="text-sm font-bold text-[#F25C05]">{formatDistance(left.meters)}</span>
                            <span className="text-xs font-medium text-slate-500">· {t('Đến lúc {time}', { time: arrival })}</span>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5" data-testid="route-summary">
                            <span className="text-lg font-black text-[#083B63] sm:text-xl">{formatTime(route.seconds, t)}</span>
                            <span className="text-sm font-bold text-[#F25C05]">{formatDistance(route.meters)}</span>
                          </div>
                        )
                      ) : !error ? (
                        <p className="text-xs font-semibold text-slate-500">
                          {origin ? t('Đang tính đường đi tối ưu…') : t('Chọn vị trí xuất phát để bắt đầu dẫn đường.')}
                        </p>
                      ) : null}
                    </div>

                    <div className="inline-flex rounded-xl bg-slate-100 p-1" role="group" aria-label="Phương tiện di chuyển">
                      {MODES.map(({ id, label, icon: Icon }) => {
                        const active = mode === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setMode(id)}
                            aria-pressed={active}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition cursor-pointer"
                            style={
                              active
                                ? { background: '#083B63', color: '#FFFFFF', boxShadow: '0 2px 6px rgba(8,59,99,0.22)' }
                                : { background: 'transparent', color: '#475569' }
                            }
                          >
                            <Icon size={14} aria-hidden="true" />
                            <span>{t(label)}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Hàng 2: Các nút thao tác phụ dạng pill gọn gàng */}
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => { zoomed.current = false; setFollowing(!following); }}
                      aria-pressed={following}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition cursor-pointer"
                      style={
                        following
                          ? { background: '#FFF7ED', color: '#EA580C', border: '1px solid #FDBA74' }
                          : { background: '#F8FAFC', color: '#334155', border: '1px solid #E2E8F0' }
                      }
                    >
                      <Navigation size={14} aria-hidden="true" />
                      <span>{following ? t('Đang bám GPS') : t('Đi theo GPS')}</span>
                    </button>

                    {navActive && (
                      <button
                        type="button"
                        onClick={() => { setRotate(!rotate); if (rotate) map.current?.easeTo({ bearing: 0 }); }}
                        aria-pressed={rotate}
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition cursor-pointer"
                        style={
                          rotate
                            ? { background: '#EFF6FF', color: '#083B63', border: '1px solid #BFDBFE' }
                            : { background: '#F8FAFC', color: '#334155', border: '1px solid #E2E8F0' }
                        }
                      >
                        <Compass size={14} aria-hidden="true" />
                        <span>{t(rotate ? 'Hướng đi' : 'Hướng bắc')}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => { setPicking(true); setSimulating(false); setRunning(false); }}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-700 hover:border-[#F25C05] hover:text-[#083B63] cursor-pointer"
                    >
                      <LocateFixed size={14} aria-hidden="true" />
                      <span>{t('Đổi điểm đi')}</span>
                    </button>

                    {route && (
                      <button
                        type="button"
                        onClick={fitFullRoute}
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-700 hover:border-[#F25C05] hover:text-[#083B63] cursor-pointer"
                      >
                        <Maximize2 size={14} aria-hidden="true" />
                        <span>Toàn tuyến</span>
                      </button>
                    )}

                    <a
                      href={googleUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-[#083B63] hover:border-[#F25C05] hover:text-[#F25C05]"
                    >
                      <ExternalLink size={14} aria-hidden="true" />
                      <span>Google Maps</span>
                    </a>

                    {DEV_SIM && (
                      <button
                        type="button"
                        onClick={() => { setSimulating(!simulating); setPicking(false); setRunning(false); }}
                        aria-pressed={simulating}
                        className="inline-flex h-9 items-center rounded-xl border border-dashed border-amber-400 bg-amber-50 px-2.5 text-xs font-semibold text-amber-800 cursor-pointer"
                      >
                        {simulating ? t('Giả lập: chạm map') : t('Giả lập')}
                      </button>
                    )}
                    {DEV_SIM && route && (
                      <>
                        <button
                          type="button"
                          data-testid="sim-run"
                          onClick={() => {
                            if (running) { setRunning(false); return; }
                            if (position) simDist.current = project(position, route.points, cum).along;
                            setSimulating(false); setFollowing(true); setRunning(true);
                          }}
                          className="inline-flex h-9 items-center rounded-xl border border-dashed border-amber-400 bg-amber-50 px-2.5 text-xs font-semibold text-amber-800 cursor-pointer"
                        >
                          {running ? t('Dừng thử') : t('Chạy thử')}
                        </button>
                        <label className="inline-flex h-9 items-center gap-1 text-xs text-slate-500">
                          m/s
                          <input
                            type="number"
                            min={5}
                            max={400}
                            value={speed}
                            onChange={e => setSpeed(Math.max(5, Number(e.target.value) || 40))}
                            className="w-14 rounded-lg border border-slate-300 px-1.5 py-1 text-xs"
                          />
                        </label>
                        <button
                          type="button"
                          data-testid="sim-drift"
                          onClick={driftOff}
                          className="inline-flex h-9 items-center rounded-xl border border-dashed border-slate-300 px-2.5 text-xs text-slate-600 cursor-pointer"
                        >
                          {t('Lệch tuyến')}
                        </button>
                      </>
                    )}
                  </div>
                </>
              )}
            </div>
          </footer>
        )}
      </div>
    </div>
  );
}
