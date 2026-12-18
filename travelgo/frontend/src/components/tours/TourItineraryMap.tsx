import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { MapPin, Compass, Utensils, Bed, ExternalLink } from 'lucide-react';
import { Place } from '../../types';
import { formatCurrencyVND } from '../../utils/formatters';

interface TourItineraryMapProps {
  destinationCity: string;
  places: Place[];
  selectedPlaceId?: string | null;
  onSelectPlace?: (place: Place) => void;
  height?: number;
}

type FilterCat = 'all' | 'attraction' | 'restaurant' | 'hotel';

const escapeHtml = (value: string) =>
  String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export const TourItineraryMap: React.FC<TourItineraryMapProps> = ({
  destinationCity,
  places,
  selectedPlaceId,
  onSelectPlace,
  height = 420,
}) => {
  const [filter, setFilter] = useState<FilterCat>('all');
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const markersRef = useRef<Record<string, L.Marker>>({});

  const validPlaces = useMemo(
    () =>
      places.filter(
        (p) =>
          typeof p.latitude === 'number' &&
          typeof p.longitude === 'number' &&
          Number.isFinite(p.latitude) &&
          Number.isFinite(p.longitude) &&
          (p.latitude !== 0 || p.longitude !== 0)
      ),
    [places]
  );

  const visiblePlaces = useMemo(
    () => (filter === 'all' ? validPlaces : validPlaces.filter((p) => p.category === filter)),
    [validPlaces, filter]
  );

  const counts = useMemo(
    () => ({
      all: validPlaces.length,
      attraction: validPlaces.filter((p) => p.category === 'attraction').length,
      restaurant: validPlaces.filter((p) => p.category === 'restaurant').length,
      hotel: validPlaces.filter((p) => p.category === 'hotel').length,
    }),
    [validPlaces]
  );

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [16.0544, 108.2022],
      zoom: 12,
      zoomControl: true,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://a.tile.openstreetmap.de/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);

    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
      markersRef.current = {};
    };
  }, []);

  // Render markers + route polyline
  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    markersRef.current = {};

    if (!visiblePlaces.length) return;

    // Draw dashed itinerary route connecting attractions
    const attractions = visiblePlaces.filter((p) => p.category === 'attraction');
    if (attractions.length >= 2) {
      L.polyline(
        attractions.map((a) => [a.latitude, a.longitude] as [number, number]),
        {
          color: '#0f766e',
          weight: 3,
          opacity: 0.75,
          dashArray: '8, 8',
        }
      ).addTo(layer);
    }

    let stopOrder = 0;
    const boundsPoints: [number, number][] = [];

    visiblePlaces.forEach((place) => {
      const isSelected = selectedPlaceId === place.id;
      const isAttraction = place.category === 'attraction';
      if (isAttraction) stopOrder += 1;

      const bg =
        place.category === 'hotel'
          ? '#4f46e5'
          : place.category === 'restaurant'
          ? '#d97706'
          : '#0f766e';

      const badgeLabel = isAttraction
        ? String(stopOrder)
        : place.category === 'restaurant'
        ? '🍽'
        : '🏨';

      const size = isSelected ? 38 : 30;
      const icon = L.divIcon({
        className: 'hugo-tour-pin',
        html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${bg};color:#fff;border:${isSelected ? '3px solid #f97316' : '2px solid #fff'};box-shadow:0 3px 10px rgba(15,23,42,.3);display:flex;align-items:center;justify-content:center;font-weight:700;font-size:${isAttraction ? '13px' : '14px'};transition:transform .15s;">${badgeLabel}</div>`,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
        popupAnchor: [0, -size / 2 - 4],
      });

      const marker = L.marker([place.latitude, place.longitude], { icon }).addTo(layer);
      const catText =
        place.category === 'hotel'
          ? 'Khách sạn'
          : place.category === 'restaurant'
          ? 'Nhà hàng'
          : `Điểm tham quan #${stopOrder}`;
      const priceText =
        place.priceFrom && Number(place.priceFrom) > 0
          ? formatCurrencyVND(Number(place.priceFrom))
          : 'Miễn phí / Tham khảo';
      const detailUrl = place.category === 'hotel' ? `/places/${place.id}?hotel=1` : `/places/${place.id}`;

      marker.bindPopup(`
        <div style="min-width:210px;max-width:250px;font-family:inherit;">
          ${place.heroImage ? `<img src="${escapeHtml(place.heroImage)}" alt="" style="width:100%;height:100px;object-fit:cover;border-radius:8px;margin-bottom:8px;" />` : ''}
          <div style="font-size:11px;font-weight:700;color:${bg};text-transform:uppercase;margin-bottom:2px;">${escapeHtml(catText)}</div>
          <div style="font-size:14px;font-weight:700;color:#0f172a;margin-bottom:4px;">${escapeHtml(place.name)}</div>
          <div style="font-size:12px;color:#475569;margin-bottom:6px;">★ ${Number(place.rating || 4.5).toFixed(1)} (${place.reviewCount || 0} đánh giá) · ${escapeHtml(priceText)}</div>
          <a href="${detailUrl}" style="display:inline-block;padding:5px 10px;border-radius:6px;background:#0f172a;color:#fff;font-size:12px;font-weight:600;text-decoration:none;">Xem chi tiết →</a>
        </div>
      `);

      marker.on('click', () => {
        onSelectPlace?.(place);
      });

      markersRef.current[place.id] = marker;
      boundsPoints.push([place.latitude, place.longitude]);
    });

    if (boundsPoints.length === 1) {
      map.setView(boundsPoints[0], 14);
    } else if (boundsPoints.length > 1) {
      map.fitBounds(L.latLngBounds(boundsPoints), { padding: [36, 36], maxZoom: 14 });
    }
  }, [visiblePlaces, selectedPlaceId, onSelectPlace]);

  // Fly to selected place
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedPlaceId) return;
    const target = validPlaces.find((p) => p.id === selectedPlaceId);
    if (!target) return;
    map.flyTo([target.latitude, target.longitude], 14, { duration: 0.8 });
    markersRef.current[target.id]?.openPopup();
  }, [selectedPlaceId, validPlaces]);

  return (
    <div style={{ border: '1px solid #e2e8f0', borderRadius: 14, overflow: 'hidden', background: '#fff' }}>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          padding: '10px 14px',
          background: '#f8fafc',
          borderBottom: '1px solid #e2e8f0',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14, fontWeight: 700, color: '#0f172a' }}>
          <MapPin size={16} color="#0f766e" />
          <span>Bản đồ tuyến điểm &amp; gợi ý tại {destinationCity}</span>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }} role="group" aria-label="Lọc điểm trên bản đồ">
          {([
            ['all', `Tất cả (${counts.all})`, MapPin],
            ['attraction', `Tham quan (${counts.attraction})`, Compass],
            ['restaurant', `Ăn uống (${counts.restaurant})`, Utensils],
            ['hotel', `Lưu trú (${counts.hotel})`, Bed],
          ] as const).map(([key, label, Icon]) => {
            const active = filter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '5px 10px',
                  borderRadius: 999,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  border: active ? '1px solid #0f172a' : '1px solid #cbd5e1',
                  background: active ? '#0f172a' : '#fff',
                  color: active ? '#fff' : '#334155',
                }}
              >
                <Icon size={13} aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </div>
      </div>

      <div ref={containerRef} style={{ width: '100%', height, zIndex: 1 }} />

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          padding: '8px 14px',
          fontSize: 12,
          color: '#475569',
          background: '#f8fafc',
          borderTop: '1px solid #e2e8f0',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <i style={{ width: 10, height: 10, borderRadius: '50%', background: '#0f766e', display: 'inline-block' }} />
            Điểm tham quan (đánh số lộ trình)
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <i style={{ width: 10, height: 10, borderRadius: '50%', background: '#d97706', display: 'inline-block' }} />
            Nhà hàng / Quán ăn gợi ý
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <i style={{ width: 10, height: 10, borderRadius: '50%', background: '#4f46e5', display: 'inline-block' }} />
            Khách sạn / Lưu trú gợi ý
          </span>
        </div>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#64748b' }}>
          <ExternalLink size={12} /> Nhấn vào ghim để xem chi tiết địa điểm
        </span>
      </div>
    </div>
  );
};
