import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { StayBadge, TravelLegRow, timeLabel, travelLeg } from '../itinerary/ActivityTiming';
import { Bed, Calendar, Clock, Compass, Map as MapIcon, MapPin, Navigation, Sparkles, Utensils, Wallet } from 'lucide-react';
import type { AgentResult, TripCost } from '../../types/agent';
import { DAY_COLORS, hasValidCoords, hotelOf, itineraryStops } from '../maps/itineraryStops';
import { START_COLOR, stopNumbers } from '../maps/DayRouteMap';
import { DayGoogleMapsLinks } from '../maps/DayGoogleMapsLinks';
import { distanceText, straightMeters } from '../../utils/roads';
import type { ItineraryMapView } from './ItineraryMapPanel';


const money = (value: number) =>
  Number.isFinite(value) ? `${new Intl.NumberFormat('vi-VN').format(value)} ₫` : 'Chưa có dự toán';
const text = (value: unknown) => (typeof value === 'string' ? value : '');
const fmtVi = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split('-').reverse().join('/') : iso);

const COST_COLORS: Record<string, string> = { intercity: '#ea580c', lodging: '#0369a1', food: '#ca8a04', tickets: '#15803d', local: '#7c3aed', reserve: '#94a3b8' };

/** Chi phí trọn chuyến: thanh tỷ lệ rồi từng khoản, kèm cách đi khác để so. */
function TripCostSection({ cost }: { cost: TripCost }) {
  return (
    <section aria-label="Chi phí trọn chuyến" className="border-t border-slate-100 px-4 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h4 className="inline-flex items-center gap-1.5 text-sm font-extrabold text-slate-900"><Wallet className="h-4 w-4 text-orange-500" /> Chi phí trọn chuyến</h4>
        <p className="text-lg font-extrabold text-slate-900 tabular-nums">{money(cost.total)}</p>
      </div>
      <p className="mt-0.5 text-xs text-slate-600">Cả nhóm, khoảng {money(cost.perPerson)}/người. Thực tế thường từ {money(cost.low)} đến {money(cost.high)}.</p>
      {cost.budget !== null && (
        <p className={`mt-2 rounded-lg px-3 py-1.5 text-xs font-semibold ${cost.overBudget ? 'bg-red-50 text-red-800' : 'bg-emerald-50 text-emerald-800'}`}>
          {cost.overBudget ? `Vượt ngân sách ${money(cost.budget)} khoảng ${money(cost.overBudget)}` : `Vừa ngân sách ${money(cost.budget)}, còn dư khoảng ${money(cost.budget - cost.total)}`}
        </p>
      )}
      <div className="mt-3 flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
        {cost.lines.filter((l) => l.vnd > 0).map((l) => <span key={l.key} style={{ flexGrow: l.vnd, background: COST_COLORS[l.key] || '#94a3b8' }} />)}
      </div>
      <ul className="mt-3 space-y-2">
        {cost.lines.map((l) => (
          <li key={l.key} className="flex items-start justify-between gap-3 text-sm">
            <span className="flex min-w-0 items-start gap-2">
              <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: COST_COLORS[l.key] || '#94a3b8' }} />
              <span className="min-w-0"><span className="font-semibold text-slate-800">{l.label}</span><span className="block text-xs text-slate-500">{l.note}</span></span>
            </span>
            <span className="shrink-0 font-semibold text-slate-900 tabular-nums">{money(l.vnd)}</span>
          </li>
        ))}
      </ul>
      {cost.alternatives.length > 1 && (
        <div className="mt-3 border-t border-slate-100 pt-3">
          <p className="text-xs font-bold text-slate-700">So cách đi và về (cả nhóm)</p>
          <ul className="mt-1.5 grid gap-x-4 gap-y-1 text-xs text-slate-600 sm:grid-cols-2">
            {cost.alternatives.map((a) => (
              <li key={a.label} className={`flex justify-between gap-2 ${a.chosen ? 'font-bold text-slate-900' : ''}`}>
                <span>{a.label}{a.chosen ? ' (đang tính)' : ''}, {Math.round(a.hours)} giờ/lượt</span><span className="shrink-0 whitespace-nowrap tabular-nums">{money(a.vnd)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="mt-3 text-xs text-slate-500">{cost.assumptions.join(' ')}</p>
    </section>
  );
}

export function AgentResultCard({ result, mapView, onShowMap }: { result: AgentResult; customer?: boolean; mapView?: ItineraryMapView; onShowMap?: (view: ItineraryMapView) => void }) {
  const [activeDay, setActiveDay] = useState<number>(0); // 0 = all days, 1..N = single day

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
  const mapOpen = mapView?.result === result;
  const canMap = !!onShowMap && p.days.some((day) => day.activities.some(hasValidCoords));
  const showMap = (day: number | 'all', stop?: string) => onShowMap?.({ result, day, stop });
  // "Đi ngay": mở thẳng chỉ đường tới điểm đó, đi từ điểm liền trước trong lịch (đổi sang GPS được).
  const goTo = (day: number, stop: string) => onShowMap?.({ result, day, stop, go: stop });
  const profile = p.transportation === 'motorbike' ? 'motorbike' as const : 'car' as const;
  // Chọn ngày thì bản đồ đi theo; trên điện thoại bản đồ phủ màn hình nên chỉ mở khi khách bấm nút.
  const pickDay = (day: number) => {
    setActiveDay(day);
    if (canMap && (mapOpen || window.matchMedia('(min-width: 1024px)').matches)) showMap(day === 0 ? 'all' : p.days[day - 1].dayNumber);
  };
  const activities = p.days.flatMap((day) => day.activities);
  const lodging = p.days.reduce((sum, day) => sum + (day.lodgingEstimatedCostVND || 0), 0);
  const food = activities.filter((a) => a.category === 'food').reduce((sum, a) => sum + (a.estimatedCostVND || 0), 0);
  const sightseeing = activities.filter((a) => a.category === 'sightseeing').reduce((sum, a) => sum + (a.estimatedCostVND || 0), 0);

  const visibleDays = activeDay === 0 ? p.days : p.days.filter((_, idx) => idx + 1 === activeDay);

  return (
    <section aria-label="Lịch trình đề xuất" className="mt-3 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      {/* Clean Orange-Tint Header Banner */}
      <header className="border-b border-orange-100 bg-gradient-to-r from-orange-50 via-amber-50/50 to-white px-4 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
            <Sparkles className="h-3 w-3" /> Lịch trình gợi ý
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-orange-200 bg-white px-2.5 py-0.5 text-xs font-semibold text-slate-700">
            <Calendar className="h-3.5 w-3.5 text-orange-500" />
            {fmtVi(p.startDate)} – {fmtVi(p.endDate)}
          </span>
        </div>
        <h3 className="mt-2 text-base font-extrabold text-slate-900">{p.title}</h3>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1 font-medium">
            <MapPin className="h-3.5 w-3.5 text-orange-500" /> {p.destinationCity}
          </span>
          <span>· {p.days.length} ngày {Math.max(0, p.days.length - 1)} đêm</span>
          {p.hotelSuggestion && (
            <span className="inline-flex items-center gap-1">
              · <Bed className="h-3.5 w-3.5 text-sky-600" />
              <Link to={`/places/${encodeURIComponent(p.hotelSuggestion.id)}`} className="font-semibold text-sky-700 hover:underline">
                {p.hotelSuggestion.name}
              </Link>
            </span>
          )}
        </div>
        {canMap && (
          <button type="button" aria-pressed={mapOpen} onClick={() => showMap(activeDay === 0 ? (p.days.length > 1 ? 'all' : p.days[0].dayNumber) : p.days[activeDay - 1].dayNumber)}
            className="mt-3 inline-flex items-center gap-2 rounded-xl bg-orange-600 px-4 py-2 text-sm font-bold text-white shadow-sm transition-colors hover:bg-orange-700">
            <MapIcon className="h-4 w-4" /> {mapOpen ? 'Đang xem trên bản đồ' : 'Xem trên bản đồ'}
          </button>
        )}
      </header>

      {/* Interactive Day Selector Pills */}
      {p.days.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 bg-slate-50/80 px-4 py-2.5">
          <button
            type="button"
            onClick={() => pickDay(0)}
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
              onClick={() => pickDay(idx + 1)}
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
          // Cùng số thứ tự với ghim trên bản đồ; ★ là điểm xuất phát (nơi lưu trú).
          const stops = itineraryStops(day, hotelOf(p as any)), numbers = stopNumbers(stops), dayColor = DAY_COLORS[(day.dayNumber - 1) % DAY_COLORS.length];
          const startStop = stops.find((s) => s.kind === 'hotel');
          const legKm = (id: string) => { const i = stops.findIndex((s) => s.id === id); return i > 0 ? { m: straightMeters(stops[i - 1], stops[i]), fromStart: stops[i - 1].kind === 'hotel' } : null; };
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
                {day.themeTitle && (
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                    {day.themeTitle}
                  </span>
                )}
              </div>

              {startStop && (
                <p className="mb-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
                  <span className="text-base leading-none" style={{ color: START_COLOR }} aria-hidden="true">★</span>
                  <span>Xuất phát từ <b>{startStop.title}</b>, đi lần lượt theo số 1 → 2 → 3… rồi về lại nơi lưu trú.</span>
                </p>
              )}
              {stops.length > 1 && (
                <div className="mb-3 flex flex-wrap items-center gap-1.5">
                  {canMap && stops[1] && (
                    <button type="button" onClick={() => goTo(day.dayNumber, stops[1].id)}
                      className="inline-flex items-center gap-1 rounded-full bg-blue-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-blue-700">
                      <Navigation className="h-3.5 w-3.5" /> Bắt đầu đi ngày {dayNum}
                    </button>
                  )}
                  <DayGoogleMapsLinks stops={stops} profile={profile} />
                </div>
              )}
              <ol className="relative ml-3 space-y-3 border-l-2 border-orange-100 pl-4">
                {day.activities.map((a, index) => {
                  const isFood = a.category === 'food' || /ăn sáng|ăn trưa|ăn tối|nhà hàng|quán/i.test(a.title || '');
                  const isRest = /nghỉ ngơi|dự phòng|nhận phòng|trả phòng/i.test(a.title || '');
                  const timeText = timeLabel(a);
                  // Chặng đi tới điểm này: rời điểm trước lúc nào, đi bao lâu (đã tính đèn đỏ, xe đông theo giờ), tới nơi lúc nào.
                  const move = travelLeg(day.activities, index);

                  return (
                    <li key={a.id || index} className="relative">
                      {move && <TravelLegRow leg={move} className="-ml-1 mb-2" />}
                      <span
                        className={`absolute -left-[25px] top-1 flex h-4 w-4 items-center justify-center rounded-full ring-4 ring-white ${
                          isFood ? 'bg-amber-400' : isRest ? 'bg-slate-300' : 'bg-orange-500'
                        }`}
                      />
                      <div className={`rounded-xl border px-3.5 py-2.5 transition-colors ${mapOpen && mapView?.stop === a.id ? 'border-orange-400 bg-orange-50' : 'border-slate-100 bg-slate-50/60 hover:border-orange-200 hover:bg-white'}`}>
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
                          {timeText && (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500">
                              <Clock className="h-3 w-3" /> {timeText}
                            </span>
                          )}
                          <StayBadge activity={a} food={isFood} />
                          {!move && (() => { const leg = legKm(a.id); return leg && leg.m > 30 ? <span className="text-[11px] text-slate-500">· cách {leg.fromStart ? '★ nơi lưu trú' : 'điểm trước'} ~{distanceText(leg.m)}</span> : null; })()}
                          {canMap && hasValidCoords(a) && stops.some((s) => s.id === a.id) && (
                            <button type="button" onClick={() => goTo(day.dayNumber, a.id)} aria-label={`Chỉ đường tới ${a.title}`}
                              className="ml-auto inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-1 text-xs font-bold text-blue-700 transition-colors hover:bg-blue-100">
                              <Navigation className="h-3.5 w-3.5" /> Đi ngay
                            </button>
                          )}
                          {canMap && hasValidCoords(a) && (
                            <button type="button" onClick={() => showMap(day.dayNumber, a.id)} aria-label={`Xem ${a.title} trên bản đồ`}
                              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-orange-700 transition-colors hover:bg-orange-100">
                              <MapPin className="h-3.5 w-3.5" /> Vị trí
                            </button>
                          )}
                        </div>
                        <p className="mt-1 text-sm font-bold text-slate-900">
                          {numbers.get(a.id) !== undefined && stops.find((s) => s.id === a.id)?.kind !== 'hotel' && (
                            <span className="mr-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 align-[1px] text-[11px] font-extrabold text-white" style={{ background: dayColor }} title="Số trên bản đồ">{numbers.get(a.id)}</span>
                          )}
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

      {result.tripCost && <TripCostSection cost={result.tripCost} />}
      {/* Collapsible Optional Cost Summary (clean & unobtrusive) */}
      {!result.tripCost && <div className="border-t border-slate-100 bg-slate-50/80 px-4 py-2.5">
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
      </div>}
    </section>
  );
}
