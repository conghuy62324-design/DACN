/** Bản đồ một ngày của lịch trình: các điểm đánh số theo thứ tự trong ngày. */
import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import maplibregl from 'maplibre-gl';
import { createMap, fitTo, setLine } from '../maps/baseMap';
import { X } from 'lucide-react';
import type { TripDay } from './TripCard';
import { useT } from './i18n';

export default function TripMap({ day, city, onClose }: { day: TripDay; city: string; onClose(): void }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const stops = day.muc.filter(i => i.lat != null && i.lon != null);

  useEffect(() => {
    const points = stops.map(i => [i.lat!, i.lon!] as [number, number]);
    const map = createMap(box.current!, points.length ? { lat: points[0][0], lon: points[0][1] } : { lat: 16.05, lon: 108.2 }, 13);
    if (points.length > 1) setLine(map, 'day', points, { 'line-color': '#0f766e', 'line-width': 3, 'line-opacity': 0.6, 'line-dasharray': [2, 2] });
    stops.forEach((item, index) => {
      const el = document.createElement('span');
      el.title = item.ten;
      el.textContent = String(index + 1);
      el.style.cssText = `display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:9999px;background:${item.loai === 'an' ? '#e11d48' : '#0f766e'};color:#fff;font:600 13px system-ui;border:2px solid #fff;box-sizing:border-box;box-shadow:0 1px 4px rgba(0,0,0,.35)`;
      new maplibregl.Marker({ element: el }).setLngLat([points[index][1], points[index][0]]).addTo(map);
    });
    fitTo(map, points, 50, 15);
    return () => { map.remove(); };
  }, [day]);

  return createPortal(
    <div role="dialog" aria-label={t('Bản đồ ngày {n}', { n: day.so })} className="fixed inset-0 z-[1300] flex flex-col bg-white" onKeyDown={e => { if (e.key === 'Escape') onClose(); }}>
      <header className="flex items-center gap-2 bg-teal-700 px-4 py-2 text-white">
        <h2 className="min-w-0 flex-1 truncate text-sm font-bold">{t('{city}, ngày {n}', { city, n: day.so })}</h2>
        <button type="button" onClick={onClose} aria-label={t('Đóng bản đồ')} autoFocus className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-teal-800"><X size={22} aria-hidden="true" /></button>
      </header>
      <div ref={box} className="relative z-0 flex-1" />
      <ol className="max-h-40 space-y-1 overflow-y-auto border-t border-slate-200 p-3 text-xs text-slate-800">
        {stops.map((item, index) => (
          <li key={index}><strong>{index + 1}.</strong> {item.gio} {item.ten}{item.km != null ? ` · ${item.xe ? `${t(item.xe)} ` : ''}${item.km.toLocaleString('vi-VN')} km, ${t('{n} phút', { n: item.phut ?? 0 })}` : ''}</li>
        ))}
      </ol>
    </div>,
    document.body,
  );
}
