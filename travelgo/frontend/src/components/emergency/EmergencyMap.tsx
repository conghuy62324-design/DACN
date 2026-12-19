import { emergencyText as t } from './locale';
/** Bản đồ cho cơ sở: điểm khách + vị trí cơ sở + đường ô tô (cùng endpoint route của trợ lý). Không log toạ độ. */
import React, { useEffect, useRef, useState } from 'react';
import { createMap, fitTo, maplibregl, setLine } from '../maps/baseMap';
import { findRoute, type Position, type RouteResult } from '../hugo-local-ai/client';
import { formatMeters } from './emergencyLogic';

function pin(color: string, label: string) {
  const el = document.createElement('div');
  el.title = label;
  el.style.cssText = `width:22px;height:22px;border-radius:9999px;background:${color};border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35)`;
  return el;
}

export const EmergencyMap: React.FC<{ customer: Position; facility: Position | null; customerLabel?: string }> = ({ customer, facility, customerLabel = 'Vị trí khách' }) => {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const markers = useRef<maplibregl.Marker[]>([]);
  const [route, setRoute] = useState<RouteResult | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!box.current) return;
    const m = createMap(box.current, customer, 14);
    map.current = m;
    return () => { m.remove(); map.current = null; };
  }, []);

  useEffect(() => {
    if (!facility) { setRoute(null); return; }
    let cancelled = false;
    setError('');
    findRoute(facility, customer, 'car', 'vi')
      .then(r => { if (!cancelled) setRoute(r); })
      .catch(() => { if (!cancelled) { setRoute(null); setError(t('Chưa tính được đường ô tô. Vẫn xem được vị trí khách.')); } });
    return () => { cancelled = true; };
  }, [facility?.lat, facility?.lon, customer.lat, customer.lon]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    markers.current.forEach(x => x.remove());
    markers.current = [];
    markers.current.push(new maplibregl.Marker({ element: pin('#e11d48', t(customerLabel)) }).setLngLat([customer.lon, customer.lat]).addTo(m));
    if (facility) markers.current.push(new maplibregl.Marker({ element: pin('#2563eb', t('Cơ sở của bạn')) }).setLngLat([facility.lon, facility.lat]).addTo(m));
    setLine(m, 'emergency-route', route ? route.points : [], { 'line-color': '#0f766e', 'line-width': 5, 'line-opacity': 0.85 });
    const pts: [number, number][] = route ? route.points : [[customer.lat, customer.lon], ...(facility ? [[facility.lat, facility.lon] as [number, number]] : [])];
    if (pts.length > 1) fitTo(m, pts, 50, 17); else m.jumpTo({ center: [customer.lon, customer.lat], zoom: 14 });
  }, [route, customer.lat, customer.lon, facility?.lat, facility?.lon]);

  return (
    <div>
      <div ref={box} className="h-64 w-full overflow-hidden rounded-xl border border-slate-200 sm:h-80" role="img" aria-label={t('Bản đồ đường tới khách')} />
      <p className="mt-1 text-xs text-slate-600">
        <span className="font-semibold text-rose-700">● {t('Khách')}</span>{facility && <span className="ml-3 font-semibold text-blue-700">● {t('Cơ sở')}</span>}
        {route && <span className="ml-3">{t('Đường ô tô')}: {formatMeters(route.meters)}, {t('khoảng')} {Math.max(1, Math.round(route.seconds / 60))} {t('phút')}</span>}
        {!facility && <span className="ml-3 text-slate-500">{t('Chưa có vị trí cơ sở để vẽ đường.')}</span>}
      </p>
      {error && <p role="status" className="text-xs text-amber-800">{error}</p>}
    </div>
  );
};
export default EmergencyMap;
