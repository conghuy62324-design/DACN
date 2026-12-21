import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowLeftRight,
  ArrowRight,
  Bike,
  Car,
  Compass,
  Footprints,
  LocateFixed,
  MapPin,
  Navigation,
  Route,
  Search,
  Sparkles,
} from 'lucide-react';
import { findPlaces, type FoundPlace, type Position, type Target } from '../components/hugo-local-ai/client';
import { LangContext, initialLang } from '../components/hugo-local-ai/i18n';
import {
  POPULAR_INTERPROVINCE_ROUTES,
  VIETNAM_NAV_PROVINCES,
  findProvincePoint,
  type VietnamRegion,
} from '../constants/vietnamProvincesNav';

const MapView = React.lazy(() => import('../components/hugo-local-ai/MapView'));

type VehicleMode = 'car' | 'motorbike' | 'foot';

const QUICK_LANDMARKS: Array<Target & { subtitle: string }> = [
  { ten: 'Chợ Hàn', lat: 16.0680, lon: 108.2244, subtitle: 'Đà Nẵng' },
  { ten: 'Hồ Hoàn Kiếm', lat: 21.0285, lon: 105.8542, subtitle: 'Hà Nội' },
  { ten: 'Chợ Bến Thành', lat: 10.7725, lon: 106.6980, subtitle: 'TP. Hồ Chí Minh' },
  { ten: 'Cầu Rồng', lat: 16.0610, lon: 108.2270, subtitle: 'Đà Nẵng' },
  { ten: 'Đại Nội Huế', lat: 16.4698, lon: 107.5784, subtitle: 'Huế' },
  { ten: 'Hồ Xuân Hương', lat: 11.9404, lon: 108.4426, subtitle: 'Đà Lạt' },
  { ten: 'Tháp Bà Ponagar', lat: 12.2654, lon: 109.1954, subtitle: 'Nha Trang' },
  { ten: 'Phố cổ Hội An', lat: 15.8774, lon: 108.3263, subtitle: 'Hội An' },
];

const REGION_TABS: Array<{ id: 'all' | VietnamRegion; label: string }> = [
  { id: 'all', label: 'Tất cả (36)' },
  { id: 'bac', label: 'Miền Bắc' },
  { id: 'trung', label: 'Miền Trung & Tây Nguyên' },
  { id: 'nam', label: 'Miền Nam' },
];

