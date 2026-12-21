/** Bản đồ một ngày của lịch trình: giao diện split-view hiện đại, tương tác 2 chiều giữa timeline và bản đồ vector. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import {
  BedDouble,
  Check,
  Clock,
  Compass,
  ExternalLink,
  MapPin,
  Maximize2,
  Navigation,
  Save,
  Utensils,
  Wallet,
  X,
} from 'lucide-react';
import { addPin, createMap, fitTo, type Map as MapLibreMap, type Marker as MapLibreMarker } from '../maps/baseMap';
import { drawRoutes } from '../itinerary/drawRoutes';
import type { TripDay, TripItem } from './TripCard';
import { useT } from './i18n';

const escapeHtml = (value: string) =>
  String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const money = (v: number) => `${Math.round(v).toLocaleString('vi-VN')} ₫`;

function kindMeta(loai: TripItem['loai']) {
  if (loai === 'an') {
    return { label: 'Ăn uống', color: '#e11d48', softBg: '#fff1f2', softText: '#be123c', border: '#fecdd3', Icon: Utensils };
  }
  if (loai === 'nghi') {
    return { label: 'Lưu trú', color: '#083b63', softBg: '#eff6ff', softText: '#083b63', border: '#bfdbfe', Icon: BedDouble };
  }
  return { label: 'Tham quan', color: '#f25c05', softBg: '#fff7ed', softText: '#c2410c', border: '#fed7aa', Icon: Compass };
}

export default function TripMap({
  day,
  city,
  onClose,
  onSave,
  saving,
  savedTripId,
  onNavigate,
}: {
  day: TripDay;
  city: string;
  onClose(): void;
  onSave?: () => void;
  saving?: boolean;
  savedTripId?: string;
  onNavigate?: () => void;
}) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<MapLibreMarker[]>([]);
  const pinElsRef = useRef<HTMLDivElement[]>([]);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  const stops = useMemo(() => day.muc.filter((i) => i.lat != null && i.lon != null), [day]);
  const points = useMemo(() => stops.map((i) => [i.lat!, i.lon!] as [number, number]), [stops]);

  const stats = useMemo(() => {
    const eatCount = stops.filter((s) => s.loai === 'an').length;
    const playCount = stops.filter((s) => s.loai === 'choi').length;
    const totalKm = stops.reduce((sum, s) => sum + (typeof s.km === 'number' && Number.isFinite(s.km) ? s.km : 0), 0);
    const totalCost = stops.reduce((sum, s) => sum + (typeof s.tien === 'number' && s.tien > 0 ? s.tien : 0), 0);
    return { eatCount, playCount, totalKm: Number(totalKm.toFixed(1)), totalCost };
  }, [stops]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (!box.current) return;
    const map = createMap(
      box.current,
      points.length ? { lat: points[0][0], lon: points[0][1] } : { lat: 16.05, lon: 108.2 },
      13
    );
    mapRef.current = map;

    let stopRoutes: (() => void) | undefined;
    if (points.length > 1) {
      stopRoutes = drawRoutes(map, [{ id: 'day-real-road', color: '#083b63', coords: points, width: 4 }]);
    }

    markersRef.current = [];
    pinElsRef.current = [];

    stops.forEach((item, index) => {
      const meta = kindMeta(item.loai);
      const pinEl = document.createElement('div');
      pinEl.title = item.ten;
      pinEl.textContent = String(index + 1);
      pinEl.style.cssText = [
        'display:flex',
        'align-items:center',
        'justify-content:center',
        'width:32px',
        'height:32px',
        'border-radius:9999px',
        `background:${meta.color}`,
        'color:#fff',
        'font:800 13px system-ui,-apple-system,sans-serif',
        'border:2.5px solid #fff',
        'box-sizing:border-box',
        'box-shadow:0 4px 12px rgba(15,23,42,.32)',
        'cursor:pointer',
        'transition:transform .18s ease, box-shadow .18s ease',
      ].join(';');

      const gmapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${item.lat},${item.lon}`)}`;
      const popupEl = document.createElement('div');
      popupEl.innerHTML = `
        <div style="min-width:210px;max-width:250px;font-family:system-ui,-apple-system,sans-serif;padding:2px;">
          <div style="display:flex;align-items:center;gap:6px;margin-bottom:6px;">
            <span style="display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:999px;background:${meta.color};color:#fff;font-size:11px;font-weight:800;">${index + 1}</span>
            <span style="font-size:11px;font-weight:700;padding:2px 8px;border-radius:999px;background:${meta.softBg};color:${meta.softText};">${escapeHtml(meta.label)}</span>
            ${item.gio ? `<span style="font-size:11px;font-weight:600;color:#64748b;margin-left:auto;">${escapeHtml(item.gio)}</span>` : ''}
          </div>
          <div style="font-size:13.5px;font-weight:700;color:#0f172a;line-height:1.35;margin-bottom:4px;">${escapeHtml(item.ten)}</div>
          ${item.mon ? `<div style="font-size:12px;color:#475569;margin-bottom:4px;">Món gợi ý: <strong>${escapeHtml(item.mon)}</strong></div>` : ''}
          ${item.ghi_chu ? `<div style="font-size:11.5px;color:#64748b;line-height:1.4;margin-bottom:6px;">${escapeHtml(item.ghi_chu)}</div>` : ''}
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding-top:6px;border-top:1px solid #e2e8f0;font-size:11.5px;">
            <span style="font-weight:700;color:#083b63;">${item.tien > 0 ? escapeHtml(money(item.tien)) : 'Miễn phí / Tùy chọn'}</span>
            <a href="${gmapsUrl}" target="_blank" rel="noreferrer" style="color:#ea580c;font-weight:700;text-decoration:none;">Chỉ đường ↗</a>
          </div>
        </div>
      `;

      const marker = addPin(map, points[index][0], points[index][1], pinEl, {
        popup: popupEl,
        onClick: () => setSelectedIdx(index),
      });
      markersRef.current.push(marker);
      pinElsRef.current.push(pinEl);
    });

    if (points.length === 1) {
      map.jumpTo({ center: [points[0][1], points[0][0]], zoom: 14 });
    } else if (points.length > 1) {
      fitTo(map, points, 64, 15);
    }

    return () => {
      stopRoutes?.();
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      pinElsRef.current = [];
      map.remove();
      mapRef.current = null;
    };
  }, [day, points, stops]);

  // Highlight selected marker visually
  useEffect(() => {
    pinElsRef.current.forEach((el, idx) => {
      const active = selectedIdx === idx;
      el.style.transform = active ? 'scale(1.24)' : 'scale(1)';
      el.style.boxShadow = active
        ? '0 0 0 4px rgba(242,92,5,0.32), 0 6px 16px rgba(15,23,42,0.4)'
        : '0 4px 12px rgba(15,23,42,.32)';
      el.style.zIndex = active ? '20' : '1';
    });
  }, [selectedIdx]);

  const focusStop = (index: number) => {
    setSelectedIdx(index);
    const map = mapRef.current;
    const pt = points[index];
    if (!map || !pt) return;
    map.flyTo({ center: [pt[1], pt[0]], zoom: Math.max(map.getZoom(), 14), duration: 650 });
    markersRef.current.forEach((m, i) => {
      const open = m.getPopup()?.isOpen();
      if (i === index && !open) m.togglePopup();
      if (i !== index && open) m.togglePopup();
    });
  };

  const resetOverview = () => {
    setSelectedIdx(null);
    const map = mapRef.current;
    if (!map || !points.length) return;
    markersRef.current.forEach((m) => {
      if (m.getPopup()?.isOpen()) m.togglePopup();
    });
    fitTo(map, points, 64, 15);
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('Bản đồ ngày {n}', { n: day.so })}
      className="fixed inset-0 z-[1300] flex flex-col bg-slate-950/55 p-0 backdrop-blur-[2px] sm:p-4 lg:p-6"
    >
      <div className="flex h-full w-full flex-col overflow-hidden bg-white shadow-2xl sm:rounded-2xl sm:border sm:border-slate-200/80">
        {/* Header hiện đại đồng bộ tông màu thương hiệu HuGoTravel Navy + Orange */}
        <header className="flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-[#083B63] via-[#0B4978] to-[#0C4D7D] px-4 py-3 text-white shadow-sm sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F25C05] text-white shadow-sm">
              <MapPin size={20} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-base font-bold tracking-tight sm:text-lg">
                {t('{city}, ngày {n}', { city, n: day.so })}
              </h2>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-sky-100/90">
                {day.ngay && <span>{day.ngay}</span>}
                <span>·</span>
                <span>{stops.length} điểm dừng</span>
                {stats.totalKm > 0 && (
                  <>
                    <span>·</span>
                    <span>~{stats.totalKm.toLocaleString('vi-VN')} km</span>
                  </>
                )}
                {stats.totalCost > 0 && (
                  <>
                    <span>·</span>
                    <span>Dự kiến {money(stats.totalCost)}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {savedTripId ? (
              <Link
                to={`/my-trips/${savedTripId}`}
                onClick={() => { onClose(); onNavigate?.(); }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#F25C05] px-3 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#D94E04]"
              >
                <Check size={14} aria-hidden="true" />
                <span>Mở Chuyến đi của tôi</span>
              </Link>
            ) : onSave ? (
              <button
                type="button"
                disabled={saving}
                onClick={onSave}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#F25C05] px-3 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#D94E04] disabled:opacity-60"
              >
                <Save size={14} aria-hidden="true" />
                <span>{saving ? 'Đang lưu...' : 'Lưu vào Chuyến đi của tôi'}</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={resetOverview}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-2 text-xs font-semibold text-white ring-1 ring-white/25 transition hover:bg-white/25"
            >
              <Maximize2 size={14} aria-hidden="true" />
              <span className="hidden sm:inline">Xem toàn tuyến</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('Đóng bản đồ')}
              autoFocus
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/15 text-white ring-1 ring-white/25 transition hover:bg-white/25"
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Nội dung chính: Split-view (Desktop: trái danh sách, phải bản đồ | Mobile: trên bản đồ, dưới danh sách) */}
        <div className="flex min-h-0 flex-1 flex-col-reverse lg:flex-row">
          {/* Cột danh sách lịch trình tương tác */}
          <aside className="flex max-h-[42vh] w-full flex-col border-t border-slate-200 bg-slate-50/80 lg:max-h-none lg:w-[400px] lg:shrink-0 lg:border-r lg:border-t-0 xl:w-[430px]">
            <div className="flex items-center justify-between border-b border-slate-200/80 bg-white px-4 py-2.5">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Lộ trình trong ngày ({stops.length} điểm)
              </span>
              <div className="flex items-center gap-2 text-[11px] font-semibold">
                <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-2 py-0.5 text-orange-700">
                  <i className="h-2 w-2 rounded-full bg-[#F25C05]" />
                  {stats.playCount} chơi
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-rose-700">
                  <i className="h-2 w-2 rounded-full bg-rose-600" />
                  {stats.eatCount} ăn
                </span>
              </div>
            </div>

            <ol className="flex-1 space-y-2 overflow-y-auto p-3 sm:p-4">
              {stops.map((item, index) => {
                const meta = kindMeta(item.loai);
                const Icon = meta.Icon;
                const active = selectedIdx === index;
                const gmapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${item.lat},${item.lon}`)}`;

                return (
                  <li key={index} className="relative">
                    {/* Chỉ báo di chuyển giữa các điểm */}
                    {index > 0 && (item.km != null || item.phut != null) && (
                      <div className="mb-2 ml-4 flex items-center gap-1.5 border-l-2 border-dashed border-slate-300 pl-4 text-[11px] font-medium text-slate-500">
                        <Navigation size={11} className="text-[#F25C05]" aria-hidden="true" />
                        <span>
                          {item.xe ? `${t(item.xe)} · ` : ''}
                          {item.km != null ? `${item.km.toLocaleString('vi-VN')} km` : ''}
                          {item.km != null && item.phut != null ? ' · ' : ''}
                          {item.phut != null ? t('{n} phút', { n: item.phut }) : ''}
                        </span>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => focusStop(index)}
                      className={`group flex w-full items-start gap-3 rounded-xl border p-3 text-left transition ${
                        active
                          ? 'border-[#F25C05] bg-white shadow-md ring-2 ring-[#F25C05]/20'
                          : 'border-slate-200/90 bg-white hover:border-orange-300 hover:shadow-sm'
                      }`}
                    >
                      <span
                        className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-extrabold text-white shadow-sm transition group-hover:scale-105"
                        style={{ backgroundColor: meta.color }}
                      >
                        {index + 1}
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="mb-1 flex flex-wrap items-center gap-1.5">
                          {item.gio && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-bold text-slate-700">
                              <Clock size={11} aria-hidden="true" />
                              {item.gio}
                            </span>
                          )}
                          <span
                            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold"
                            style={{ backgroundColor: meta.softBg, color: meta.softText }}
                          >
                            <Icon size={11} aria-hidden="true" />
                            {meta.label}
                          </span>
                          {item.tien > 0 && (
                            <span className="ml-auto inline-flex items-center gap-1 text-[11px] font-bold text-[#083B63]">
                              <Wallet size={11} aria-hidden="true" />
                              {money(item.tien)}
                            </span>
                          )}
                        </div>

                        <p className="text-[13.5px] font-bold leading-snug text-slate-900 group-hover:text-[#083B63]">
                          {item.ten}
                        </p>

                        {(item.mon || item.ghi_chu) && (
                          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500">
                            {item.mon ? `Gợi ý: ${item.mon}` : item.ghi_chu}
                          </p>
                        )}

                        {active && (
                          <div className="mt-2 flex items-center justify-end">
                            <a
                              href={gmapsUrl}
                              target="_blank"
                              rel="noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#EA580C] hover:underline"
                            >
                              Mở chỉ đường Google Maps <ExternalLink size={11} aria-hidden="true" />
                            </a>
                          </div>
                        )}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ol>
          </aside>

          {/* Khung bản đồ vector toàn màn hình bên phải */}
          <div className="relative min-h-[260px] flex-1 bg-slate-100">
            <div ref={box} className="h-full w-full" />

            {/* Chú thích nổi dạng glassmorphism đồng bộ HuGoTravel */}
            <div className="pointer-events-none absolute bottom-3 left-3 z-10 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200/80 bg-white/95 px-3 py-1.5 text-[11.5px] font-semibold text-slate-700 shadow-md backdrop-blur-md">
              <span className="inline-flex items-center gap-1.5">
                <i className="h-2.5 w-2.5 rounded-full bg-[#F25C05]" /> Tham quan
              </span>
              <span className="inline-flex items-center gap-1.5">
                <i className="h-2.5 w-2.5 rounded-full bg-[#e11d48]" /> Ăn uống
              </span>
              <span className="inline-flex items-center gap-1.5">
                <i className="h-2.5 w-2.5 rounded-full bg-[#083B63]" /> Lưu trú
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block w-4 border-t-2 border-[#083B63]" /> Đường thực tế
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
