import React, { useEffect, useRef, useState } from 'react';
import { MapPin, X } from 'lucide-react';
import type { AgentResult } from '../../types/agent';
import { TripRouteMap } from '../maps/TripRouteMap';
import { DAY_COLORS, hasValidCoords } from '../maps/itineraryStops';

export type ItineraryResult = Extract<AgentResult, { type: 'itinerary' }>;
/** `go`: mở thẳng màn chỉ đường tới điểm này (nút "Đi ngay"), đi từ điểm liền trước trong lịch. */
export interface ItineraryMapView { result: ItineraryResult; day: number | 'all'; stop?: string; go?: string }

interface Props { view: ItineraryMapView; onChange: (view: ItineraryMapView) => void; onClose: () => void }

/** Bản đồ xem thử lịch trình ngay cạnh khung chat; trên điện thoại thì phủ toàn màn hình. */
export const ItineraryMapPanel: React.FC<Props> = ({ view, onChange, onClose }) => {
  const plan = view.result.itinerary, box = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  useEffect(() => {
    if (!box.current) return undefined;
    const watcher = new ResizeObserver(([entry]) => setHeight(Math.floor(entry.contentRect.height)));
    watcher.observe(box.current);
    return () => watcher.disconnect();
  }, []);
  useEffect(() => {
    const close = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [onClose]);
  const days: (number | 'all')[] = plan.days.length > 1 ? ['all', ...plan.days.map((d) => d.dayNumber)] : plan.days.map((d) => d.dayNumber);
  const shown = plan.days.filter((d) => view.day === 'all' || d.dayNumber === view.day);
  const hidden = shown.flatMap((d) => d.activities).filter((a) => a.placeId && !hasValidCoords(a)).length;
  return (
    <aside aria-label="Bản đồ lịch trình" className="fixed inset-0 z-[1200] flex flex-col overflow-hidden bg-white lg:sticky lg:inset-auto lg:top-24 lg:z-10 lg:h-[calc(100dvh-12rem)] lg:rounded-2xl lg:border lg:border-slate-200 lg:shadow-sm">
      <header className="flex items-start justify-between gap-3 border-b border-slate-100 px-4 pb-2.5 pt-3.5">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-extrabold text-slate-900">{plan.title}</h2>
          <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Chọn ngày trên bản đồ">
            {days.map((day) => {
              const on = day === view.day || (days.length === 1);
              return (
                <button key={day} type="button" aria-pressed={on} onClick={() => onChange({ result: view.result, day })}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold transition-colors ${on ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-orange-300'}`}>
                  {day !== 'all' && <span className="h-2 w-2 rounded-full" style={{ background: DAY_COLORS[(day - 1) % DAY_COLORS.length] }} />}
                  {day === 'all' ? 'Cả chuyến' : `Ngày ${day}`}
                </button>
              );
            })}
          </div>
        </div>
        <button type="button" onClick={onClose} aria-label="Đóng bản đồ" className="shrink-0 rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"><X className="h-5 w-5" /></button>
      </header>
      <div ref={box} className="min-h-0 flex-1">
        {height > 0 && <TripRouteMap days={plan.days} activeDay={view.day} transportation={plan.transportation} hotelSuggestion={plan.hotelSuggestion as any}
          selectedStopId={view.stop} onSelectStop={(stop) => onChange({ ...view, stop, go: undefined })}
          directionsTo={view.go} onDirectionsClosed={() => onChange({ ...view, go: undefined })} onPickDay={(day) => onChange({ result: view.result, day })} height={height} />}
      </div>
      <p className="flex items-start gap-1.5 border-t border-slate-100 px-4 py-2 text-xs text-slate-600">
        <MapPin className="mt-px h-3.5 w-3.5 shrink-0 text-orange-500" />
        {view.day === 'all' && plan.days.length > 1 ? 'Chọn một ngày để xem đường đi từng chặng.' : 'Bấm vào một điểm rồi chọn chỉ đường để xem cách đi tới đó.'}
        {hidden > 0 && ` ${hidden} nơi chưa có vị trí chính xác nên không hiện.`}
      </p>
    </aside>
  );
};