export const NavigationPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const [lang] = useState(initialLang);

  // Active turn-by-turn session
  const [target, setTarget] = useState<Target | null>(null);
  const [position, setPosition] = useState<Position | null>(null);
  const [originLabel, setOriginLabel] = useState<string | undefined>(undefined);
  const [selectedMode, setSelectedMode] = useState<VehicleMode>('car');

  // Dual-field Route Planner state
  const [fromQuery, setFromQuery] = useState('');
  const [fromPoint, setFromPoint] = useState<Target | null>(null);
  const [fromSuggestions, setFromSuggestions] = useState<FoundPlace[]>([]);
  const [showFromDrop, setShowFromDrop] = useState(false);

  const [toQuery, setToQuery] = useState('');
  const [toPoint, setToPoint] = useState<Target | null>(null);
  const [toSuggestions, setToSuggestions] = useState<FoundPlace[]>([]);
  const [showToDrop, setShowToDrop] = useState(false);

  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');

  // GPS & Province filter state
  const [gpsPos, setGpsPos] = useState<Position | null>(null);
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'loading' | 'ok' | 'denied'>('idle');
  const [regionTab, setRegionTab] = useState<'all' | VietnamRegion>('all');
  const [provinceFilter, setProvinceFilter] = useState('');

  // Hỗ trợ mở trực tiếp qua query params (?fromLat=...&fromLon=...&toLat=...&toLon=...&toName=...)
  useEffect(() => {
    window.scrollTo(0, 0);
    const toLat = Number(searchParams.get('toLat'));
    const toLon = Number(searchParams.get('toLon'));
    const toName = searchParams.get('toName');
    const fromLat = Number(searchParams.get('fromLat'));
    const fromLon = Number(searchParams.get('fromLon'));
    const fromName = searchParams.get('fromName') || undefined;

    if (Number.isFinite(toLat) && Number.isFinite(toLon) && toName) {
      setTarget({ ten: toName, lat: toLat, lon: toLon });
      if (Number.isFinite(fromLat) && Number.isFinite(fromLon) && (fromLat !== 0 || fromLon !== 0)) {
        setPosition({ lat: fromLat, lon: fromLon });
        setOriginLabel(fromName);
      }
    }

    if (!navigator.geolocation) {
      setGpsStatus('denied');
      return;
    }
    setGpsStatus('loading');
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const pt = { lat: p.coords.latitude, lon: p.coords.longitude };
        setGpsPos(pt);
        setGpsStatus('ok');
      },
      () => setGpsStatus('denied'),
      { enableHighAccuracy: true, timeout: 6000 },
    );
  }, []);

  // Autocomplete Điểm xuất phát
  useEffect(() => {
    const q = fromQuery.trim();
    if (q.length < 2 || fromPoint?.ten === q) {
      setFromSuggestions([]);
      return;
    }
    const timer = window.setTimeout(() => {
      void findPlaces(q)
        .then((list) => setFromSuggestions(list.slice(0, 6)))
        .catch(() => setFromSuggestions([]));
    }, 220);
    return () => window.clearTimeout(timer);
  }, [fromQuery, fromPoint?.ten]);

  // Autocomplete Điểm đến
  useEffect(() => {
    const q = toQuery.trim();
    if (q.length < 2 || toPoint?.ten === q) {
      setToSuggestions([]);
      return;
    }
    const timer = window.setTimeout(() => {
      void findPlaces(q)
        .then((list) => setToSuggestions(list.slice(0, 6)))
        .catch(() => setToSuggestions([]));
    }, 220);
    return () => window.clearTimeout(timer);
  }, [toQuery, toPoint?.ten]);

  const filteredProvinces = useMemo(() => {
    const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').toLowerCase().trim();
    const q = norm(provinceFilter);
    return VIETNAM_NAV_PROVINCES.filter((p) => {
      if (regionTab !== 'all' && p.region !== regionTab) return false;
      if (!q) return true;
      return norm(p.name).includes(q) || norm(p.highlight).includes(q);
    });
  }, [regionTab, provinceFilter]);

  const launchRoute = (opts: { from?: Position | null; fromName?: string; to: Target; mode?: VehicleMode }) => {
    setPosition(opts.from ?? gpsPos ?? null);
    setOriginLabel(opts.fromName);
    setSelectedMode(opts.mode ?? selectedMode);
    setTarget(opts.to);
  };

  const handlePlanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSearchError('');
    setSearching(true);
    try {
      let resolvedTo = toPoint;
      if (!resolvedTo && toQuery.trim().length >= 2) {
        const list = await findPlaces(toQuery.trim());
        if (list.length) resolvedTo = list[0];
      }
      if (!resolvedTo) {
        setSearchError('Vui lòng nhập tên tỉnh/thành hoặc địa điểm muốn đến (VD: Đà Lạt, Chợ Hàn, Hồ Hoàn Kiếm).');
        return;
      }

      let resolvedFrom: Position | null = fromPoint ? { lat: fromPoint.lat, lon: fromPoint.lon } : null;
      let resolvedFromName: string | undefined = fromPoint?.ten;

      if (!resolvedFrom && fromQuery.trim().length >= 2 && fromQuery.trim() !== 'Vị trí hiện tại của tôi (GPS)') {
        const list = await findPlaces(fromQuery.trim());
        if (list.length) {
          resolvedFrom = { lat: list[0].lat, lon: list[0].lon };
          resolvedFromName = list[0].ten;
        }
      } else if (!resolvedFrom && gpsPos) {
        resolvedFrom = gpsPos;
        resolvedFromName = 'Vị trí của bạn';
      }

      launchRoute({ from: resolvedFrom, fromName: resolvedFromName, to: resolvedTo, mode: selectedMode });
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Không tìm được địa điểm. Vui lòng thử lại.');
    } finally {
      setSearching(false);
    }
  };

  const handleSwap = () => {
    const prevFromQ = fromQuery;
    const prevFromPt = fromPoint;
    setFromQuery(toQuery);
    setFromPoint(toPoint);
    setToQuery(prevFromQ === 'Vị trí hiện tại của tôi (GPS)' ? '' : prevFromQ);
    setToPoint(prevFromPt);
  };

  const handlePresetRoute = (fromName: string, toName: string) => {
    const pFrom = findProvincePoint(fromName);
    const pTo = findProvincePoint(toName);
    if (!pTo) return;
    launchRoute({
      from: pFrom ? { lat: pFrom.lat, lon: pFrom.lon } : gpsPos,
      fromName: pFrom?.name,
      to: { ten: pTo.name, lat: pTo.lat, lon: pTo.lon },
      mode: 'car',
    });
  };

  if (target) {
    return (
      <LangContext.Provider value={lang}>
        <Suspense
          fallback={
            <div className="grid min-h-[70vh] place-items-center bg-[#F6F8FB] text-sm font-bold text-[#083B63]">
              Đang tải bản đồ dẫn đường…
            </div>
          }
        >
          <MapView
            inline
            position={position}
            target={target}
            originLabel={originLabel}
            defaultMode={selectedMode}
            auto={!!position && originLabel === 'Vị trí của bạn'}
            onPick={(pt) => {
              setPosition(pt);
              setOriginLabel(undefined);
            }}
            onMove={(pt) => setPosition(pt)}
            onNotThis={() => setTarget(null)}
            changeTargetLabel="Đổi tuyến đường"
            onClose={() => setTarget(null)}
          />
        </Suspense>
      </LangContext.Provider>
    );
  }

  return (
    <div className="min-h-[calc(100vh-64px)] bg-[#F6F8FB] pb-20">
      {/* Hero Navy với Dual-Field Inter-Province Route Planner */}
      <header
        className="relative overflow-hidden text-white"
        style={{ background: 'linear-gradient(135deg, #062C4A 0%, #083B63 45%, #0C4D7D 100%)' }}
      >
        {/* Họa tiết ánh sáng trang trí */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full opacity-20 blur-3xl"
          style={{ background: '#F25C05' }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 left-1/4 h-72 w-72 rounded-full opacity-15 blur-3xl"
          style={{ background: '#38BDF8' }}
        />

        <div className="relative mx-auto max-w-6xl px-4 pb-12 pt-9 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span
              className="inline-flex items-center gap-2 rounded-full px-3.5 py-1 text-xs font-extrabold"
              style={{ background: 'rgba(242,92,5,0.2)', color: '#FDBA74', border: '1px solid rgba(253,186,116,0.3)' }}
            >
              <Navigation size={13} aria-hidden="true" />
              HuGo Maps · Chỉ đường liên tỉnh &amp; Từng ngã rẽ
            </span>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-200">
              <LocateFixed size={14} className="text-orange-300" aria-hidden="true" />
              {gpsStatus === 'ok'
                ? 'Đã xác định GPS của bạn'
                : gpsStatus === 'loading'
                  ? 'Đang lấy GPS…'
                  : 'Hỗ trợ chọn điểm đi bất kỳ trên bản đồ'}
            </span>
          </div>

          <h1 className="mt-4 text-3xl font-black tracking-tight sm:text-4xl">
            Chỉ đường đi <span className="text-[#FDBA74]">36 tỉnh thành</span> &amp; 10.800 điểm đến Việt Nam
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-200 sm:text-base">
            Tìm lộ trình đường bộ thực tế giữa các tỉnh hoặc đến từng quán ăn, khách sạn, địa danh — kèm chỉ dẫn từng ngã rẽ, ước tính thời gian và đọc to bằng giọng nói.
          </p>

          {/* Form lập tuyến 2 chiều (Điểm đi ⇄ Điểm đến) */}
          <form
            onSubmit={handlePlanSubmit}
            className="mt-6 rounded-2xl border border-white/15 bg-white p-4 text-slate-900 shadow-2xl sm:p-5"
          >
            <div className="grid grid-cols-1 items-end gap-3 lg:grid-cols-[1fr_auto_1fr_auto]">
              {/* Điểm xuất phát */}
              <div className="relative">
                <div className="mb-1.5 flex items-center justify-between">
                  <label htmlFor="nav-from" className="text-xs font-extrabold uppercase tracking-wide text-[#083B63]">
                    Điểm xuất phát
                  </label>
                  {gpsPos && (
                    <button
                      type="button"
                      onClick={() => {
                        setFromPoint({ ten: 'Vị trí hiện tại của tôi (GPS)', lat: gpsPos.lat, lon: gpsPos.lon });
                        setFromQuery('Vị trí hiện tại của tôi (GPS)');
                        setShowFromDrop(false);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-[#F25C05] hover:underline cursor-pointer"
                    >
                      <LocateFixed size={12} aria-hidden="true" />
                      Dùng GPS
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-[#F6F8FB] px-3 focus-within:border-[#F25C05] focus-within:bg-white">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#083B63]" />
                  <input
                    id="nav-from"
                    type="text"
                    value={fromQuery}
                    onFocus={() => setShowFromDrop(true)}
                    onBlur={() => window.setTimeout(() => setShowFromDrop(false), 180)}
                    onChange={(e) => {
                      setFromQuery(e.target.value);
                      setFromPoint(null);
                      setShowFromDrop(true);
                    }}
                    placeholder={gpsPos ? 'Mặc định: Vị trí GPS hiện tại (hoặc gõ tỉnh/nơi...)' : 'Nhập tỉnh / điểm xuất phát (VD: TP.HCM, Hà Nội...)'}
                    className="h-11 w-full bg-transparent text-sm font-semibold text-slate-900 outline-none placeholder:font-normal placeholder:text-slate-400"
                  />
                </div>
                {showFromDrop && fromSuggestions.length > 0 && (
                  <ul className="absolute left-0 right-0 top-full z-30 mt-1.5 max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl">
                    {fromSuggestions.map((item, idx) => (
                      <li key={idx}>
                        <button
                          type="button"
                          onMouseDown={() => {
                            setFromPoint(item);
                            setFromQuery(item.ten);
                            setShowFromDrop(false);
                          }}
                          className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-xs font-semibold text-slate-800 hover:bg-orange-50 hover:text-[#083B63] cursor-pointer"
                        >
                          <MapPin size={14} className="shrink-0 text-[#083B63]" aria-hidden="true" />
                          <span className="truncate">{item.ten}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Nút đảo chiều */}
              <div className="flex justify-center lg:pb-1">
                <button
                  type="button"
                  onClick={handleSwap}
                  title="Đảo chiều điểm đi và điểm đến"
                  aria-label="Đảo chiều điểm đi và điểm đến"
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-[#083B63] transition hover:border-[#F25C05] hover:bg-orange-50 hover:text-[#F25C05] cursor-pointer"
                >
                  <ArrowLeftRight size={17} aria-hidden="true" />
                </button>
              </div>

              {/* Điểm đến */}
              <div className="relative">
                <label htmlFor="nav-to" className="mb-1.5 block text-xs font-extrabold uppercase tracking-wide text-[#F25C05]">
                  Điểm đến (Tỉnh / Thành phố / Địa điểm)
                </label>
                <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-[#F6F8FB] px-3 focus-within:border-[#F25C05] focus-within:bg-white">
                  <MapPin size={16} className="shrink-0 text-[#F25C05]" aria-hidden="true" />
                  <input
                    id="nav-to"
                    type="text"
                    value={toQuery}
                    onFocus={() => setShowToDrop(true)}
                    onBlur={() => window.setTimeout(() => setShowToDrop(false), 180)}
                    onChange={(e) => {
                      setToQuery(e.target.value);
                      setToPoint(null);
                      setShowToDrop(true);
                    }}
                    placeholder="VD: Đà Lạt, Sa Pa, Chợ Hàn, Hồ Hoàn Kiếm..."
                    className="h-11 w-full bg-transparent text-sm font-semibold text-slate-900 outline-none placeholder:font-normal placeholder:text-slate-400"
                  />
                </div>
                {showToDrop && toSuggestions.length > 0 && (
                  <ul className="absolute left-0 right-0 top-full z-30 mt-1.5 max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl">
                    {toSuggestions.map((item, idx) => (
                      <li key={idx}>
                        <button
                          type="button"
                          onMouseDown={() => {
                            setToPoint(item);
                            setToQuery(item.ten);
                            setShowToDrop(false);
                          }}
                          className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-xs font-semibold text-slate-800 hover:bg-orange-50 hover:text-[#083B63] cursor-pointer"
                        >
                          <MapPin size={14} className="shrink-0 text-[#F25C05]" aria-hidden="true" />
                          <span className="truncate">{item.ten}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Nút Bắt đầu chỉ đường */}
              <button
                type="submit"
                disabled={searching || toQuery.trim().length < 2}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl px-6 text-sm font-extrabold text-white shadow-md transition hover:brightness-105 disabled:opacity-50 cursor-pointer"
                style={{ background: '#F25C05' }}
              >
                <Navigation size={16} aria-hidden="true" />
                <span>{searching ? 'Đang tìm…' : 'Chỉ đường ngay'}</span>
              </button>
            </div>

            {/* Chọn phương tiện mặc định */}
            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-slate-500">Phương tiện:</span>
                {(
                  [
                    { id: 'car', label: 'Ô tô', icon: Car },
                    { id: 'motorbike', label: 'Xe máy', icon: Bike },
                    { id: 'foot', label: 'Đi bộ', icon: Footprints },
                  ] as const
                ).map(({ id, label, icon: Icon }) => {
                  const active = selectedMode === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setSelectedMode(id)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition cursor-pointer"
                      style={
                        active
                          ? { background: '#083B63', color: '#FFFFFF' }
                          : { background: '#F1F5F9', color: '#475569' }
                      }
                    >
                      <Icon size={14} aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-slate-500">
                Mẹo: Bạn cũng có thể bấm <b>Chỉ đường</b> trực tiếp trên từng điểm trong <b>Tạo lịch trình AI</b>.
              </p>
            </div>

            {searchError && (
              <p role="alert" className="mt-3 rounded-xl bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700">
                {searchError}
              </p>
            )}
          </form>
        </div>
      </header>

      <div className="mx-auto max-w-6xl space-y-10 px-4 pt-9 sm:px-6">
        {/* Section 1: Tuyến liên tỉnh phổ biến (Photo Cards) */}
        <section>
          <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#F25C05]">
                <Route size={14} aria-hidden="true" />
                Tuyến đường bộ nổi bật
              </div>
              <h2 className="mt-0.5 text-xl font-black text-[#083B63]">Chỉ đường liên tỉnh phổ biến</h2>
            </div>
            <p className="text-xs font-medium text-slate-500">Bấm 1 chạm để xem toàn tuyến đường thực tế &amp; các bước rẽ</p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {POPULAR_INTERPROVINCE_ROUTES.map((r) => (
              <button
                key={`${r.from}-${r.to}`}
                type="button"
                onClick={() => handlePresetRoute(r.from, r.to)}
                className="group overflow-hidden rounded-2xl border border-slate-200 bg-white text-left shadow-xs transition hover:-translate-y-0.5 hover:border-[#F25C05] hover:shadow-lg cursor-pointer"
              >
                <div className="relative h-32 w-full overflow-hidden bg-[#083B63]">
                  <img
                    src={r.image}
                    alt={`${r.from} đến ${r.to}`}
                    loading="lazy"
                    className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#083B63]/85 via-[#083B63]/20 to-transparent" />
                  <span
                    className="absolute left-3 top-3 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold text-white"
                    style={{ background: '#F25C05' }}
                  >
                    {r.tag}
                  </span>
                  <div className="absolute bottom-2.5 left-3 right-3 text-white">
                    <div className="flex items-center gap-1.5 text-sm font-black leading-tight">
                      <span className="truncate">{r.from.replace('Thành phố ', 'TP.')}</span>
                      <ArrowRight size={14} className="shrink-0 text-orange-300" aria-hidden="true" />
                      <span className="truncate">{r.to}</span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-between px-3.5 py-3">
                  <div className="text-xs font-semibold text-slate-600">
                    <span className="font-extrabold text-[#083B63]">{r.estDistance}</span> · {r.estDuration}
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-extrabold text-[#F25C05] group-hover:translate-x-0.5 transition">
                    Đi ngay <ArrowRight size={13} aria-hidden="true" />
                  </span>
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* Section 2: Toàn bộ 36 tỉnh / thành phố Việt Nam */}
        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#F25C05]">
                <Compass size={14} aria-hidden="true" />
                Phủ sóng khắp Việt Nam
              </div>
              <h2 className="mt-0.5 text-xl font-black text-[#083B63]">Chọn nhanh tỉnh / thành phố muốn đến</h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <input
                  type="text"
                  value={provinceFilter}
                  onChange={(e) => setProvinceFilter(e.target.value)}
                  placeholder="Lọc nhanh tỉnh thành…"
                  className="h-9 w-48 rounded-xl border border-slate-200 bg-[#F6F8FB] pl-8 pr-3 text-xs font-medium text-slate-800 outline-none focus:border-[#F25C05] focus:bg-white"
                />
              </div>
              <div className="inline-flex rounded-xl bg-slate-100 p-1">
                {REGION_TABS.map((tab) => {
                  const active = regionTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setRegionTab(tab.id)}
                      className="h-7 rounded-lg px-2.5 text-xs font-bold transition cursor-pointer"
                      style={active ? { background: '#083B63', color: '#FFFFFF' } : { color: '#475569' }}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {filteredProvinces.map((prov) => (
              <button
                key={prov.name}
                type="button"
                onClick={() =>
                  launchRoute({
                    from: fromPoint ? { lat: fromPoint.lat, lon: fromPoint.lon } : gpsPos,
                    fromName: fromPoint?.ten || (gpsPos ? 'Vị trí của bạn' : undefined),
                    to: { ten: prov.name, lat: prov.lat, lon: prov.lon },
                    mode: 'car',
                  })
                }
                className="group flex items-center gap-3 rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-2.5 text-left transition hover:border-[#F25C05] hover:bg-orange-50/40 cursor-pointer"
              >
                <img
                  src={prov.image}
                  alt={prov.name}
                  loading="lazy"
                  className="h-12 w-12 shrink-0 rounded-lg object-cover border border-slate-200"
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-extrabold text-[#083B63] group-hover:text-[#F25C05]">
                    {prov.name}
                  </div>
                  <div className="truncate text-[11px] text-slate-500">{prov.highlight}</div>
                </div>
                <Navigation size={15} className="shrink-0 text-slate-300 transition group-hover:text-[#F25C05]" aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>

        {/* Section 3: Địa danh nổi bật (1 chạm dẫn đường nội đô) */}
        <section>
          <div className="mb-4 flex items-center gap-2">
            <Sparkles size={18} className="text-[#F25C05]" aria-hidden="true" />
            <h2 className="text-lg font-black text-[#083B63]">Điểm tham quan nổi bật — Dẫn đường nhanh</h2>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {QUICK_LANDMARKS.map((dest) => (
              <button
                key={dest.ten}
                type="button"
                onClick={() =>
                  launchRoute({
                    from: fromPoint ? { lat: fromPoint.lat, lon: fromPoint.lon } : gpsPos,
                    fromName: fromPoint?.ten || (gpsPos ? 'Vị trí của bạn' : undefined),
                    to: { ten: dest.ten, lat: dest.lat, lon: dest.lon },
                    mode: selectedMode,
                  })
                }
                className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-[#F25C05] hover:shadow-md cursor-pointer"
              >
                <div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-[#083B63]">
                    <MapPin size={11} className="text-[#F25C05]" aria-hidden="true" />
                    {dest.subtitle}
                  </span>
                  <h3 className="mt-2 text-sm font-extrabold text-[#083B63] group-hover:text-[#F25C05] sm:text-base">
                    {dest.ten}
                  </h3>
                </div>
                <div className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-[#F25C05]">
                  <Navigation size={12} aria-hidden="true" />
                  <span>Chỉ đường</span>
                </div>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};

export default NavigationPage;
