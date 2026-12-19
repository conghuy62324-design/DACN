/**
 * Lịch trình chia đôi: trái là danh sách theo ngày, phải là bản đồ MapLibre + Protomaps (nền chung ở components/maps/baseMap).
 * Bấm điểm trong danh sách → bản đồ bay tới ghim và mở popup; bấm ghim → danh sách cuộn tới điểm.
 * Điện thoại: bản đồ ở trên (cao ~280px, dính dưới header), danh sách ở dưới.
 */
import React, { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { MapPinOff } from 'lucide-react';
import { addPin, createMap, fitTo, type Map as BaseMap, type Marker } from '../maps/baseMap';
import { drawRoutes } from './drawRoutes';
import { GoogleMap } from '../maps/GoogleMap';
import { googleMapsSelected } from '../../utils/googleMapsLoader';
import '../../styles/hg-itinerary.css';

export interface SplitStop {
  id: string;
  title: string;
  /** Giờ hoặc tên buổi. */
  time?: string;
  tag?: string;
  detail?: string;
  /** Chi phí đã định dạng, vd "120.000đ". */
  cost?: string;
  lat?: number | null;
  lng?: number | null;
  /** Nội dung thêm dưới mô tả (giờ chi tiết, nguồn giá…). */
  extra?: ReactNode;
  /** Nút bên phải (lên/xuống/xoá…). */
  actions?: ReactNode;
  /** Thuộc tính gắn vào thẻ <li>, vd data-testid. */
  attrs?: React.LiHTMLAttributes<HTMLLIElement> & Record<string, unknown>;
}

export interface SplitDay {
  day: number;
  title?: string;
  date?: string;
  cost?: string;
  description?: string;
  extra?: ReactNode;
  stops: SplitStop[];
}

interface Props {
  days: SplitDay[];
  /** Có thể điều khiển từ ngoài (giữ state của trang); không truyền thì tự quản. */
  activeDay?: number | 'all';
  onActiveDayChange?: (day: number | 'all') => void;
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  /** Nút đặt cạnh hàng chọn ngày (vd nút xuất). */
  toolbar?: ReactNode;
  listTop?: ReactNode;
  listBottom?: ReactNode;
  /** Khối đặt dưới bản đồ. */
  aside?: ReactNode;
  /** Tâm bản đồ khi chưa có điểm nào có toạ độ. */
  fallbackCenter?: { lat: number; lon: number } | null;
  emptyDayText?: string;
  className?: string;
}

/** Màu theo ngày: ngọc, san hô, vàng đậm, rồi các tông dễ phân biệt. Chữ trắng trên các màu này đều đọc được. */
export const ITINERARY_DAY_COLORS = ['#008090', '#D93A61', '#A86400', '#2563EB', '#7C3AED', '#15803D', '#C2410C', '#475569'];
export const itineraryDayColor = (index: number) => ITINERARY_DAY_COLORS[((index % ITINERARY_DAY_COLORS.length) + ITINERARY_DAY_COLORS.length) % ITINERARY_DAY_COLORS.length];

const VIETNAM = { lat: 16.05, lon: 107.6 };

export function hasCoords(s: Pick<SplitStop, 'lat' | 'lng'>): s is { lat: number; lng: number } {
  return typeof s.lat === 'number' && typeof s.lng === 'number' && Number.isFinite(s.lat) && Number.isFinite(s.lng)
    && Math.abs(s.lat) <= 90 && Math.abs(s.lng) <= 180 && !(s.lat === 0 && s.lng === 0);
}

/** Nội dung popup dựng bằng DOM + textContent (không chèn HTML từ dữ liệu). */
function popupNode(dayLabel: string, color: string, stop: SplitStop): HTMLElement {
  const root = document.createElement('div');
  root.className = 'hg-itin-pop';
  const head = document.createElement('p');
  head.className = 'hg-itin-pop__kicker';
  head.style.color = color;
  head.textContent = [dayLabel, stop.time].filter(Boolean).join(' · ');
  const title = document.createElement('strong');
  title.textContent = stop.title;
  root.append(head, title);
  if (stop.detail) {
    const p = document.createElement('p');
    p.className = 'hg-itin-pop__text';
    p.textContent = stop.detail.length > 160 ? `${stop.detail.slice(0, 157)}…` : stop.detail;
    root.append(p);
  }
  if (stop.cost) {
    const c = document.createElement('p');
    c.className = 'hg-itin-pop__cost';
    c.textContent = `Chi phí ước tính: ${stop.cost}`;
    root.append(c);
  }
  return root;
}

function pinNode(code: string, color: string, label: string): HTMLElement {
  const el = document.createElement('div');
  el.className = 'hg-itin-pin';
  el.style.background = color;
  el.textContent = code;
  el.title = label;
  el.setAttribute('role', 'button');
  el.setAttribute('tabindex', '0');
  el.setAttribute('aria-label', label);
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.click(); }
  });
  return el;
}

