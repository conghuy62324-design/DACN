import React, { Suspense, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bed, Calendar, Clock, Compass, Map as MapIcon, MapPin, Sparkles, Utensils, Wallet } from 'lucide-react';
import type { AgentResult } from '../../types/agent';
import type { TripDay } from '../hugo-local-ai/TripCard';

const TripMap = React.lazy(() => import('../hugo-local-ai/TripMap'));

const money = (value: number) =>
  Number.isFinite(value) ? `${new Intl.NumberFormat('vi-VN').format(value)} ₫` : 'Chưa có dự toán';
const text = (value: unknown) => (typeof value === 'string' ? value : '');
const fmtVi = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split('-').reverse().join('/') : iso);

export function AgentResultCard({ result }: { result: AgentResult; customer?: boolean }) {
  const [activeDay, setActiveDay] = useState<number>(0); // 0 = all days, 1..N = single day
  const [mapDay, setMapDay] = useState<TripDay | null>(null);

  if (result.type === 'places') {
    return (
      <section aria-label="Kết quả địa điểm" className="mt-3 space-y-3">
        {!result.places.length && <p className="text-sm text-slate-500">Chưa tìm thấy địa điểm phù hợp.</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          {result.places.map((p) => (
            <article key={p.id} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs hover:border-orange-300 transition-colors">
              <Link className="font-bold text-slate-900 hover:text-orange-600 transition-colors" to={`/places/${encodeURIComponent(p.id)}`}>
                {p.name}
              </Link>
              <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                <MapPin className="h-3.5 w-3.5 text-orange-500 shrink-0" />
                {text(p.city)}
                {p.province && p.province !== p.city ? ` · ${text(p.province)}` : ''}
              </p>
              <div className="mt-3">
                <Link className="text-xs font-semibold text-orange-600 hover:text-orange-700 underline" to={`/places/${encodeURIComponent(p.id)}`}>
                  Xem trang dịch vụ
                </Link>
              </div>
            </article>
          ))}
        </div>
      </section>
    );
  }

  const { itinerary: p, cost } = result;
  const activities = p.days.flatMap((day) => day.activities);
  const lodging = p.days.reduce((sum, day) => sum + (day.lodgingEstimatedCostVND || 0), 0);
  const food = activities.filter((a) => a.category === 'food').reduce((sum, a) => sum + (a.estimatedCostVND || 0), 0);
  const sightseeing = activities.filter((a) => a.category === 'sightseeing').reduce((sum, a) => sum + (a.estimatedCostVND || 0), 0);

  const visibleDays = activeDay === 0 ? p.days : p.days.filter((_, idx) => idx + 1 === activeDay);

  return (
    <section aria-label="Lịch trình đề xuất" className="mt-3 overflow-hidden rounded-2xl border border-[#083B63]/15 bg-white shadow-sm">
      {/* HuGo Navy + Orange Header Banner */}
      <header className="border-b border-[#083B63]/10 bg-gradient-to-r from-[#083B63] via-[#0B4978] to-[#0C4D7D] px-4 py-3.5 text-white">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F25C05] px-2.5 py-0.5 text-[11px] font-bold text-white shadow-xs">
            <Sparkles className="h-3 w-3" /> Lịch trình HuGo AI
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-white/25 bg-white/10 px-2.5 py-0.5 text-xs font-semibold text-white">
            <Calendar className="h-3.5 w-3.5 text-orange-300" />
            {fmtVi(p.startDate)} – {fmtVi(p.endDate)}
          </span>
        </div>
        <h3 className="mt-2 text-base font-extrabold text-white">{p.title}</h3>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-sky-100/90">
          <span className="inline-flex items-center gap-1 font-medium text-white">
            <MapPin className="h-3.5 w-3.5 text-orange-400" /> {p.destinationCity}
          </span>
          <span>· {p.days.length} ngày {Math.max(0, p.days.length - 1)} đêm</span>
          {p.hotelSuggestion && (
            <span className="inline-flex items-center gap-1">
              · <Bed className="h-3.5 w-3.5 text-orange-300" />
              <Link to={`/places/${encodeURIComponent(p.hotelSuggestion.id)}`} className="font-semibold text-white underline decoration-orange-300 hover:text-orange-200">
                {p.hotelSuggestion.name}
              </Link>
            </span>
          )}
        </div>
      </header>

      {/* Interactive Day Selector Pills */}
      {p.days.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 bg-slate-50/80 px-4 py-2.5">
          <button
            type="button"
            onClick={() => setActiveDay(0)}
            className={`rounded-full px-3 py-1 text-xs font-bold transition-colors ${
              activeDay === 0 ? 'bg-slate-900 text-white shadow-xs' : 'bg-white text-slate-600 border border-slate-200 hover:border-orange-300'
            }`}
          >
            Tất cả ({p.days.length} ngày)
          </button>
          {p.days.map((_, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setActiveDay(idx + 1)}
              className={`rounded-full px-3 py-1 text-xs font-bold transition-colors ${
                activeDay === idx + 1 ? 'bg-orange-600 text-white shadow-xs' : 'bg-white text-slate-600 border border-slate-200 hover:border-orange-300'
              }`}
            >
              Ngày {idx + 1}
            </button>
          ))}
        </div>
      )}

      {/* Clean Timeline Body */}
      <div className="divide-y divide-slate-100">
        {visibleDays.map((day) => {
          const dayNum = p.days.indexOf(day) + 1;
          return (
            <div key={day.date + dayNum} className="p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-orange-500 text-xs font-bold text-white">
                    {dayNum}
                  </span>
                  <h4 className="text-sm font-extrabold text-slate-900">
                    Ngày {dayNum} <span className="font-medium text-slate-500">· {fmtVi(day.date)}</span>
                  </h4>
                </div>
                <div className="flex items-center gap-2">
                  {day.activities.some((a) => a.latitude != null && a.longitude != null) && (
                    <button
                      type="button"
                      onClick={() =>
                        setMapDay({
                          ngay: day.date,
                          so: dayNum,
                          muc: day.activities.map((a) => ({
                            buoi: a.timeSlot === 'lunch' ? 'trua' : a.timeSlot === 'afternoon' ? 'chieu' : a.timeSlot === 'dinner' ? 'toi' : a.timeSlot === 'evening' ? 'dem' : 'sang',
                            loai: a.category === 'food' ? 'an' : a.category === 'hotel' ? 'nghi' : 'choi',
                            gio: a.expectedStart || null,
                            ten: a.title,
                            thoi_luong: a.durationMinutes ? `${a.durationMinutes} phút` : null,
                            tien: Math.round(a.estimatedCostVND || 0),
                            uoc: true,
                            km: typeof a.aerialDistanceToNextKm === 'number' ? Number(a.aerialDistanceToNextKm.toFixed(1)) : null,
                            phut: typeof a.estimatedTransitMinutes === 'number' ? Math.round(a.estimatedTransitMinutes) : null,
                            lat: a.latitude ?? null,
                            lon: a.longitude ?? null,
                            ghi_chu: a.recommendationReason || a.description || null,
                          })),
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#083B63]/20 bg-white px-2.5 py-1 text-xs font-semibold text-[#083B63] transition hover:border-[#F25C05] hover:bg-orange-50 hover:text-[#EA580C]"
                    >
                      <MapIcon className="h-3.5 w-3.5 text-[#F25C05]" /> Bản đồ ngày {dayNum}
                    </button>
                  )}
                  {day.themeTitle && (
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                      {day.themeTitle}
                    </span>
                  )}
                </div>
              </div>

              <ol className="relative ml-3 space-y-3 border-l-2 border-orange-100 pl-4">
                {day.activities.map((a, index) => {
                  const isFood = a.category === 'food' || /ăn sáng|ăn trưa|ăn tối|nhà hàng|quán/i.test(a.title || '');
                  const isRest = /nghỉ ngơi|dự phòng|nhận phòng|trả phòng/i.test(a.title || '');
                  const timeLabel =
                    a.expectedStart && a.expectedEnd
                      ? `${a.expectedStart} – ${a.expectedEnd}`
                      : a.timeSlot || '';

                  return (
                    <li key={a.id || index} className="relative">
                      <span
                        className={`absolute -left-[25px] top-1 flex h-4 w-4 items-center justify-center rounded-full ring-4 ring-white ${
                          isFood ? 'bg-amber-400' : isRest ? 'bg-slate-300' : 'bg-orange-500'
                        }`}
                      />
                      <div className="rounded-xl border border-slate-100 bg-slate-50/60 px-3.5 py-2.5 hover:border-orange-200 hover:bg-white transition-colors">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold ${
                              isFood
                                ? 'bg-amber-50 text-amber-700'
                                : isRest
                                  ? 'bg-slate-100 text-slate-600'
                                  : 'bg-sky-50 text-sky-700'
                            }`}
                          >
                            {isFood ? (
                              <Utensils className="h-3 w-3" />
                            ) : isRest ? (
                              <Clock className="h-3 w-3" />
                            ) : (
                              <Compass className="h-3 w-3" />
                            )}
                            {isFood ? 'Ẩm thực' : isRest ? 'Nghỉ ngơi' : 'Tham quan'}
                          </span>
                          {timeLabel && (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500">
                              <Clock className="h-3 w-3" /> {timeLabel}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-sm font-bold text-slate-900">
                          {a.placeId ? (
                            <Link to={`/places/${encodeURIComponent(a.placeId)}`} className="hover:text-orange-600 transition-colors">
                              {a.title}
                            </Link>
                          ) : (
                            a.title
                          )}
                        </p>
                        {a.description && (
                          <p className="mt-0.5 text-xs leading-relaxed text-slate-600 line-clamp-2">{a.description}</p>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>
          );
        })}
      </div>

      {/* Collapsible Optional Cost Summary (clean & unobtrusive) */}
      <div className="border-t border-slate-100 bg-slate-50/80 px-4 py-2.5">
        <details className="text-xs text-slate-600">
          <summary className="flex cursor-pointer items-center justify-between font-semibold text-slate-700 select-none">
            <span className="inline-flex items-center gap-1.5">
              <Wallet className="h-3.5 w-3.5 text-orange-500" />
              Dự toán tham khảo: <strong className="text-slate-900">{money(cost.estimated)}</strong>
            </span>
            <span className="text-[11px] font-medium text-orange-600">Xem chi tiết</span>
          </summary>
          <div className="mt-2 flex flex-wrap gap-2 pt-1">
            <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1">Lưu trú: <strong>{money(lodging)}</strong></span>
            <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1">Ăn uống: <strong>{money(food)}</strong></span>
            <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1">Tham quan: <strong>{money(sightseeing)}</strong></span>
          </div>
          <p className="mt-2 text-[11px] text-slate-500">
            Chi phí trên chỉ mang tính tham khảo từ danh mục HuGo Travel (chưa bao gồm vé máy bay/di chuyển liên tỉnh).
          </p>
        </details>
      </div>
      {mapDay && (
        <Suspense fallback={null}>
          <TripMap day={mapDay} city={p.destinationCity} onClose={() => setMapDay(null)} />
        </Suspense>
      )}
    </section>
  );
}
