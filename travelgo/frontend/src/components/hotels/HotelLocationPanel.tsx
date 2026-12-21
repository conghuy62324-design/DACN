/**
 * Vị trí khách sạn trên bản đồ, điểm tham quan gần nhất kèm thời gian đi đường thật, và chỉ đường ngay trong web.
 * Chỉ dùng khi tọa độ khách sạn đã được xác minh.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import L from 'leaflet';
import { ExternalLink, Loader2, Navigation } from 'lucide-react';
import { PlaceService } from '../../services/placeService';
import type { Place } from '../../types';
import { createMap, escapeHtml } from '../maps/leafletBase';
import { startIcon } from '../maps/DayRouteMap';
import { DirectionsScreen, type NamedPoint } from '../maps/DirectionsScreen';
import { distanceText, fetchMinutes, googleMapsUrl, minutesText, straightMeters, type TravelProfile } from '../../utils/roads';

interface Props {
  hotel: { id: string; name: string; lat: number; lon: number };
  /** Mã điểm đến du lịch, ví dụ "destination:hoi-an", để lấy điểm tham quan cùng khu. */
  locationId?: string;
}

const NEAR_COUNT = 6, MAX_METERS = 25_000, COLOR = '#ea580c';
const numberIcon = (n: number) => L.divIcon({
  className: '',
  html: `<div style="width:26px;height:26px;border-radius:9999px;background:${COLOR};color:#fff;font:800 12px/26px system-ui;text-align:center;border:2px solid #fff;box-shadow:0 2px 5px rgba(15,23,42,.4)">${n}</div>`,
  iconSize: [26, 26], iconAnchor: [13, 13], popupAnchor: [0, -13],
});

interface Near { place: Place; meters: number; minutes?: number | null }

// Danh mục có vài điểm trùng dưới tên hơi khác ("Làng rau Trà Quế" / "Làng Rau Hữu Cơ Trà Quế"): gộp khi gần nhau và trùng phần lớn chữ.
const words = (name: string) => new Set(name.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase()
  .replace(/\b(hoi an|da nang|ha noi|nha trang|da lat|hue|sa pa|vung tau|phu quoc|quy nhon|ha long|tp\.? ?hcm|ho chi minh)\b/g, ' ')
  .split(/[^a-z0-9]+/).filter((w) => w.length > 1));
function samePlace(a: Near, b: Near): boolean {
  if (straightMeters({ lat: a.place.latitude, lon: a.place.longitude }, { lat: b.place.latitude, lon: b.place.longitude }) > 1200) return false;
  const x = words(a.place.name), y = words(b.place.name), shared = [...x].filter((w) => y.has(w)).length;
  return shared >= Math.min(x.size, y.size) * 0.75 && shared >= 2;
}