/** Ô bấm được trong một điểm thì không coi là "chọn điểm" (nút sửa, link, chi tiết mở rộng). */
const isInteractive = (target: EventTarget | null, root: HTMLElement) => {
  const el = target instanceof Element ? target.closest('button, a, input, select, textarea, summary, details, label') : null;
  return !!el && root.contains(el) && !el.classList.contains('hg-itin-stop__title');
};

export const ItinerarySplitView: React.FC<Props> = ({
  days, activeDay: activeDayProp, onActiveDayChange, selectedId: selectedProp, onSelect,
  toolbar, listTop, listBottom, aside, fallbackCenter, emptyDayText = 'Ngày này chưa có điểm cụ thể.', className,
}) => {
  const [ownDay, setOwnDay] = useState<number | 'all'>('all');
  const [ownSelected, setOwnSelected] = useState<string | null>(null);
  const activeDay = activeDayProp ?? ownDay;
  const selectedId = selectedProp === undefined ? ownSelected : selectedProp;
  const useGoogle = googleMapsSelected();

  const mapBox = useRef<HTMLDivElement>(null);
  const mapRef = useRef<BaseMap | null>(null);
  const markers = useRef<Record<string, Marker>>({});
  const [routeStatus, setRouteStatus] = useState('');
  const items = useRef<Record<string, HTMLLIElement | null>>({});
  const select = useRef<(id: string, from: 'list' | 'map') => void>(() => undefined);

  const setDay = (d: number | 'all') => { setOwnDay(d); onActiveDayChange?.(d); };

  // Ngày đang chọn không còn trong dữ liệu (vd lịch mới ít ngày hơn) → về "Tất cả".
  const dayExists = activeDay === 'all' || days.some((d) => d.day === activeDay);
  const visible = useMemo(
    () => days.map((d, i) => ({ ...d, color: itineraryDayColor(i), index: i }))
      .filter((d) => !dayExists || activeDay === 'all' || d.day === activeDay),
    [days, activeDay, dayExists],
  );
  const located = visible.reduce((n, d) => n + d.stops.filter(hasCoords).length, 0);

  select.current = (id, from) => {
    setOwnSelected(id);
    onSelect?.(id);
    Object.entries(markers.current).forEach(([key, m]) => { if (key !== id && m.getPopup()?.isOpen()) m.togglePopup(); });
    if (from === 'list') {
      const map = mapRef.current;
      const marker = markers.current[id];
      if (map && marker) {
        // Đặt ghim hơi thấp hơn tâm để popup (mở phía trên ghim) không bị cắt ở bản đồ thấp trên điện thoại.
        const lift = Math.round(map.getContainer().clientHeight * 0.22);
        map.flyTo({ center: marker.getLngLat(), zoom: Math.max(map.getZoom(), 14), offset: [0, lift], duration: 650, essential: true });
        if (!marker.getPopup()?.isOpen()) marker.togglePopup();
      }
    } else {
      items.current[id]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  };

  // Tạo bản đồ một lần.
  useEffect(() => {
    if (useGoogle || !mapBox.current) return;
    const center = fallbackCenter || VIETNAM;
    const map = createMap(mapBox.current, center, fallbackCenter ? 13 : 6);
    map.scrollZoom.disable(); // tránh cuộn trang bị bản đồ "bắt" mất; vẫn phóng bằng nút +/− và chụm tay
    mapRef.current = map;
    const resize = new ResizeObserver(() => map.resize());
    resize.observe(mapBox.current);
    return () => {
      resize.disconnect();
      map.remove();
      mapRef.current = null;
      markers.current = {};
    };
  }, [useGoogle]);

  // Chỉ vẽ lại khi phần hiển thị trên bản đồ thật sự đổi (trang cha có thể dựng lại mảng days mỗi lần render).
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const geoKey = JSON.stringify(visible.map((d) => [d.day, d.color, d.stops.map((s) => [s.id, s.lat, s.lng, s.title, s.time, s.detail, s.cost])]));
  const centerLat = fallbackCenter?.lat;
  const centerLon = fallbackCenter?.lon;

  // Vẽ lại ghim + đường nối khi dữ liệu hoặc ngày đang xem đổi.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const visible = visibleRef.current;
    const fallback = centerLat !== undefined && centerLon !== undefined ? { lat: centerLat, lon: centerLon } : null;
    Object.values(markers.current).forEach((m) => m.remove());
    markers.current = {};
    const paths: Parameters<typeof drawRoutes>[1] = [];
    const all: [number, number][] = [];
    const byPlace = new Map<string, Marker[]>();
    visible.forEach((day) => {
      const coords: [number, number][] = [];
      day.stops.forEach((stop, i) => {
        if (!hasCoords(stop)) return;
        const code = `${day.day}.${i + 1}`;
        const label = `Ngày ${day.day}, điểm ${i + 1}: ${stop.title}`;
        const marker = addPin(map, stop.lat, stop.lng, pinNode(code, day.color, label), {
          className: 'custom-itinerary-marker',
          popup: popupNode(`Ngày ${day.day}`, day.color, stop),
          onClick: () => select.current(stop.id, 'map'),
        });
        markers.current[stop.id] = marker;
        coords.push([stop.lat, stop.lng]);
        all.push([stop.lat, stop.lng]);
        const key = `${stop.lat.toFixed(4)},${stop.lng.toFixed(4)}`;
        byPlace.set(key, [...(byPlace.get(key) || []), marker]);
      });
      if (coords.length > 1) paths.push({id: 'day-' + day.day, coords, color: day.color});
    });
    // Nhiều điểm trùng toạ độ (vd khách sạn mỗi ngày): xếp quanh một vòng nhỏ để số không che nhau.
    byPlace.forEach((group) => {
      if (group.length < 2) return;
      group.forEach((m, i) => {
        const a = (2 * Math.PI * i) / group.length - Math.PI / 2;
        m.setOffset([Math.cos(a) * 16, Math.sin(a) * 16]);
      });
    });
    if (all.length) fitTo(map, all, 56, 16);
    else map.jumpTo({ center: [(fallback || VIETNAM).lon, (fallback || VIETNAM).lat], zoom: fallback ? 12 : 5 });
    return drawRoutes(map, paths, setRouteStatus);
  }, [geoKey, centerLat, centerLon, useGoogle]);

  const googlePoints = useGoogle
    ? visible.flatMap((d) => d.stops.filter(hasCoords).map((s) => ({ id: s.id, name: s.title, latitude: s.lat as number, longitude: s.lng as number })))
    : [];

  return (
    <div className={`hg-itin${className ? ` ${className}` : ''}`}>
      <div className="hg-itin__grid">
      <div className="hg-itin__list">
        <div className="hg-itin__bar">
          <div className="hg-itin__days" role="group" aria-label="Chọn ngày">
            {days.length > 1 && (
              <button type="button" className="hg-itin-chip" aria-pressed={activeDay === 'all' || !dayExists} onClick={() => setDay('all')}
                style={{ ['--day' as string]: '#1E293B' }}>
                Tất cả các ngày
              </button>
            )}
            {days.map((d, i) => (
              <button key={d.day} type="button" className="hg-itin-chip" aria-pressed={activeDay === d.day}
                onClick={() => setDay(d.day)} style={{ ['--day' as string]: itineraryDayColor(i) }}>
                <i aria-hidden="true" />Ngày {d.day}
              </button>
            ))}
          </div>
          {toolbar && <div className="hg-itin__tools">{toolbar}</div>}
        </div>

        {listTop}

        {visible.map((day) => (
          <section key={day.day} className="hg-itin-day" style={{ ['--day' as string]: day.color }} aria-label={`Ngày ${day.day}`}>
            <header className="hg-itin-day__head">
              <span className="hg-itin-day__badge">Ngày {day.day}</span>
              <div className="hg-itin-day__title">
                {day.title && <h3>{day.title.replace(/^\s*Ngày\s*\d+\s*[:–-]\s*/i, '') || day.title}</h3>}
                {day.date && <p>{day.date}</p>}
              </div>
              {day.cost && <span className="hg-itin-day__cost">{day.cost}</span>}
            </header>
            {day.description && <p className="hg-itin-day__desc">{day.description}</p>}
            {day.extra}
            {day.stops.length ? (
              <ol className="hg-itin-stops">
                {day.stops.map((stop, i) => {
                  const onMap = hasCoords(stop);
                  return (
                    <li key={stop.id} {...stop.attrs} ref={(el) => { items.current[stop.id] = el; }}
                      className={`hg-itin-stop${selectedId === stop.id ? ' is-selected' : ''}`}
                      onClick={(e) => { if (!isInteractive(e.target, e.currentTarget)) select.current(stop.id, 'list'); }}>
                      <span className={`hg-itin-stop__num${onMap ? '' : ' is-off'}`} aria-hidden="true">{day.day}.{i + 1}</span>
                      <div className="hg-itin-stop__text">
                        {(stop.time || stop.tag) && (
                          <div className="hg-itin-stop__meta">
                            {stop.time && <span>{stop.time}</span>}
                            {stop.tag && <span className="hg-itin-stop__tag">{stop.tag}</span>}
                          </div>
                        )}
                        <button type="button" className="hg-itin-stop__title" aria-current={selectedId === stop.id ? 'true' : undefined}
                          aria-label={onMap ? `${stop.title} – xem trên bản đồ` : stop.title}>
                          {stop.title}
                        </button>
                        {stop.detail && <p className="hg-itin-stop__detail">{stop.detail}</p>}
                        {stop.extra}
                        {!onMap && <p className="hg-itin-stop__loc"><MapPinOff size={13} aria-hidden="true" />Chưa có vị trí trên bản đồ</p>}
                      </div>
                      {(stop.cost || stop.actions) && (
                        <div className="hg-itin-stop__side">
                          {stop.cost && <span className="hg-itin-stop__cost">{stop.cost}</span>}
                          {stop.actions}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
            ) : <p className="hg-itin-day__empty">{emptyDayText}</p>}
          </section>
        ))}

        {listBottom}
      </div>

      <div className="hg-itin__mapcol">
        <div className="hg-itin__map">
          {useGoogle
            ? <GoogleMap height={480} points={googlePoints} selectedId={selectedId || undefined} onSelect={(id) => select.current(id, 'map')} />
            : <div ref={mapBox} className="hg-itin__canvas" aria-label="Bản đồ lịch trình" role="region" />}
          {!useGoogle && located === 0 && (
            <p className="hg-itin__nomap" role="status">Các điểm của {activeDay === 'all' ? 'lịch trình' : `ngày ${activeDay}`} chưa có vị trí trên bản đồ.</p>
          )}
          <div className="hg-itin__legend">
            {visible.map((d) => (
              <span key={d.day}><i style={{ background: d.color }} aria-hidden="true" />Ngày {d.day}</span>
            ))}
            {routeStatus && <span data-testid="route-status">{routeStatus}</span>}
            <span className="hg-itin__count">{located} điểm trên bản đồ</span>
          </div>
        </div>
        {aside}
      </div>
      </div>
    </div>
  );
};

export default ItinerarySplitView;