export const HotelLocationPanel: React.FC<Props> = ({ hotel, locationId }) => {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState<Near[] | null>(null);
  const [profile, setProfile] = useState<TravelProfile>('motorbike');
  const [target, setTarget] = useState<NamedPoint | null>(null);
  const home = useMemo<NamedPoint>(() => ({ id: 'hotel', name: `★ ${hotel.name}`, lat: hotel.lat, lon: hotel.lon }), [hotel.lat, hotel.lon, hotel.name]);

  // Điểm tham quan gần nhất (đường chim bay), rồi hỏi máy tìm đường số phút đi thật từ khách sạn.
  useEffect(() => {
    let live = true;
    setNear(null);
    PlaceService.getPage({ category: 'attraction', locationId, limit: 60 }).then(({ items }) => {
      const list = items
        .filter((p) => typeof p.latitude === 'number' && typeof p.longitude === 'number')
        .map((place) => ({ place, meters: straightMeters(home, { lat: place.latitude, lon: place.longitude }) }))
        .filter((x) => x.meters <= MAX_METERS)
        .sort((a, b) => a.meters - b.meters)
        .reduce<Near[]>((kept, x) => (kept.length < NEAR_COUNT && !kept.some((k) => samePlace(k, x)) ? [...kept, x] : kept), []);
      if (!live) return;
      setNear(list);
      if (!list.length) return;
      fetchMinutes([home, ...list.map((x) => ({ lat: x.place.latitude, lon: x.place.longitude }))], profile)
        .then((minutes) => { if (live) setNear(list.map((x, i) => ({ ...x, minutes: minutes?.[0]?.[i + 1] ?? null }))); })
        .catch(() => undefined);
    }).catch(() => { if (live) setNear([]); });
    return () => { live = false; };
  }, [home, locationId, profile]);

  useEffect(() => {
    if (!box.current) return;
    const map = createMap(box.current, { wheel: false });
    const layer = L.layerGroup().addTo(map);
    L.marker([hotel.lat, hotel.lon], { icon: startIcon(34), title: hotel.name, zIndexOffset: 1000 })
      .bindPopup(`<b>★ ${escapeHtml(hotel.name)}</b>`).addTo(layer);
    const points: L.LatLngExpression[] = [[hotel.lat, hotel.lon]];
    (near ?? []).forEach((x, i) => {
      const at: L.LatLngExpression = [x.place.latitude, x.place.longitude];
      points.push(at);
      L.marker(at, { icon: numberIcon(i + 1), title: x.place.name }).bindPopup(`<b>${i + 1}. ${escapeHtml(x.place.name)}</b>`).addTo(layer);
    });
    if (points.length > 1) map.fitBounds(L.latLngBounds(points), { padding: [28, 28], maxZoom: 15 });
    else map.setView([hotel.lat, hotel.lon], 15);
    const watcher = new ResizeObserver(() => map.invalidateSize());
    watcher.observe(box.current);
    return () => { watcher.disconnect(); map.remove(); };
    // Chỉ vẽ lại khi danh sách điểm đổi, không vẽ lại khi vừa có số phút.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hotel.lat, hotel.lon, hotel.name, near?.map((x) => x.place.id).join()]);

  const go = (x: Near) => setTarget({ id: x.place.id, name: x.place.name, lat: x.place.latitude, lon: x.place.longitude });

  return (
    <div className="mt-4 space-y-3" data-testid="hotel-location-panel">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setTarget(home)}
          className="inline-flex items-center gap-1.5 rounded-full bg-blue-600 px-3.5 py-2 text-sm font-bold text-white hover:bg-blue-700">
          <Navigation size={16} aria-hidden="true" /> Chỉ đường tới khách sạn
        </button>
        <a href={googleMapsUrl(home, profile)} target="_blank" rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
          <ExternalLink size={15} aria-hidden="true" /> Mở bằng Google Maps
        </a>
      </div>
      <div ref={box} style={{ height: 288 }} className="w-full overflow-hidden rounded-2xl border border-slate-200" role="region" aria-label={`Bản đồ vị trí ${hotel.name}`} />

      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-slate-900">Điểm tham quan gần đây</h3>
          <div className="inline-flex rounded-full bg-slate-100 p-0.5 text-xs font-semibold" role="group" aria-label="Phương tiện">
            {([['motorbike', 'Xe máy'], ['car', 'Ô tô']] as const).map(([id, label]) => (
              <button key={id} type="button" onClick={() => setProfile(id)} aria-pressed={profile === id}
                className={`rounded-full px-3 py-1 ${profile === id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>{label}</button>
            ))}
          </div>
        </div>
        {near === null ? (
          <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 size={14} className="animate-spin" /> Đang tìm điểm gần khách sạn…</p>
        ) : near.length === 0 ? (
          <p className="text-sm text-slate-500">Chưa có điểm tham quan nào trong bán kính 25 km.</p>
        ) : (
          <ol className="divide-y divide-slate-100 rounded-2xl border border-slate-200">
            {near.map((x, i) => (
              <li key={x.place.id} className="flex items-center gap-3 px-3 py-2.5">
                <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full text-xs font-extrabold text-white" style={{ background: COLOR }}>{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <Link to={`/places/${encodeURIComponent(x.place.id)}`} className="block truncate text-sm font-semibold text-slate-900 hover:text-orange-600">{x.place.name}</Link>
                  <p className="text-xs text-slate-500">
                    {typeof x.minutes === 'number' ? <>~<b>{minutesText(x.minutes)}</b> đi {profile === 'car' ? 'ô tô' : 'xe máy'} · </> : null}
                    cách {distanceText(x.meters)} (đường chim bay)
                  </p>
                </div>
                <button type="button" onClick={() => go(x)} aria-label={`Chỉ đường tới ${x.place.name}`}
                  className="inline-flex flex-shrink-0 items-center gap-1 rounded-md bg-blue-50 px-2 py-1 text-xs font-bold text-blue-700 hover:bg-blue-100">
                  <Navigation size={13} aria-hidden="true" /> Đi
                </button>
              </li>
            ))}
          </ol>
        )}
        <p className="mt-2 text-[11px] text-slate-500">Thời gian đi tính theo đường thật, đã cộng đèn đỏ và xe đông giờ thường.</p>
      </div>

      {target && (
        <DirectionsScreen
          key={target.id}
          destination={target}
          // Tới khách sạn: đi từ vị trí hiện tại (GPS). Tới điểm tham quan: mặc định đi từ khách sạn.
          origins={target.id === home.id ? [] : [home]}
          profile={profile}
          onClose={() => setTarget(null)}
        />
      )}
    </div>
  );
};
